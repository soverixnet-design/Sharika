import {replayKurdistanBridgeRun} from './kurdistan-bridge-settlement.mjs';

const MAX_TRACE_BYTES=700_000;
const MAX_RUNS_PER_MINUTE=5;
const BUILD='kb-1';

async function readJsonLimited(request,limit=MAX_TRACE_BYTES){
  const declared=Number(request.headers.get('content-length'));
  if(Number.isFinite(declared)&&declared>limit)throw new Error('body_too_large');
  if(!request.body)return {};
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let size=0,text='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){await reader.cancel();throw new Error('body_too_large');}
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
  }finally{try{reader.releaseLock();}catch{}}
  try{return JSON.parse(text||'{}');}catch{throw new Error('invalid_json');}
}
function seedFromHex(hex){
  const seed=(Number.parseInt(hex.slice(0,8),16)&0x7fffffff)>>>0;
  return seed||1;
}
async function digestHex(value){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
function publicId(value){return String(value??'').padStart(8,'0').slice(-8);}
async function readRun(db,uid,runId){
  return db.prepare('SELECT * FROM sharika_kurdistan_bridge_runs WHERE run_id=? AND user_uid=?')
    .bind(runId,uid).first();
}
async function leaderboard(db,period,uid){
  const since=period==='week'?"datetime('now','-7 days')":
    period==='month'?"datetime('now','-30 days')":"datetime('now','start of day')";
  const rows=await db.prepare(
    'WITH ranked AS ('+
    'SELECT r.user_uid,r.server_score AS score,r.server_distance AS distance,'+
    'ROW_NUMBER() OVER(PARTITION BY r.user_uid ORDER BY r.server_score DESC,'+
    'r.server_distance DESC,r.finished_at ASC) AS rn '+
    'FROM sharika_kurdistan_bridge_runs r '+
    "WHERE r.status='verified' AND r.finished_at>="+since+
    ') SELECT u.auth_uid AS user_uid,u.name,u.pic,u.public_no,r.score,r.distance '+
    'FROM ranked r JOIN sharika_users u ON u.auth_uid=r.user_uid '+
    'WHERE r.rn=1 ORDER BY r.score DESC,r.distance DESC,u.public_no ASC LIMIT 10'
  ).all();
  const entries=(rows.results||[]).map((r,index)=>({
    rank:index+1,name:r.name||'Sharika Player',avatar:r.pic||'',
    public_id:publicId(r.public_no),score:Number(r.score)||0,
    distance:Number(r.distance)||0,me:r.user_uid===uid
  }));
  const own=await db.prepare(
    'SELECT server_score AS score,server_distance AS distance FROM sharika_kurdistan_bridge_runs '+
    "WHERE user_uid=? AND status='verified' AND finished_at>="+since+
    ' ORDER BY server_score DESC,server_distance DESC LIMIT 1'
  ).bind(uid).first();
  let rank=null;
  if(own?.score!==null&&own?.score!==undefined){
    const ahead=await db.prepare(
      'WITH ranked AS ('+
      'SELECT user_uid,server_score AS score,server_distance AS distance,'+
      'ROW_NUMBER() OVER(PARTITION BY user_uid ORDER BY server_score DESC,'+
      'server_distance DESC,finished_at ASC) AS rn FROM sharika_kurdistan_bridge_runs '+
      "WHERE status='verified' AND finished_at>="+since+
      ') SELECT COUNT(*) AS n FROM ranked WHERE rn=1 AND '+
      '(score>? OR (score=? AND distance>?))'
    ).bind(Number(own.score),Number(own.score),Number(own.distance)||0).first();
    rank=(Number(ahead?.n)||0)+1;
  }
  const now=new Date();
  const resetsAt=period==='day'?Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1):
    period==='week'?Date.now()+Math.max(1,7-((now.getUTCDay()+6)%7))*86400000:
    Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1);
  return {period,entries,me:rank?{rank,distance:Number(own.distance)||0}:null,resetsAt};
}

