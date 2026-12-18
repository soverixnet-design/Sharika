// Partner-authenticated short-lived game launch token endpoint.
// The merchant secret is used only inside this Worker and is never returned.
import { loadLicensedMerchantWallet } from "./commercial-merchants.mjs";
import { issueCommercialGameToken } from "./commercial-game-tokens.mjs";

const enc = new TextEncoder();
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const GAME_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;
const NONCE_RE = /^[a-f0-9]{32,64}$/;

function response(payload,status=200){
  return new Response(JSON.stringify(payload),{status,headers:{
    "content-type":"application/json; charset=utf-8",
    "cache-control":"no-store, private",
    "pragma":"no-cache",
    "x-content-type-options":"nosniff"
  }});
}
function reject(code,status=400){return response({error:code},status);}
function constantTimeEqual(a,b){
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function signature(secret,value){
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=await crypto.subtle.sign("HMAC",key,enc.encode(value));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function readBody(request){
  const declared=Number(request.headers.get("content-length"));
  if(Number.isFinite(declared)&&declared>4096)throw Object.assign(new Error("body_too_large"),{status:413});
  let raw="";
  if(request.body&&typeof request.body.getReader==="function"){
    const reader=request.body.getReader(),decoder=new TextDecoder();
    let bytes=0;
    try{
      while(true){
        const part=await reader.read();
        if(part.done)break;
        bytes+=part.value?.byteLength||0;
        if(bytes>4096){await reader.cancel();throw Object.assign(new Error("body_too_large"),{status:413});}
        raw+=decoder.decode(part.value,{stream:true});
      }
      raw+=decoder.decode();
    }finally{reader.releaseLock();}
  }else raw=await request.text();
  if(raw.length>4096)throw Object.assign(new Error("body_too_large"),{status:413});
  let body;try{body=JSON.parse(raw);}catch{throw Object.assign(new Error("invalid_json"),{status:400});}
  if(!body||typeof body!=="object"||Array.isArray(body))throw Object.assign(new Error("invalid_body"),{status:400});
  return {raw,body};
}

export async function handleCommercialGameTokenRequest({request,env,path}){
  if(path!=="/api/v1/partner/game-token")return null;
  if(request.method!=="POST")return reject("method_not_allowed",405);
  if(request.headers.has("origin"))return reject("server_to_server_only",403);
  if(!env?.DB)return reject("database_unavailable",503);
  try{
    const {raw,body}=await readBody(request);
    const merchantId=request.headers.get("x-soverix-merchant-id")||"";
    const timestamp=request.headers.get("x-soverix-timestamp")||"";
    const nonce=request.headers.get("x-soverix-nonce")||"";
    const supplied=(request.headers.get("x-soverix-signature")||"").replace(/^v1=/,"");
    if(!ID_RE.test(merchantId)||!/^\d{10}$/.test(timestamp)||!NONCE_RE.test(nonce)||!/^([a-f0-9]{64})$/.test(supplied))
      return reject("partner_auth_headers_invalid",401);
    const now=Math.floor(Date.now()/1000);
    if(Math.abs(now-Number(timestamp))>300)return reject("partner_request_timestamp_expired",401);
    const gameId=typeof body.game_id==="string"?body.game_id.trim().toLowerCase():"";
    const playerRef=typeof body.player_ref==="string"?body.player_ref.trim():"";
    if(!GAME_RE.test(gameId)||!ID_RE.test(playerRef))return reject("game_token_request_invalid",400);
    const wallet=await loadLicensedMerchantWallet({db:env.DB,merchantId,gameId,env});
    const expected=await signature(wallet.secret,timestamp+"."+nonce+"."+raw);
    if(!constantTimeEqual(supplied,expected))return reject("partner_signature_invalid",401);
    try{
      await env.DB.prepare(
        "INSERT INTO sharika_commercial_partner_nonces(merchant_id,nonce,expires_at_ms) VALUES(?,?,?)"
      ).bind(merchantId,nonce,(now+600)*1000).run();
    }catch(error){
      if(/UNIQUE constraint|SQLITE_CONSTRAINT/i.test(error?.message||""))return reject("partner_nonce_replayed",409);
      throw error;
    }
    // Best-effort bounded cleanup; authentication does not depend on this query.
    try{await env.DB.prepare("DELETE FROM sharika_commercial_partner_nonces WHERE expires_at_ms<?").bind(Date.now()).run();}catch{}
    const issued=await issueCommercialGameToken({merchantId,playerRef,gameId,env});
    return response({ok:true,merchant_id:merchantId,game_id:gameId,token:issued.token,
      token_type:issued.token_type,expires_in:issued.expires_in},200);
  }catch(error){
    if(["merchant_game_license_inactive","merchant_game_license_not_started","merchant_game_license_expired"].includes(error?.code))return reject(error.code,403);
    if(error?.code==="game_token_signing_unavailable")return reject(error.code,503);
    if(error?.code==="merchant_encryption_keyring_unavailable"||String(error?.code||"").startsWith("merchant_encryption_"))
      return reject("partner_credentials_unavailable",503);
    if(error?.status)return reject(error.message,error.status);
    console.error("commercial_game_token_error",error instanceof Error?error.message:"unknown");
    return reject("partner_token_request_failed",500);
  }
}
