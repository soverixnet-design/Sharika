import {readBoundedJson} from './request-body.mjs';

const FOOD = [
  ['steak',50],['drumstick',24],['pizza',14],['shrimp',10],
  ['tomato',9],['lime',7],['lettuce',5],['mangosteen',3]
];
const MULTIPLIERS = Object.fromEntries(FOOD);
const TARGETS = [...FOOD.map(([id])=>id),'veg','meat'];
const CHIPS = [1000,5000,10000,20000];
const GROUP_LINKS = {veg:'lime',meat:'shrimp'};
const BETTING_MS=20000,DRAW_MS=6000,RESULT_MS=5000,GAP_MS=1500;
const ROUND_MS=BETTING_MS+DRAW_MS+RESULT_MS+GAP_MS;
const REQUEST_ID=/^[A-Za-z0-9:_-]{10,80}$/;

const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
async function sha256(value){
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
}
export function normalizeMonkeyGreedyRequestId(value){
  const raw=String(value||'');
  if(!REQUEST_ID.test(raw))return null;
  return raw.length<12?'mg:'+raw:raw;
}
export function monkeyGreedyClock(roundNo){
  const starts=roundNo*ROUND_MS;
  const betCloses=starts+BETTING_MS;
  const drawEnds=betCloses+DRAW_MS;
  const resultEnds=drawEnds+RESULT_MS;
  return {round_no:roundNo,starts_ms:starts,bet_closes_ms:betCloses,
    draw_ends_ms:drawEnds,result_ends_ms:resultEnds,ends_ms:resultEnds+GAP_MS};
}
export async function monkeyGreedyOutcome(seedHex){
  const weights=FOOD.map(([,mult])=>Math.max(1,Math.round(100000/mult)));
  const total=weights.reduce((sum,value)=>sum+value,0);
  const digest=await sha256(seedHex+'|monkey-greedy-outcome');
  let pick=Number(BigInt('0x'+digest.slice(0,16))%BigInt(total));
  for(let i=0;i<FOOD.length;i++){
    pick-=weights[i];
    if(pick<0)return FOOD[i][0];
  }
  return FOOD[FOOD.length-1][0];
}
export function monkeyGreedyPayout(target,amount,result){
  if(!TARGETS.includes(target)||!Number.isSafeInteger(amount)||amount<1)return 0;
  if(GROUP_LINKS[target])return GROUP_LINKS[target]===result
    ?Math.floor(amount*(target==='veg'?1.27:4.3)):0;
  return target===result?Math.floor(amount*MULTIPLIERS[target]):0;
}
function phaseAt(now,round){
  if(now<round.bet_closes_ms)return 'betting';
  if(now<round.draw_ends_ms)return 'drawing';
  if(now<round.result_ends_ms)return 'result';
  return 'gap';
}
async function ensureRound(db,roundNo){
  const existing=await db.prepare(
    'SELECT * FROM sharika_original_greedy_rounds WHERE round_no=?'
  ).bind(roundNo).first();
  if(existing)return existing;
  const timing=monkeyGreedyClock(roundNo);
  const seed=hex(crypto.getRandomValues(new Uint8Array(32)));
  const commit=await sha256(seed);
  await db.prepare(
    'INSERT OR IGNORE INTO sharika_original_greedy_rounds '+
    '(id,round_no,starts_ms,bet_closes_ms,draw_ends_ms,ends_ms,seed_hex,commit_sha256) '+
    'VALUES(?,?,?,?,?,?,?,?)'
  ).bind('monkey-greedy:'+roundNo,roundNo,timing.starts_ms,timing.bet_closes_ms,
    timing.draw_ends_ms,timing.ends_ms,seed,commit).run();
  const saved=await db.prepare(
    'SELECT * FROM sharika_original_greedy_rounds WHERE round_no=?'
  ).bind(roundNo).first();
  if(!saved)throw new Error('original_greedy_round_unavailable');
  return saved;
}
async function ensureRoundResult(db,round,now=Date.now()){
  if(now<Number(round.draw_ends_ms))return null;
  if(round.result_id&&round.settled_at)return round.result_id;
  const result=await monkeyGreedyOutcome(round.seed_hex);
  await db.prepare(
    'UPDATE sharika_original_greedy_rounds SET result_id=?,settled_at=datetime(\'now\') '+
    'WHERE id=? AND settled_at IS NULL'
  ).bind(result,round.id).run();
  const saved=await db.prepare(
    'SELECT result_id,settled_at FROM sharika_original_greedy_rounds WHERE id=?'
  ).bind(round.id).first();
  if(!saved?.result_id||!saved?.settled_at)throw new Error('original_greedy_result_unavailable');
  return saved.result_id;
}
export async function settleMonkeyGreedyDueBets(db,now=Date.now()){
  const pending=await db.prepare(
    "SELECT b.*,r.seed_hex,r.result_id,r.settled_at,r.draw_ends_ms "+
    "FROM sharika_original_greedy_bets b JOIN sharika_original_greedy_rounds r ON r.id=b.round_id "+
    "WHERE b.status='accepted' AND r.draw_ends_ms<=? ORDER BY r.draw_ends_ms,b.id LIMIT 200"
  ).bind(now).all();
  let settled=0;
  const results=new Map();
  for(const bet of pending.results||[]){
    let result=results.get(bet.round_id);
    if(!result){
      result=await ensureRoundResult(db,{
        id:bet.round_id,seed_hex:bet.seed_hex,result_id:bet.result_id,
        settled_at:bet.settled_at,draw_ends_ms:bet.draw_ends_ms
      },now);
      results.set(bet.round_id,result);
    }
    const payout=monkeyGreedyPayout(bet.target_id,Number(bet.amount),result);
    const saved=await db.prepare(
      "UPDATE sharika_original_greedy_bets SET status='settled',payout=?,result_id=?,settled_at=datetime('now') "+
      "WHERE id=? AND status='accepted'"
    ).bind(payout,result,bet.id).run();
    settled+=Number(saved.meta?.changes??saved.changes??0);
  }
  return settled;
}
async function state(db,uid,now=Date.now()){
  const n=Math.floor(now/ROUND_MS);
  let round=await ensureRound(db,n);
  const phase=phaseAt(now,round);
  if(now>=Number(round.draw_ends_ms))await ensureRoundResult(db,round,now);
  await settleMonkeyGreedyDueBets(db,now);
  round=await db.prepare(
    'SELECT * FROM sharika_original_greedy_rounds WHERE round_no=?'
  ).bind(n).first();
  const me=await db.prepare(
    'SELECT auth_uid,name,pic,public_no,coins,status,minor FROM sharika_users WHERE auth_uid=?'
  ).bind(uid).first();
  if(!me||me.status!=='active')throw new Error('profile_required');
  if(me.minor)throw new Error('game_adult_only');
  const all=await db.prepare(
    'SELECT target_id,SUM(amount) AS amount FROM sharika_original_greedy_bets WHERE round_id=? GROUP BY target_id'
  ).bind(round.id).all();
  const own=await db.prepare(
    'SELECT target_id,SUM(amount) AS amount,SUM(payout) AS payout FROM sharika_original_greedy_bets '+
    'WHERE round_id=? AND user_uid=? GROUP BY target_id'
  ).bind(round.id,uid).all();
  const totals=Object.fromEntries(TARGETS.map(target=>[target,0]));
  const mine=Object.fromEntries(TARGETS.map(target=>[target,0]));
  for(const row of all.results||[])totals[row.target_id]=Number(row.amount)||0;
  for(const row of own.results||[])mine[row.target_id]=Number(row.amount)||0;
  const personal=await db.prepare(
    'SELECT COALESCE(SUM(amount),0) AS bet,COALESCE(SUM(payout),0) AS win '+
    'FROM sharika_original_greedy_bets WHERE round_id=? AND user_uid=?'
  ).bind(round.id,uid).first();
  const winToday=await db.prepare(
    "SELECT COALESCE(SUM(payout),0) AS n FROM sharika_original_greedy_bets "+
    "WHERE user_uid=? AND status='settled' AND settled_at>=datetime('now','start of day')"
  ).bind(uid).first();
  const recentRows=await db.prepare(
    'SELECT result_id FROM sharika_original_greedy_rounds WHERE settled_at IS NOT NULL AND round_no<? '+
    'ORDER BY round_no DESC LIMIT 8'
  ).bind(n).all();
  const timing=monkeyGreedyClock(n),phaseNow=phaseAt(now,timing);
  const nextAt=phaseNow==='betting'?timing.bet_closes_ms:
    phaseNow==='drawing'?timing.draw_ends_ms:
    phaseNow==='result'?timing.result_ends_ms:timing.ends_ms;
  const result=round.result_id&&round.settled_at?round.result_id:null;
  const drawResult=phaseNow==='drawing'?await monkeyGreedyOutcome(round.seed_hex):null;
  const topRows=result?await db.prepare(
    "SELECT u.name,u.pic,u.public_no,SUM(b.payout) AS win FROM sharika_original_greedy_bets b "+
    "JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? AND b.status='settled' AND b.payout>0 "+
    "GROUP BY b.user_uid ORDER BY win DESC,u.public_no LIMIT 3"
  ).bind(round.id).all():{results:[]};
  const publicId=String(me.public_no||'').padStart(8,'0').slice(-8);
  return {
    game:'greedy',name:'Monkey Greedy',mode:'server',virtual_coins_only:true,
    user:{id:publicId,public_id:publicId,name:me.name||'Player',avatar:me.pic||''},
    balance:Number(me.coins)||0,winToday:Number(winToday?.n)||0,
    round:{roundId:n,phase:phaseNow,remaining_ms:Math.max(0,nextAt-now),
      starts_ms:timing.starts_ms,bet_closes_ms:timing.bet_closes_ms,
      draw_ends_ms:timing.draw_ends_ms,ends_ms:timing.ends_ms,
      commit_sha256:round.commit_sha256},
    totals,mine,recent:(recentRows.results||[]).map(row=>row.result_id).filter(Boolean),
    draw_result:drawResult,result_id:result,
    myBet:Number(personal?.bet)||0,myWin:Number(personal?.win)||0,
    top3:(topRows.results||[]).map(row=>({
      name:row.name||'Sharika Player',avatar:row.pic||'',
      win:Number(row.win)||0,me:String(row.public_no||'').padStart(8,'0')===publicId
    }))
  };
}
async function history(db,uid){
  const rows=await db.prepare(
    'SELECT r.round_no,r.result_id FROM sharika_original_greedy_rounds r '+
    'WHERE r.settled_at IS NOT NULL ORDER BY r.round_no DESC LIMIT 30'
  ).all();
  return {list:(rows.results||[]).map(row=>({roundId:Number(row.round_no),result:row.result_id}))};
}
async function rankings(db,period='daily'){
  const cutoff=period==='weekly'?"datetime('now','-7 days')":
    period==='monthly'?"datetime('now','start of month')":"datetime('now','start of day')";
  const rows=await db.prepare(
    'SELECT u.name,u.pic,u.public_no,SUM(b.payout) AS amount FROM sharika_original_greedy_bets b '+
    'JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.status=\'settled\' AND b.settled_at>='+cutoff+' '+
    'AND b.payout>0 GROUP BY b.user_uid ORDER BY amount DESC,u.public_no LIMIT 20'
  ).all();
  return {list:(rows.results||[]).map(row=>({
    name:row.name||'Sharika Player',avatar:row.pic||'',
    public_id:String(row.public_no||'').padStart(8,'0'),amount:Number(row.amount)||0
  }))};
}
export async function handleMonkeyGreedyRequest({request,db,uid,action,reply,fail,cors}){
  if(!['state','bet','history','rankings','stats','players','winners'].includes(action))
    return fail('original_game_not_found',404,cors);
  if(action==='state'&&request.method==='GET'){
    try{return reply(await state(db,uid),200,cors);}
    catch(error){return fail(String(error?.message||'game_unavailable'),403,cors);}
  }
  if(action==='history'&&request.method==='GET')return reply(await history(db,uid),200,cors);
  if(action==='rankings'&&request.method==='GET'){
    const period=new URL(request.url).searchParams.get('period')||'daily';
    if(!['daily','weekly','monthly'].includes(period))return fail('invalid_period',400,cors);
    return reply(await rankings(db,period),200,cors);
  }
  if(action==='winners'&&request.method==='GET'){
    const current=await state(db,uid);
    return reply({winners:current.top3||[]},200,cors);
  }
  if(action==='stats'&&request.method==='GET'){
    const current=await state(db,uid);
    return reply({game:'greedy',winToday:current.winToday,balance:current.balance},200,cors);
  }
  if(action==='players'&&request.method==='GET'){
    const current=await state(db,uid);
    const count=await db.prepare(
      'SELECT COUNT(DISTINCT user_uid) AS n FROM sharika_original_greedy_bets WHERE round_id=?'
    ).bind('monkey-greedy:'+current.round.roundId).first();
    return reply({count:Number(count?.n)||0},200,cors);
  }
  if(action==='bet'&&request.method==='POST'){
    const user=await db.prepare(
      'SELECT coins,status,minor FROM sharika_users WHERE auth_uid=?'
    ).bind(uid).first();
    if(!user||user.status!=='active')return fail('profile_required',403,cors);
    if(user.minor)return fail('game_adult_only',403,cors);
    let body;
    try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
    const roundNo=Number(body?.roundId),target=String(body?.target||'');
    const amount=Number(body?.amount),requestId=normalizeMonkeyGreedyRequestId(body?.requestId||body?.request_id);
    if(!Number.isSafeInteger(roundNo)||roundNo<0||!TARGETS.includes(target)||
      !Number.isSafeInteger(amount)||!CHIPS.includes(amount)||!requestId)
      return fail('invalid_bet',400,cors);
    const prior=await db.prepare(
      'SELECT round_no,target_id,amount FROM sharika_original_greedy_bets WHERE user_uid=? AND request_id=?'
    ).bind(uid,requestId).first();
    if(prior){
      if(Number(prior.round_no)!==roundNo||prior.target_id!==target||Number(prior.amount)!==amount)
        return fail('idempotency_conflict',409,cors);
      const current=await state(db,uid);
      return reply({ok:true,duplicate:true,requestId,balance:current.balance,
        mine:current.mine,totals:current.totals,roundId:roundNo},200,cors);
    }
    const now=Date.now(),currentNo=Math.floor(now/ROUND_MS);
    if(roundNo!==currentNo)return fail('original_greedy_betting_closed',409,cors);
    const timing=monkeyGreedyClock(currentNo);
    if(now<timing.starts_ms||now>=timing.bet_closes_ms)
      return fail('original_greedy_betting_closed',409,cors);
    const currentRound=await ensureRound(db,currentNo);
    try{
      await db.prepare(
        'INSERT INTO sharika_original_greedy_bets(round_id,round_no,user_uid,target_id,amount,request_id) '+
        'VALUES(?,?,?,?,?,?)'
      ).bind(currentRound.id,currentNo,uid,target,amount,requestId).run();
    }catch(error){
      const reason=String(error?.message||error);
      const collision=await db.prepare(
        'SELECT round_no,target_id,amount FROM sharika_original_greedy_bets WHERE user_uid=? AND request_id=?'
      ).bind(uid,requestId).first();
      if(collision){
        if(Number(collision.round_no)!==currentNo||collision.target_id!==target||Number(collision.amount)!==amount)
          return fail('idempotency_conflict',409,cors);
        const current=await state(db,uid);
        return reply({ok:true,duplicate:true,requestId,balance:current.balance,
          mine:current.mine,totals:current.totals,roundId:currentNo},200,cors);
      }
      if(/insufficient_coins/i.test(reason))return fail('insufficient_coins',409,cors);
      if(/betting_closed/i.test(reason))return fail('original_greedy_betting_closed',409,cors);
      if(/user_ineligible/i.test(reason))return fail('profile_required',403,cors);
      throw error;
    }
    const current=await state(db,uid);
    return reply({ok:true,duplicate:false,requestId,balance:current.balance,
      mine:current.mine,totals:current.totals,roundId:currentNo},201,cors);
  }
  return fail('method_not_allowed',405,cors);
}
