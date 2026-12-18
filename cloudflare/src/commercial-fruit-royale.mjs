// Partner-wallet implementation of Fruit Royale's server-side bet lifecycle.
// This module is separate from Sharika's user/coin tables and routes.
import {fruitOutcome,fruitPayout,FRUIT_V2} from "./fruit-royale.mjs";
const GAME="fruit-royale",ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/,REQUEST=/^[A-Za-z0-9][A-Za-z0-9._:-]{11,127}$/,ROUND=/^fruit-royale:[0-9]{1,16}$/;
const fail=(code,status=400)=>Object.assign(new Error(code),{code,status});
const safeAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000_000;
function validateContext(wallet){if(!wallet||wallet.gameId!==GAME||!ID.test(wallet.merchantId||"")||!ID.test(wallet.playerRef||""))throw fail("commercial_fruit_wallet_scope_invalid",403);}
const debitKey=id=>"fruit-bet:"+id,creditKey=id=>"fruit-win:"+id,refundKey=id=>"fruit-refund:"+id;
export async function placeCommercialFruitBet({wallet,repo,roundId,fruitId,amount,requestId,now=Date.now}){
 validateContext(wallet);
 if(!repo||!ROUND.test(roundId||"")||!FRUIT_V2.some(f=>f.id===fruitId)||!safeAmount(amount)||!REQUEST.test(requestId||""))throw fail("commercial_fruit_bet_invalid");
 let pending=await repo.getBetByRequest(wallet.merchantId,wallet.playerRef,requestId);
 if(pending){
  const prior=pending;
  if(prior.roundId!==roundId||prior.fruitId!==fruitId||prior.amount!==amount)throw fail("commercial_fruit_idempotency_conflict",409);
  if(["accepted","settled"].includes(prior.status))return prior;
  if(prior.status!=="pending")throw fail("commercial_fruit_bet_not_retryable",409);
  // A timed-out debit may already have reached the partner wallet. Retrying its
  // idempotency key after betting closes could create a brand-new late debit if
  // the first request never arrived. Fail closed until partner-side reconciliation.
  const priorRound=await repo.getRound(roundId);
  if(!priorRound||priorRound.status!=="open"||now()>=priorRound.betClosesAt)
   throw fail("commercial_fruit_pending_debit_requires_reconciliation",409);
 }else{
  const round=await repo.getRound(roundId);
  if(!round||round.status!=="open"||now()>=round.betClosesAt)throw fail("commercial_fruit_betting_closed",409);
  pending=await repo.insertPendingBet({merchantId:wallet.merchantId,playerRef:wallet.playerRef,gameId:GAME,roundId,fruitId,amount,requestId,status:"pending"});
  if(pending.roundId!==roundId||pending.fruitId!==fruitId||pending.amount!==amount)throw fail("commercial_fruit_idempotency_conflict",409);
 }
 // Ambiguous debit retries before cutoff must reuse this exact key.
 const stableDebitKey=pending.debitKey||debitKey(pending.id);
 const receipt=await wallet.debit({roundId,amount,idempotencyKey:stableDebitKey});
 if(!receipt||receipt.ok!==true)throw fail("commercial_fruit_debit_unconfirmed",503);
 return repo.markBetAccepted({merchantId:wallet.merchantId,playerRef:wallet.playerRef,requestId,debitKey:stableDebitKey,debitReceipt:receipt});
}
export async function settleCommercialFruitBet({wallet,repo,bet,seedHex,now=Date.now}){
 validateContext(wallet);
 if(!repo||!bet||bet.gameId!==GAME||bet.merchantId!==wallet.merchantId||bet.playerRef!==wallet.playerRef||!["accepted","settling"].includes(bet.status)||!ID.test(String(bet.id)))
  throw fail("commercial_fruit_settlement_scope_invalid",409);
 const claim=await repo.claimBetForSettlement({betId:bet.id,merchantId:wallet.merchantId,playerRef:wallet.playerRef,nowMs:now()});
 if(!claim)return {status:"already_claimed_or_settled"};
 const committedSeed=claim.seedHex||seedHex;
 if(seedHex&&claim.seedHex&&seedHex!==claim.seedHex)throw fail("commercial_fruit_seed_mismatch",409);
 const index=FRUIT_V2.findIndex(f=>f.id===bet.fruitId);
 if(index<0||!safeAmount(bet.amount)||typeof committedSeed!=="string"||!/^[a-f0-9]{64}$/i.test(committedSeed))
  throw fail("commercial_fruit_settlement_data_invalid",409);
 const outcome=await fruitOutcome(committedSeed);
 let jackpotAward=0;
 if(outcome.bonus==="jackpot"){
  if(typeof repo.reserveJackpotForRound!=="function")throw fail("commercial_fruit_jackpot_unavailable",503);
  const reservation=await repo.reserveJackpotForRound({roundId:bet.roundId,betId:bet.id});
  jackpotAward=reservation.award;
 }
 const payout=fruitPayout({pick_index:index,amount:bet.amount},outcome,jackpotAward);
 let creditReceipt=null;
 if(payout>0){
  creditReceipt=await wallet.credit({roundId:bet.roundId,amount:payout,idempotencyKey:creditKey(bet.id)});
  if(!creditReceipt||creditReceipt.ok!==true)throw fail("commercial_fruit_credit_unconfirmed",503);
 }
 return repo.markBetSettled({betId:bet.id,leaseToken:claim.leaseToken,payout,
  result:{fruitIds:outcome.fruitIds,bonus:outcome.bonus,multiplier:outcome.multiplier,jackpotAward,seedCommitmentOnly:true},
  creditReceipt,settledAt:now()});
}
export const commercialFruitIdempotencyKeys=Object.freeze({debit:debitKey,credit:creditKey,refund:refundKey});
