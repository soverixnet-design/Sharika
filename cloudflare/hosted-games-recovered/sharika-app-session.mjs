// Same-origin HttpOnly session bridge for the recovered games Worker.
// The raw Sharika game-session token is only ever held in an HttpOnly cookie;
// it is never returned to browser JavaScript, URL parameters, or response JSON.
const COOKIE='__Host-sharika_game_session';
function gameOrigin(env) {
  const value=env?.GAME_ORIGIN||'https://games.sharika.app';
  let parsed;try{parsed=new URL(value)}catch{throw new Error('game_origin_invalid')}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)
    throw new Error('game_origin_invalid');
  return parsed.origin;
}
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const TICKET=/^[A-Za-z0-9_-]{43}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;

export function isRecoveredGameEngineApi(path) {
  return typeof path==='string'&&(
    path==='/api/matches'||path.startsWith('/api/matches/')||
    path==='/api/room-round'||path.startsWith('/api/room-round/')||
    path==='/api/new-games'||path.startsWith('/api/new-games/')||
    path.startsWith('/v1/')
  );
}

export function isTrustedGameEngineRequest(request,env) {
  if(!request||request.headers.get('sec-fetch-site')!=='same-origin')return false;
  let expected;try{expected=gameOrigin(env)}catch{return false}
  const origin=request.headers.get('origin');
  if(origin&&origin!==expected)return false;
  if(!['GET','HEAD'].includes(request.method)&&origin!==expected)return false;
  return true;
}

function json(body,status=200,headers={}) {
  return new Response(JSON.stringify(body),{status,headers:{...JSON_HEADERS,...headers}});
}
function allowedOrigin(request,env,allowMissing=false) {
  let expected;try{expected=gameOrigin(env)}catch{return false}
  const origin=request.headers.get('origin');
  return origin===expected||(allowMissing&&!origin);
}
function cookieValue(request) {
  const raw=request.headers.get('cookie')||'';
  for(const part of raw.split(';')) {
    const item=part.trim();
    if(item.startsWith(COOKIE+'=')) return item.slice(COOKIE.length+1);
  }
  return '';
}
async function sha(value) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function config(env) {
  const origin=env?.SHARIKA_API_ORIGIN,secret=env?.HOSTED_GAME_REDEEM_SECRET;
  let parsed;
  try{parsed=new URL(origin)}catch{throw new Error('sharika_api_not_configured')}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)
    throw new Error('sharika_api_origin_invalid');
  if(typeof secret!=='string'||!/^[\x21-\x7E]{32,256}$/.test(secret))
    throw new Error('hosted_game_service_auth_not_configured');
  return {origin:parsed.origin,secret};
}
async function privateApi(env,path,payload) {
  const {origin,secret}=config(env);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),5000);
  try{
    const init={method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(payload),signal:controller.signal,redirect:'manual'};
    // Prefer a private Cloudflare Service Binding over the public workers.dev
    // hostname. Keep public fetch as a local-test fallback only.
    if(env?.SHARIKA_API&&typeof env.SHARIKA_API.fetch==='function')
      return await env.SHARIKA_API.fetch(new Request(origin+path,init));
    return await fetch(origin+path,init);
  }finally{clearTimeout(timer)}
}

export async function redeemSharikaAppSession({request,env}) {
  if(request.method!=='POST')return json({error:'method_not_allowed'},405);
  if(!allowedOrigin(request,env))return json({error:'origin_not_allowed'},403);
  if(!env?.DB)return json({error:'session_store_unavailable'},503);
  const length=Number(request.headers.get('content-length')||0);
  if(length>2048)return json({error:'request_too_large'},413);
  let body;
  try{const raw=await request.text();if(raw.length>2048)return json({error:'request_too_large'},413);body=JSON.parse(raw)}catch{return json({error:'invalid_json'},400)}
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['launch_ticket','game_slug'].includes(k))||
     typeof body.launch_ticket!=='string'||!TICKET.test(body.launch_ticket)||
     typeof body.game_slug!=='string'||!SLUG.test(body.game_slug))return json({error:'invalid_redemption'},400);
  let upstream;
  try{upstream=await privateApi(env,'/internal/v1/hosted-games/redeem',body)}catch(error){console.error('sharika_redemption_unavailable',error?.name||'Error',error?.message||'');return json({error:'sharika_redemption_unavailable'},503)}
  if(upstream.status!==201){
    const upstreamBody=await upstream.json().catch(()=>({}));
    if(upstreamBody?.error==='service_unauthorized'||upstreamBody?.error==='service_auth_not_configured')
      return json({error:'sharika_service_auth_failed'},502);
    return json({error:upstream.status===401?'launch_ticket_invalid_or_expired':'sharika_redemption_failed'},upstream.status===401?401:503);
  }
  let redeemed;
  try{redeemed=await upstream.json()}catch{return json({error:'sharika_redemption_invalid_response'},502)}
  const ttl=Number(redeemed?.expires_in_seconds);
  if(typeof redeemed?.game_session!=='string'||!TICKET.test(redeemed.game_session)||
     redeemed.game_slug!==body.game_slug||typeof redeemed.auth_uid!=='string'||!redeemed.auth_uid||typeof redeemed.room_id!=='string'||!redeemed.room_id||
     typeof redeemed.table_id!=='string'||!redeemed.table_id||!['room','center'].includes(redeemed.game_mode)||
     !Number.isInteger(ttl)||ttl<1||ttl>1800)return json({error:'sharika_redemption_invalid_response'},502);
  const tokenHash=await sha(redeemed.game_session),now=Math.floor(Date.now()/1000);
  const id=[...crypto.getRandomValues(new Uint8Array(18))].map(x=>x.toString(16).padStart(2,'0')).join('');
  try{
    await env.DB.prepare('INSERT INTO sharika_app_game_sessions(id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(id,tokenHash,redeemed.game_slug,redeemed.auth_uid,redeemed.room_id,redeemed.table_id,redeemed.game_mode,now,now+ttl).run();
  }catch{return json({error:'session_store_write_failed'},503)}
  return json({ok:true,game_slug:redeemed.game_slug,room_id:redeemed.room_id,table_id:redeemed.table_id,expires_in_seconds:ttl},201,{
    'set-cookie':COOKIE+'='+redeemed.game_session+'; Path=/; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=None',
    'vary':'Origin'
  });
}

