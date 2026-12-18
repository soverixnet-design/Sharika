import test from "node:test";
import assert from "node:assert/strict";
import { encryptMerchantWalletSecret } from "../src/commercial-wallet-secrets.mjs";
import { issueCommercialGameToken } from "../src/commercial-game-tokens.mjs";
import { handleCommercialGameRuntimeRequest, commercialGameRuntimeScript } from "../src/commercial-game-runtime.mjs";

const merchantId="merchant-runtime-01",gameId="star-fruit",playerRef="partner-player-1001";
const secret="partner-wallet-secret-for-runtime-tests-012345";
const env={COMMERCIAL_GAME_TOKEN_SIGNING_SECRET:"runtime-signing-secret-for-tests-0123456789",COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({v1:Buffer.alloc(32,9).toString("base64")}),COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"v1"};
function db(ciphertext){
 return {prepare(sql){return {bind(){return {async first(){return {merchant_id:merchantId,wallet_origin:"https://wallet.partner.example",verified_host:"wallet.partner.example",status:"active",wallet_secret_ciphertext:ciphertext,wallet_secret_key_version:"v1"}},async run(){return {success:true}}}}}}};
}
test("embed route serves a no-store shell for a validated game slug",async()=>{
 const response=await handleCommercialGameRuntimeRequest({request:new Request("https://games.example/embed/star-fruit"),path:"/embed/star-fruit",env});
 assert.equal(response.status,200);
 assert.match(response.headers.get("content-security-policy"),/frame-ancestors \*/);
 assert.match(await response.text(),/commercial-game-runtime\.js/);
});
test("runtime bootstrap announces readiness but never places token in URL or storage",()=>{
 const script=commercialGameRuntimeScript();
 assert.match(script,/SOVERIX_GAME_READY/);
 assert.match(script,/SOVERIX_GAME_INIT/);
 assert.match(script,/api\/v1\/partner\/game-session/);
 assert.doesNotMatch(script,/localStorage|sessionStorage/);
});
test("session endpoint requires same-origin browser context and rejects missing bearer token",async()=>{
 const response=await handleCommercialGameRuntimeRequest({request:new Request("https://games.example/api/v1/partner/game-session",{method:"POST",headers:{"content-type":"application/json","origin":"https://evil.example"},body:JSON.stringify({game_id:gameId})}),path:"/api/v1/partner/game-session",env:{DB:{}}});
 assert.equal(response.status,403);
 const missing=await handleCommercialGameRuntimeRequest({request:new Request("https://games.example/api/v1/partner/game-session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({game_id:gameId})}),path:"/api/v1/partner/game-session",env:{DB:{}}});
 assert.equal(missing.status,401);
});
test("session endpoint validates token scope and rechecks merchant licence",async()=>{
 const encrypted=await encryptMerchantWalletSecret({merchantId,secret,env});
 const issued=await issueCommercialGameToken({merchantId,playerRef,gameId,env});
 const response=await handleCommercialGameRuntimeRequest({request:new Request("https://games.example/api/v1/partner/game-session",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+issued.token,"origin":"https://games.example","sec-fetch-site":"same-origin"},body:JSON.stringify({game_id:gameId})}),path:"/api/v1/partner/game-session",env:{...env,DB:db(encrypted.ciphertext)}});
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.session.merchantId,merchantId);
 assert.equal(result.session.playerRef,playerRef);
 assert.equal(result.session.gameId,gameId);
 assert.ok(result.session.expiresAt>=Math.floor(Date.now()/1000)+295);
 assert.equal(JSON.stringify(result).includes(secret),false);
});
