import test from "node:test";
import assert from "node:assert/strict";
import { createCommercialGameWallet } from "../src/commercial-game-wallet.mjs";

const merchantId="merchant-bridge-01",playerRef="partner-player-1001",gameId="star-fruit";
const secret="partner-wallet-secret-for-bridge-tests-012345";
const env={COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({v1:Buffer.alloc(32,7).toString("base64")}),COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"v1"};
function db(){
 return {prepare(sql){return {bind(){return {async first(){return {merchant_id:merchantId,wallet_origin:"https://wallet.partner.example",verified_host:"wallet.partner.example",status:"active",wallet_secret_ciphertext:"unused",wallet_secret_key_version:"v1"}}}}}}};
}
// Replace only the merchant resolver boundary with a real encrypted record via module setup.
import { encryptMerchantWalletSecret } from "../src/commercial-wallet-secrets.mjs";
const enc=async()=>encryptMerchantWalletSecret({merchantId,secret,env});
function makeDb(ciphertext){
 return {prepare(){return {bind(){return {async first(){return {merchant_id:merchantId,wallet_origin:"https://wallet.partner.example",verified_host:"wallet.partner.example",status:"active",wallet_secret_ciphertext:ciphertext,wallet_secret_key_version:"v1"}}}}}}};
}
async function sign(value){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return [...new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function fixedNow(){return 1800000000000;}
test("server bridge scopes every operation to verified token claims and merchant wallet",async()=>{
 const encrypted=await enc(),calls=[];
 const bridge=await createCommercialGameWallet({db:makeDb(encrypted.ciphertext),env,claims:{merchantId,playerRef,gameId},now:fixedNow,
  fetchImpl:async(url,init)=>{
   const body=JSON.parse(init.body);calls.push({url,body});
   const result={ok:true,merchant_id:merchantId,idempotency_key:body.idempotency_key,
    transaction_id:"wallet-txn-0001",balance:9500,currency:"COIN"};
   const raw=JSON.stringify(result),timestamp=String(Math.floor(fixedNow()/1000));
   return new Response(raw,{status:200,headers:{"x-wallet-timestamp":timestamp,"x-wallet-signature":"v1="+await sign(timestamp+"."+raw)}});
  }});
 await bridge.debit({roundId:"round-0001",amount:500,idempotencyKey:"debit-round-0001"});
 await bridge.credit({roundId:"round-0001",amount:1000,idempotencyKey:"credit-round-0001"});
 await bridge.refund({roundId:"round-0001",amount:500,idempotencyKey:"refund-round-0001",originalDebitKey:"debit-round-0001"});
 assert.deepEqual(calls.map(x=>x.url),["https://wallet.partner.example/v1/wallet/debit","https://wallet.partner.example/v1/wallet/credit","https://wallet.partner.example/v1/wallet/refund"]);
 assert.equal(calls[0].body.player_ref,playerRef);
 assert.equal(calls[0].body.game_id,gameId);
 assert.equal(calls[2].body.original_debit_key,"debit-round-0001");
});
test("rejects malformed claims, amounts, rounds and missing refund linkage before wallet calls",async()=>{
 const encrypted=await enc(),bridge=await createCommercialGameWallet({db:makeDb(encrypted.ciphertext),env,claims:{merchantId,playerRef,gameId},now:fixedNow,fetchImpl:async()=>{throw Error("must not call")}});
 await assert.rejects(()=>createCommercialGameWallet({db:makeDb(encrypted.ciphertext),env,claims:{merchantId,playerRef,gameId:"../bad"}}),/commercial_game_claims_invalid/);
 await assert.rejects(()=>bridge.debit({roundId:"round-0001",amount:0,idempotencyKey:"debit-round-0001"}),/commercial_game_amount_invalid/);
 await assert.rejects(()=>bridge.refund({roundId:"round-0001",amount:100,idempotencyKey:"refund-round-0001"}),/commercial_game_idempotency_key_invalid/);
});
