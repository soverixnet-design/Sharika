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
   --- TRUNCATED --- 5,664 chars