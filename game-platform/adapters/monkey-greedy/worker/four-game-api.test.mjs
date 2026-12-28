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
