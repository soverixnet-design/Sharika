// Private Sharika Game Center staging worker. Separate from existing public
// game website until the authenticated Android launch flow is tested.
import oldGameSite from './index.mjs';
import {handlePrivateCenter,centerPublished} from '../../cloudflare/src/private-center.mjs';
import {readGiftRankings} from '../../cloudflare/src/admin.mjs';
import {readCenterRankings} from '../../cloudflare/src/center-rankings.mjs';
import {handleEventApp} from '../../cloudflare/src/events.mjs';
import {readMemberCountry,eventAudienceAllows} from '../../cloudflare/src/event-audience.mjs';
const hdr={
  'cache-control':'private, no-store',
  'x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer',
  'x-frame-options':'DENY'
};
const json=(value,status=200)=>new Response(JSON.stringify(value),{
  status,headers:{...hdr,'content-type':'application/json; charset=utf-8'}
});
const enc=new TextEncoder();
// Proxy only public GET/HEAD assets from the existing first-party game host
// when this Worker has no bundled ASSETS binding. Never forward private cookies,
// Authorization, Origin, or Referer to that separate host.
async function fetchGameSite(req,env){
 const source=new URL(req.url);
 // Recovered game pages and their catalog live on the R2-backed
 // first-party game host (games.sharika.app), not the separate staging shell.
 // Keep the private shell and local event artwork on this Worker's ASSETS.
 if(source.pathname==='/api/catalog')return oldGameSite.fetch(req,env);
 const recovered=source.pathname.startsWith('/games/');
 if(!recovered&&env.ASSETS&&typeof env.ASSETS.fetch==='function')return oldGameSite.fetch(req,env);
 const origin='https://games.sharika.app';
 const target=new URL(source.pathname+source.search,origin);
 const headers=new Headers();
 for(const name of ['accept','accept-language','range','if-none-match','if-modified-since'])
  if(req.headers.has(name))headers.set(name,req.headers.get(name));
 const proxyRequest=new Request(target.href,{method:req.method,headers,redirect:'manual'});
 if(recovered&&env.GAMES_SITE&&typeof env.GAMES_SITE.fetch==='function')return env.GAMES_SITE.fetch(proxyRequest);
 return fetch(proxyRequest);
}
const randomToken=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
 .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),
 c=>c.toString(16).padStart(2,'0')).join('');
