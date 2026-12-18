import { transactSharikaGameCoins, refundSharikaGameCoins } from './sharika-session-client.mjs';

const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;
const UID=/^[A-Za-z0-9:_-]{1,128}$/;
const KEY=/^[A-Za-z0-9:_-]{12,80}$/;
const ROUND=/^[A-Za-z0-9:_-]{1,100}$/;
const sha=async value=>{
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
};
const result=(intent,replayed=false)=>Object.freeze({
  id:intent.id,status:intent.status,action:(()=>{try{return JSON.parse(intent.payload_json||'{}').kind==='game-refund'?'refund':intent.action}catch{return intent.action}})(),amount:Number(intent.amount),
  requestId:intent.request_id,roundId:intent.round_id,
  coins:intent.receipt_coins===null?null:Number(intent.receipt_coins),replayed
});

/**
 * Creates a durable wallet saga intent before any Sharika Coins movement.
 * Caller must finish all game-rule validation before invoking this function.
 */
export async function createHostedGameWalletIntent({db,session,action,amount,requestId,roundId,payload}) {
  if(!db||!session||!SLUG.test(session.gameSlug||'')||!UID.test(session.authUid||'')||
     !['debit','credit'].includes(action)||!Number.isSafeInteger(amount)||amount<1||
     amount>250000000000000||!KEY.test(requestId||'')||!ROUND.test(roundId||'')||
     payload===undefined) throw new Error('invalid_hosted_game_wallet_intent');
  const canonical=JSON.stringify(payload);
  if(canonical.length>16000)throw new Error('hosted_game_intent_payload_too_large');
  const payloadHash=await sha(canonical);
  const id=await sha([session.gameSlug,session.authUid,requestId].join(':'));
  await db.prepare(`INSERT OR IGNORE INTO hosted_game_wallet_intents
    (id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,payload_hash,payload_json,status)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending')`)
    .bind(id,session.gameSlug,session.authUid,session.roomId,session.tableId,action,amount,requestId,roundId,payloadHash,canonical).run();
  const intent=await db.prepare('SELECT * FROM hosted_game_wallet_intents WHERE game_slug=? AND auth_uid=? AND request_id=?')
    .bind(session.gameSlug,session.authUid,requestId).first();
  if(!intent||intent.id!==id||intent.action!==action||Number(intent.amount)!==amount||
     intent.round_id!==roundId||intent.payload_hash!==payloadHash||
     intent.room_id!==session.roomId||intent.table_id!==session.tableId)
    throw new Error('hosted_game_wallet_intent_conflict');
  return result(intent,intent.status==='complete');
}

/** Create a compensating refund intent linked to one original debit request. */
export async function createHostedGameRefundIntent({db,session,amount,requestId,roundId,originalDebitRequestId,payload={}}) {
  if(typeof originalDebitRequestId!=='string'||!KEY.test(originalDebitRequestId)||
     !Number.isSafeInteger(amount)||amount<1)
    throw new Error('invalid_hosted_game_refund_intent');
  return createHostedGameWalletIntent({db,session,action:'credit',amount,requestId,roundId,
    payload:{...payload,kind:'game-refund',original_debit_request_id:originalDebitRequestId}});
}

/**
 * Executes or safely replays an intent. A timeout deliberately leaves it pending:
 * retries use the exact same Sharika request ID and recover the original receipt.
 */
export async function executeHostedGameWalletIntent({db,env,session,intentId}) {
  if(!db||!session||typeof intentId!=='string'||!/^[a-f0-9]{64}$/.test(intentId))
    throw new Error('invalid_hosted_game_wallet_execution');
  const intent=await db.prepare('SELECT * FROM hosted_game_wallet_intents WHERE id=?').bind(intentId).first();
  if(!intent||intent.game_slug!==session.gameSlug||intent.auth_uid!==session.authUid||
     intent.room_id!==session.roomId||intent.table_id!==session.tableId)
    throw new Error('hosted_game_wallet_intent_not_found');
  if(intent.status==='complete')return result(intent,true);
  if(intent.status!=='pending')throw new Error('hosted_game_wallet_intent_not_pending');
  let receipt;
  let payload;try{payload=JSON.parse(intent.payload_json||'{}')}catch{throw new Error('hosted_game_intent_payload_invalid')}
  if(payload.kind==='game-refund'){
    receipt=await refundSharikaGameCoins(env,session.gameSessionToken,Number(intent.amount),
      intent.request_id,intent.round_id,payload.original_debit_request_id);
  }else{
    receipt=await transactSharikaGameCoins(
      env,session.gameSessionToken,intent.action,Number(intent.amount),
      intent.request_id,intent.round_id
    );
  }
  const update=await db.prepare(`UPDATE hosted_game_wallet_intents
    SET status='complete',receipt_coins=?,receipt_duplicate=?,completed_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='pending'`)
    .bind(receipt.coins,receipt.duplicate?1:0,intent.id).run();
  const saved=await db.prepare('SELECT * FROM hosted_game_wallet_intents WHERE id=?').bind(intent.id).first();
  if(!saved||saved.status!=='complete'||Number(saved.receipt_coins)!==receipt.coins)
    throw new Error('hosted_game_wallet_receipt_persist_failed');
  return result(saved,Number(update.meta?.changes??update.changes??0)===0||receipt.duplicate);
}

export async function listPendingHostedGameWalletIntents(db,{limit=25}={}) {
  if(!db||!Number.isInteger(limit)||limit<1||limit>100)throw new Error('invalid_hosted_game_reconciliation_query');
  const rows=await db.prepare(`SELECT id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,status,created_at
    FROM hosted_game_wallet_intents WHERE status='pending' ORDER BY created_at ASC LIMIT ?`).bind(limit).all();
  return rows.results||[];
}
