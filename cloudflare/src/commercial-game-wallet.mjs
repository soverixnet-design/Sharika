// Server-only bridge for licensed commercial game engines.
// Never expose this module or its credit/refund methods to browser clients.
import { loadLicensedMerchantWallet } from "./commercial-merchants.mjs";
import { callMerchantWallet } from "./commercial-wallet-adapter.mjs";

const ID_RE=/^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const AMOUNT_MAX=250000000000000;
function fail(code,status=400){const e=new Error(code);e.code=code;e.status=status;return e;}
function validateClaims(claims){
 if(!claims||!ID_RE.test(claims.merchantId||"")||
    !ID_RE.test(claims.playerRef||"")||
    !/^[a-z0-9][a-z0-9-]{1,79}$/.test(claims.gameId||""))
  throw fail("commercial_game_claims_invalid",401);
}
function validateRound(roundId){
 if(!ID_RE.test(roundId||""))throw fail("commercial_game_round_invalid");
 return roundId;
}
function validateKey(key){
 if(!ID_RE.test(key||""))throw fail("commercial_game_idempotency_key_invalid");
 return key;
}
function validateAmount(amount){
 if(!Number.isSafeInteger(amount)||amount<1||amount>AMOUNT_MAX)
  throw fail("commercial_game_amount_invalid");
 return amount;
}

/**
 * Bind a verified launch-token claim set to the licensed merchant wallet.
 * Only trusted server-side game engines may call debit/credit/refund.
 * The caller must persist round state and reuse exact idempotency keys on retries.
 */
export async function createCommercialGameWallet({db,env,claims,fetchImpl=fetch,now=Date.now,currency="COIN"}){
 validateClaims(claims);
 if(!/^[A-Z0-9._-]{2,12}$/.test(currency))throw fail("commercial_game_currency_invalid");
 const wallet=await loadLicensedMerchantWallet({db,merchantId:claims.merchantId,gameId:claims.gameId,env});
 const invoke=(action,{roundId,amount,idempotencyKey,originalDebitKey}={})=>{
  validateRound(roundId);validateKey(idempotencyKey);
  if(action!=="balance")validateAmount(amount);
  if(action==="refund")validateKey(originalDebitKey);
  return callMerchantWallet({wallet,input:{
   action,playerRef:claims.playerRef,gameId:claims.gameId,roundId,
   amount:action==="balance"?undefined:amount,currency,idempotencyKey,
   ...(action==="refund"?{originalDebitKey}:{})
  },fetchImpl,now});
 };
 return Object.freeze({
  merchantId:claims.merchantId,playerRef:claims.playerRef,gameId:claims.gameId,currency,
  balance:({roundId,idempotencyKey})=>invoke("balance",{roundId,idempotencyKey}),
  debit:({roundId,amount,idempotencyKey})=>invoke("debit",{roundId,amount,idempotencyKey}),
  credit:({roundId,amount,idempotencyKey})=>invoke("credit",{roundId,amount,idempotencyKey}),
  refund:({roundId,amount,idempotencyKey,originalDebitKey})=>invoke("refund",{roundId,amount,idempotencyKey,originalDebitKey})
 });
}
