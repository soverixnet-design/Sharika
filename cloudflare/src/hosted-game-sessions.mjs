// Server-to-server, one-use redemption of a Sharika hosted-game launch ticket.
// This endpoint is deliberately separate from Firebase/browser routes.
const JSON_HEADERS={
 'content-type':'application/json; charset=utf-8',
 'cache-control':'no-store',
 'x-content-type-options':'nosniff'
};
function response(body,status){
 return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
}
function base64url(bytes){
 let binary='';
 for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function sha256Hex(value){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function safeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 let diff=a.length^b.length;
 const length=Math.max(a.length,b.length);
 for(let i=0;i<length;i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
 return diff===0;
}
async function readBody(request){
 const length=Number(request.headers.get('content-length')||0);
 if(length>2048)throw new Error('request_too_large');
 const raw=await request.text();
 if(raw.length>2048)throw new Error('request_too_large');
 let body;
 try{body=JSON.parse(raw)}catch(_){throw new Error('invalid_json')}
 if(!body||Array.isArray(body)||typeof body!=='object')throw new Error('invalid_json');
 return body;
}

export async function handleHostedGameRedeem({request,env}){
 if(request.method!=='POST')return response({error:'method_not_allowed'},405);
 if(!env?.DB)return response({error:'database_unavailable'},503);
 const configured=env.HOSTED_GAME_REDEEM_SECRET;
 if(typeof configured!=='string'||configured.length<32||configured.length>256)
  return response({error:'service_auth_not_configured'},503);
 const authorization=request.headers.get('authorization')||'';
 const match=/^Bearer ([\x21-\x7E]{32,256})$/.exec(authorization);
 if(!match||!safeEqual(match[1],configured))
  return response({error:'service_unauthorized'},401);
 let body;
 try{body=await readBody(request)}catch(error){
  return response({error:error.message},400);
 }
 if(Object.keys(body).some(key=>!['launch_ticket','game_slug'].includes(key)))
  return response({error:'invalid_redemption'},400);
 const ticket=body.launch_ticket,slug=body.game_slug;
 if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket)||
    typeof slug!=='string'||!/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug))
  return response({error:'invalid_redemption'},400);
 const now=Math.floor(Date.now()/1000);
 const ticketHash=await sha256Hex(ticket);
 const sessionToken=base64url(crypto.getRandomValues(new Uint8Array(32)));
 const sessionHash=await sha256Hex(sessionToken);
 const sessionId=base64url(crypto.getRandomValues(new Uint8Array(18)));
 const sessionExpires=now+1800;
 let redeemed;
 try{
  // The unique launch_session_id constraint is the atomic one-use gate.
  // INSERT..SELECT also rechecks active user, enabled integration, Sharika
  // wallet mode and room membership at redemption time.
  redeemed=await env.DB.prepare(
   'INSERT OR IGNORE INTO sharika_hosted_game_sessions('+
   'id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,'+
   'game_mode,created_at,expires_at) '+
   'SELECT ?,l.id,?,?,l.auth_uid,l.room_id,l.table_id,l.game_mode,?,? FROM sharika_game_launch_sessions l '+
   'JOIN sharika_game_integrations i ON i.game_slug=l.game_slug '+
   'JOIN sharika_users u ON u.auth_uid=l.auth_uid '+
   'JOIN sharika_room_members m ON m.room_id=l.room_id AND m.user_id=l.auth_uid '+
   'WHERE l.ticket_hash=? AND l.game_slug=? AND l.expires_at>? '+
   'AND i.enabled=1 AND i.wallet_mode=\'sharika-coins\' '+
   'AND u.status=\'active\' AND l.game_mode=\'room\' AND l.consumed_at IS NULL '+
   'AND NOT EXISTS(SELECT 1 FROM sharika_hosted_game_sessions s WHERE s.launch_session_id=l.id) '+
   'RETURNING id,game_slug,room_id,table_id,game_mode,expires_at'
  ).bind(sessionId,sessionHash,slug,now,sessionExpires,ticketHash,slug,now).first();
 }catch(_){
  return response({error:'redemption_unavailable'},503);
 }
 if(!redeemed)return response({error:'ticket_invalid_expired_or_replayed'},401);
 return response({
  game_session:sessionToken,
  game_slug:redeemed.game_slug,
  room_id:redeemed.room_id,
  table_id:redeemed.table_id,
  game_mode:redeemed.game_mode,
  expires_in_seconds:Math.max(0,Number(redeemed.expires_at)-now)
 },201);
}


export async function handleHostedGameSessionValidate({request,env}){
 if(request.method!=='POST')return response({error:'method_not_allowed'},405);
 if(!env?.DB)return response({error:'database_unavailable'},503);
 const configured=env.HOSTED_GAME_REDEEM_SECRET;
 if(typeof configured!=='string'||configured.length<32||configured.length>256)
  return response({error:'service_auth_not_configured'},503);
 const authorization=request.headers.get('authorization')||'';
 const match=/^Bearer ([\\x21-\\x7E]{32,256})$/.exec(authorization);
 if(!match||!safeEqual(match[1],configured))
  return response({error:'service_unauthorized'},401);
 let body;
 try{body=await readBody(request)}catch(error){
  return response({error:error.message},400);
 }
 if(Object.keys(body).some(key=>key!=='game_session')||
    typeof body.game_session!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.game_session))
  return response({error:'invalid_game_session'},400);
 const now=Math.floor(Date.now()/1000);
 const sessionHash=await sha256Hex(body.game_session);
 let session;
 try{
  session=await env.DB.prepare(
   'SELECT s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at '+
   'FROM sharika_hosted_game_sessions s '+
   'JOIN sharika_game_integrations i ON i.game_slug=s.game_slug '+
   'JOIN sharika_users u ON u.auth_uid=s.auth_uid '+
   'JOIN sharika_room_members m ON m.room_id=s.room_id AND m.user_id=s.auth_uid '+
   'WHERE s.session_hash=? AND s.expires_at>? AND s.revoked_at IS NULL '+
   'AND i.enabled=1 AND i.wallet_mode=\\'sharika-coins\\' AND u.status=\\'active\\' '+
   'AND s.game_mode=\\'room\\' LIMIT 1'
  ).bind(sessionHash,now).first();
 }catch(_){
  return response({error:'session_validation_unavailable'},503);
 }
 if(!session)return response({error:'game_session_invalid_expired_or_revoked'},401);
 return response({
  valid:true,
  game_slug:session.game_slug,
  auth_uid:session.auth_uid,
  room_id:session.room_id,
  table_id:session.table_id,
  game_mode:session.game_mode,
  expires_in_seconds:Math.max(0,Number(session.expires_at)-now)
 },200);
}
