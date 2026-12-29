import {readBoundedJson} from './request-body.mjs';

// First recovered Original-game adapter batch. Outcomes and wallet settlement
// are server-owned; the recovered browser demo/localserver balances are ignored.
const GAMES = {
  arabnations: {
    name: 'Arab Nations',
    targets: ['ma','qa','iq','sa','sy','om','ps','bh','ae','jo'],
    multipliers: {ma:2,qa:5,iq:8,sa:18,sy:66,om:50,ps:100,bh:88,ae:30,jo:20},
    chips: [10,100,1000,10000], bettingMs: 20000, drawMs: 6000, resultMs: 5000, gapMs: 1500,
    outcome: 'weighted'
  },
  geyzargreedy: {
    name: 'Geyzar Greedy',
    targets: ['hotdog','kebab','ham','steak','tomato','corn','bokchoy','carrot','salad','pizza'],
    outcomes: ['hotdog','kebab','ham','steak','tomato','corn','bokchoy','carrot'],
    multipliers: {hotdog:45,kebab:25,ham:15,steak:10,tomato:5,corn:5,bokchoy:5,carrot:5,salad:1.27,pizza:4.3},
    groupLinks: {salad:'corn',pizza:'steak'},
    chips: [1000,5000,10000,20000], maxPerTarget: 140000,
    bettingMs: 15000, drawMs: 6000, resultMs: 5000, gapMs: 1500, outcome: 'weighted'
  },
  kurdishwolf: {
    name: 'Kurdish Wolf',
    targets: ['wolf','horse','eagle','lion','ibex','hawk','leopard','bear','boar','deer'],
    outcomes: ['wolf','horse','eagle','lion','ibex','hawk','leopard','bear'],
    multipliers: {wolf:50,horse:24,eagle:14,lion:10,ibex:9,hawk:7,leopard:5,bear:3,boar:1.27,deer:4.3},
    groupLinks: {boar:'hawk',deer:'lion'},
    chips: [1000,5000,10000,20000], maxPerTarget: 180000,
    bettingMs: 20000, drawMs: 6000, resultMs: 5000, gapMs: 1500, outcome: 'weighted'
  },
  luckywheel: {
    name: 'Lucky Wheel',
    targets: ['tiger','fox','elephant','rabbit','hippo','frog'],
    multipliers: {tiger:5.9,fox:5.9,elephant:5.9,rabbit:8.8,hippo:17.8,frog:2.98},
    chips: [500,1000,5000,10000,15000], maxTargets: 5,
    bettingMs: 15000, drawMs: 6000, resultMs: 5000, gapMs: 1000, outcome: 'weighted'
  },
  lucky77: {
    name: 'Lucky 77',
    targets: ['melon','plum','77'],
    multipliers: {melon:2,plum:2,'77':8},
    chips: [500,700,1000,5000,10000],
    bettingMs: 15000, drawMs: 6000, resultMs: 4000, gapMs: 1500,
    outcome: 'lucky77'
  },
  roulette: {
    name: 'Roulette',
    targets: ['zero','d1','d2','d3','red','black','even','odd'],
    multipliers: {zero:36,d1:3,d2:3,d3:3,red:2,black:2,even:2,odd:2},
    chips: [50,200,1000,10000], maxPerTarget: 100000, maxTotal: 300000,
    bettingMs: 15000, drawMs: 7000, resultMs: 5000, gapMs: 1500,
    outcome: 'roulette'
  },
  teenpatti: {
    name: 'Teen Patti',
    targets: ['house','money','marriage'],
    multipliers: {house:2.9,money:2.9,marriage:2.9},
    chips: [50,200,1000,10000], maxTargets: 2,
    bettingMs: 12000, drawMs: 6000, resultMs: 5000, gapMs: 1500,
    outcome: 'teenpatti'
  }
};
const ACTIONS = new Set(['state','bet','history','stats','rankings','winners','players']);
const REQUEST_ID = /^[A-Za-z0-9:_-]{10,80}$/;
// Recovered browser clients generate 10-character request IDs. Keep their
// idempotency stable while storing a D1-safe (12-80 character) key.
export function normalizeRecoveredOriginalRequestId(value) {
  const raw=String(value||'');
  if(!REQUEST_ID.test(raw))return null;
  return raw.length<12?'rg:'+raw:raw;
}
const MAX_STAKE = 100000000;

