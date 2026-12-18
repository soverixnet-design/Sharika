import test from "node:test";
import assert from "node:assert/strict";
import {settleCommercialFruitDueBets} from "../src/commercial-fruit-royale-scheduler.mjs";

function dbWith(rows){
 const calls=[];
 return {calls,prepare(sql){return {bind(...args){calls.push({sql,args});return this;},async all(){return {results:rows};}};}};
}
test("scheduled partner settlement bounds the batch and uses merchant/player scoped wallet claims",async()=>{
 const rows=[
  {id:"bet-1",merchant_id:"merchant-a",player_ref:"player-a",game_id:"fruit-royale",round_id:"fruit-royale:1",fruit_id:"lemon",amount:100,request_id:"request-scheduler-0001",status:"accepted"},
  {id:"bet-2",merchant_id:"merchant-b",player_ref:"player-b",game_id:"fruit-royale",round_id:"fruit-royale:2",fruit_id:"kiwi",amount:200,request_id:"request-scheduler-0002",status:"settling"}
 ];
 const db=dbWith(rows),walletCalls=[],repoCalls=[],settleCalls=[];
 const result=await settleCommercialFruitDueBets({
  db,env:{},now:()=>90000,limit:999,
  walletFactory:async x=>{walletCalls.push(x.claims);return {merchantId:x.claims.merchantId,playerRef:x.claims.playerRef,gameId:x.claims.gameId};},
  repositoryFactory:(d,x)=>{repoCalls.push(x);return {merchantId:x.merchantId};},
  settleBet:async x=>{settleCalls.push(x);return {status:"settled"};}
 });
 assert.deepEqual(result,{scanned:2,settled:2,claimed:0,failed:0,hasMore:false});
 assert.deepEqual(walletCalls,[
  {merchantId:"merchant-a",playerRef:"player-a",gameId:"fruit-royale"},
  {merchantId:"merchant-b",playerRef:"player-b",gameId:"fruit-royale"}
 ]);
 assert.deepEqual(repoCalls,[{merchantId:"merchant-a"},{merchantId:"merchant-b"}]);
 assert.equal(settleCalls[0].bet.id,"bet-1");
 assert.equal(settleCalls[1].bet.status,"settling");
 assert.equal(db.calls[0].args[2],50);
 assert.match(db.calls[0].sql,/settlement_lease_expires_ms<=\?/);
});
test("scheduler isolates per-bet wallet failures and continues the batch",async()=>{
 const db=dbWith([
  {id:"bad",merchant_id:"merchant-a",player_ref:"player-a",game_id:"fruit-royale",round_id:"fruit-royale:1",fruit_id:"lemon",amount:100,request_id:"request-scheduler-0001",status:"accepted"},
  {id:"good",merchant_id:"merchant-b",player_ref:"player-b",game_id:"fruit-royale",round_id:"fruit-royale:2",fruit_id:"kiwi",amount:200,request_id:"request-scheduler-0002",status:"accepted"}
 ]);
 let processed=0;
 const result=await settleCommercialFruitDueBets({
  db,env:{},now:()=>90000,
  walletFactory:async({claims})=>{if(claims.merchantId==="merchant-a")throw Error("wallet offline");return {};},
  repositoryFactory:()=>({}),
  settleBet:async()=>{processed++;return {status:"settled"};}
 });
 assert.deepEqual(result,{scanned:2,settled:1,claimed:0,failed:1,hasMore:false});
 assert.equal(processed,1);
});
test("scheduler returns cleanly when no partner bets are due",async()=>{
 const db=dbWith([]);
 const result=await settleCommercialFruitDueBets({db,env:{},now:()=>12345});
 assert.deepEqual(result,{scanned:0,settled:0,claimed:0,failed:0,hasMore:false});
});
