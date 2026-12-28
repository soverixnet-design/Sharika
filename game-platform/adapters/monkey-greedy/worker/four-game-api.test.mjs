import test from "node:test";
import assert from "node:assert/strict";
import { handleFourGameApi } from "./four-game-api.mjs";

test("rejects game slug not in the four-game allowlist", async () => {
 const response=await handleFourGameApi({request:new Request("https://games.example/api/new-games/round",{method:"POST",body:"{}"}),env:{},session:{gameSlug:"star-77",authUid:"u",gameSessionToken:"A".repeat(43),gameMode:"center"}});
 assert.equal(response.status,401);
});
test("rejects missing Staging D1 and service binding", async () => {
 const response=await handleFourGameApi({request:new Request("https://games.example/api/new-games/round",{method:"POST",body:"{}"}),env:{},session:{gameSlug:"crash",authUid:"u",gameSessionToken:"A".repeat(43),gameMode:"center"}});
 assert.equal(response.status,503);
});
test("rejects unsupported HTTP method", async () => {
 const response=await handleFourGameApi({request:new Request("https://games.example/api/new-games/round",{method:"GET"}),env:{SHARIKA_ID_DB:{},SHARIKA_API:{fetch:async()=>new Response("{}")}},session:{gameSlug:"crash",authUid:"u",gameSessionToken:"A".repeat(43),gameMode:"center"}});
 assert.equal(response.status,404);
});

test("returns only the authenticated active Sharika player profile and coin balance", async () => {
 const session={gameSlug:"monkey-greedy",authUid:"auth-user-1",gameSessionToken:"A".repeat(43),gameMode:"center"};
 const db={prepare(sql){return {bind(uid){assert.equal(uid,session.authUid);return this;},async first(){return {name:"QA Player",public_no:12345678,coins:7654321};}};}};
 const response=await handleFourGameApi({
  request:new Request("https://games.example/api/new-games/monkey-greedy/profile",{method:"POST",body:"{}"}),
  env:{SHARIKA_ID_DB:db},session
 });
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{ok:true,profile:{display_name:"QA Player",public_no:12345678,coins:7654321}});
});
test("does not disclose a profile when the authenticated Sharika user is unavailable", async () => {
 const session={gameSlug:"monkey-greedy",authUid:"missing-user",gameSessionToken:"B".repeat(43),gameMode:"center"};
 const db={prepare(){return {bind(){return this;},async first(){return null;}};}};
 const response=await handleFourGameApi({
  request:new Request("https://games.example/api/new-games/monkey-greedy/profile",{method:"POST",body:"{}"}),
  env:{SHARIKA_ID_DB:db},session
 });
 assert.equal(response.status,401);
 assert.deepEqual(await response.json(),{error:"hosted_game_player_unavailable"});
});
test("recognizes Monkey Greedy as a hosted game slug", async () => {
 const response=await handleFourGameApi({request:new Request("https://games.example/api/new-games/round",{method:"POST",body:JSON.stringify({round_id:"monkey-round-0001",input:{bets:[{target:"steak",amount:1000}]}})}),env:{},session:{gameSlug:"monkey-greedy",authUid:"u",gameSessionToken:"A".repeat(43),gameMode:"center"}});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,"hosted_game_services_unavailable");
});

test("rejects client-supplied Monkey Greedy bets at settlement", async () => {
 const response=await handleFourGameApi({
  request:new Request("https://games.example/api/new-games/round",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({round_id:"server-round-0001",input:{bets:[{target:"steak",amount:1000}]}})}),
  env:{SHARIKA_ID_DB:{prepare(){}},SHARIKA_API:{fetch:async()=>new Response("{}")}},
  session:{gameSlug:"monkey-greedy",authUid:"u",gameSessionToken:"A".repeat(43),gameMode:"center"}
 });
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,"invalid_game_round_request");
});


test("canonical greedy session opens a server-owned Monkey Greedy betting window", async () => {
 const now=Date.now();
 const row={round_id:"qa-round-open-0001",opened_at:now,betting_ends_at:now+20000,status:"open",version:0,stake:0,bet_count:0,bets_json:"[]"};
 const db={prepare(sql){return {bind(){return this;},async first(){
  if(sql.includes("status='locked'"))return null;
  if(sql.includes("status='open'")&&sql.includes("ORDER BY opened_at"))return row;
  return null;
 },async run(){return {meta:{changes:0}};}};}};
 const response=await handleFourGameApi({
  request:new Request("https://games.example/api/new-games/monkey-greedy/open",{method:"POST",body:"{}"}),
  env:{SHARIKA_ID_DB:db},
  session:{gameSlug:"monkey-greedy",authUid:"staging-qa-user",gameSessionToken:"C".repeat(43),gameMode:"center"}
 });
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.ok,true);
 assert.equal(payload.round_id,row.round_id);
 assert.equal(payload.status,"open");
 assert.equal(payload.betting_ends_at,row.betting_ends_at);
 assert.ok(Number.isFinite(payload.server_now));
});

test("Monkey Greedy bet endpoint validates balance and persists versioned server bets", async () => {
 const now=Date.now();
 const row={round_id:"qa-round-bets-0001",opened_at:now,betting_ends_at:now+20000,status:"open",version:0,stake:0,bet_count:0,bets_json:"[]"};
 const db={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){
  if(sql.includes("SELECT coins FROM sharika_users"))return {coins:250000};
  if(sql.includes("SELECT round_id,betting_ends_at,status,version"))return row;
  if(sql.includes("SELECT round_id,opened_at"))return {...row,bets_json:JSON.stringify([{target:"steak",amount:1000}]),stake:1000,bet_count:1,version:1};
  return null;
 },async run(){return {meta:{changes:1}};}};}};
 const response=await handleFourGameApi({
  request:new Request("https://games.example/api/new-games/monkey-greedy/bets",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({round_id:row.round_id,bets:[{target:"steak",amount:1000}],version:0})}),
  env:{SHARIKA_ID_DB:db},
  session:{gameSlug:"monkey-greedy",authUid:"staging-qa-user",gameSessionToken:"D".repeat(43),gameMode:"center"}
 });
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.ok,true);
 assert.equal(payload.version,1);
 assert.equal(payload.stake,1000);
 assert.deepEqual(payload.bets,[{target:"steak",amount:1000}]);
});