const cookieToken=req=>{
 const raw=req.headers.get('cookie')||'';
 return raw.match(/(?:^|;\s*)__Host-sh_center=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1]||'';
};
async function session(db,req){
 const token=cookieToken(req);if(!token)return null;
 const digest=await sha(token);
 const row=await db.prepare('SELECT s.auth_uid,s.expires_at_ms FROM sharika_center_browser_sessions s '+
  'JOIN sharika_users u ON u.auth_uid=s.auth_uid AND u.status=\'active\' '+
  'WHERE s.session_sha256=? AND s.revoked_at_ms IS NULL AND s.expires_at_ms>?')
  .bind(digest,Date.now()).first();
 return row?.auth_uid||null;
}
function gameForPath(path){
 // Directory aliases and all nested game assets must honor the same gate.
 for(const [prefix,id] of [['/games/royal-slots','royal-slots'],
   ['/games/greedy-wheel','greedy-wheel'],
   ['/games/fruit-royale','fruit-royale']]){
   if(path===prefix||path.startsWith(prefix+'/'))return id;
 }
 // A direct link to a hidden game's entry HTML must never launch.
 const hostedEntry=/^\/games\/([a-z0-9-]+)\/index\.html$/.exec(path);
 const hostedIds=new Set(['lantern','star-77','star-777','star-777-pro','star-domino-1','star-domino-2','star-domino-3',
 'star-food','star-football-1','star-football-2','star-football-3','star-forest-1','star-forest-2','star-forest-3',
 'star-fruit','star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','star-lion','star-ludo-1','star-ludo-2','star-ludo-3',
 'star-monkey-1','star-monkey-2','star-monkey-3','star-orbit-1','star-orbit-2','star-orbit-3',
 'star-racing-1','star-racing-2','star-racing-3','star-rocket','star-royal-1','star-royal-2','star-royal-3','star-tp','star-tpjp']);
 if(hostedEntry&&hostedIds.has(hostedEntry[1]))return hostedEntry[1];
 const known={
  '/games/royal-slots/index.html':'royal-slots',
  '/games/original-games/royal-ace-deluxe.html':'royal-ace',
  '/games/original-games/cleopatra-slot.html':'cleopatra',
  '/games/original-games/greedy-classic.html':'greedy-classic',
  '/games/original-games/greedybaby.html':'greedybaby',
  '/games/original-games/greedybaby':'greedybaby',
  '/games/original-games/food-wheel-deluxe.html':'food-deluxe',
  '/games/original-games/sovera-gaddy-game.html':'sovera-gaddy',
  '/games/original-games/sovera-food-wheel.html':'sovera-food',
  '/games/original-games/night-food-wheel.html':'night-food',
  '/games/greedy-wheel/index.html':'greedy-wheel',
  '/games/fruit-royale/index.html':'fruit-royale',
  '/games/original-games/jackpot-fruit.html':'jackpot-fruit'
 };
 return Object.prototype.hasOwnProperty.call(known,path)?known[path]:null;
}
function sameOriginWrite(req,url){
 return req.headers.get('origin')===url.origin &&
  req.headers.get('x-sharika-center')==='1';
}
async function catalog(db){
 const [published,integrations]=await Promise.all([
  db.prepare('SELECT p.id FROM sharika_center_publishing p JOIN sharika_game_catalog c ON p.id=c.id '+
   'WHERE p.kind=\'game\' AND p.published=1 AND c.enabled=1').all(),
  // Include every known integration in the source catalog. The authenticated
  // manifest below decides whether each card is launchable or Coming Soon.
  db.prepare('SELECT game_slug AS id FROM sharika_game_integrations').all()
 ]);
 return new Set([...(published.results||[]),...(integrations.results||[])].map(x=>x.id));
}