export async function handleKurdistanBridgeRequest({request,db,uid,action,reply,fail,cors}){
  if(action==='start'&&request.method==='POST'){
    let body;
    try{body=await readJsonLimited(request,8_192);}catch(e){
      return fail(e.message==='body_too_large'?'body_too_large':'invalid_json',400,cors);
    }
    if(body?.build!==BUILD)return fail('update_required',426,cors);
    const user=await db.prepare(
      "SELECT status,minor FROM sharika_users WHERE auth_uid=?"
    ).bind(uid).first();
    if(!user||user.status!=='active')return fail('profile_unavailable',403,cors);
    if(user.minor)return fail('game_adult_only',403,cors);
    const recent=await db.prepare(
      "SELECT COUNT(*) AS n FROM sharika_kurdistan_bridge_runs "+
      "WHERE user_uid=? AND started_at>=datetime('now','-1 minute')"
    ).bind(uid).first();
    if(Number(recent?.n)>=MAX_RUNS_PER_MINUTE)return fail('too_many_runs',429,cors);
    const runId=crypto.randomUUID();
    const random=crypto.getRandomValues(new Uint8Array(32));
    const seedHex=Array.from(random,x=>x.toString(16).padStart(2,'0')).join('');
    await db.prepare(
      "INSERT INTO sharika_kurdistan_bridge_runs(run_id,user_uid,build,seed_hex,expires_at) "+
      "VALUES(?,?,?,?,datetime('now','+4 minutes'))"
    ).bind(runId,uid,BUILD,seedHex).run();
    return reply({ok:true,runId,seed:seedFromHex(seedHex),entry:0,build:BUILD},201,cors);
  }
  if(action==='end'&&request.method==='POST'){
    let body;
    try{body=await readJsonLimited(request);}catch(e){
      return fail(e.message==='body_too_large'?'trace_too_large':'invalid_json',400,cors);
    }
    const runId=String(body?.runId||'');
    if(!/^[0-9a-f-]{36}$/i.test(runId)||!Array.isArray(body?.trace))
      return fail('invalid_run',400,cors);
    const run=await readRun(db,uid,runId);
    if(!run)return fail('run_not_found',404,cors);
    if(run.status==='verified'){
      const board=await leaderboard(db,'day',uid);
      return reply({ok:true,accepted:true,duplicate:true,distance:Number(run.server_distance),
        coins:Number(run.server_gems),score:Number(run.server_score),reward:0,
        rank:board.me?.rank?{day:board.me.rank}:null},200,cors);
    }
    if(run.status!=='started')return fail('run_already_closed',409,cors);
    if(Date.parse(run.expires_at.replace(' ','T')+'Z')<Date.now())
      return fail('run_expired',410,cors);
    let result;
    try{
      result=replayKurdistanBridgeRun({seed:seedFromHex(run.seed_hex),inputs:body.trace});
      if(!result.ended)throw new Error('run_not_finished');
    }catch(e){
      await db.prepare(
        "UPDATE sharika_kurdistan_bridge_runs SET status='rejected',finished_at=datetime('now') "+
        "WHERE run_id=? AND user_uid=? AND status='started'"
      ).bind(runId,uid).run();
      const code=String(e?.message||'invalid_run');
      return fail(code==='run_not_finished'?'run_not_finished':'invalid_run_trace',422,cors);
    }
    const traceJson=JSON.stringify(body.trace);
    const traceHash=await digestHex(traceJson);
    const saved=await db.prepare(
      "UPDATE sharika_kurdistan_bridge_runs SET status='verified',input_trace_json=?,input_sha256=?,"+
      "server_distance=?,server_gems=?,server_score=?,reward_coins=0,finished_at=datetime('now') "+
      "WHERE run_id=? AND user_uid=? AND status='started' AND expires_at>datetime('now')"
    ).bind(traceJson,traceHash,result.distance,result.gems,result.score,runId,uid).run();
    if(Number(saved.meta?.changes??saved.changes??0)!==1){
      const latest=await readRun(db,uid,runId);
      if(latest?.status==='verified')return reply({ok:true,accepted:true,duplicate:true,
        distance:Number(latest.server_distance),coins:Number(latest.server_gems),
        score:Number(latest.server_score),reward:0},200,cors);
      return fail('run_expired_or_closed',409,cors);
    }
    const board=await leaderboard(db,'day',uid);
    return reply({ok:true,accepted:true,distance:result.distance,coins:result.gems,
      score:result.score,reward:0,rank:board.me?.rank?{day:board.me.rank}:null},200,cors);
  }
  if(action==='leaderboard'&&request.method==='GET'){
    const period=new URL(request.url).searchParams.get('period')||'day';
    if(!['day','week','month'].includes(period))return fail('invalid_period',400,cors);
    return reply(await leaderboard(db,period,uid),200,cors);
  }
  return fail('method_not_allowed',405,cors);
}
