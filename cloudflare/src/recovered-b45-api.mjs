import {readBoundedJson} from './request-body.mjs';
import {createB45Round,settleB45Bets,B45_RULES} from './recovered-b45-engine.mjs';

const PERIOD=60000,BET_MS=15000,DRAW_MS=9000;
const BONUS_MS={coin:9000,chest:17000,ocean:14000,aurora:26000};
const REQUEST_ID=/^[A-Za-z0-9:_-]{10,80}$/;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const roundNo=now=>Math.floor(now/PERIOD);
const clock=n=>({starts_ms:n*PERIOD,bet_closes_ms:n*PERIOD+BET_MS,draw_ms:n*PERIOD+BET_MS+DRAW_MS,closes_ms:(n+1)*PERIOD});
const failText=e=>String(e?.message||e||'unknown_error');

async function ensureRound(db,n){
 const found=await db.prepare('SELECT * FROM sharika_b45_rounds WHERE round_no=?').bind(n).first();
 if(found)return found;
 const t=clock(n),seed=hex(crypto.getRandomValues(new Uint8Array(32)));
 const generated=await createB45Round(seed),bonus=generated.outcome.bonus?.kind||null;
 const pickClosesMs=t.draw_ms+(['chest','aurora'].includes(bonus)?10000:0);const resultMs=t.draw_ms+(bonus?BONUS_MS[bonus]:0);
 await db.prepare('INSERT OR IGNORE INTO sharika_b45_rounds(id,round_no,starts_ms,bet_closes_ms,draw_ms,pick_closes_ms,result_ms,closes_ms,seed_hex,commit_sha256,outcome_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .bind('b45:'+n,n,t.starts_ms,t.bet_closes_ms,t.draw_ms,pickClosesMs,resultMs,t.closes_ms,seed,generated.commit_sha256,JSON.stringify(generated.outcome)).run();
 const saved=await db.prepare('SELECT * FROM sharika_b45_rounds WHERE round_no=?').bind(n).first();
 if(!saved)throw new Error('b45_round_unavailable');
 return saved;
}
async function userWallet(db,uid){
 return db.prepare('SELECT coins,status,minor,name,public_no,pic FROM sharika_users WHERE auth_uid=?').bind(uid).first();
}
function totals(rows){const out={};for(const row of rows||[])out[row.target]=(out[row.target]||0)+Number(row.amount||0);return out;}
function resultView(outcome){
 const bonus=outcome.bonus;
 const base=bonus?.kind==='chest'?Math.max(...bonus.chests):
  bonus?.kind==='aurora'?Math.max(...bonus.flags.map(x=>x.value)):
  bonus?.kind==='coin'||bonus?.kind==='ocean'?bonus.value:0;
 const mult=outcome.top.spot===outcome.spot?outcome.top.mult:1;
 const result={spot:outcome.spot,top:outcome.top,hit:outcome.top.spot===outcome.spot};
 if(bonus?.kind==='coin'||bonus?.kind==='ocean')result.value=Math.min(10000,base*mult);
 else if(bonus)result.best=Math.min(10000,base*mult);
 else result.value=Math.min(10000,({1:1,2:2,5:5,10:10})[outcome.spot]*mult);
 return result;
}
async function autoPick(round,uid,kind){
 const count=kind==='chest'?36:3;
 const h=await digest(round.seed_hex+'|'+uid+'|b45-auto-pick');
 return Number(BigInt('0x'+h.slice(0,16))%BigInt(count));
}
async function settleDue(db,now=Date.now()){
 const rows=await db.prepare("SELECT b.*,r.seed_hex,r.commit_sha256,r.outcome_json FROM sharika_b45_bets b JOIN sharika_b45_rounds r ON r.id=b.round_id WHERE b.status='accepted' AND r.result_ms<=? ORDER BY r.result_ms,b.user_uid,b.id LIMIT 300")
  .bind(now).all();
 const grouped=new Map();
 for(const row of rows.results||[]){const key=row.round_id+'|'+row.user_uid;if(!grouped.has(key))grouped.set(key,{round:{...row},bets:[]});grouped.get(key).bets.push(row);}
 let count=0;
 for(const group of grouped.values()){
  const round=group.round,outcome=JSON.parse(round.outcome_json);
  const pick=outcome.bonus&&(outcome.bonus.kind==='chest'||outcome.bonus.kind==='aurora')?
   await db.prepare('SELECT choice FROM sharika_b45_picks WHERE round_id=? AND user_uid=?').bind(round.round_id,round.user_uid).first():null;
  const pickIndex=outcome.bonus?.kind==='chest'||outcome.bonus?.kind==='aurora'?
   Number(pick?.choice??await autoPick(round,round.user_uid,outcome.bonus.kind)):0;
  const settled=settleB45Bets(group.bets.map(b=>({requestId:String(b.request_id),target:b.target,amount:Number(b.amount),pickIndex})),outcome);
  for(let i=0;i<group.bets.length;i++){
   const bet=group.bets[i],p=settled[i];
   const saved=await db.prepare("UPDATE sharika_b45_bets SET status='settled',payout=?,result_json=?,settled_at=datetime('now') WHERE id=? AND status='accepted'")
    .bind(p.payout,JSON.stringify({result:resultView(outcome),seed_hex:round.seed_hex,commit_sha256:round.commit_sha256,choice:pickIndex}),bet.id).run();
   count+=Number(saved.meta?.changes??saved.changes??0);
  }
 }
 return count;
}
async function roundWinners(db,roundId){
 const rows=await db.prepare("SELECT u.public_no,u.name,u.pic,SUM(b.amount) AS bet,SUM(b.payout) AS amount FROM sharika_b45_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? AND b.status='settled' AND b.payout>0 GROUP BY b.user_uid ORDER BY amount DESC,u.public_no LIMIT 3").bind(roundId).all();
 return (rows.results||[]).map(r=>({public_id:String(r.public_no).padStart(8,'0'),name:r.name||'Sharika Player',avatar:r.pic||'',bet:Number(r.bet)||0,amount:Number(r.amount)||0}));
}
async function currentState(db,uid,now=Date.now()){
 await settleDue(db,now);
 const n=roundNo(now),round=await ensureRound(db,n),outcome=JSON.parse(round.outcome_json);
 const phase=now<round.bet_closes_ms?'betting':now<round.draw_ms?'drawing':now<round.result_ms?'bonus':'result';
 const mineRows=await db.prepare('SELECT target,amount,payout FROM sharika_b45_bets WHERE user_uid=? AND round_id=? ORDER BY id').bind(uid,round.id).all();
 const allRows=await db.prepare('SELECT target,amount FROM sharika_b45_bets WHERE round_id=?').bind(round.id).all();
 const me=await userWallet(db,uid),mine=totals(mineRows.results),all=totals(allRows.results);
 const myBet=(mineRows.results||[]).reduce((s,r)=>s+Number(r.amount||0),0);
 const myWin=(mineRows.results||[]).reduce((s,r)=>s+Number(r.payout||0),0);
 const pick=await db.prepare('SELECT choice FROM sharika_b45_picks WHERE round_id=? AND user_uid=?').bind(round.id,uid).first();
 const recentRows=await db.prepare('SELECT outcome_json FROM sharika_b45_rounds WHERE result_ms<=? ORDER BY round_no DESC LIMIT 12').bind(now).all();
 const recent=(recentRows.results||[]).map(r=>resultView(JSON.parse(r.outcome_json)));
 const players=Number((await db.prepare('SELECT COUNT(DISTINCT user_uid) AS n FROM sharika_b45_bets WHERE round_id=?').bind(round.id).first())?.n)||0;
 const winToday=Number((await db.prepare("SELECT COALESCE(SUM(payout),0) AS n FROM sharika_b45_bets WHERE user_uid=? AND status='settled' AND settled_at>=datetime('now','start of day')").bind(uid).first())?.n)||0;
 const myHasOutcomeBet=Number(mine[outcome.spot]||0)>0;
 const remaining=Math.max(0,((phase==='betting'?round.bet_closes_ms:phase==='drawing'?round.draw_ms:phase==='bonus'?round.result_ms:round.closes_ms)-now)/1000);
 return {game:'b45',name:'B45',mode:'server',virtual_coins_only:true,
  user:{id:String(me?.public_no||'').padStart(8,'0'),public_id:String(me?.public_no||'').padStart(8,'0'),name:me?.name||'Player',avatar:me?.pic||''},
  balance:Number(me?.coins)||0,roundId:n,phase,remaining,mine,totals:all,myBet,myWin,winToday,players,recent,
  config:{timing:{betting:15,spin:9,coin:9,chestPick:10,chest:7,ocean:14,auroraPick:10,aurora:16,result:5,gap:3.5},chips:B45_RULES.chipValues.map(value=>({value}))},
  segment:phase==='betting'?null:outcome.segment,spot:phase==='betting'?null:outcome.spot,
  top:phase==='betting'?null:outcome.top,bonus:phase==='betting'?null:outcome.bonus,
  choice:pick?Number(pick.choice):null,bonusStage:phase==='bonus'&&now<round.pick_closes_ms?'pick':'play',canPick:phase==='bonus'&&now<round.pick_closes_ms&&myHasOutcomeBet&&
   (outcome.bonus?.kind==='chest'||outcome.bonus?.kind==='aurora'),
  result:phase==='result'?resultView(outcome):null,top3:phase==='result'?await roundWinners(db,round.id):[],
  round:{round_no:n,starts_ms:round.starts_ms,bet_closes_ms:round.bet_closes_ms,
   draw_ms:round.draw_ms,pick_closes_ms:round.pick_closes_ms,result_ms:round.result_ms,closes_ms:round.closes_ms,
   commit_sha256:round.commit_sha256,phase},
  current_seed:phase==='result'?round.seed_hex:null};
}
export async function handleRecoveredB45Request({request,db,uid,action,reply,fail,cors}){
 const actions=new Set(['state','bet','pick','history','stats','rankings','players','winners']);
 if(!actions.has(action))return fail('b45_route_not_found',404,cors);
 if(action==='state'&&request.method==='GET')return reply(await currentState(db,uid),200,cors);
 if(action==='bet'&&request.method==='POST'){
  const me=await userWallet(db,uid);if(!me||me.status!=='active')return fail('profile_required',403,cors);
  if(me.minor)return fail('game_adult_only',403,cors);
  let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
  const roundId=Number(body?.roundId),target=String(body?.target||''),amount=Number(body?.amount);
  const raw=String(body?.requestId||body?.request_id||'');
  const requestId=REQUEST_ID.test(raw)?(raw.length<12?'b45:'+raw:raw):null;
  if(!Number.isSafeInteger(roundId)||roundId<0||!B45_RULES.spots.includes(target)||
    !Number.isSafeInteger(amount)||!B45_RULES.chipValues.includes(amount)||!requestId)
   return fail('invalid_bet',400,cors);
  const prior=await db.prepare('SELECT * FROM sharika_b45_bets WHERE user_uid=? AND request_id=?').bind(uid,requestId).first();
  if(prior){
   if(Number(prior.round_no)!==roundId||prior.target!==target||Number(prior.amount)!==amount)return fail('idempotency_conflict',409,cors);
   return reply({ok:true,duplicate:true,balance:(await userWallet(db,uid))?.coins,roundId},200,cors);
  }
  const now=Date.now(),n=roundNo(now);if(roundId!==n)return fail('closed',409,cors);
  const round=await ensureRound(db,n);if(now>=round.bet_closes_ms)return fail('closed',409,cors);
  try{
   await db.prepare('INSERT INTO sharika_b45_bets(round_no,round_id,user_uid,target,amount,request_id) VALUES(?,?,?,?,?,?)')
    .bind(n,round.id,uid,target,amount,requestId).run();
  }catch(e){
   const reason=failText(e);
   if(reason.includes('insufficient'))return fail('balance',409,cors);
   if(reason.includes('closed'))return fail('closed',409,cors);
   if(reason.includes('ineligible'))return fail('game_adult_only',403,cors);
   throw e;
  }
  const state=await currentState(db,uid);
  return reply({ok:true,duplicate:false,balance:state.balance,mine:state.mine,totals:state.totals,roundId:n},201,cors);
 }
 if(action==='pick'&&request.method==='POST'){
  let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
  const n=roundNo(Date.now()),round=await ensureRound(db,n),choice=Number(body?.choice),roundId=Number(body?.roundId);
  if(roundId!==n||!Number.isInteger(choice)||choice<0||choice>35)return fail('invalid_pick',400,cors);
  const outcome=JSON.parse(round.outcome_json);
  if(!['chest','aurora'].includes(outcome.bonus?.kind)||Date.now()<round.draw_ms||Date.now()>=round.pick_closes_ms)return fail('closed',409,cors);
  if(outcome.bonus.kind==='aurora'&&choice>2)return fail('invalid_pick',400,cors);
  const existing=await db.prepare('SELECT choice FROM sharika_b45_picks WHERE round_id=? AND user_uid=?').bind(round.id,uid).first();
  if(existing)return Number(existing.choice)===choice?reply({ok:true,choice,duplicate:true},200,cors):fail('picked',409,cors);
  try{await db.prepare('INSERT INTO sharika_b45_picks(round_id,user_uid,choice) VALUES(?,?,?)').bind(round.id,uid,choice).run();}
  catch(e){const reason=failText(e);if(reason.includes('no_bet'))return fail('no_bet',403,cors);if(reason.includes('closed'))return fail('closed',409,cors);throw e;}
  return reply({ok:true,choice},201,cors);
 }
 if(action==='history'&&request.method==='GET'){
  const rows=await db.prepare('SELECT b.round_id,b.round_no,b.target,b.amount,b.payout,b.result_json,b.created_at FROM sharika_b45_bets b WHERE b.user_uid=? ORDER BY b.id DESC LIMIT 100').bind(uid).all();
  const groups=new Map();for(const r of rows.results||[]){let item=groups.get(r.round_id);if(!item){item={roundId:r.round_no,result:null,myBet:0,myWin:0,bets:{},time:Date.parse(r.created_at+'Z')||0};groups.set(r.round_id,item);if(r.result_json)item.result=JSON.parse(r.result_json).result;}item.myBet+=Number(r.amount)||0;item.myWin+=Number(r.payout)||0;item.bets[r.target]=(item.bets[r.target]||0)+Number(r.amount||0);}
  return reply({list:[...groups.values()].slice(0,30)},200,cors);
 }
 if(action==='stats'&&request.method==='GET'){
  await settleDue(db);const row=await db.prepare("SELECT COUNT(*) AS bets,COALESCE(SUM(amount),0) AS wagered,COALESCE(SUM(payout),0) AS won FROM sharika_b45_bets WHERE user_uid=? AND created_at>=datetime('now','start of day')").bind(uid).first();
  return reply({bets:Number(row?.bets)||0,wagered:Number(row?.wagered)||0,won:Number(row?.won)||0},200,cors);
 }
 if(action==='rankings'&&request.method==='GET'){
  await settleDue(db);
  const period=new URL(request.url).searchParams.get('period')||'daily';
  if(!['daily','weekly','monthly','lastweek'].includes(period))return fail('invalid_period',400,cors);
  const range=period==='monthly'?"datetime('now','start of month')":
   period==='weekly'?"datetime('now','-6 days','weekday 1')":
   period==='lastweek'?"datetime('now','-13 days','weekday 1')":"datetime('now','start of day')";
  const rows=await db.prepare("SELECT u.public_no,u.name,u.pic,SUM(b.payout) AS amount FROM sharika_b45_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.status='settled' AND b.settled_at>="+range+" GROUP BY b.user_uid HAVING amount>0 ORDER BY amount DESC,u.public_no LIMIT 20").all();
  return reply({period,list:(rows.results||[]).map((r,i)=>({rank:i+1,public_id:String(r.public_no).padStart(8,'0'),name:r.name,avatar:r.pic||'',amount:Number(r.amount)||0}))},200,cors);
 }
 if(action==='players'&&request.method==='GET'){
  const n=roundNo(Date.now()),rows=await db.prepare('SELECT u.public_no,u.name,u.pic,SUM(b.amount) AS amount FROM sharika_b45_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_no=? GROUP BY b.user_uid ORDER BY amount DESC LIMIT 40').bind(n).all();
  return reply({count:(rows.results||[]).length,list:(rows.results||[]).map(r=>({public_id:String(r.public_no).padStart(8,'0'),name:r.name,avatar:r.pic||'',amount:Number(r.amount)||0}))},200,cors);
 }
 if(action==='winners'&&request.method==='GET'){
  const n=roundNo(Date.now()),round=await ensureRound(db,n);
  const rows=await db.prepare("SELECT u.public_no,u.name,u.pic,SUM(b.amount) AS bet,SUM(b.payout) AS amount FROM sharika_b45_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? AND b.status='settled' AND b.payout>0 GROUP BY b.user_uid ORDER BY amount DESC,u.public_no LIMIT 3").bind(round.id).all();
  return reply({winners:(rows.results||[]).map(r=>({public_id:String(r.public_no).padStart(8,'0'),name:r.name||'Sharika Player',avatar:r.pic||'',bet:Number(r.bet)||0,amount:Number(r.amount)||0}))},200,cors);
 }
 return fail('method_not_allowed',405,cors);
}
