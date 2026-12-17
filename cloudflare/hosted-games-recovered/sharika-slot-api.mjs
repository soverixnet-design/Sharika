import {validateSlotSpin,evaluateSlotSpin} from './sharika-slot.mjs';
import {createHostedGameWalletIntent,executeHostedGameWalletIntent} from './sharika-wallet-saga.mjs';

const SLUGS=new Set(['star-777','star-777-pro']);
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const requestId=async(prefix,value)=>prefix+':'+await sha(value);
const intentId=async(slug,uid,rid)=>sha([slug,uid,rid].join(':'));
const parseDetail=value=>{try{return JSON.parse(value)}catch{throw new Error('slot_spin_record_invalid')}};
function slotSlug(path){if(path.startsWith('/v1/games/slot777pro/'))return 'star-777-pro';if(path.startsWith('/v1/games/slot777/'))return 'star-777';return null}
function validSession(s,slug){return s&&s.gameSlug===slug&&SLUGS.has(s.gameSlug)&&s.gameMode==='room'&&typeof s.authUid==='string'&&typeof s.roomId==='string'&&typeof s.tableId==='string'&&typeof s.gameSessionToken==='string'}
async function readSpin(db,slug,uid,roundId){return db.prepare('SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND round_id=?').bind(slug,uid,roundId).first()}
function spinView(row,balance,replayed=false){return {roundId:row.round_id,bet:Number(row.bet),balance:Number(balance),replayed}}
function settledView(row,balance){return {roundId:row.round_id,bet:Number(row.bet),win:Number(row.win),odds:Number(row.odds),multiple:Number(row.odds),settled:true,detail:parseDetail(row.detail_json),at:Date.parse(row.created_at+' UTC')||Date.now(),balance:Number(balance)}}

async function spin({request,env,session,slug}){
 let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>k!=='amount'))return json({code:'invalid_spin_request'},400);
 const amount=Number(body.amount),key=request.headers.get('Idempotency-Key')||'';
 let validated;try{validated=validateSlotSpin(slug,amount,key)}catch(e){return json({code:e.message},422)}
 const keyHash=await sha(validated.idempotencyKey);
 let row=await env.DB.prepare('SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND idempotency_key_hash=?').bind(slug,session.authUid,keyHash).first();
 if(row&&Number(row.bet)!==amount)return json({code:'idempotency_key_conflict'},409);
 if(!row){
  const random=crypto.getRandomValues(new Uint32Array(slug==='star-777'?12:9));
  const result=evaluateSlotSpin(slug,amount,Array.from(random));
  const roundId=crypto.randomUUID(),rid=await requestId('slot-debit',slug+':'+session.authUid+':'+keyHash);
  const iid=await intentId(slug,session.authUid,rid);
  await env.DB.prepare(`INSERT OR IGNORE INTO hosted_game_slot_spins
   (round_id,game_slug,auth_uid,room_id,table_id,idempotency_key_hash,debit_intent_id,bet,win,odds,detail_json,status)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,'debit_pending')`)
   .bind(roundId,slug,session.authUid,session.roomId,session.tableId,keyHash,iid,amount,result.win,result.odds,JSON.stringify(result.detail)).run();
  row=await env.DB.prepare('SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND idempotency_key_hash=?').bind(slug,session.authUid,keyHash).first();
  if(!row)return json({code:'spin_record_unavailable'},503);
  if(Number(row.bet)!==amount||row.room_id!==session.roomId||row.table_id!==session.tableId)return json({code:'idempotency_key_conflict'},409);
 }
 const debitRequest=await requestId('slot-debit',slug+':'+session.authUid+':'+keyHash);
 const debitPayload={kind:'slot-spin',round_id:row.round_id,bet:Number(row.bet),win:Number(row.win),odds:Number(row.odds),detail:parseDetail(row.detail_json)};
 try{
  const intent=await createHostedGameWalletIntent({db:env.DB,session,action:'debit',amount:Number(row.bet),requestId:debitRequest,roundId:row.round_id,payload:debitPayload});
  const receipt=await executeHostedGameWalletIntent({db:env.DB,env,session,intentId:intent.id});
  if(receipt.status!=='complete')throw new Error('slot_debit_not_complete');
  await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='spin_pending',debit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status IN ('debit_pending','spin_pending')")
   .bind(receipt.coins,row.round_id).run();
  const saved=await readSpin(env.DB,slug,session.authUid,row.round_id);
  return json(spinView(saved,receipt.coins,row.status!=='debit_pending'||intent.replayed));
 }catch(e){return json({code:String(e?.message||'slot_debit_unavailable').slice(0,100)},/insufficient|balance_low/i.test(String(e?.message))?422:503)}
}

