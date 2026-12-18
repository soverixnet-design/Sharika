const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const TICKET=/^[A-Za-z0-9_-]{43}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const sha=async value=>{const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')};
function serviceAuthorized(request,env){
 const expected=env?.HOSTED_GAME_REDEEM_SECRET,header=request.headers.get('authorization')||'';
 if(typeof expected!=='string'||expected.length<32||!header.startsWith('Bearer '))return false;
 const actual=header.slice(7),a=new TextEncoder().encode(actual),b=new TextEncoder().encode(expected);
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 return diff===0;
}
async function readBody(request){
 const raw=await request.text();if(raw.length>2048)throw new Error('request_too_large');
 const body=JSON.parse(raw);
 if(!body||Array.isArray(body)||typeof body!=='object')throw new Error('invalid_body');
 return body;
}
async function redeem(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).some(k=>!['launch_ticket','game_slug'].includes(k))||
   typeof body.launch_ticket!=='string'||!TICKET.test(body.launch_ticket)||
   typeof body.game_slug!=='string'||!SLUG.test(body.game_slug))return json({error:'invalid_redemption'},400);
 if(!env?.DB)return json({error:'database_unavailable'},503);
 const now=Math.floor(Date.now()/1000),ticketHash=await sha(body.launch_ticket);
 let launch;
 try{
  launch=await env.DB.prepare('UPDATE sharika_game_launch_sessions SET consumed_at=? WHERE ticket_hash=? AND game_slug=? AND consumed_at IS NULL AND expires_at>? RETURNING id,game_slug,auth_uid,room_id,table_id,game_mode')
   .bind(now,ticketHash,body.game_slug,now).first();
 }catch{return json({error:'launch_ticket_store_unavailable'},503)}
 if(!launch)return json({error:'launch_ticket_invalid_or_expired'},401);
 let account;
 try{
  account=await env.DB.prepare("SELECT u.auth_uid,u.public_no,u.name,u.coins,u.minor,i.enabled,i.wallet_mode FROM sharika_users u JOIN sharika_game_integrations i ON i.game_slug=? WHERE u.auth_uid=? AND u.status='active' LIMIT 1")
   .bind(launch.game_slug,launch.auth_uid).first();
 }catch{return json({error:'game_session_store_unavailable'},503)}
 if(!account||account.enabled!==1||account.wallet_mode!=='sharika-coins'||Number(account.minor)!==0)
  return json({error:'game_session_not_eligible'},403);
 const gameSession=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0'));
 const token=btoa(String.fromCharCode(...Uint8Array.from(gameSession.map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
 const sessionHash=await sha(token),id=crypto.randomUUID(),ttl=1800;
 const roomId=launch.game_mode==='center'?'center':String(launch.room_id||'');
 if(!roomId||!['room','center'].includes(launch.game_mode)||!launch.table_id)
  return json({error:'launch_ticket_context_invalid'},409);
 try{
  await env.DB.prepare('INSERT INTO sharika_hosted_game_sessions(id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
   .bind(id,launch.id,sessionHash,launch.game_slug,launch.auth_uid,roomId,launch.table_id,launch.game_mode,now,now+ttl).run();
 }catch{return json({error:'game_session_store_write_failed'},503)}
 return json({game_session:token,game_slug:launch.game_slug,auth_uid:launch.auth_uid,room_id:roomId,
  table_id:launch.table_id,game_mode:launch.game_mode,expires_in_seconds:ttl},201);
}
async function validate(request,env){
 if(request.method!=='POST')return json({error:'method_not_allowed'},405);
 let body;try{body=await readBody(request)}catch(e){return json({error:e.message==='request_too_large'?'request_too_large':'invalid_json'},400)}
 if(Object.keys(body).length!==1||typeof body.game_session!=='string'||!TICKET.test(body.game_session))
  return json({error:'invalid_game_session'},400);
 if(!env?.DB)return json({error:'database_unavailable'},503);
 let row;
 try{
  row=await env.DB.prepare("SELECT s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,u.name,u.public_no,u.coins,u.status,u.minor,i.enabled,i.wallet_mode FROM sharika_hosted_game_sessions s JOIN sharika_users u ON u.auth_uid=s.auth_uid JOIN sharika_game_integrations i ON i.game_slug=s.game_slug WHERE s.session_hash=? AND s.expires_at>? AND s.revoked_at IS NULL LIMIT 1")
   .bind(await sha(body.game_session),Math.floor(Date.now()/1000)).first();
 }catch{return json({error:'game_session_store_unavailable'},503)}
 if(!row||row.status!=='active'||row.enabled!==1||row.wallet_mode!=='sharika-coins'||Number(row.minor)!==0)
  return json({valid:false,error:'game_session_invalid'},401);
 return json({valid:true,game_slug:row.game_slug,auth_uid:row.auth_uid,room_id:row.room_id,table_id:row.table_id,
  game_mode:row.game_mode,display_name:row.name||'Sharika Player',public_no:Number(row.public_no)||0,
  coins:Number(row.coins)||0,expires_in_seconds:Math.max(1,Number(row.expires_at)-Math.floor(Date.now()/1000))});
}
export async function handleHostedGameSessionService({request,env,path}){
 if(!path?.startsWith('/internal/v1/hosted-games/'))return null;
 if(env?.SHARIKA_ENV!=='staging')return json({error:'not_found'},404);
 if(!serviceAuthorized(request,env))return json({error:'service_unauthorized'},401);
 if(path==='/internal/v1/hosted-games/redeem')return redeem(request,env);
 if(path==='/internal/v1/hosted-games/session/validate')return validate(request,env);
 return json({error:'not_found'},404);
}