async function redeemCenterTicket(db,ticket){
 const hash=await sha(ticket),now=Date.now();
 const redeemed=await db.prepare('UPDATE sharika_center_launch_tickets '+
  'SET redeemed_at_ms=? WHERE token_sha256=? AND redeemed_at_ms IS NULL '+
  'AND expires_at_ms>? RETURNING auth_uid').bind(now,hash,now).first();
 if(!redeemed?.auth_uid)return null;
 const token=randomToken(),digest=await sha(token);
 await db.prepare('INSERT INTO sharika_center_browser_sessions('+
  'session_sha256,auth_uid,created_at_ms,expires_at_ms) VALUES(?,?,?,?)')
  .bind(digest,redeemed.auth_uid,now,now+1800000).run();
 return token;
}
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(path==='/health')return json({ok:true,private_center:true,public_game_access:true,public_access_mode:'read-only-preview'});
 if(!env.DB)return json({error:'center_not_configured'},503);
 if(path==='/session/redeem'&&req.method==='POST'){
  if(req.headers.get('origin')!==url.origin)return json({error:'origin_forbidden'},403);
  let body;
  try{
   const raw=await req.text();
   if(raw.length>2048)return json({error:'request_too_large'},413);
   body=JSON.parse(raw);
  }catch(_){return json({error:'invalid_json'},400)}
  if(!body||Array.isArray(body)||typeof body!=='object'||
     Object.keys(body).some(key=>key!=='ticket')||
     typeof body.ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.ticket))
   return json({error:'ticket_required'},400);
  const token=await redeemCenterTicket(env.DB,body.ticket);
  if(!token)return json({error:'ticket_invalid_or_expired'},401);
  return new Response(JSON.stringify({ok:true}),{status:201,headers:{
   ...hdr,'content-type':'application/json; charset=utf-8',
   'set-cookie':'__Host-sh_center='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800'
  }});
 }
 if(path==='/session'&&req.method==='GET'){
  const ticket=url.searchParams.get('ticket')||'';
  if(!/^[A-Za-z0-9_-]{43}$/.test(ticket))return json({error:'ticket_required'},401);
  const token=await redeemCenterTicket(env.DB,ticket);
  if(!token)return json({error:'ticket_invalid_or_expired'},401);
  const view=url.searchParams.get('view')==='room'?'&view=room':'';
  const game=url.searchParams.get('game')||'';
  const roomGame=view&&/^[a-z0-9-]{1,48}$/.test(game)?'&game='+game:'';
  const eventsRequested=url.searchParams.get('tab')==='events';
  const eventId=/^[1-9][0-9]{0,10}$/.test(url.searchParams.get('event')||'')?
   url.searchParams.get('event'):null;
  const redirect=eventsRequested?
   url.origin+'/center.html?tab=events'+(eventId?'&event='+eventId:''):
   url.origin+'/?surface=app'+view+roomGame;
  return new Response(null,{status:303,headers:{
   ...hdr,'location':redirect,
   'set-cookie':'__Host-sh_center='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800'
  }});
 }
 // Public Preview is deliberately read-only: expose the shell, static UI
 // assets and published catalog only. Game HTML, launch sessions, wallet,
 // rankings, member data and all mutations remain behind the login gate.
 const previewStatic=/^\/(?:assets|styles|scripts)\//.test(path)||
  /^\/(?:[^/]+)\.(?:js|css|png|jpe?g|webp|svg|gif|ico|woff2?|ttf|json)$/.test(path);
 const publicPreview=['/','/index.html','/api/catalog'].includes(path)||(previewStatic&&path!=='/practice.js');
 if(publicPreview&&['GET','HEAD'].includes(req.method)){
  if(path==='/api/catalog'){
   const originResult=await fetchGameSite(req,env);
   if(!originResult.ok)return json({error:'catalog_unavailable'},503);
   const raw=await originResult.json(),shown=await catalog(env.DB);
   const source=Array.isArray(raw.games)?raw.games:[];
   const byId=new Map(source.filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x]));
   const integrations=await env.DB.prepare(
    "SELECT i.game_slug AS id,i.game_name AS name,i.launch_path AS asset " +
    "FROM sharika_game_integrations i " +
    "JOIN sharika_game_catalog c ON c.id=i.game_slug AND c.enabled=1 " +
    "JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game' AND p.published=1 " +
    "ORDER BY i.game_name,i.game_slug").all();
   for(const item of integrations.results||[]){
    if(!shown.has(item.id)||byId.has(item.id))continue;
    byId.set(item.id,{id:item.id,name:item.name,asset:item.asset,
     category:'Sharika Room',requiresSharikaCoins:true});
   }
   return json({games:[...byId.values()].filter(x=>shown.has(x.id)),
    virtual_only:true,browser_demo:false,requires_sharika_app:true,preview_only:true});
  }
  const result=await fetchGameSite(req,env);
  const headers=new Headers(result.headers);
  Object.entries(hdr).forEach(([k,v])=>headers.set(k,v));
  headers.set('cache-control','public,max-age=300');
  if(path==='/'||path==='/index.html'){
   let markup=await result.text();
   markup=markup.replace('</body>',
    '<div id="sharika-preview-notice" role="status" style="position:fixed;z-index:99999;left:12px;right:12px;bottom:12px;padding:12px 16px;border-radius:12px;background:#10251e;color:#fff;text-align:center;font:600 14px system-ui;box-shadow:0 4px 24px #0005">PUBLIC PREVIEW · Browse games · Sign in to Sharika to play</div></body>');
   return new Response(req.method==='HEAD'?null:markup,{status:result.status,headers});
  }
  return new Response(req.method==='HEAD'?null:result.body,{status:result.status,headers});
 }
 const uid=await session(env.DB,req);
 if(!uid)return json({error:'private_center_login_required'},401);
 if(path==='/logout'&&req.method==='POST'){
  if(!sameOriginWrite(req,url))return json({error:'origin_forbidden'},403);
  await env.DB.prepare('UPDATE sharika_center_browser_sessions SET revoked_at_ms=? '+
   'WHERE session_sha256=?').bind(Date.now(),await sha(cookieToken(req))).run();
  return new Response(null,{status:204,headers:{
    ...hdr,'set-cookie':'__Host-sh_center=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'}});
 }
 // The Royal artwork endpoints must not let logged-in members enumerate
 // hidden or country-ineligible events through their static SVG URLs.
 const art=/^\/event-banners\/event-(3|4|5|6|7|8|9|10|11|12|13)\.svg$/.exec(path);
 if(art){
  if(!['GET','HEAD'].includes(req.method))return json({error:'method_not_allowed'},405);
  const id=Number(art[1]),now=new Date().toISOString();
  if(!await centerPublished(env.DB,'module','events')||
     !await centerPublished(env.DB,'event','event:'+id))
    return json({error:'event_hidden'},404);
  const event=await env.DB.prepare(
   'SELECT status,starts_at,ends_at,country_code FROM sharika_events WHERE id=?'
  ).bind(id).first();
  if(!event||event.status!=='published'||event.ends_at<=now||
     !eventAudienceAllows(event.country_code,await readMemberCountry(env.DB,uid)))
    return json({error:'event_hidden'},404);
  // Use the same ASSETS-aware fallback as the rest of the private site.
  // Staging currently has no ASSETS binding, so this avoids Worker Error 1101.
  const file=await fetchGameSite(req,env);
  const h=new Headers(file.headers);
  Object.entries(hdr).forEach(([key,value])=>h.set(key,value));
  h.set('content-type','image/svg+xml; charset=utf-8');
  h.set('content-security-policy',"default-src 'none'; style-src 'none'; sandbox");
  return new Response(req.method==='HEAD'?null:file.body,{status:file.status,headers:h});
 }
 const eventEndpoint=/^\/api\/center\/events\/([1-9][0-9]{0,10})\/(ranking|banner)$/.exec(path);
 if(path.startsWith('/api/center/')&&!eventEndpoint&&
    !['/api/center/rankings','/api/center/wallet','/api/center/gifts'].includes(path)){
  if(req.method!=='GET'&&!sameOriginWrite(req,url))
    return json({error:'origin_forbidden'},403);
  const sub='/api/v1/center/'+path.slice('/api/center/'.length);
  // The dedicated Sharika Admin Panel owns all admin routes.
  // The member website exposes ONLY its read-only manifest.
  const allowed=sub==='/api/v1/center/manifest';
  if(!allowed)return json({error:'route_not_allowed'},404);
  // The authenticated user comes exclusively from a server-created session.
  return handlePrivateCenter({request:req,path:sub,db:env.DB,uid,
    reply:(data,status,cors)=>new Response(JSON.stringify(data),{status,
      headers:{...hdr,...cors,'content-type':'application/json; charset=utf-8'}}),
    fail:(error,status,cors)=>new Response(JSON.stringify({error}),{status,
      headers:{...hdr,...cors,'content-type':'application/json; charset=utf-8'}}),cors:{}});
 }

 if(eventEndpoint){
  if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'method_not_allowed'},405);
  const eid=Number(eventEndpoint[1]);
  if(!Number.isSafeInteger(eid)||!await centerPublished(env.DB,'module','events')||
    !await centerPublished(env.DB,'event','event:'+eid))
    return json({error:'event_hidden'},404);
  // Event-level status and time bounds are always independently enforced.
  const row=await env.DB.prepare("SELECT id,starts_at,ends_at,banner_id,status,country_code FROM sharika_events WHERE id=?")
    .bind(eid).first();
  const now=new Date().toISOString();
  if(!row||row.status!=='published'||row.ends_at<=now)return json({error:'event_unavailable'},404);
  if(!eventAudienceAllows(row.country_code,await readMemberCountry(env.DB,uid)))
    return json({error:'event_hidden'},404);
  if(eventEndpoint[2]==='ranking'){
   if(req.method==='HEAD')return new Response(null,{status:405,headers:hdr});
   return handleEventApp({request:req,env,uid,path:'/api/v1/events/'+eid+'/ranking',cors:{},
    reply:(data,status=200)=>json(data,status),fail:(error,status=400)=>json({error},status)});
  }
  if(!Number.isSafeInteger(Number(row.banner_id))||Number(row.banner_id)<1)
    return json({error:'event_banner_unavailable'},404);
  const banner=await env.DB.prepare("SELECT image_base64,mime,image_bytes FROM sharika_banner_images "+
   "WHERE banner_id=? AND image_bytes>0").bind(Number(row.banner_id)).first();
  if(!banner||banner.mime!=='image/jpeg'||banner.image_bytes>360000)
    return json({error:'event_banner_unavailable'},404);
  if(req.method==='HEAD')return new Response(null,{status:200,headers:{
   ...hdr,'content-type':'image/jpeg'}});
  const decoded=atob(banner.image_base64);
  if(decoded.length!==Number(banner.image_bytes))
    return json({error:'event_banner_corrupt'},503);
  const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
  return new Response(bytes,{status:200,headers:{
   ...hdr,'content-type':'image/jpeg','content-security-policy':"default-src 'none'",
   'x-robots-tag':'noindex, nofollow, noarchive'
  }});
 }
 if(path==='/api/center/rankings'&&req.method==='GET'){
  const kind=url.searchParams.get('kind')||'rich';
  const period=url.searchParams.get('period')||'weekly';
  if(!await centerPublished(env.DB,'ranking',kind))
    return json({error:'ranking_hidden'},403);
  const supported=['rich','charm','room','games','recharge','noble','lucky','cp','bd','agency','host'];
  if(!supported.includes(kind))return json({error:'ranking_source_not_available',leaders:[]},404);
  const output=['cp','bd','agency','host'].includes(kind)?
    await readCenterRankings(env.DB,period,kind):await readGiftRankings(env.DB,period,kind,0);
  return output?json(output):json({error:'invalid_ranking_period'},400);
 }
 if(path==='/api/center/wallet'&&req.method==='GET'){
  if(!await centerPublished(env.DB,'module','wallet'))return json({error:'wallet_hidden'},403);
  const account=await env.DB.prepare("SELECT public_no,name,coins FROM sharika_users WHERE auth_uid=? AND status='active'")
    .bind(uid).first();
  if(!account)return json({error:'account_unavailable'},404);
  const statement=await env.DB.prepare('SELECT currency,delta,balance_after,reason,created_at '+
    'FROM sharika_wallet_ledger WHERE auth_uid=? ORDER BY id DESC LIMIT 15')
    .bind(uid).all();
  return json({wallet:'main',virtual_only:true,coins:Number(account.coins)||0,
    ledger:statement.results||[]});
 }
 if(path==='/api/center/gifts'&&req.method==='GET'){
  if(!await centerPublished(env.DB,'module','gifts'))return json({error:'gifts_hidden'},403);
  const cp=await env.DB.prepare('SELECT type,name,emoji,price_coins FROM sharika_bond_gifts '+
   'WHERE active=1 ORDER BY type,sort_order,id LIMIT 60').all();
  return json({gifts:cp.results||[],source:'verified_sharika_bond_catalog',read_only:true});
 }
 if(path==='/practice.js')return json({error:'practice_disabled_in_private_center'},404);
 if(path==='/api/catalog'){
  if(req.method!=='GET')return json({error:'method_not_allowed'},405);
  const originResult=await fetchGameSite(req,env);
  if(!originResult.ok)return json({error:'catalog_unavailable'},503);
  const raw=await originResult.json(),shown=await catalog(env.DB);
  const source=Array.isArray(raw.games)?raw.games:[];
  const byId=new Map(source.filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x]));
  // The legacy website catalogue does not necessarily contain the 37 newer
  // room-game integrations. Add those rows from the authoritative D1 registry
  // so every published integration can appear in the member Game Center.
  const integrations=await env.DB.prepare(
   "SELECT i.game_slug AS id,i.game_name AS name,i.launch_path AS asset " +
   "FROM sharika_game_integrations i " +
   "JOIN sharika_game_catalog c ON c.id=i.game_slug AND c.enabled=1 " +
   "JOIN sharika_center_publishing p ON p.id=i.game_slug AND p.kind='game' AND p.published=1 " +
   "ORDER BY i.game_name,i.game_slug").all();
  for(const item of integrations.results||[]){
   if(!shown.has(item.id)||byId.has(item.id))continue;
   byId.set(item.id,{id:item.id,name:item.name,asset:item.asset,
    category:'Sharika Room',requiresSharikaCoins:true});
  }
  return json({games:[...byId.values()].filter(x=>shown.has(x.id)),
   virtual_only:true,browser_demo:false,requires_sharika_app:true});
 }
 if(path.startsWith('/games/')){
  const entry=gameForPath(path);
  if(!entry&&/\.html$/i.test(path))return json({error:'unknown_game_entry'},404);
  if(entry){
   const active=await centerPublished(env.DB,'game',entry);
   const enabled=await env.DB.prepare('SELECT enabled FROM sharika_game_catalog WHERE id=?')
     .bind(entry).first();
   if(!active||enabled?.enabled!==1)return json({error:'game_hidden'},403);
  }
 }
 if(!['GET','HEAD'].includes(req.method))return json({error:'method_not_allowed'},405);
 const result=await fetchGameSite(req,env);
 const h=new Headers(result.headers);
 Object.entries(hdr).forEach(([k,v])=>h.set(k,v));
 // The page itself must not be framed, but game HTML is intentionally framed
 // by the SAME authenticated site. DENY here breaks every game iframe.
 if(path.startsWith('/games/'))h.set('x-frame-options','SAMEORIGIN');
 // The original public site's CSP was designed for demo only. Keep a strict
 // no-external-fetch policy on this private hosted frontend.
 h.set('cache-control',/\.(?:js|css|html|png|jpe?g|webp|svg|gif|mp3|woff2?|json)$/.test(url.pathname)?'private,max-age=3600,stale-while-revalidate=86400':'private,no-store');
 // An opaque-origin sandboxed iframe cannot use CSP 'self'. The original
 // static host's CSP names the OLD public game origin; replace it with this
 // private, authenticated origin or game scripts/styles will silently fail.
 const originalOrigin='https://sharika-games-web-staging.soverixnet.workers.dev';
 let policy=h.get('content-security-policy')||'';
