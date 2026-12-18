import test from "node:test";
import assert from "node:assert/strict";
import {handleCommercialFruitRoyaleApiRequest} from "../src/commercial-fruit-royale-api.mjs";
const claims={merchantId:"merchant-api-01",playerRef:"player-api-01",gameId:"fruit-royale"};
const base={env:{DB:{}},now:()=>80001,verifyToken:async({expectedGameId})=>{assert.equal(expectedGameId,"fruit-royale");return claims;},walletFactory:async()=>({async balance(){return {ok:true,balance:12345,currency:"COIN"};}}),repositoryFactory:()=>({}),roundFactory:async(_db,{roundNo})=>({id:"fruit-royale:"+roundNo,roundNo,startsAt:80000,betClosesAt:108000,closesAt:120000,commitment:"c".repeat(64),status:"open",seedHex:"s".repeat(64)})};
const headers={"origin":"https://games.example","sec-fetch-site":"same-origin"};
test("round API returns committed round and authoritative partner balance without revealing seed",async()=>{
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/round",request:new Request("https://games.example/api/v1/partner/fruit-royale/round",{method:"GET",headers:{...headers,authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(response.status,200);const body=await response.json();
 assert.equal(body.ok,true);assert.equal(body.game_id,"fruit-royale");assert.equal(body.round.round_id,"fruit-royale:2");assert.equal(body.balance.amount,12345);
 assert.equal(body.round.seed_commitment,"c".repeat(64));assert.equal(JSON.stringify(body).includes("ssss"),false);
});
test("bet API delegates validated token scope and exact client request to server game engine",async()=>{
 let captured;
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/bet",placeBet:async args=>{captured=args;return {id:"bet-1",roundId:args.roundId,fruitId:args.fruitId,amount:args.amount,status:"accepted",acceptedAt:80002,debitReceipt:{balance:12000,currency:"COIN"}};},request:new Request("https://games.example/api/v1/partner/fruit-royale/bet",{method:"POST",headers:{...headers,authorization:"Bearer "+"t".repeat(80),"content-type":"application/json"},body:JSON.stringify({round_id:"fruit-royale:2",fruit_id:"lemon",amount:345,request_id:"partner-request-0001"})})});
 assert.equal(response.status,200);const body=await response.json();
 assert.equal(body.bet.bet_id,"bet-1");assert.equal(body.balance.amount,12000);assert.equal(captured.wallet!==undefined,true);
 assert.equal(captured.roundId,"fruit-royale:2");assert.equal(captured.fruitId,"lemon");assert.equal(captured.amount,345);assert.equal(captured.requestId,"partner-request-0001");
});
test("API rejects cross-origin calls before token or wallet access",async()=>{
 let verified=false;
 const response=await handleCommercialFruitRoyaleApiRequest({...base,verifyToken:async()=>{verified=true;return claims;},path:"/api/v1/partner/fruit-royale/round",request:new Request("https://games.example/api/v1/partner/fruit-royale/round",{headers:{origin:"https://attacker.example",authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(response.status,403);assert.equal(verified,false);
});
test("API rejects missing bearer token and unsupported game token scope",async()=>{
 const missing=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/round",request:new Request("https://games.example/api/v1/partner/fruit-royale/round")});
 assert.equal(missing.status,401);
 const wrong=await handleCommercialFruitRoyaleApiRequest({...base,verifyToken:async()=>{throw Object.assign(new Error("game_token_game_mismatch"),{code:"game_token_game_mismatch"});},path:"/api/v1/partner/fruit-royale/round",request:new Request("https://games.example/api/v1/partner/fruit-royale/round",{headers:{authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(wrong.status,401);assert.equal((await wrong.json()).error,"game_token_game_mismatch");
});
test("API bounds request body and rejects malformed JSON",async()=>{
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/bet",request:new Request("https://games.example/api/v1/partner/fruit-royale/bet",{method:"POST",headers:{...headers,authorization:"Bearer "+"t".repeat(80)},body:"{"})});
 assert.equal(response.status,400);assert.equal((await response.json()).error,"invalid_json");
});


test("bet status API scopes lookup to the launch-token merchant and player and hides unsettled outcome",async()=>{
 let lookup;
 const pending={id:"bet-pending",requestId:"partner-request-0002",roundId:"fruit-royale:2",fruitId:"lemon",amount:345,status:"pending",payout:null,outcome:{secret:"must-not-leak"}};
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/bet/partner-request-0002",repositoryFactory:()=>({getBetByRequest:async(...args)=>{lookup=args;return pending;}}),request:new Request("https://games.example/api/v1/partner/fruit-royale/bet/partner-request-0002",{headers:{...headers,authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(response.status,200);
 const body=await response.json();
 assert.deepEqual(lookup,[claims.merchantId,claims.playerRef,"partner-request-0002"]);
 assert.equal(body.bet.status,"pending");
 assert.equal(body.bet.outcome,null);
 assert.equal(body.bet.payout,null);
 assert.equal(JSON.stringify(body).includes("must-not-leak"),false);
});

test("bet status API reveals outcome and payout only after server settlement",async()=>{
 const settled={id:"bet-settled",requestId:"partner-request-0003",roundId:"fruit-royale:2",fruitId:"lemon",amount:345,status:"settled",payout:690,outcome:{fruitIds:["lemon"],bonus:"none",multiplier:2},settledAt:90000};
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/bet/partner-request-0003",repositoryFactory:()=>({getBetByRequest:async()=>settled}),request:new Request("https://games.example/api/v1/partner/fruit-royale/bet/partner-request-0003",{headers:{...headers,authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.bet.status,"settled");
 assert.equal(body.bet.payout,690);
 assert.deepEqual(body.bet.outcome,settled.outcome);
 assert.equal(body.bet.settled_at,90000);
});

test("bet status API returns not found without exposing another player's bets",async()=>{
 const response=await handleCommercialFruitRoyaleApiRequest({...base,path:"/api/v1/partner/fruit-royale/bet/partner-request-0004",repositoryFactory:()=>({getBetByRequest:async()=>null}),request:new Request("https://games.example/api/v1/partner/fruit-royale/bet/partner-request-0004",{headers:{...headers,authorization:"Bearer "+"t".repeat(80)}})});
 assert.equal(response.status,404);
 assert.equal((await response.json()).error,"bet_not_found");
});
