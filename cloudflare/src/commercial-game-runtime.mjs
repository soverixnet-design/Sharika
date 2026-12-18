import {handleCommercialFruitRoyaleApiRequest} from "./commercial-fruit-royale-api.mjs";
// Embedded runtime bootstrap. It does not contain game code or wallet logic.
// Keep partner sessions fail-closed until a real bundle and merchant-wallet lifecycle are registered.
export function commercialGameRuntimeScript(){
return `(()=>{"use strict";
const path=location.pathname.split("/").filter(Boolean);
const gameId=path.length===2&&path[0]==="embed"?path[1]:"";
const send=(type,extra={})=>{try{parent.postMessage({type,gameId,...extra},"*")}catch{}};
let initialized=false;
window.addEventListener("message",async event=>{
 if(initialized||event.source!==parent||!event.data||typeof event.data!=="object")return;
 if(event.data.type!=="SOVERIX_GAME_INIT"||event.data.gameId!==gameId)return;
 if(!/^https:\\/\\//.test(event.origin)||event.origin==="null")return;
 const token=event.data.playerToken;
 if(typeof token!=="string"||token.length<32||token.length>4096){send("SOVERIX_GAME_ERROR",{code:"invalid_launch_token"});return;}
 initialized=true;
 try{
  const response=await fetch("/api/v1/partner/game-session",{method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({game_id:gameId}),credentials:"same-origin",cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true)throw new Error(data.error||"game_session_rejected");
  window.dispatchEvent(new CustomEvent("soverix:game-session",{detail:Object.freeze(data.session)}));
  document.documentElement.dataset.soverixGameState="authenticated";
  send("SOVERIX_GAME_SESSION_READY",{gameId});
 }catch(error){send("SOVERIX_GAME_ERROR",{code:String(error&&error.message||"game_session_rejected").slice(0,80)});}
},{capture:true});
send("SOVERIX_GAME_READY");
})();`;
}
export async function handleCommercialGameRuntimeRequest({request,path,env}){
 const fruitApi=await handleCommercialFruitRoyaleApiRequest({request,path,env});
 if(fruitApi)return fruitApi;
 if(path==="/commercial-game-runtime.js"){
  if(request.method!=="GET")return new Response("Method Not Allowed",{status:405});
  return new Response(commercialGameRuntimeScript(),{headers:{"content-type":"application/javascript; charset=utf-8","cache-control":"public, max-age=300","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'"}});
 }
 const match=path.match(/^[/]embed[/]([a-z0-9][a-z0-9-]{1,79})$/);
 if(match){
  if(request.method!=="GET")return new Response("Method Not Allowed",{status:405});
  const html="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><title>Soverix Game</title><style>html,body{margin:0;width:100%;height:100%;background:#101014;color:#fff;font:14px system-ui}main{height:100%;display:grid;place-items:center}p{opacity:.7}</style></head><body><main><p id=\"status\">This game is not yet enabled for partner play.</p></main><script src=\"/commercial-game-runtime.js\" defer></script></body></html>";
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors *; base-uri 'none'; form-action 'none'"}});
 }
 if(path==="/api/v1/partner/game-session"){
  if(request.method!=="POST")return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const origin=request.headers.get("origin");
  const fetchSite=request.headers.get("sec-fetch-site");
  if((origin&&origin!==new URL(request.url).origin)||(fetchSite&&fetchSite!=="same-origin"))return new Response(JSON.stringify({error:"same_origin_required"}),{status:403,headers:{"content-type":"application/json","cache-control":"no-store"}});
  if(!env?.DB)return new Response(JSON.stringify({error:"database_unavailable"}),{status:503,headers:{"content-type":"application/json","cache-control":"no-store"}});
  try{
   const auth=request.headers.get("authorization")||"";
   const token=auth.startsWith("Bearer ")?auth.slice(7):"";
   if(!token||token.length>4096)throw Object.assign(new Error("game_token_required"),{status:401});
   const reader=request.body?.getReader?.();
   let raw="",bytes=0;
   if(reader){
    const decoder=new TextDecoder();
    try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value?.byteLength||0;if(bytes>1024){await reader.cancel();throw Object.assign(new Error("invalid_game_session_request"),{status:400});}raw+=decoder.decode(part.value,{stream:true});}raw+=decoder.decode();}
    finally{reader.releaseLock();}
   }else raw=await request.text();
   if(raw.length>1024)throw Object.assign(new Error("invalid_game_session_request"),{status:400});
   let body;try{body=JSON.parse(raw)}catch{throw Object.assign(new Error("invalid_game_session_request"),{status:400})}
   const gameId=typeof body?.game_id==="string"?body.game_id:"";
   if(!/^[a-z0-9][a-z0-9-]{1,79}$/.test(gameId))throw Object.assign(new Error("invalid_game_session_request"),{status:400});
   const {verifyCommercialGameToken}=await import("./commercial-game-tokens.mjs");
   const claims=await verifyCommercialGameToken({token,env,expectedGameId:gameId});
   const {loadLicensedMerchantWallet}=await import("./commercial-merchants.mjs");
   await loadLicensedMerchantWallet({db:env.DB,merchantId:claims.merchantId,gameId:claims.gameId,env});
   // Authentication and licensing alone do not make a game playable. No commercial
   // bundle is currently mounted here, and game routes still settle against Sharika
   // wallet APIs. Never tell the partner SDK that a playable session is ready.
   throw Object.assign(new Error("commercial_game_bundle_unavailable"),{status:503,code:"commercial_game_bundle_unavailable"});
  }catch(error){const status=error?.status||(["game_token_signing_unavailable"].includes(error?.code)?503:401);return new Response(JSON.stringify({error:error?.code||error?.message||"game_session_rejected"}),{status,headers:{"content-type":"application/json","cache-control":"no-store"}})}
 }
 return null;
}