const extraOrigins='https://games.sharika.app https://sharika-games-web-production.soverixnet.workers.dev https://sharika-games-web-staging.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev https://sharika-private-center-staging.soverixnet.workers.dev https://sharika-api-production.soverixnet.workers.dev https://sharika-api-staging.soverixnet.workers.dev';for(const d of ['frame-src','child-src','connect-src','img-src','script-src','style-src','font-src','media-src','default-src']){if(policy.includes(d+' '))policy=policy.replace(new RegExp(d+' ([^;]*)'),d+' $1 '+extraOrigins);else if(d==='frame-src'||d==='child-src')policy+='; '+d+" 'self' "+extraOrigins;}
 if(policy.includes(originalOrigin))
   policy=policy.replaceAll(originalOrigin,url.origin);
 // Public game assets are framed only from the authenticated private shell.
 // Keep CSP and app bridge origin restrictions intact.
 if(path==='/'||path==='/index.html')
   policy=policy.replace("frame-src 'self'","frame-src 'self' "+originalOrigin);
 if(policy)h.set('content-security-policy',policy);
 // No simulated browser wallet in a signed-in member session.
 let responseBody=req.method==='HEAD'?null:result.body;
 if((path==='/'||path==='/index.html')&&req.method==='GET'&&result.ok){
  const markup=await result.text();
  responseBody=markup
   .replace('<script src="/practice.js" defer></script>','')
   .replace('Free browser demo: simulated virtual coins and results only. No cash withdrawal or Sharika wallet transactions. In the Android app, eligible games use the authenticated Cloudflare server.',
     'Signed-in Sharika app required for verified virtual-coin games.')
   .replace('FREE DEMO · Simulated coins and results · No Sharika wallet transactions',
     'LIVE GAME · SHARIKA APP REQUIRED');
 }
 return new Response(responseBody,{status:result.status,headers:h});
}};