async function stop({request,env,session,slug}){
 let body;try{body=await request.json()}catch{return json({code:'malformed_request'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>k!=='round_id')||typeof body.round_id!=='string'||!/^[A-Za-z0-9-]{8,100}$/.test(body.round_id))return json({code:'invalid_stop_request'},400);
 let row=await readSpin(env.DB,slug,session.authUid,body.round_id);
 if(!row||row.room_id!==session.roomId||row.table_id!==session.tableId)return json({code:'not_found'},404);
 if(row.status==='settled')return json(settledView(row,row.credit_receipt_coins??row.debit_receipt_coins));
 if(row.status==='debit_pending'||row.debit_receipt_coins===null)return json({code:'spin_debit_pending'},409);
 if(Number(row.win)===0){
  await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='settled',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status='spin_pending'").bind(row.round_id).run();
  row=await readSpin(env.DB,slug,session.authUid,row.round_id);
  return json(settledView(row,row.debit_receipt_coins));
 }
 const creditRequest=await requestId('slot-credit',slug+':'+session.authUid+':'+row.round_id);
 const creditPayload={kind:'slot-spin-payout',round_id:row.round_id,bet:Number(row.bet),win:Number(row.win),odds:Number(row.odds),detail:parseDetail(row.detail_json)};
 try{
  const intent=await createHostedGameWalletIntent({db:env.DB,session,action:'credit',amount:Number(row.win),requestId:creditRequest,roundId:row.round_id,payload:creditPayload});
  await env.DB.prepare("UPDATE hosted_game_slot_spins SET credit_intent_id=?,status='credit_pending',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status IN ('spin_pending','credit_pending') AND (credit_intent_id IS NULL OR credit_intent_id=?)")
   .bind(intent.id,row.round_id,intent.id).run();
  row=await readSpin(env.DB,slug,session.authUid,row.round_id);
  if(row.credit_intent_id!==intent.id)return json({code:'slot_credit_intent_conflict'},409);
  const receipt=await executeHostedGameWalletIntent({db:env.DB,env,session,intentId:intent.id});
  if(receipt.status!=='complete')throw new Error('slot_credit_not_complete');
  await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='settled',credit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status='credit_pending'")
   .bind(receipt.coins,row.round_id).run();
  row=await readSpin(env.DB,slug,session.authUid,row.round_id);
  return json(settledView(row,receipt.coins));
 }catch(e){return json({code:String(e?.message||'slot_credit_unavailable').slice(0,100)},503)}
}

async function history(env,session,slug){
 const rows=await env.DB.prepare('SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? ORDER BY created_at DESC LIMIT 50').bind(slug,session.authUid,session.roomId,session.tableId).all();
 return (rows.results||[]).map(row=>({roundId:row.round_id,bet:Number(row.bet),win:Number(row.win),odds:Number(row.odds),multiple:Number(row.odds),settled:row.status==='settled',detail:parseDetail(row.detail_json),at:Date.parse(row.created_at+' UTC')||Date.now()}));
}
async function state(env,session,slug){
 const records=await history(env,session,slug),rows=await env.DB.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND status<>'settled' ORDER BY created_at DESC LIMIT 1").bind(slug,session.authUid,session.roomId,session.tableId).first();
 const latest=await env.DB.prepare("SELECT CASE WHEN status='settled' AND credit_receipt_coins IS NOT NULL THEN credit_receipt_coins ELSE debit_receipt_coins END coins FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND debit_receipt_coins IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(slug,session.authUid,session.roomId,session.tableId).first();
 const balance=latest?.coins??session.coins;
 return {serverTime:Date.now(),balance:Number(balance),bets:[10,50,100,500],recent:records.filter(x=>x.settled).slice(0,12),pending:rows?{roundId:rows.round_id,bet:Number(rows.bet),win:Number(rows.win),odds:Number(rows.odds),multiple:Number(rows.odds),settled:false,detail:parseDetail(rows.detail_json),at:Date.parse(rows.created_at+' UTC')||Date.now()}:null,last:records.find(x=>x.settled)||null,rank:0,cooldown:0};
}

export async function handleSharikaSlot({request,env,session}){
 const path=new URL(request.url).pathname,slug=slotSlug(path);
 if(!slug||!validSession(session,slug))return json({error:'sharika_slot_session_invalid'},401);
 if(!env?.DB)return json({error:'slot_store_unavailable'},503);
 try{
  const action=path.split('/').at(-1);
  if(action==='state'&&request.method==='GET')return json(await state(env,session,slug));
  if(action==='history'&&request.method==='GET')return json({recent:await history(env,session,slug)});
  if(action==='records'&&request.method==='GET')return json({records:await history(env,session,slug)});
  if(action==='spin'&&request.method==='POST')return await spin({request,env,session,slug});
  if(action==='stop'&&request.method==='POST')return await stop({request,env,session,slug});
  return json({code:'slot_route_not_found'},404);
 }catch(e){return json({code:String(e?.message||'slot_internal_error').slice(0,100)},503)}
}
