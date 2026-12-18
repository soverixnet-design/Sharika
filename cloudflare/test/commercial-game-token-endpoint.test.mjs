import test from "node:test";
import assert from "node:assert/strict";
import { encryptMerchantWalletSecret } from "../src/commercial-wallet-secrets.mjs";
import { handleCommercialGameTokenRequest } from "../src/commercial-game-token-endpoint.mjs";
import { verifyCommercialGameToken } from "../src/commercial-game-tokens.mjs";

const merchantId="merchant-partner-01";
const gameId="star-fruit";
const secret="partner-wallet-secret-for-tests-0123456789";
const tokenSecret="commercial-game-token-signing-secret-for-tests-123";
const aesKey=Buffer.alloc(32,7).toString("base64");
const env={
  COMMERCIAL_MERCHANT_ENCRYPTION_KEYS_JSON:JSON.stringify({v1:aesKey}),
  COMMERCIAL_MERCHANT_ENCRYPTION_KEY_VERSION:"v1",
  COMMERCIAL_GAME_TOKEN_SIGNING_SECRET:tokenSecret
};
function fakeDb(ciphertext){
  const used=new Set();
  return {
    prepare(sql){
      return {
        bind(...args){
          return {
            async first(){
              if(sql.includes("FROM sharika_commercial_merchants"))return {
                merchant_id:merchantId,wallet_origin:"https://wallet.partner.example",
                verified_host:"wallet.partner.example",status:"active",
                wallet_secret_ciphertext:ciphertext,wallet_secret_key_version:"v1"
              };
              return null;
            },
            async run(){
              if(sql.includes("INSERT INTO sharika_commercial_partner_nonces")){
                const key=args[0]+":"+args[1];
                if(used.has(key))throw new Error("UNIQUE constraint failed");
                used.add(key);
              }
              return {success:true};
            }
          };
        }
      };
    }
  };
}
async function sign(value){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value));
  return [...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function requestFor({nonce="a".repeat(32),badSignature=false}={}){
  const body=JSON.stringify({game_id:gameId,player_ref:"partner-player-1001"});
  const timestamp=String(Math.floor(Date.now()/1000));
  const signature=await sign(timestamp+"."+nonce+"."+body);
  return new Request("https://api.soverix.example/api/v1/partner/game-token",{
    method:"POST",headers:{
      "content-type":"application/json","x-soverix-merchant-id":merchantId,
      "x-soverix-timestamp":timestamp,"x-soverix-nonce":nonce,
      "x-soverix-signature":"v1="+(badSignature?"0".repeat(64):signature)
    },body
  });
}

test("issues a scoped token only after signed partner request and active licence lookup",async()=>{
  const encrypted=await encryptMerchantWalletSecret({merchantId,secret,env});
  const db=fakeDb(encrypted.ciphertext);
  const response=await handleCommercialGameTokenRequest({request:await requestFor(),env:{...env,DB:db},path:"/api/v1/partner/game-token"});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.ok,true);
  assert.equal(result.expires_in,300);
  const claims=await verifyCommercialGameToken({token:result.token,env,expectedMerchantId:merchantId,expectedGameId:gameId});
  assert.equal(claims.playerRef,"partner-player-1001");
});

test("rejects invalid HMAC signatures without issuing a token",async()=>{
  const encrypted=await encryptMerchantWalletSecret({merchantId,secret,env});
  const response=await handleCommercialGameTokenRequest({request:await requestFor({badSignature:true}),env:{...env,DB:fakeDb(encrypted.ciphertext)},path:"/api/v1/partner/game-token"});
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,"partner_signature_invalid");
});

test("rejects replayed partner nonces",async()=>{
  const encrypted=await encryptMerchantWalletSecret({merchantId,secret,env});
  const db=fakeDb(encrypted.ciphertext);
  const request=await requestFor({nonce:"b".repeat(32)});
  const first=await handleCommercialGameTokenRequest({request,env:{...env,DB:db},path:"/api/v1/partner/game-token"});
  assert.equal(first.status,200);
  const replay=await handleCommercialGameTokenRequest({request:await requestFor({nonce:"b".repeat(32)}),env:{...env,DB:db},path:"/api/v1/partner/game-token"});
  assert.equal(replay.status,409);
  assert.equal((await replay.json()).error,"partner_nonce_replayed");
});

test("ignores unrelated routes and rejects non-POST requests",async()=>{
  assert.equal(await handleCommercialGameTokenRequest({request:new Request("https://api.example/other"),env:{},path:"/other"}),null);
  const response=await handleCommercialGameTokenRequest({request:new Request("https://api.example/api/v1/partner/game-token"),env:{DB:{}},path:"/api/v1/partner/game-token"});
  assert.equal(response.status,405);
});
