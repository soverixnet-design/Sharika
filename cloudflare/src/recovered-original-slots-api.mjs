import {readBoundedJson} from './request-body.mjs';
import {createRecoveredOriginalSlotRound,recoveredOriginalSlotGames} from './recovered-original-slots.mjs';

const REQUEST_ID=/^[A-Za-z0-9:_-]{12,80}$/;
async function account(db,uid){
 return db.prepare("SELECT coins,status,minor,name,public_no,pic FROM sharika_users WHERE auth_uid=?")
  .bind(uid).first();
}
function decode(row){
 try{return JSON.parse(row.result_json);}catch{return null;}
}
async function settle(db,row){
 if(row.status==='settled')return row;
 const payload=decode(row);
 if(!payload?.round||!Number.isSafeInteger(Number(payload.round.total))||
    Number(payload.round.total)<0||Number(payload.round.total)>100000000)
  throw new Error('slot_spin_receipt_corrupt');
 await db.prepare("UPDATE sharika_recovered_original_slot_spins SET status='settled',payout=?,settled_at=datetime('now') WHERE id=? AND status='accepted'")
  .bind(Number(payload.round.total),row.id).run();
 return db.prepare('SELECT * FROM sharika_recovered_original_slot_spins WHERE id=?')
  .bind(row.id).first();
}
function response(row,balance){
 const payload=decode(row);
 if(!payload?.round)throw new Error('slot_spin_receipt_corrupt');
 return {ok:true,round:payload.round,balance:Number(balance?.coins)||0,
  roundId:Number(row.id),requestId:row.request_id,seed_hex:payload.seed_hex,
  commit_sha256:payload.commit_sha256};
}
export async function handleRecoveredOriginalSlotRequest({request,db,uid,game,action,reply,fail,cors}){
 if(!recoveredOriginalSlotGames().includes(game))return fail('slot_game_not_found',404,cors);
 if(action==='state'&&request.method==='GET'){
  const me=await account(db,uid);
  if(!me||me.status!=='active')return fail('profile_required',403,cors);
  return reply({game,balance:Number(me.coins)||0,coins:Number(me.coins)||0,
   user:{id:String(me.public_no||'').padStart(8,'0'),public_id:String(me.public_no||'').padStart(8,'0'),
    name:me.name||'Player',avatar:me.pic||''}},200,cors);
 }
 if(action==='history'&&request.method==='GET'){
  const rows=await db.prepare('SELECT * FROM sharika_recovered_original_slot_spins WHERE user_uid=? AND game_slug=? ORDER BY id DESC LIMIT 30')
   .bind(uid,game).all();
  return reply({list:(rows.results||[]).map(row=>{const p=decode(row);return {
   roundId:Number(row.id),time:Date.parse(row.created_at+'Z')||0,bet:Number(row.bet),
   win:Number(row.payout),free:p?.round?.free?.length||0,status:row.status
  };})},200,cors);
 }
 if(action==='spin'&&request.method==='POST'){
  const me=await account(db,uid);
  if(!me||me.status!=='active')return fail('profile_required',403,cors);
  if(me.minor)return fail('game_adult_only',403,cors);
  let body;try{body=await readBoundedJson(request);}catch{return fail('invalid_json',400,cors);}
  const bet=Number(body?.bet),requestId=String(body?.requestId||body?.request_id||'');
  if(!Number.isSafeInteger(bet)||!REQUEST_ID.test(requestId))return fail('invalid_spin',400,cors);
  let row=await db.prepare('SELECT * FROM sharika_recovered_original_slot_spins WHERE user_uid=? AND request_id=?')
   .bind(uid,requestId).first();
  if(row){
   if(row.game_slug!==game||Number(row.bet)!==bet)return fail('idempotency_conflict',409,cors);
   if(row.status==='accepted')row=await settle(db,row);
   return reply(response(row,await account(db,uid)),200,cors);
  }
  let generated;
  try{generated=await createRecoveredOriginalSlotRound(game,bet);}
  catch(error){return fail(error.message==='invalid_bet'?'invalid_bet':'slot_engine_unavailable',error.message==='invalid_bet'?400:503,cors);}
  const receipt=JSON.stringify({round:generated.round,seed_hex:generated.seed_hex,commit_sha256:generated.commit_sha256});
  try{
   await db.prepare('INSERT INTO sharika_recovered_original_slot_spins(game_slug,user_uid,request_id,bet,seed_hex,commit_sha256,result_json) VALUES(?,?,?,?,?,?,?)')
    .bind(game,uid,requestId,bet,generated.seed_hex,generated.commit_sha256,receipt).run();
  }catch(error){
   const reason=String(error?.message||error);
   row=await db.prepare('SELECT * FROM sharika_recovered_original_slot_spins WHERE user_uid=? AND request_id=?')
    .bind(uid,requestId).first();
   if(row){
    if(row.game_slug!==game||Number(row.bet)!==bet)return fail('idempotency_conflict',409,cors);
    if(row.status==='accepted')row=await settle(db,row);
    return reply(response(row,await account(db,uid)),200,cors);
   }
   if(/insufficient|CHECK constraint/i.test(reason))return fail('balance',409,cors);
   if(/invalid_bet/i.test(reason))return fail('invalid_bet',400,cors);
   if(/ineligible/i.test(reason))return fail('game_adult_only',403,cors);
   throw error;
  }
  row=await db.prepare('SELECT * FROM sharika_recovered_original_slot_spins WHERE user_uid=? AND request_id=?')
   .bind(uid,requestId).first();
  if(!row)throw new Error('slot_spin_receipt_missing');
  row=await settle(db,row);
  return reply(response(row,await account(db,uid)),201,cors);
 }
 return fail('method_not_allowed',405,cors);
}
