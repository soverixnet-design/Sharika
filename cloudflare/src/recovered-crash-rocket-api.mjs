import {readBoundedJson} from './request-body.mjs';
import {createCrashRocketRound,crashRocketMultiplier,settleCrashRocketCashout,allocateCrashRocketJackpot,crashRocketJackpotEligible,CRASH_ROCKET_RULES} from './recovered-crash-rocket-engine.mjs';

const REQUEST_ID=/^[A-Za-z0-9:_-]{10,80}$/;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const nowMs=()=>Date.now();
const failText=e=>String(e?.message||e||'unknown_error');
function elapsedForMultiplier(target){
 let lo=0,hi=60000;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(crashRocketMultiplier(mid)>=target)hi=mid;else lo=mid+1;}
 return lo;
}
async function createRoundAt(db,roundNo,startsMs){
 const seed=hex(crypto.getRandomValues(new Uint8Array(32))),generated=await createCrashRocketRound(seed);
 const betCloses=startsMs+CRASH_ROCKET_RULES.bettingMs;
 const flyEvent=betCloses+700,flight=flyEvent+CRASH_ROCKET_RULES.launchMs;
 const crashAt=flight+elapsedForMultiplier(generated.crash_cents);
 const jackpotTrigger=crashRocketJackpotEligible(generated.crash_cents)?flight+elapsedForMultiplier(1001):null;
 const resultReady=crashAt+250,closes=crashAt+CRASH_ROCKET_RULES.resultMs+CRASH_ROCKET_RULES.gapMs;
 await db.prepare('INSERT OR IGNORE INTO sharika_crashrocket_rounds(id,round_no,starts_ms,bet_closes_ms,fly_event_ms,flight_ms,jackpot_trigger_ms,crash_at_ms,result_ready_ms,closes_ms,seed_hex,commit_sha256,crash_cents) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind('crashrocket:'+roundNo,roundNo,startsMs,betCloses,flyEvent,flight,jackpotTrigger,crashAt,resultReady,closes,seed,generated.commit_sha256,generated.crash_cents).run();
 return db.prepare('SELECT * FROM sharika_crashrocket_rounds WHERE round_no=?').bind(roundNo).first();
}
async function ensureRound(db,now=nowMs()){
 let latest=await db.prepare('SELECT * FROM sharika_crashrocket_rounds ORDER BY round_no DESC LIMIT 1').first();
 if(!latest)return createRoundAt(db,1,now);
 let loops=0;
 while(now>=Number(latest.closes_ms)&&loops<10){
  latest=await createRoundAt(db,Number(latest.round_no)+1,Number(latest.closes_ms));
  loops++;
 }
 if(now>=Number(latest.closes_ms))latest=await createRoundAt(db,Number(latest.round_no)+1,now);
 return latest;
}
async function wallet(db,uid){
 return db.prepare('SELECT coins,status,minor,name,public_no,pic FROM sharika_users WHERE auth_uid=?').bind(uid).first();
}
async function prepareJackpot(db,round,now){
 if(Number(round.jackpot_prepared)===0&&now>=Number(round.fly_event_ms)){
  await db.prepare('UPDATE sharika_crashrocket_rounds SET jackpot_prepared=1 WHERE id=? AND jackpot_prepared=0').bind(round.id).run();
 }
}
async function awardJackpot(db,round,now){
 if(Number(round.jackpot_awarded)===0&&round.jackpot_trigger_ms!=null&&now>=Number(round.jackpot_trigger_ms)){
  const pool=await db.prepare('SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1').first();
  const bets=await db.prepare("SELECT slot,amount,status FROM sharika_crashrocket_bets WHERE round_id=? AND status='accepted'").bind(round.id).all();
  // Calculate the same floor-rounded distribution as the original server before
  // atomically claiming the one-time D1 trigger that actually credits wallets.
  allocateCrashRocketJackpot((bets.results||[]).map(b=>({slot:Number(b.slot),amount:Number(b.amount),cashed:false})),Number(round.jackpot_balance)||0);
  await db.prepare('UPDATE sharika_crashrocket_rounds SET jackpot_awarded=1 WHERE id=? AND jackpot_awarded=0 AND jackpot_prepared=1')
   .bind(round.id).run();
 }
}
async function settleLost(db,round,now){
 if(now>=Number(round.crash_at_ms)){
  await db.prepare("UPDATE sharika_crashrocket_bets SET status='lost',settled_at=datetime('now') WHERE round_id=? AND status='accepted'")
   .bind(round.id).run();
 }
}
function userId(publicNo){return String(publicNo||'').padStart(8,'0');}
async function currentState(db,uid,now=nowMs()){
 let round=await ensureRound(db,now);
 await prepareJackpot(db,round,now);
 round=await db.prepare('SELECT * FROM sharika_crashrocket_rounds WHERE id=?').bind(round.id).first();
 await awardJackpot(db,round,now);
 await settleLost(db,round,now);
 round=await db.prepare('SELECT * FROM sharika_crashrocket_rounds WHERE id=?').bind(round.id).first();
 const me=await wallet(db,uid);
 const betsQ=await db.prepare('SELECT b.id,b.user_uid,b.slot,b.amount,b.status,b.cashout_mult_cents,b.payout,b.jackpot_payout,u.public_no,u.name,u.pic FROM sharika_crashrocket_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? ORDER BY b.id').bind(round.id).all();
 const rows=betsQ.results||[],mine=[null,null];
 for(const b of rows)if(b.user_uid===uid){
  mine[Number(b.slot)]={amount:Number(b.amount),cashed:b.status==='cashed'?{mult:Number(b.cashout_mult_cents)/100,win:Number(b.payout)}:null,lost:b.status==='lost',jackpot:Number(b.jackpot_payout)||0};
 }
 const total=rows.reduce((s,b)=>s+Number(b.amount||0),0),players=new Set(rows.map(b=>b.user_uid)).size;
 const bets=rows.map(b=>({id:Number(b.id),public_id:userId(b.public_no),name:b.name||'Sharika Player',avatar:b.pic||'',slot:Number(b.slot),bet:Number(b.amount),mult:b.status==='cashed'?Number(b.cashout_mult_cents)/100:null,win:Number(b.payout)||0,jackpot:Number(b.jackpot_payout)||0,cashed:b.status==='cashed',lost:b.status==='lost',me:b.user_uid===uid}));
 const myBet=rows.filter(b=>b.user_uid===uid).reduce((s,b)=>s+Number(b.amount),0);
 const myWin=rows.filter(b=>b.user_uid===uid&&b.status==='cashed').reduce((s,b)=>s+Number(b.payout),0);
 const pool=Number((await db.prepare('SELECT coins FROM sharika_crashrocket_jackpot WHERE id=1').first())?.coins)||0;
 const recentQ=await db.prepare('SELECT crash_cents FROM sharika_crashrocket_rounds WHERE round_no<? AND crash_at_ms<=? ORDER BY round_no DESC LIMIT 30').bind(round.round_no,now).all();
 const recent=(recentQ.results||[]).map(r=>(Number(r.crash_cents)/100).toFixed(2));
 const phase=now<round.bet_closes_ms?'betting':now<round.fly_event_ms?'drawing':now<round.crash_at_ms?'flying':'crashed';
 const cashoutRows=rows.filter(b=>b.status==='cashed').sort((a,b)=>Number(b.cashout_mult_cents)-Number(a.cashout_mult_cents)||Number(b.payout)-Number(a.payout));
 const top3=cashoutRows.slice(0,3).map(b=>({name:b.name||'Sharika Player',avatar:b.pic||'',bet:Number(b.amount),win:Number(b.payout),mult:Number(b.cashout_mult_cents)/100,public_id:userId(b.public_no)}));
 const jackpotRows=rows.filter(b=>Number(b.jackpot_payout)>0).sort((a,b)=>Number(b.jackpot_payout)-Number(a.jackpot_payout));
 const jackpotList=jackpotRows.slice(0,10).map(b=>({name:b.name||'Sharika Player',avatar:b.pic||'',win:Number(b.jackpot_payout),slot:Number(b.slot),public_id:userId(b.public_no)}));
 const startIn=Math.max(0,(Number(round.flight_ms)-now));
 return {game:'crashrocket',name:'Crash Rocket',mode:'server',virtual_coins_only:true,
  user:{id:userId(me?.public_no),public_id:userId(me?.public_no),name:me?.name||'Player',avatar:me?.pic||''},
  balance:Number(me?.coins)||0,roundId:Number(round.round_no),phase,
  remaining:phase==='betting'?Math.max(0,(Number(round.bet_closes_ms)-now)/1000):0,
  elapsed:phase==='flying'?Math.max(0,(now-Number(round.flight_ms))/1000):0,
  startIn,crash:Number(round.crash_cents)/100,jackpot:pool,total,players,mine,list:bets,recent,
  myBet,myWin,top3,jackpot_awarded:Number(round.jackpot_awarded)===1,
  jackpot_total:Number(round.jackpot_total)||0,jackpot_winners:Number(round.jackpot_winners)||0,jackpot_list:jackpotList,
  result_ready:Number(round.result_ready_ms)<=now,
  config:{timing:{betting:12,draw:3,result:5,gap:1},chips:CRASH_ROCKET_RULES.chips.map(value=>({value})),
   maxBetPerRound:CRASH_ROCKET_RULES.maxBetPerRound,crash:{rate:CRASH_ROCKET_RULES.rate,maxMult:CRASH_ROCKET_RULES.maxMultiplier,jackpotAt:CRASH_ROCKET_RULES.jackpotAt,launchMs:CRASH_ROCKET_RULES.launchMs}},
  round:{starts_ms:round.starts_ms,bet_closes_ms:round.bet_closes_ms,fly_event_ms:round.fly_event_ms,
   flight_ms:round.flight_ms,jackpot_trigger_ms:round.jackpot_trigger_ms,crash_at_ms:round.crash_at_ms,
   result_ready_ms:round.result_ready_ms,closes_ms:round.closes_ms,commit_sha256:round.commit_sha256},
  current_seed:phase==='crashed'?round.seed_hex:null};
}
export async function handleRecoveredCrashRocketRequest({request,db,uid,action,reply,fail,cors}){
 const actions=new Set(['state','bet','cashout','history','rankings','players','winners','balance']);
 if(!actions.has(action))return fail('crashrocket_route_not_found',404,cors);
 if((action==='state'||action==='balance')&&request.method==='GET'){
  const state=await currentState(db,uid);
  return reply(action==='balance'?{balance:state.balance}:state,200,cors);
 }
 if(action==='bet'&&request.method==='POST'){
  const me=await wallet(db,uid);if(!me||me.status!=='active')return fail('profile_required',403,cors);
  if(me.minor)return fail('game_adult_only',403,cors);
  let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
  const roundId=Number(body?.roundId),slot=Number(body?.slot),amount=Number(body?.amount);
  const raw=String(body?.requestId||body?.request_id||''),requestId=REQUEST_ID.test(raw)?(raw.length<12?'crash:'+raw:raw):null;
  if(!Number.isSafeInteger(roundId)||roundId<1||![0,1].includes(slot)||
   !Number.isSafeInteger(amount)||!CRASH_ROCKET_RULES.chips.includes(amount)||!requestId)
   return fail('invalid_bet',400,cors);
  const prior=await db.prepare('SELECT * FROM sharika_crashrocket_bets WHERE user_uid=? AND request_id=?').bind(uid,requestId).first();
  if(prior){
   if(Number(prior.round_no)!==roundId||Number(prior.slot)!==slot||Number(prior.amount)!==amount)return fail('idempotency_conflict',409,cors);
   const state=await currentState(db,uid);
   return reply({ok:true,duplicate:true,slot,amount,balance:state.balance,mine:state.mine},200,cors);
  }
  const now=nowMs();let round=await ensureRound(db,now);
  if(roundId!==Number(round.round_no)||now>=Number(round.bet_closes_ms))return fail('closed',409,cors);
  try{
   await db.prepare('INSERT INTO sharika_crashrocket_bets(round_id,round_no,user_uid,slot,amount,request_id) VALUES(?,?,?,?,?,?)')
    .bind(round.id,roundId,uid,slot,amount,requestId).run();
  }catch(e){
   const reason=failText(e);
   if(reason.includes('insufficient'))return fail('balance',409,cors);
   if(reason.includes('taken')||reason.includes('UNIQUE'))return fail('taken',409,cors);
   if(reason.includes('limit'))return fail('limit',409,cors);
   if(reason.includes('closed'))return fail('closed',409,cors);
   if(reason.includes('ineligible'))return fail('game_adult_only',403,cors);
   throw e;
  }
  const state=await currentState(db,uid);
  return reply({ok:true,slot,amount,mine:state.mine,balance:state.balance},201,cors);
 }
 if(action==='cashout'&&request.method==='POST'){
  let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
  const roundId=Number(body?.roundId),slot=Number(body?.slot);
  if(!Number.isSafeInteger(roundId)||roundId<1||![0,1].includes(slot))return fail('invalid_cashout',400,cors);
  const now=nowMs();let round=await ensureRound(db,now);
  if(roundId!==Number(round.round_no))return fail('closed',409,cors);
  await prepareJackpot(db,round,now);round=await db.prepare('SELECT * FROM sharika_crashrocket_rounds WHERE id=?').bind(round.id).first();
  await awardJackpot(db,round,now);await settleLost(db,round,now);
  const bet=await db.prepare('SELECT * FROM sharika_crashrocket_bets WHERE round_id=? AND user_uid=? AND slot=?').bind(round.id,uid,slot).first();
  if(!bet)return fail('no_bet',404,cors);
  if(bet.status==='cashed')return reply({ok:false,error:'cashed',slot,mult:Number(bet.cashout_mult_cents)/100,win:Number(bet.payout),balance:(await wallet(db,uid))?.coins},200,cors);
  if(bet.status==='lost'||now>=Number(round.crash_at_ms))return reply({ok:false,error:'crashed'},409,cors);
  if(now<Number(round.flight_ms))return reply({ok:false,error:'not_flying'},409,cors);
  const settled=settleCrashRocketCashout({amount:Number(bet.amount),elapsedMs:now-Number(round.flight_ms),crashCents:Number(round.crash_cents)});
  if(!settled.ok)return reply({ok:false,error:'crashed'},409,cors);
  try{
   await db.prepare("UPDATE sharika_crashrocket_bets SET status='cashed',cashout_mult_cents=?,payout=?,settled_at=datetime('now') WHERE id=? AND status='accepted'")
    .bind(Math.round(settled.multiplier*100),settled.payout,bet.id).run();
  }catch(e){if(failText(e).includes('not_flying'))return reply({ok:false,error:'crashed'},409,cors);throw e;}
  const state=await currentState(db,uid);
  return reply({ok:true,slot,mult:settled.multiplier,win:settled.payout,balance:state.balance},200,cors);
 }
 if(action==='history'&&request.method==='GET'){
  const rows=await db.prepare('SELECT b.round_id,b.round_no,b.amount,b.payout,b.jackpot_payout,b.cashout_mult_cents,r.crash_cents,r.commit_sha256 FROM sharika_crashrocket_bets b JOIN sharika_crashrocket_rounds r ON r.id=b.round_id WHERE b.user_uid=? ORDER BY b.id DESC LIMIT 100').bind(uid).all();
  const groups=new Map();
  for(const r of rows.results||[]){let item=groups.get(r.round_id);if(!item){item={roundId:Number(r.round_no),result:(Number(r.crash_cents)/100).toFixed(2),myBet:0,myWin:0,jackpotWin:0,bets:[]};groups.set(r.round_id,item);}
   item.myBet+=Number(r.amount)||0;item.myWin+=Number(r.payout)||0;item.jackpotWin+=Number(r.jackpot_payout)||0;
   item.bets.push({amount:Number(r.amount),mult:r.cashout_mult_cents==null?null:Number(r.cashout_mult_cents)/100,payout:Number(r.payout)||0});
  }
  return reply({list:[...groups.values()].slice(0,30)},200,cors);
 }
 if(action==='rankings'&&request.method==='GET'){
  const period=new URL(request.url).searchParams.get('period')||'daily';
  if(!['daily','weekly','monthly'].includes(period))return fail('invalid_period',400,cors);
  const range=period==='monthly'?"datetime('now','start of month')":period==='weekly'?"datetime('now','-6 days','weekday 1')":"datetime('now','start of day')";
  const rows=await db.prepare("SELECT u.public_no,u.name,u.pic,SUM(b.payout+b.jackpot_payout) AS amount FROM sharika_crashrocket_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.created_at>="+range+" GROUP BY b.user_uid HAVING amount>0 ORDER BY amount DESC,u.public_no LIMIT 20").all();
  return reply({period,list:(rows.results||[]).map((r,i)=>({rank:i+1,public_id:userId(r.public_no),name:r.name,avatar:r.pic||'',amount:Number(r.amount)||0}))},200,cors);
 }
 if(action==='players'&&request.method==='GET'){
  const round=await ensureRound(db),rows=await db.prepare('SELECT u.public_no,u.name,u.pic,SUM(b.amount) AS amount FROM sharika_crashrocket_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? GROUP BY b.user_uid ORDER BY amount DESC LIMIT 40').bind(round.id).all();
  return reply({count:(rows.results||[]).length,list:(rows.results||[]).map(r=>({public_id:userId(r.public_no),name:r.name,avatar:r.pic||'',amount:Number(r.amount)||0}))},200,cors);
 }
 if(action==='winners'&&request.method==='GET'){
  const round=await ensureRound(db),rows=await db.prepare("SELECT u.public_no,u.name,u.pic,b.amount,b.payout,b.cashout_mult_cents FROM sharika_crashrocket_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? AND b.status='cashed' ORDER BY b.cashout_mult_cents DESC,b.payout DESC LIMIT 3").bind(round.id).all();
  return reply({winners:(rows.results||[]).map(r=>({public_id:userId(r.public_no),name:r.name,avatar:r.pic||'',bet:Number(r.amount),win:Number(r.payout),mult:Number(r.cashout_mult_cents)/100}))},200,cors);
 }
 return fail('method_not_allowed',405,cors);
}
