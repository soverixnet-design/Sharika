import {readBoundedJson} from './request-body.mjs';
import {
 createOceanHunterWave,createOceanHunterBoss,oceanHunterCatch,
 oceanHunterFishPosition,oceanHunterShotPosition,OCEAN_HUNTER_FISH,OCEAN_HUNTER_TABLES
} from './recovered-ocean-hunter-engine.mjs';

const BULLET_LIFE_MS=12000,SPAWN_MS=900;
const ID=/^[A-Za-z0-9:_-]{10,80}$/;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const randHex=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const failText=e=>String(e?.message||e||'unknown_error');
const tableFor=id=>OCEAN_HUNTER_TABLES.find(t=>t.id===id)||null;
const userPublicId=n=>String(n||'').padStart(8,'0');

async function ensureSession(db,uid,now=Date.now()){
 await db.prepare("INSERT OR IGNORE INTO sharika_ocean_hunter_sessions(user_uid,table_id,seed_hex,next_spawn_ms,next_boss_ms) VALUES(?,'normal',?,?,?)")
  .bind(uid,randHex(),now-1,now+38000).run();
 const session=await db.prepare('SELECT * FROM sharika_ocean_hunter_sessions WHERE user_uid=?').bind(uid).first();
 if(!session)throw new Error('ocean_session_unavailable');
 return session;
}
async function expireDue(db,uid,now){
 await db.prepare("UPDATE sharika_ocean_hunter_shots SET status='expired',settled_at=datetime('now') WHERE user_uid=? AND status='accepted' AND fired_ms+?<=?")
  .bind(uid,BULLET_LIFE_MS,now).run();
 await db.prepare("UPDATE sharika_ocean_hunter_fish SET status='expired' WHERE user_uid=? AND status='active' AND t0_ms+dur_ms+500<=?")
  .bind(uid,now).run();
}
async function insertFish(db,uid,session,fish){
 const statements=[];let seq=Number(session.event_seq)||0;
 for(const item of fish){
  seq++;
  statements.push(db.prepare('INSERT OR IGNORE INTO sharika_ocean_hunter_fish(user_uid,uid,fish_id,mult,path_json,t0_ms,dur_ms,created_seq) VALUES(?,?,?,?,?,?,?,?)')
   .bind(uid,item.uid,item.id,OCEAN_HUNTER_FISH.find(f=>f.id===item.id)?.mult||2,JSON.stringify(item.path),item.t0,item.dur,seq));
 }
 if(statements.length)await db.batch(statements);
 return seq;
}
async function spawnDue(db,uid,session,now){
 let s=session,boss=null;
 if(now>=Number(s.next_spawn_ms)){
  const wave=createOceanHunterWave({seed:s.seed_hex+'|wave|'+s.spawn_count,now,first:Number(s.spawn_count)===0,nextUid:Number(s.next_uid)});
  const seq=await insertFish(db,uid,s,wave.fish);
  await db.prepare('UPDATE sharika_ocean_hunter_sessions SET next_uid=?,spawn_count=spawn_count+1,event_seq=?,next_spawn_ms=?,updated_at=datetime(\'now\') WHERE user_uid=?')
   .bind(wave.nextUid,seq,now+SPAWN_MS,uid).run();
  s=await ensureSession(db,uid,now);
 }
 if(now>=Number(s.next_boss_ms)){
  const generated=createOceanHunterBoss({seed:s.seed_hex+'|boss|'+s.spawn_count,now,nextUid:Number(s.next_uid)});
  const seq=await insertFish(db,uid,s,[generated.fish]);
  await db.prepare('UPDATE sharika_ocean_hunter_sessions SET next_uid=?,event_seq=?,next_boss_ms=?,updated_at=datetime(\'now\') WHERE user_uid=?')
   .bind(generated.nextUid,seq,generated.nextBossAt,uid).run();
  boss=generated.boss;
  s=await ensureSession(db,uid,now);
 }
 return {session:s,boss};
}
async function state(db,uid,request){
 const now=Date.now();await expireDue(db,uid,now);
 let session=await ensureSession(db,uid,now);
 const generated=await spawnDue(db,uid,session,now);session=generated.session;
 const url=new URL(request.url),cursor=Math.max(0,Number(url.searchParams.get('cursor'))||0);
 const events=await db.prepare("SELECT uid,fish_id,path_json,t0_ms,dur_ms,created_seq FROM sharika_ocean_hunter_fish WHERE user_uid=? AND created_seq>? AND status='active' ORDER BY created_seq LIMIT 100")
  .bind(uid,cursor).all();
 const me=await db.prepare('SELECT coins,status,minor,name,public_no,pic,country FROM sharika_users WHERE auth_uid=?').bind(uid).first();
 const active=await db.prepare("SELECT COUNT(*) AS n FROM sharika_ocean_hunter_shots WHERE user_uid=? AND status='accepted'").bind(uid).first();
 const table=tableFor(session.table_id)||OCEAN_HUNTER_TABLES[1];
 return {game:'oceanhunter',name:'Ocean Hunter',mode:'server',virtual_coins_only:true,
  user:{id:userPublicId(me?.public_no),name:me?.name||'Player',avatar:me?.pic||'',country:me?.country||''},
  balance:Number(me?.coins)||0,table:session.table_id,tables:OCEAN_HUNTER_TABLES,
  serverTime:now,spawn:(events.results||[]).map(f=>({uid:Number(f.uid),id:f.fish_id,path:JSON.parse(f.path_json),t0:Number(f.t0_ms),dur:Number(f.dur_ms)})),
  boss:generated.boss,cursor:Number(session.event_seq)||0,activeShots:Number(active?.n)||0,
  rules:{fireRate:{normal:3.2,fast:6},maxBullets:20,bulletSpeed:880,bulletLife:12},
  tableRange:{min:table.min,max:table.max,step:table.step}};
}
export async function handleRecoveredOceanHunterRequest({request,db,uid,action,reply,fail,cors}){
 const allowed=new Set(['state','shot','hit','expire','table','records']);
 if(!allowed.has(action))return fail('ocean_route_not_found',404,cors);
 if(action==='state'&&request.method==='GET')return reply(await state(db,uid,request),200,cors);
 if(action==='records'&&request.method==='GET'){
  const rows=await db.prepare('SELECT fish_id,mult,bet,win,created_at FROM sharika_ocean_hunter_records WHERE user_uid=? ORDER BY id DESC LIMIT 40').bind(uid).all();
  return reply({ok:true,list:(rows.results||[]).map(r=>({id:r.fish_id,mult:Number(r.mult),bet:Number(r.bet),win:Number(r.win),time:Date.parse(String(r.created_at||'')+'Z')||0}))},200,cors);
 }
 if(request.method!=='POST')return fail('method_not_allowed',405,cors);
 let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
 if(action==='table'){
  const table=tableFor(String(body?.table||''));if(!table)return fail('table',400,cors);
  await ensureSession(db,uid);
  await db.prepare("UPDATE sharika_ocean_hunter_sessions SET table_id=?,updated_at=datetime('now') WHERE user_uid=?").bind(table.id,uid).run();
  return reply({ok:true,table:table.id,tableInfo:table},200,cors);
 }
 if(action==='shot'){
  const me=await db.prepare('SELECT status,minor FROM sharika_users WHERE auth_uid=?').bind(uid).first();
  if(!me||me.status!=='active')return fail('profile_required',403,cors);
  if(me.minor)return fail('game_adult_only',403,cors);
  const shotId=String(body?.shotId||''),requestId=String(body?.requestId||'');
  const amount=Number(body?.bet),angle=Number(body?.angle),table=String(body?.table||''),lock=body?.lock==null?null:Number(body.lock);
  if(!ID.test(shotId)||!ID.test(requestId)||!Number.isSafeInteger(amount)||!Number.isFinite(angle)||angle< -1.4||angle>1.4||!tableFor(table)||!(lock===null||Number.isSafeInteger(lock)))
   return fail('invalid_shot',400,cors);
  const existing=await db.prepare('SELECT * FROM sharika_ocean_hunter_shots WHERE shot_id=? AND user_uid=?').bind(shotId,uid).first();
  if(existing){
   if(existing.request_id!==requestId||Number(existing.amount)!==amount)return fail('idempotency_conflict',409,cors);
   return reply({ok:true,duplicate:true,balance:(await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first())?.coins,shotId},200,cors);
  }
  const now=Date.now(),session=await ensureSession(db,uid,now);
  if(session.table_id!==table)return fail('table_changed',409,cors);
  try{
   await db.prepare('INSERT INTO sharika_ocean_hunter_shots(shot_id,user_uid,amount,table_id,angle,lock_uid,fired_ms,request_id) VALUES(?,?,?,?,?,?,?,?)')
    .bind(shotId,uid,amount,table,angle,lock,now,requestId).run();
  }catch(e){
   const m=failText(e);if(m.includes('insufficient'))return fail('balance',409,cors);
   if(m.includes('invalid_bet'))return fail('bet',400,cors);
   if(m.includes('bullet_limit'))return fail('too_many',429,cors);
   if(m.includes('table_mismatch'))return fail('table',409,cors);
   if(m.includes('ineligible'))return fail('game_adult_only',403,cors);
   throw e;
  }
  const balance=Number((await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first())?.coins)||0;
  return reply({ok:true,shotId,balance},201,cors);
 }
 if(action==='hit'){
  const shotId=String(body?.shotId||''),fishUid=Number(body?.uid);
  if(!ID.test(shotId)||!Number.isSafeInteger(fishUid))return fail('invalid_hit',400,cors);
  const now=Date.now(),shot=await db.prepare("SELECT * FROM sharika_ocean_hunter_shots WHERE shot_id=? AND user_uid=? AND status='accepted'").bind(shotId,uid).first();
  if(!shot)return fail('shot',409,cors);
  if(now>Number(shot.fired_ms)+BULLET_LIFE_MS)return fail('shot_expired',409,cors);
  const fishRow=await db.prepare("SELECT * FROM sharika_ocean_hunter_fish WHERE user_uid=? AND uid=? AND status='active'").bind(uid,fishUid).first();
  if(!fishRow)return fail('fish',409,cors);
  const fish={uid:Number(fishRow.uid),id:fishRow.fish_id,mult:Number(fishRow.mult),path:JSON.parse(fishRow.path_json),t0:Number(fishRow.t0_ms),dur:Number(fishRow.dur_ms)};
  if(now<fish.t0||now>fish.t0+fish.dur+500)return fail('fish_gone',409,cors);
  if(Number(shot.lock_uid)===fishUid){
   const atFire=oceanHunterFishPosition(fish,Number(shot.fired_ms));
   const start=oceanHunterShotPosition({angle:Number(shot.angle),firedAt:Number(shot.fired_ms)},Number(shot.fired_ms));
   if(!atFire||atFire.x< -20||atFire.x>740||atFire.y< -20||atFire.y>840||
      now-Number(shot.fired_ms)<Math.max(80,Math.hypot(atFire.x-start.x,atFire.y-start.y)/880*1000-300))
    return fail('shot_miss',409,cors);
  }else{
   const fp=oceanHunterFishPosition(fish,now),bp=oceanHunterShotPosition({angle:Number(shot.angle),firedAt:Number(shot.fired_ms)},now);
   if(!fp||Math.hypot(fp.x-bp.x,fp.y-bp.y)>190)return fail('shot_miss',409,cors);
  }
  const outcome=oceanHunterCatch((await ensureSession(db,uid)).seed_hex,fish,{id:shotId,amount:Number(shot.amount),firedAt:Number(shot.fired_ms)});
  const statements=[];
  if(outcome.caught){
   statements.push(db.prepare("UPDATE sharika_ocean_hunter_fish SET status='caught',caught_by_shot_id=? WHERE user_uid=? AND uid=? AND status='active'").bind(shotId,uid,fishUid));
   statements.push(db.prepare("UPDATE sharika_ocean_hunter_shots SET status='caught',fish_uid=?,payout=?,settled_at=datetime('now') WHERE shot_id=? AND user_uid=? AND status='accepted'")
    .bind(fishUid,outcome.win,shotId,uid));
  }else{
   statements.push(db.prepare("UPDATE sharika_ocean_hunter_shots SET status='missed',fish_uid=?,settled_at=datetime('now') WHERE shot_id=? AND user_uid=? AND status='accepted'")
    .bind(fishUid,shotId,uid));
  }
  await db.batch(statements);
  const balance=Number((await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first())?.coins)||0;
  return reply({ok:true,uid:fishUid,caught:outcome.caught,win:outcome.win,mult:outcome.mult,balance},200,cors);
 }
 if(action==='expire'){
  const shotId=String(body?.shotId||'');if(!ID.test(shotId))return fail('invalid_shot',400,cors);
  const now=Date.now(),shot=await db.prepare('SELECT * FROM sharika_ocean_hunter_shots WHERE shot_id=? AND user_uid=?').bind(shotId,uid).first();
  if(!shot)return fail('shot',404,cors);
  if(shot.status==='expired')return reply({ok:true,duplicate:true,balance:(await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first())?.coins},200,cors);
  if(shot.status!=='accepted')return fail('resolved',409,cors);
  if(now<Number(shot.fired_ms)+BULLET_LIFE_MS)return fail('too_early',409,cors);
  await db.prepare("UPDATE sharika_ocean_hunter_shots SET status='expired',settled_at=datetime('now') WHERE shot_id=? AND user_uid=? AND status='accepted'").bind(shotId,uid).run();
  const balance=Number((await db.prepare('SELECT coins FROM sharika_users WHERE auth_uid=?').bind(uid).first())?.coins)||0;
  return reply({ok:true,balance},200,cors);
 }
 return fail('method_not_allowed',405,cors);
}