export async function resolveSharikaAppSession({request,env}) {
  const token=cookieValue(request);
  if(!token||!TICKET.test(token))return {ok:false,status:401,error:'sharika_app_session_required'};
  if(!env?.DB)return {ok:false,status:503,error:'session_store_unavailable'};
  let row;
  try{
    row=await env.DB.prepare('SELECT id,game_slug,auth_uid,room_id,table_id,game_mode,expires_at FROM sharika_app_game_sessions WHERE token_hash=? AND expires_at>? AND revoked_at IS NULL LIMIT 1')
      .bind(await sha(token),Math.floor(Date.now()/1000)).first();
  }catch{return {ok:false,status:503,error:'session_store_unavailable'}}
  if(!row)return {ok:false,status:401,error:'sharika_app_session_invalid'};
  let upstream;
  try{upstream=await privateApi(env,'/internal/v1/hosted-games/session/validate',{game_session:token})}
  catch(error){console.error('sharika_session_validation_unavailable',error?.name||'Error',error?.message||'');return {ok:false,status:503,error:'sharika_session_validation_unavailable'}}
  if(!upstream.ok)return {ok:false,status:401,error:'sharika_app_session_revoked_or_expired'};
  let result;
  try{result=await upstream.json()}catch{return {ok:false,status:502,error:'sharika_session_validation_invalid'}}
  if(result?.valid!==true||result.game_slug!==row.game_slug||result.auth_uid!==row.auth_uid||
     result.room_id!==row.room_id||result.table_id!==row.table_id||!['room','center'].includes(result.game_mode)||
     typeof result.display_name!=='string'||!result.display_name||
     !Number.isSafeInteger(result.public_no)||result.public_no<1||
     !Number.isSafeInteger(result.coins)||result.coins<0)
    return {ok:false,status:401,error:'sharika_app_session_context_mismatch'};
  // gameSessionToken is server-only process memory. Status responses below
  // deliberately project only non-sensitive context and never serialize it.
  return {ok:true,session:Object.freeze({
    gameSlug:row.game_slug,authUid:row.auth_uid,roomId:row.room_id,tableId:row.table_id,
    gameMode:row.game_mode,displayName:result.display_name,publicNo:result.public_no,
    coins:result.coins,gameSessionToken:token
  })};
}

export async function handleSharikaAppSessionStatus({request,env}) {
  if(request.method!=='GET')return json({error:'method_not_allowed'},405);
  if(!allowedOrigin(request,env,true))return json({error:'origin_not_allowed'},403);
  const result=await resolveSharikaAppSession({request,env});
  if(!result.ok)return json({error:result.error},result.status);
  return json({ok:true,game_slug:result.session.gameSlug,room_id:result.session.roomId,table_id:result.session.tableId,game_mode:result.session.gameMode});
}

export async function handleSharikaAppSessionRevoke({request,env}) {
  if(request.method!=='POST')return json({error:'method_not_allowed'},405);
  if(!allowedOrigin(request,env))return json({error:'origin_not_allowed'},403);
  const token=cookieValue(request);
  if(token&&TICKET.test(token)&&env?.DB){
    await env.DB.prepare('UPDATE sharika_app_game_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL')
      .bind(Math.floor(Date.now()/1000),await sha(token)).run().catch(()=>{});
  }
  return json({ok:true},200,{'set-cookie':COOKIE+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None'});
}
