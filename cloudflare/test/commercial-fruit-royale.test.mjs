import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {placeCommercialFruitBet,settleCommercialFruitBet} from "../src/commercial-fruit-royale.mjs";
import {fruitOutcome} from "../src/fruit-royale.mjs";
const walletBase={merchantId:"merchant-01",playerRef:"player-01",gameId:"fruit-royale"};
function memoryRepo(){
 const bets=new Map();let next=1;
 return {
  bets,
  async getRound(id){return {id,status:"open",betClosesAt:9999999999999,seedHex:"ab".repeat(32)}},
  async getBetByRequest(m,p,r){return bets.get(m+":"+p+":"+r)||null},
  async insertPendingBet(row){const key=row.merchantId+":"+row.playerRef+":"+row.requestId;if(!bets.has(key)){const id=String(next++);bets.set(key,{...row,id,debitKey:"fruit-bet:"+id});}return bets.get(key)},
  async markBetAccepted({merchantId,playerRef,requestId,debitReceipt}){const b=bets.get(merchantId+":"+playerRef+":"+requestId);b.status="accepted";b.debitReceipt=debitReceipt;return {...b}},
  async claimBetForSettlement({betId}){const b=[...bets.values()].find(x=>x.id===betId);if(!b||b.status!=="accepted")return null;b.status="settling";return {...b,leaseToken:"a".repeat(48),seedHex:"ab".repeat(32)}},
  async markBetSettled({betId,payout,result,creditReceipt}){const b=[...bets.values()].find(x=>x.id===betId);b.status="settled";b.payout=payout;b.result=result;b.creditReceipt=creditReceipt;return {...b}}
 };
}
test("debit uses stable partner idempotency key and accepted retries never debit again",async()=>{
 const repo=memoryRepo(),calls=[],wallet={...walletBase,async debit(x){calls.push(x);return {ok:true,transactionId:"debit-1",balance:900}}};
 const args={wallet,repo,roundId:"fruit-royale:123",fruitId:"lemon",amount:100,requestId:"req-fruit-000001",now:()=>1};
 const first=await placeCommercialFruitBet(args),second=await placeCommercialFruitBet(args);
 assert.equal(first.status,"accepted");assert.equal(second.status,"accepted");assert.equal(calls.length,1);
 assert.equal(calls[0].idempotencyKey,"fruit-bet:1");
});
test("ambiguous debit retry repeats the exact idempotency key; request mutation conflicts",async()=>{
 const repo=memoryRepo(),keys=[];let failOnce=true;
 const wallet={...walletBase,async debit(x){keys.push(x.idempotencyKey);if(failOnce){failOnce=false;throw Error("network timeout")}return {ok:true,transactionId:"debit-2"}}};
 const args={wallet,repo,roundId:"fruit-royale:123",fruitId:"lemon",amount:100,requestId:"req-fruit-000002",now:()=>1};
 await assert.rejects(()=>placeCommercialFruitBet(args),/network timeout/);await placeCommercialFruitBet(args);
 assert.deepEqual(keys,["fruit-bet:1","fruit-bet:1"]);
 await assert.rejects(()=>placeCommercialFruitBet({...args,amount:200}),/commercial_fruit_idempotency_conflict/);
});
test("ambiguous pending debit cannot be retried after betting closes",async()=>{
 const repo=memoryRepo();let debitCalls=0,nowMs=1;
 repo.getRound=async id=>({id,status:"open",betClosesAt:100});
 const wallet={...walletBase,async debit(){debitCalls++;throw Error("ambiguous timeout")}};
 const args={wallet,repo,roundId:"fruit-royale:123",fruitId:"lemon",amount:100,requestId:"req-fruit-000004",now:()=>nowMs};
 await assert.rejects(()=>placeCommercialFruitBet(args),/ambiguous timeout/);
 nowMs=101;
 await assert.rejects(()=>placeCommercialFruitBet(args),error=>error.code==="commercial_fruit_pending_debit_requires_reconciliation"&&error.status===409);
 assert.equal(debitCalls,1);
 const pending=await repo.getBetByRequest(wallet.merchantId,wallet.playerRef,args.requestId);
 assert.equal(pending.status,"pending");
});
test("settlement credits once and stale accepted retry cannot pay twice",async()=>{
 const repo=memoryRepo(),calls=[],wallet={...walletBase,async credit(x){calls.push(x);return {ok:true,transactionId:"credit-1"}}};
 const outcome=await fruitOutcome("ab".repeat(32));
 const bet={id:"bet-1",merchantId:wallet.merchantId,playerRef:wallet.playerRef,gameId:"fruit-royale",roundId:"fruit-royale:123",fruitId:outcome.fruitIds[0],amount:100,status:"accepted"};
 repo.bets.set("fixture:bet-1",{...bet});
 const first=await settleCommercialFruitBet({wallet,repo,bet,seedHex:"ab".repeat(32),now:()=>123});
 const second=await settleCommercialFruitBet({wallet,repo,bet,seedHex:"ab".repeat(32),now:()=>124});
 assert.equal(first.status,"settled");assert.equal(second.status,"already_claimed_or_settled");
 assert.equal(calls.length,1);assert.equal(calls[0].idempotencyKey,"fruit-win:bet-1");
});
test("rejects cross-player and cross-game settlement",async()=>{
 const repo=memoryRepo(),wallet={...walletBase,async credit(){throw Error("must not call")}};
 await assert.rejects(()=>settleCommercialFruitBet({wallet,repo,bet:{id:"b1",merchantId:"merchant-01",playerRef:"other",gameId:"fruit-royale",status:"accepted"},seedHex:"ab".repeat(32)}),/commercial_fruit_settlement_scope_invalid/);
 await assert.rejects(()=>placeCommercialFruitBet({wallet:{...wallet,gameId:"star-rocket"},repo,roundId:"fruit-royale:1",fruitId:"lemon",amount:100,requestId:"req-fruit-000003"}),/commercial_fruit_wallet_scope_invalid/);
});
