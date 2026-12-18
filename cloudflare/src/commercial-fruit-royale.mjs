// Partner-wallet implementation of Fruit Royale's server-side bet lifecycle.
// This module is deliberately separate from Sharika's user/coin tables and routes.
// repo must implement atomic unique insert + compare-and-set state transitions.
import { fruitOutcome, fruitPayout, FRUIT_V2 } from "./fruit-royale.mjs";

const GAME="fruit-royale";
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const REQUEST=/^[A-Za-z0-9][A-Za-z0-9._:-]{11,127}$/;
const ROUND=/^fruit-royale:[0-9]{1,16}$/;
const fail=(code,status=400)=>Object.assign(new Error(code),{code,status});
const safeAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000_000;

function validateContext(wallet){
 if(!wallet||wallet.gameId!==GAME||!ID.test(wallet.merchantId||"")||!ID.test(wallet.playerRef||""))
  throw fail("commercial_fruit_wallet_scope_invalid",403);
}
function debitKey(requestId){return "fruit-bet:"+requestId;}
function creditKey(betId){return "fruit-win:"+betId;}
function refundKey(requestId){return "fruit-refund:"+requestId;}

/**
 * repo contract:
 * getBetByRequest(merchantId, playerRef, requestId)
 * insertPendingBet(record) -> existing/new record (unique on merchant+player+request)
 * getRound(roundId) -> {id,status,seedHex,betClosesAt}
 * markBetAccepted({betId,debitReceipt}) compare-and-set pending -> accepted
 *
 * Pending rows are intentionally retained on ambiguous wallet errors. Retrying the
 * same request repeats the exact wallet idempotency key, never a second debit.
 */
export async function placeCommercialFruitBet({wallet,repo,roundId,fruitId,amount,requestId,now=Date.now}){
 validateContext(wallet);
 if(!repo||!ROUND.test(roundId||"")||!FRUIT_V2.some(f=>f.id===fruitId)||
    !safeAmount(amount)||!REQUEST.test(requestId||""))throw fail("commercial_fruit_bet_invalid");
 const prior=await repo.getBetByRequest(wallet.merchantId,wallet.playerRef,requestId);
 if(prior){
  if(prior.roundId!==roundId||prior.fruitId!==fruitId||prior.amount!==amount)
   throw fail("commercial_fruit_idempotency_conflict",409);
  if(prior.status==="accepted"||prior.status==="settled")return prior;
  if(prior.status!=="pending")throw fail("commercial_fruit_bet_not_retryable",409);
 }else{
  const round=await repo.getRound(roundId);
  if(!round||round.status!=="open"||now()>=round.betClosesAt)throw fail("commercial_fruit_betting_closed",409);
  const created=await repo.insertPendingBet({merchantId:wallet.merchantId,playerRef:wallet.playerRef,
   gameId:GAME,roundId,fruitId,amount,requestId,status:"pending"});
  if(created.roundId!==roundId||created.fruitId!==fruitId||created.amount!==amount)
   throw fail("commercial_fruit_idempotency_conflict",409);
 }
 // If the request times out after debit, retry uses the same key and partner wallet must replay receipt.
 const receipt=await wallet.debit({roundId,amount,idempotencyKey:debitKey(requestId)});
 if(!receipt||receipt.ok!==true)throw fail("commercial_fruit_debit_unconfirmed",503);
 return repo.markBetAccepted({merchantId:wallet.merchantId,playerRef:wallet.playerRef,
  requestId,debitKey:debitKey(requestId),debitReceipt:receipt});
}

/**
 * repo contract:
 * claimBetForSettlement(betId) atomically leases an accepted bet or returns null;
 * markBetSettled({betId,payout,result,creditReceipt}) atomically finalizes it.
 * Retrying a failed persistence write repeats the same credit key.
 */
export async function settleCommercialFruitBet({wallet,repo,bet,seedHex,now=Date.now}){
 validateContext(wallet);
 if(!repo||!bet||bet.gameId!==GAME||bet.merchantId!==wallet.merchantId||
    bet.playerRef!==wallet.playerRef||bet.status!=="accepted"||!ID.test(String(bet.id)))
  throw fail("commercial_fruit_settlement_scope_invalid",409);
 const claim=await repo.claimBetForSettlement(bet.id,now());
 if(!claim)return {status:"already_claimed_or_settled"};
 const index=FRUIT_V2.findIndex(f=>f.id===bet.fruitId);
 if(index<0||!safeAmount(bet.amount)||typeof seedHex!=="string"||!/^[a-f0-9]{64}$/i.test(seedHex))
  throw fail("commercial_fruit_settlement_data_invalid",409);
 const outcome=await fruitOutcome(seedHex);
 const payout=fruitPayout({pick_index:index,amount:bet.amount},outcome);
 let creditReceipt=null;
 if(payout>0){
  creditReceipt=await wallet.credit({roundId:bet.roundId,amount:payout,idempotencyKey:creditKey(bet.id)});
  if(!creditReceipt||creditReceipt.ok!==true)throw fail("commercial_fruit_credit_unconfirmed",503);
 }
 return repo.markBetSettled({betId:bet.id,payout,result:{fruitIds:outcome.fruitIds,
  bonus:outcome.bonus,multiplier:outcome.multiplier,seedCommitmentOnly:true},creditReceipt,settledAt:now()});
}

export const commercialFruitIdempotencyKeys=Object.freeze({debit:debitKey,credit:creditKey,refund:refundKey});