const gameSpec = game => GAMES[game] || null;
const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2,'0')).join('');
async function sha(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
}
function roundNo(game, now) {
  const g = GAMES[game];
  return Math.floor(now / (g.bettingMs + g.drawMs + g.resultMs + g.gapMs));
}
function clock(game, n) {
  const g = GAMES[game], duration = g.bettingMs + g.drawMs + g.resultMs + g.gapMs;
  const starts = n * duration;
  return {round_no:n,starts_ms:starts,bet_closes_ms:starts+g.bettingMs,
    result_ms:starts+g.bettingMs+g.drawMs,closes_ms:starts+duration};
}
async function hashIndex(seed, suffix, total) {
  const digest = await sha(seed + '|' + suffix);
  return Number(BigInt('0x' + digest.slice(0,16)) % BigInt(total));
}
async function weightedTarget(seed, game) {
  const g = GAMES[game], targets = g.outcomes || g.targets;
  const weights = targets.map(t => Math.max(1,Math.round(100000 / g.multipliers[t])));
  const total = weights.reduce((a,b)=>a+b,0);
  let pick = await hashIndex(seed,'outcome',total);
  for(let i=0;i<targets.length;i++){pick-=weights[i];if(pick<0)return targets[i];}
  return targets[targets.length-1];
}
const RED = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export async function recoveredOriginalOutcome(row) {
  const game = row.game_slug || row.game;
  const seed = row.seed_hex;
  let result;
  if(game==='roulette') result=String(await hashIndex(seed,'roulette-number',37));
  else if(game==='teenpatti') result=GAMES[game].targets[await hashIndex(seed,'teenpatti-card',3)];
  else if(game==='lucky77') {
    const n=await hashIndex(seed,'lucky77-reel',9);
    result=n<4?'melon':n<8?'plum':'77';
  } else result=await weightedTarget(seed,game);
  return {game,result,seed_hex:seed,commit_sha256:row.commit_sha256};
}
export function recoveredOriginalPayout(game,target,amount,result) {
  const g=GAMES[game];
  if(!g||!g.targets.includes(target))return 0;
  let won=false;
  if(game==='roulette'){
    const n=Number(result);
    if(!Number.isInteger(n)||n<0||n>36)return 0;
    const matches=n===0?['zero']:[
      n<=12?'d1':n<=24?'d2':'d3',
      RED.has(n)?'red':'black',
      n%2?'odd':'even'
    ];
    won=matches.includes(target);
  } else if(g.groupLinks&&g.groupLinks[target]) won=g.groupLinks[target]===result;
  else won=target===result;
  return won?Math.floor(amount*g.multipliers[target]):0;
}
async function ensureRound(db,game,n) {
  const found=await db.prepare('SELECT * FROM sharika_recovered_original_rounds WHERE game_slug=? AND round_no=?')
    .bind(game,n).first();
  if(found)return found;
  const seed=hex(crypto.getRandomValues(new Uint8Array(32))),commit=await sha(seed);
  const t=clock(game,n);
  await db.prepare('INSERT OR IGNORE INTO sharika_recovered_original_rounds '+
    '(id,game_slug,round_no,starts_ms,bet_closes_ms,result_ms,closes_ms,seed_hex,commit_sha256) '+
    'VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(game+':'+n,game,n,t.starts_ms,t.bet_closes_ms,t.result_ms,t.closes_ms,seed,commit).run();
  const saved=await db.prepare('SELECT * FROM sharika_recovered_original_rounds WHERE game_slug=? AND round_no=?')
    .bind(game,n).first();
  if(!saved)throw new Error('original_round_unavailable');
  return saved;
}
async function wallet(db,uid) {
  return db.prepare('SELECT coins,status,minor,name,public_no,pic FROM sharika_users WHERE auth_uid=?')
    .bind(uid).first();
}
function totals(rows) {
  const result={};
  for(const row of rows||[])result[row.target]=(result[row.target]||0)+Number(row.amount||0);
  return result;
}
async function settleOne(db,bet,round) {
  const outcome=await recoveredOriginalOutcome(round);
  const payout=recoveredOriginalPayout(bet.game_slug,bet.target,Number(bet.amount),outcome.result);
  const saved=await db.prepare("UPDATE sharika_recovered_original_bets SET status='settled',payout=?,result_json=?,settled_at=datetime('now') WHERE id=? AND status='accepted'")
    .bind(payout,JSON.stringify({result:outcome.result,seed_hex:outcome.seed_hex,commit_sha256:outcome.commit_sha256}),bet.id).run();
  return Number(saved.meta?.changes??saved.changes??0)===1;
}
export async function settleRecoveredOriginalDueBets(db,now=Date.now()) {
  const pending=await db.prepare("SELECT b.*,r.seed_hex,r.commit_sha256,r.result_ms FROM sharika_recovered_original_bets b JOIN sharika_recovered_original_rounds r ON r.id=b.round_id WHERE b.status='accepted' AND r.result_ms<=? ORDER BY r.result_ms,b.id LIMIT 150")
    .bind(now).all();
  let count=0;
  for(const bet of pending.results||[]){
    if(await settleOne(db,bet,{game_slug:bet.game_slug,seed_hex:bet.seed_hex,commit_sha256:bet.commit_sha256}))count++;
  }
  return count;
}
async function roundWinners(db,roundId) {
  const rows=await db.prepare("SELECT u.public_no,u.name,u.pic,SUM(b.amount) AS bet,SUM(b.payout) AS amount FROM sharika_recovered_original_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.round_id=? AND b.status='settled' AND b.payout>0 GROUP BY b.user_uid ORDER BY amount DESC,u.public_no LIMIT 3")
    .bind(roundId).all();
  return (rows.results||[]).map(row=>({name:row.name||'Sharika Player',avatar:row.pic||'',amount:Number(row.amount)||0,bet:Number(row.bet)||0,
    public_id:String(row.public_no||'').padStart(8,'0')}));
}
async function currentState(db,uid,game,now=Date.now()) {
  await settleRecoveredOriginalDueBets(db,now);
  const n=roundNo(game,now),t=clock(game,n),round=await ensureRound(db,game,n),g=GAMES[game];
  const phase=now<t.bet_closes_ms?'betting':now<t.result_ms?'drawing':'result';
  const bets=await db.prepare('SELECT target,amount,payout,status FROM sharika_recovered_original_bets WHERE user_uid=? AND game_slug=? AND round_no=? ORDER BY id')
    .bind(uid,game,n).all();
  const all=await db.prepare('SELECT target,amount FROM sharika_recovered_original_bets WHERE game_slug=? AND round_no=?')
    .bind(game,n).all();
  const mine=totals(bets.results),total=totals(all.results),me=await wallet(db,uid);
  const remaining=Math.max(0,((phase==='betting'?t.bet_closes_ms:phase==='drawing'?t.result_ms:t.closes_ms)-now)/1000);
  const currentResult=phase==='betting'?null:await recoveredOriginalOutcome(round);
  const recentRows=await db.prepare('SELECT * FROM sharika_recovered_original_rounds WHERE game_slug=? AND result_ms<=? ORDER BY round_no DESC LIMIT 12')
    .bind(game,now).all();
  const recent=[];
  for(const row of recentRows.results||[])recent.push((await recoveredOriginalOutcome(row)).result);
  const previous=recentRows.results?.[0]||null;
  const myBet=Object.values(mine).reduce((a,b)=>a+b,0);
  const myWin=(bets.results||[]).reduce((sum,row)=>sum+(Number(row.payout)||0),0);
  const playerCount=Number((await db.prepare('SELECT COUNT(DISTINCT user_uid) AS n FROM sharika_recovered_original_bets WHERE game_slug=? AND round_no=?').bind(game,n).first())?.n)||0;
  const winToday=Number((await db.prepare("SELECT COALESCE(SUM(payout),0) AS n FROM sharika_recovered_original_bets WHERE user_uid=? AND game_slug=? AND status='settled' AND settled_at>=datetime('now','start of day')").bind(uid,game).first())?.n)||0;
  const publicId=String(me?.public_no||'').padStart(8,'0');
  return {game,name:g.name,virtual_coins_only:true,mode:'server',user:{id:publicId,name:me?.name||'Player',
    public_id:publicId,avatar:me?.pic||''},
    balance:Number(me?.coins)||0,coins:Number(me?.coins)||0,roundId:n,phase,remaining,myBet,myWin,winToday,
    date:new Date(t.starts_ms).toISOString().slice(0,10).replace(/-/g,'/'),
    config:{...(g.maxTargets?{maxTargets:g.maxTargets}:{}),timing:{betting:g.bettingMs/1000,draw:g.drawMs/1000,result:g.resultMs/1000,gap:g.gapMs/1000},chips:g.chips.map(value=>({value}))},
    round:{round_no:n,starts_ms:t.starts_ms,bet_closes_ms:t.bet_closes_ms,result_ms:t.result_ms,
      closes_ms:t.closes_ms,commit_sha256:round.commit_sha256,phase},
    mine,totals:total,recent,players:playerCount,
    current_result:currentResult?.result??null,
    previous_result:previous? (await recoveredOriginalOutcome(previous)).result:null,
    current_seed:phase==='result'?round.seed_hex:null,
    top3:phase==='result'?await roundWinners(db,round.id):[]};
}
async function history(db,uid,game) {
  const rows=await db.prepare('SELECT b.round_id,b.round_no,b.target,b.amount,b.payout,b.created_at,r.seed_hex,r.commit_sha256 FROM sharika_recovered_original_bets b JOIN sharika_recovered_original_rounds r ON r.id=b.round_id WHERE b.user_uid=? AND b.game_slug=? ORDER BY b.round_no DESC,b.id DESC LIMIT 120')
    .bind(uid,game).all();
  const groups=new Map();
  for(const row of rows.results||[]){
    let item=groups.get(row.round_id);
    if(!item){item={roundId:row.round_no,result:(await recoveredOriginalOutcome({game_slug:game,seed_hex:row.seed_hex,commit_sha256:row.commit_sha256})).result,myBet:0,myWin:0,bets:{},time:Date.parse(row.created_at+'Z')||0};groups.set(row.round_id,item);}
    item.myBet+=Number(row.amount)||0;item.myWin+=Number(row.payout)||0;item.bets[row.target]=(item.bets[row.target]||0)+Number(row.amount||0);
  }
  return [...groups.values()].slice(0,30);
}
async function rankings(db,uid,game,period) {
  const range=period==='monthly'?"settled_at>=datetime('now','start of month')":period==='lastweek'?"settled_at>=datetime('now','-13 days','weekday 1') AND settled_at<datetime('now','-6 days','weekday 1')":period==='weekly'?"settled_at>=datetime('now','-6 days','weekday 1')":"settled_at>=datetime('now','start of day')";
  const rows=await db.prepare("SELECT u.auth_uid,u.name,u.pic,SUM(b.payout) AS amount FROM sharika_recovered_original_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.game_slug=? AND b.status='settled' AND "+range+" GROUP BY b.user_uid HAVING amount>0 ORDER BY amount DESC,u.public_no LIMIT 20")
    .bind(game).all();
  const list=(rows.results||[]).map((r,i)=>({name:r.name||'Sharika Player',avatar:r.pic||'',amount:Number(r.amount)||0,rank:i+1}));
  const mine=await db.prepare("SELECT COALESCE(SUM(payout),0) AS amount FROM sharika_recovered_original_bets WHERE user_uid=? AND game_slug=? AND status='settled' AND "+range)
    .bind(uid,game).first();
  const myAmount=Number(mine?.amount)||0;
  const meIndex=list.findIndex((r,i)=>(rows.results||[])[i]?.auth_uid===uid);
  const me=meIndex>=0?{rank:meIndex+1,amount:myAmount}:{rank:myAmount>0?list.length+1:0,amount:myAmount};
  return {list,me,period};
}
async function stats(db,game) {
  const rows=await db.prepare('SELECT * FROM sharika_recovered_original_rounds WHERE game_slug=? AND result_ms<=? ORDER BY round_no DESC LIMIT 100')
    .bind(game,Date.now()).all();
  const list=[];
  for(const row of rows.results||[])list.push((await recoveredOriginalOutcome(row)).result);
  return {list};
}
async function players(db,game,now=Date.now()) {
  const n=roundNo(game,now);
  const rows=await db.prepare('SELECT u.name,u.pic,SUM(b.amount) AS amount FROM sharika_recovered_original_bets b JOIN sharika_users u ON u.auth_uid=b.user_uid WHERE b.game_slug=? AND b.round_no=? GROUP BY b.user_uid ORDER BY amount DESC,u.public_no LIMIT 40')
    .bind(game,n).all();
  const list=(rows.results||[]).map(row=>({name:row.name||'Sharika Player',avatar:row.pic||'',amount:Number(row.amount)||0}));
  return {ok:true,count:list.length,list};
}
export async function handleRecoveredOriginalGameRequest({request,db,uid,game,action,reply,fail,cors}) {
  const g=GAMES[game];
  if(!g||!ACTIONS.has(action))return fail('original_game_not_found',404,cors);
  if(action==='state'&&request.method==='GET')return reply(await currentState(db,uid,game),200,cors);
  if(action==='history'&&request.method==='GET')return reply({list:await history(db,uid,game)},200,cors);
  if(action==='stats'&&request.method==='GET')return reply(await stats(db,game),200,cors);
  if(action==='players'&&request.method==='GET')return reply(await players(db,game),200,cors);
  if(action==='rankings'&&request.method==='GET'){
    const period=new URL(request.url).searchParams.get('period')||'daily';
    if(!['daily','weekly','monthly','lastweek'].includes(period))return fail('invalid_period',400,cors);
    await settleRecoveredOriginalDueBets(db);
    return reply(await rankings(db,uid,game,period),200,cors);
  }
  if(action==='winners'&&request.method==='GET'){
    const state=await currentState(db,uid,game);
    return reply({winners:state.top3||[]},200,cors);
  }
  if(action==='bet'&&request.method==='POST'){
    const me=await wallet(db,uid);
    if(!me||me.status!=='active')return fail('profile_required',403,cors);
    if(me.minor)return fail('game_adult_only',403,cors);
    let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
    const round=Number(body?.roundId??body?.round_no),target=String(body?.target||'');
    const amount=Number(body?.amount),requestId=normalizeRecoveredOriginalRequestId(body?.request_id||body?.requestId);
    if(!Number.isSafeInteger(round)||round<0||!g.targets.includes(target)||
      !Number.isSafeInteger(amount)||!g.chips.includes(amount)||amount>MAX_STAKE||
      !REQUEST_ID.test(requestId))return fail('invalid_bet',400,cors);
    const prior=await db.prepare('SELECT * FROM sharika_recovered_original_bets WHERE user_uid=? AND request_id=?')
      .bind(uid,requestId).first();
    if(prior){
      if(prior.game_slug!==game||Number(prior.round_no)!==round||prior.target!==target||Number(prior.amount)!==amount)
        return fail('idempotency_conflict',409,cors);
      const state=await currentState(db,uid,game);
      return reply({ok:true,duplicate:true,balance:state.balance,mine:state.mine,totals:state.totals,roundId:round},200,cors);
    }
    const now=Date.now(),n=roundNo(game,now),t=clock(game,n);
    if(round!==n||now>=t.bet_closes_ms)return fail('closed',409,cors);
    if(me.coins<amount)return fail('balance',409,cors);
    const current=await db.prepare('SELECT target,amount FROM sharika_recovered_original_bets WHERE user_uid=? AND game_slug=? AND round_no=?')
      .bind(uid,game,n).all();
    const mine=totals(current.results);
    const existingTargets=Object.keys(mine).filter(k=>mine[k]>0);
    if(g.maxTargets&&!mine[target]&&!existingTargets.includes(target)&&existingTargets.length>=g.maxTargets)
      return fail('targets',409,cors);
    if(g.maxPerTarget&&(Number(mine[target])||0)+amount>g.maxPerTarget)
      return fail('item_limit',409,cors);
    if(g.maxTotal&&Object.values(mine).reduce((a,b)=>a+b,0)+amount>g.maxTotal)
      return fail('limit',409,cors);
    const roundRow=await ensureRound(db,game,n);
    try{
      await db.prepare('INSERT INTO sharika_recovered_original_bets(game_slug,round_no,round_id,user_uid,target,amount,request_id) VALUES(?,?,?,?,?,?,?)')
        .bind(game,n,roundRow.id,uid,target,amount,requestId).run();
    }catch(error){
      const reason=String(error?.message||error);
      const collision=await db.prepare('SELECT * FROM sharika_recovered_original_bets WHERE user_uid=? AND request_id=?')
        .bind(uid,requestId).first();
      if(collision){
        if(collision.game_slug!==game||Number(collision.round_no)!==n||collision.target!==target||Number(collision.amount)!==amount)
          return fail('idempotency_conflict',409,cors);
        const state=await currentState(db,uid,game);
        return reply({ok:true,duplicate:true,balance:state.balance,mine:state.mine,totals:state.totals,roundId:n},200,cors);
      }
      if(/insufficient|CHECK constraint/i.test(reason))return fail('balance',409,cors);
      if(/closed/i.test(reason))return fail('closed',409,cors);
      if(/item_limit/i.test(reason))return fail('item_limit',409,cors);
      if(/round_limit/i.test(reason))return fail('limit',409,cors);
      if(/targets/i.test(reason))return fail('targets',409,cors);
      throw error;
    }
    const state=await currentState(db,uid,game);
    return reply({ok:true,duplicate:false,balance:state.balance,mine:state.mine,totals:state.totals,roundId:n},201,cors);
  }
  return fail('method_not_allowed',405,cors);
}
