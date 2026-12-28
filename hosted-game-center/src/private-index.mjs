// Private Sharika Game Center staging worker. Separate from existing public
// game website until the authenticated Android launch flow is tested.
import oldGameSite from './index.mjs';
import {mergeUniqueGames,withCatalogVisibility} from './catalog-merge.mjs';
import {handlePrivateCenter,centerPublished,gameLicenseAllowsLaunch} from '../../cloudflare/src/private-center.mjs';
import {readGiftRankings} from '../../cloudflare/src/admin.mjs';
import {readCenterRankings} from '../../cloudflare/src/center-rankings.mjs';
import {recoveredOriginalBridgeForPath,stripOriginalGameDemoMarkup} from './recovered-original-bridges.mjs';
import {recoveredOriginalSlotBridgeForPath} from './recovered-original-slot-bridges.mjs';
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
 for(const [prefix,id] of [['/games/royal-slots','royal-slots'],['/games/star-box','star-box'],['/games/greedy','greedy'],
   ['/games/arabnations','arabnations'],
    ['/games/b45','b45'],
    ['/games/crashrocket','crashrocket'],
   ['/games/kurdistanbridge','kurdistanbridge'],
   ['/games/mrmar','mrmar'],
   ['/games/oceanhunter','oceanhunter'],
   ['/games/blackbeard','blackbeard'],
   ['/games/egyptianqueen','egyptianqueen'],
   ['/games/gateszagros','gateszagros'],
   ['/games/kawayasngar','kawayasngar'],
   ['/games/zeustreasures','zeustreasures'],
   ['/games/geyzargreedy','geyzargreedy'],
   ['/games/kurdishwolf','kurdishwolf'],
   ['/games/lucky77','lucky77'],
   ['/games/luckywheel','luckywheel'],
   ['/games/roulette','roulette'],
   ['/games/teenpatti','teenpatti'],
   ['/games/greedy-wheel','greedy-wheel'],
   ['/games/fruit-royale','fruit-royale']]){
   if(path===prefix||path.startsWith(prefix+'/'))return id;
 }
 // A direct link to a hidden game's entry HTML must never launch.
 const known={
  '/games/royal-slots/index.html':'royal-slots',
  '/games/original-games/royal-ace-deluxe.html':'royal-ace',
  '/games/original-games/cleopatra-slot.html':'cleopatra',
  '/games/original-games/greedy-classic.html':'greedy-classic',
  '/games/original-games/greedybaby.html':'greedybaby',
  '/games/original-games/greedybaby':'greedybaby',
  '/games/greedy/index.html':'greedy',
  '/games/original-games/food-wheel-deluxe.html':'food-deluxe',
  '/games/original-games/sovera-gaddy-game.html':'sovera-gaddy',
  '/games/original-games/sovera-food-wheel.html':'sovera-food',
  '/games/original-games/night-food-wheel.html':'night-food',
  '/games/greedy-wheel/index.html':'greedy-wheel',
  '/games/fruit-royale/index.html':'fruit-royale',
  '/games/original-games/jackpot-fruit.html':'jackpot-fruit'
 };
 // Resolve every Star catalog game directory, including nested assets.
 // The catalog is declared below and initialized before fetch() can run.
 for(const game of STAR_GAME_CATALOG){
  const prefix=game.asset.slice(0,game.asset.lastIndexOf('/')+1);
  if(path===prefix.slice(0,-1)||path.startsWith(prefix))return game.id;
 }
 return Object.prototype.hasOwnProperty.call(known,path)?known[path]:null;
}
function sameOriginWrite(req,url){
 return req.headers.get('origin')===url.origin &&
  req.headers.get('x-sharika-center')==='1';
}
const STAR_GAME_CATALOG=[
 {id:'star-royal-1',name:'Star Royal 1',category:'Coin Game',asset:'/games/star-royal-1/index.html'},
 {id:'star-royal-2',name:'Star Royal 2',category:'Coin Game',asset:'/games/star-royal-2/index.html'},
 {id:'star-royal-3',name:'Star Royal 3',category:'Coin Game',asset:'/games/star-royal-3/index.html'},
 {id:'star-orbit-1',name:'Star Orbit 1',category:'Coin Game',asset:'/games/star-orbit-1/index.html'},
 {id:'star-orbit-2',name:'Star Orbit 2',category:'Coin Game',asset:'/games/star-orbit-2/index.html'},
 {id:'star-orbit-3',name:'Star Orbit 3',category:'Coin Game',asset:'/games/star-orbit-3/index.html'},
 {id:'star-football-1',name:'Star Football 1',category:'Coin Game',asset:'/games/star-football-1/index.html'},
 {id:'star-football-2',name:'Star Football 2',category:'Coin Game',asset:'/games/star-football-2/index.html'},
 {id:'star-football-3',name:'Star Football 3',category:'Coin Game',asset:'/games/star-football-3/index.html'},
 {id:'star-racing-1',name:'Star Racing 1',category:'Coin Game',asset:'/games/star-racing-1/index.html'},
 {id:'star-racing-2',name:'Star Racing 2',category:'Coin Game',asset:'/games/star-racing-2/index.html'},
 {id:'star-racing-3',name:'Star Racing 3',category:'Coin Game',asset:'/games/star-racing-3/index.html'},
 {id:'star-monkey-1',name:'Star Monkey 1',category:'Coin Game',asset:'/games/star-monkey-1/index.html'},
 {id:'star-monkey-2',name:'Star Monkey 2',category:'Coin Game',asset:'/games/star-monkey-2/index.html'},
 {id:'star-monkey-3',name:'Star Monkey 3',category:'Coin Game',asset:'/games/star-monkey-3/index.html'},
 {id:'star-forest-1',name:'Star Forest 1',category:'Coin Game',asset:'/games/star-forest-1/index.html'},
 {id:'star-forest-2',name:'Star Forest 2',category:'Coin Game',asset:'/games/star-forest-2/index.html'},
 {id:'star-forest-3',name:'Star Forest 3',category:'Coin Game',asset:'/games/star-forest-3/index.html'},
 {id:'star-77',name:'Star 77',category:'Coin Game',asset:'/games/star-77/index.html'},
 {id:'star-777',name:'Star 777',category:'Coin Game',asset:'/games/star-777/index.html'},
 {id:'star-777-pro',name:'Star 777 Pro',category:'Coin Game',asset:'/games/star-777-pro/index.html'},
 {id:'star-rocket',name:'Star Rocket',category:'Coin Game',asset:'/games/star-rocket/index.html'},
 {id:'star-food',name:'Star Food',category:'Coin Game',asset:'/games/star-food/index.html'},
 {id:'lantern',name:'Star Light',category:'Coin Game',asset:'/games/lantern/index.html'},
 {id:'star-fruit',name:'Star Fruit',category:'Coin Game',asset:'/games/star-fruit/index.html'},
 {id:'star-box',name:'Star Box',category:'Coin Game',asset:'/games/star-box/index.html'},
 {id:'star-tp',name:'Star TP',category:'Coin Game',asset:'/games/star-tp/index.html'},
 {id:'star-tpjp',name:'Star TPJP',category:'Coin Game',asset:'/games/star-tpjp/index.html'},
 {id:'star-lion',name:'Star Lion',category:'Coin Game',asset:'/games/star-lion/index.html'},
 {id:'star-ludo-1',name:'Ludo 1',category:'Free Multiplayer',asset:'/games/star-ludo-1/index.html'},
 {id:'star-ludo-2',name:'Ludo 2',category:'Free Multiplayer',asset:'/games/star-ludo-2/index.html'},
 {id:'star-ludo-3',name:'Ludo 3',category:'Free Multiplayer',asset:'/games/star-ludo-3/index.html'},
 {id:'star-domino-1',name:'Domino 1',category:'Free Multiplayer',asset:'/games/star-domino-1/index.html'},
 {id:'star-domino-2',name:'Domino 2',category:'Free Multiplayer',asset:'/games/star-domino-2/index.html'},
 {id:'star-domino-3',name:'Domino 3',category:'Free Multiplayer',asset:'/games/star-domino-3/index.html'},
 {id:'star-jackaroo-1',name:'Jackaroo 1',category:'Free Multiplayer',asset:'/games/star-jackaroo-1/index.html'},
 {id:'star-jackaroo-2',name:'Jackaroo 2',category:'Free Multiplayer',asset:'/games/star-jackaroo-2/index.html'},
 {id:'star-jackaroo-3',name:'Jackaroo 3',category:'Free Multiplayer',asset:'/games/star-jackaroo-3/index.html'}
];
// Only games with a completed server adapter are eligible to move from the
// pending list. D1 publication and enabled flags remain the final launch gate.
const ORIGINAL_GAME_CATALOG_READY=[
 {id:'arabnations',name:'Arab Nations',category:'Original Games',asset:'/games/arabnations/index.html',image:'/original-game-art/arabnations/icon.webp'},
 {id:'b45',name:'B45',category:'Original Games',asset:'/games/b45/index.html',image:'/original-game-art/b45/icon.webp'},
 {id:'geyzargreedy',name:'Geyzar Greedy',category:'Original Games',asset:'/games/geyzargreedy/index.html',image:'/original-game-art/geyzargreedy/icon.webp'},
 {id:'kurdishwolf',name:'Kurdish Wolf',category:'Original Games',asset:'/games/kurdishwolf/index.html',image:'/original-game-art/kurdishwolf/icon.webp'},
 {id:'lucky77',name:'Lucky 77 Pro',category:'Original Games',asset:'/games/lucky77/index.html',image:'/original-game-art/lucky77/icon.webp'},
 {id:'luckywheel',name:'Lucky Wheel',category:'Original Games',asset:'/games/luckywheel/index.html',image:'/original-game-art/luckywheel/icon.webp'},
 {id:'roulette',name:'Roulette',category:'Original Games',asset:'/games/roulette/index.html',image:'/original-game-art/roulette/icon.webp'},
 {id:'teenpatti',name:'Teen Patti',category:'Original Games',asset:'/games/teenpatti/index.html',image:'/original-game-art/teenpatti/icon.webp'},
 {id:'blackbeard',name:'Black Beard',category:'Original Games',asset:'/games/blackbeard/index.html',image:'/original-game-art/blackbeard/icon.webp'},
 {id:'egyptianqueen',name:'Ancient Egyptian Queen',category:'Original Games',asset:'/games/egyptianqueen/index.html',image:'/original-game-art/egyptianqueen/icon.webp'},
 {id:'gateszagros',name:'Gates of Zagros',category:'Original Games',asset:'/games/gateszagros/index.html',image:'/original-game-art/gateszagros/icon.webp'},
 {id:'kawayasngar',name:'Kaway Asngar',category:'Original Games',asset:'/games/kawayasngar/index.html',image:'/original-game-art/kawayasngar/icon.webp'},
 {id:'zeustreasures',name:'Zeus Treasures',category:'Original Games',asset:'/games/zeustreasures/index.html',image:'/original-game-art/zeustreasures/icon.webp'},
 {id:'crashrocket',name:'Crash Rocket',category:'Original Games',asset:'/games/crashrocket/index.html',image:'/original-game-art/crashrocket/icon.webp'},
 {id:'oceanhunter',name:'Ocean Hunter',category:'Original Games',asset:'/games/oceanhunter/index.html',image:'/original-game-art/oceanhunter/icon.webp'},
 {id:'mrmar',name:'Mr Mar',category:'Original Games',asset:'/games/mrmar/index.html',image:'/original-game-art/mrmar/icon.webp'}
];
// Recovered Original 18 catalogue. These entries remain locked until their
// own D1 wallet/session adapter is implemented, tested and published.
const ORIGINAL_GAME_CATALOG_PENDING=[
 {id:'arabnations',name:'Arab Nations',category:'Original Games',asset:'/games/original-pending/arabnations.html',image:'/original-game-art/arabnations/icon.webp',original_integration_pending:true},
 {id:'blackbeard',name:'Blackbeard',category:'Original Games',asset:'/games/original-pending/blackbeard.html',image:'/original-game-art/blackbeard/icon.webp',original_integration_pending:true},
 {id:'crashrocket',name:'Crash Rocket',category:'Original Games',asset:'/games/original-pending/crashrocket.html',image:'/original-game-art/crashrocket/icon.webp',original_integration_pending:true},
 {id:'egyptianqueen',name:'Egyptian Queen',category:'Original Games',asset:'/games/original-pending/egyptianqueen.html',image:'/original-game-art/egyptianqueen/icon.webp',original_integration_pending:true},
 {id:'gateszagros',name:'Gates of Zagros',category:'Original Games',asset:'/games/original-pending/gateszagros.html',image:'/original-game-art/gateszagros/icon.webp',original_integration_pending:true},
 {id:'geyzargreedy',name:'Geyzar Greedy',category:'Original Games',asset:'/games/original-pending/geyzargreedy.html',image:'/original-game-art/geyzargreedy/icon.webp',original_integration_pending:true},
 {id:'kawayasngar',name:'Kawayasngar',category:'Original Games',asset:'/games/original-pending/kawayasngar.html',image:'/original-game-art/kawayasngar/icon.webp',original_integration_pending:true},
 {id:'kurdishwolf',name:'Kurdish Wolf',category:'Original Games',asset:'/games/original-pending/kurdishwolf.html',image:'/original-game-art/kurdishwolf/icon.webp',original_integration_pending:true},
 {id:'kurdistanbridge',name:'Kurdistan Bridge',category:'Original Games',asset:'/games/original-pending/kurdistanbridge.html',image:'/original-game-art/kurdistanbridge/icon.webp',original_integration_pending:true},
 {id:'lucky77',name:'Lucky 77',category:'Original Games',asset:'/games/original-pending/lucky77.html',image:'/original-game-art/lucky77/icon.webp',original_integration_pending:true},
 {id:'luckywheel',name:'Lucky Wheel',category:'Original Games',asset:'/games/original-pending/luckywheel.html',image:'/original-game-art/luckywheel/icon.webp',original_integration_pending:true},
 {id:'oceanhunter',name:'Ocean Hunter',category:'Original Games',asset:'/games/original-pending/oceanhunter.html',image:'/original-game-art/oceanhunter/icon.webp',original_integration_pending:true},
 {id:'roulette',name:'Roulette',category:'Original Games',asset:'/games/original-pending/roulette.html',image:'/original-game-art/roulette/icon.webp',original_integration_pending:true},
 {id:'teenpatti',name:'Teen Patti',category:'Original Games',asset:'/games/original-pending/teenpatti.html',image:'/original-game-art/teenpatti/icon.webp',original_integration_pending:true},
 {id:'zeustreasures',name:'Zeus Treasures',category:'Original Games',asset:'/games/original-pending/zeustreasures.html',image:'/original-game-art/zeustreasures/icon.webp',original_integration_pending:true}
];
// The same legacy Star entries are present in both the recovered public
// catalog and STAR_GAME_CATALOG. Merge by canonical slug so one title produces
// exactly one card in the signed-in Game Center. Keep the first trusted route;
// only replace a locked placeholder when a verified ready entry is supplied.
// Food Wheel (legacy) is in the historical admin catalog but its recovered
// playable bundle/secure adapter is not present. List it without a launch path.
const LEGACY_GAME_CATALOG_PENDING=[
 {id:'food-wheel',name:'Food Wheel (legacy)',category:'Legacy Games',
  asset:'/games/legacy-pending/food-wheel.html',original_integration_pending:true}
];
export const LOCKED_GAME_IDS=new Set([
 'greedy','kurdistanbridge','sovera-food','night-food','jackpot-fruit','food-wheel'
]);
async function catalog(db){
 const source=await db.prepare('SELECT p.id,p.published,c.enabled FROM sharika_center_publishing p '+
  'JOIN sharika_game_catalog c ON p.id=c.id WHERE p.kind=\'game\'').all();
 return new Set((source.results||[]).filter(x=>x.published===1&&x.enabled===1&&!LOCKED_GAME_IDS.has(x.id)).map(x=>x.id));
}
export function privateGameFramePolicy(policy,path){
 // The upstream demo asset Worker sets frame-ancestors 'none'. That is correct
 // for its standalone demo, but blocks the authenticated Sharika Game Center
 // from embedding a game served through this private same-origin route.
 // Permit only this exact origin; never allow third-party embedding.
 if(!String(path||'').startsWith('/games/'))return policy;
 const directive=/(^|;)\s*frame-ancestors\s+[^;]*/i;
 if(directive.test(policy))return policy.replace(directive,(match,prefix)=>prefix+" frame-ancestors 'self'");
 return policy+"; frame-ancestors 'self'";
}
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(path==='/health')return json({ok:true,private_center:true,public_game_access:false});
 if(!env.DB)return json({error:'center_not_configured'},503);
 if(path==='/api/sharika/session/redeem'&&req.method==='POST'){
  let body;
  try{body=await req.json()}catch(_){return json({error:'invalid_json'},400)}
  const ticket=String(body.launch_ticket||''),slug=String(body.game_slug||'');
  if(!/^[A-Za-z0-9_-]{43}$/.test(ticket)||!/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug))
   return json({error:'invalid_launch_ticket'},400);
  // Recheck the license at one-time ticket redemption as a second server boundary.
  // Products not yet migrated to license enforcement continue their legacy flow.
  let licenseGate;
  try{licenseGate=await gameLicenseAllowsLaunch(env.DB,'sharika-primary',slug)}
  catch(_){return json({error:'license_verification_unavailable'},503)}
  if(!licenseGate.allowed)return json({error:'game_license_required'},403);
  const hash=await sha(ticket),now=Date.now(),nowSeconds=Math.floor(now/1000);
  // Consume the game-launch ticket itself, not the unrelated app-entry ticket.
  // The launch endpoint already enforced publication, wallet mode and room membership.
  const redeemed=await env.DB.prepare(
   'UPDATE sharika_game_launch_sessions SET expires_at=? '+
   'WHERE ticket_hash=? AND game_slug=? AND expires_at>? '+
   'RETURNING auth_uid,room_id,table_id,game_mode'
  ).bind(nowSeconds,hash,slug,nowSeconds).first();
  if(!redeemed?.auth_uid)return json({error:'ticket_invalid_or_expired'},401);
  const active=await env.DB.prepare("SELECT 1 AS ok FROM sharika_users WHERE auth_uid=? AND status='active'")
   .bind(redeemed.auth_uid).first();
  if(!active?.ok)return json({error:'account_unavailable'},403);
  const token=randomToken(),digest=await sha(token);
  await env.DB.prepare('INSERT INTO sharika_center_browser_sessions(session_sha256,auth_uid,created_at_ms,expires_at_ms) VALUES(?,?,?,?)')
   .bind(digest,redeemed.auth_uid,now,now+1800000).run();
  const roomId=redeemed.room_id||'center',tableId=redeemed.table_id||'main';
  return new Response(JSON.stringify({ok:true,game_slug:slug,room_id:roomId,table_id:tableId,
   game_mode:redeemed.game_mode||'center',expires_in_seconds:1800}),{status:201,headers:{
    ...hdr,'content-type':'application/json; charset=utf-8',
    'set-cookie':'__Host-sh_center='+token+'; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=1800'
   }});
 }
 if(path==='/session'&&req.method==='GET'){
  const ticket=url.searchParams.get('ticket')||'';
  if(!/^[A-Za-z0-9_-]{43}$/.test(ticket))return json({error:'ticket_required'},401);
  const hash=await sha(ticket),now=Date.now();
  // One-time claim: only one request can redeem a given ticket.
  const redeemed=await env.DB.prepare('UPDATE sharika_center_launch_tickets '+
   'SET redeemed_at_ms=? WHERE token_sha256=? AND redeemed_at_ms IS NULL '+
   'AND expires_at_ms>? RETURNING auth_uid').bind(now,hash,now).first();
  if(!redeemed?.auth_uid)return json({error:'ticket_invalid_or_expired'},401);
  const token=randomToken(),digest=await sha(token);
  await env.DB.prepare('INSERT INTO sharika_center_browser_sessions('+
   'session_sha256,auth_uid,created_at_ms,expires_at_ms) VALUES(?,?,?,?)')
   .bind(digest,redeemed.auth_uid,now,now+1800000).run();
  // Room bottom sheet keeps voice in the existing Activity. Do not allow
  // arbitrary redirect targets or external URLs from a launch ticket.
  const view=url.searchParams.get('view')==='room'?'&view=room':'';
  const game=url.searchParams.get('game')||'';
  const roomGame=view&&/^[a-z0-9-]{1,48}$/.test(game)?'&game='+game:'';
  const roomId=view&&/^[A-Za-z0-9_-]{8}$/.test(url.searchParams.get('roomId')||'')?url.searchParams.get('roomId'):'';
  const tableId=view&&/^[A-Za-z0-9_-]{1,40}$/.test(url.searchParams.get('tableId')||'')?url.searchParams.get('tableId'):'main';
  const roomContext=view&&roomId?'&roomId='+roomId+'&tableId='+tableId:'';
  const eventsRequested=url.searchParams.get('tab')==='events';
  const eventId=/^[1-9][0-9]{0,10}$/.test(url.searchParams.get('event')||'')?
   url.searchParams.get('event'):null;
  const redirect=eventsRequested?
   url.origin+'/center.html?tab=events'+(eventId?'&event='+eventId:''):
   url.origin+'/?surface=app'+view+roomGame+roomContext;
  return new Response(null,{status:303,headers:{
   ...hdr,'location':redirect,
   'set-cookie':'__Host-sh_center='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800'
  }});
 }
 const uid=await session(env.DB,req);
 if(!uid)return json({error:'private_center_login_required'},401);
 // Serve only the verified recovered Original-game card icons through the
 // authenticated private-center origin. Game launch routes remain separate
 // and locked until their Sharika D1 wallet adapters pass QA.
 const originalArtParts=path.split('/');
 if(originalArtParts.length===4&&originalArtParts[1]==='original-game-art'&&
    /^[a-z0-9]+$/.test(originalArtParts[2])&&originalArtParts[3]==='icon.webp'){
  const slug=originalArtParts[2];
  if(!['GET','HEAD'].includes(req.method))return json({error:'method_not_allowed'},405);
  if(slug!=='greedy'&&![...ORIGINAL_GAME_CATALOG_PENDING,...ORIGINAL_GAME_CATALOG_READY].some(game=>game.id===slug))
   return json({error:'original_art_not_found'},404);
  if(!env.ORIGINAL_GAME_ASSETS)return json({error:'original_art_storage_unavailable'},503);
  const asset=await env.ORIGINAL_GAME_ASSETS.fetch(new Request(
   'https://original-game-assets.internal/play/'+slug+'/assets/icon.webp',
   {method:req.method,headers:{'accept':'image/webp'}}
  ));
  if(!asset.ok)return json({error:'original_art_not_found'},404);
  const headers=new Headers(asset.headers);
  headers.set('content-type','image/webp');
  headers.set('cache-control','private, no-store');
  headers.set('x-content-type-options','nosniff');
  headers.set('cross-origin-resource-policy','same-origin');
  return new Response(req.method==='HEAD'?null:asset.body,{status:200,headers});
 }
 // Public-only authenticated player profile projection for game clients.
 async function publicGameProfile(publicNo){
  const row=await env.DB.prepare("SELECT public_no,name,country,pic,wealth_level,charm_level,frame_style,entry_style,medal_style,name_tag_style FROM sharika_users WHERE public_no=? AND status='active' LIMIT 1")
   .bind(Number(publicNo)).first();
  if(!row)return null;
  const id=String(row.public_no).padStart(8,'0');
  const special=await env.DB.prepare("SELECT special_id,frame FROM sharika_special_ids WHERE auth_uid=(SELECT auth_uid FROM sharika_users WHERE public_no=? AND status='active' LIMIT 1) AND (expires_at IS NULL OR expires_at>datetime('now')) LIMIT 1")
   .bind(Number(publicNo)).first().catch(()=>null);
  return {id,public_id:id,name:String(row.name||'Sharika Player').slice(0,80),country:String(row.country||'').slice(0,16),
   pic:typeof row.pic==='string'?row.pic.slice(0,2048):'',wealth_level:Number(row.wealth_level)||1,
   charm_level:Number(row.charm_level)||1,frame_style:String(row.frame_style||'').slice(0,100),
   entry_style:String(row.entry_style||'').slice(0,100),medal_style:String(row.medal_style||'').slice(0,100),
   name_tag_style:String(row.name_tag_style||'').slice(0,100),display_id:special?.special_id||id,
   special_frame:special?.frame||null};
 }
 if(path==='/api/center/me/profile'&&req.method==='GET'){
  const row=await env.DB.prepare("SELECT public_no FROM sharika_users WHERE auth_uid=? AND status='active' LIMIT 1").bind(uid).first();
  if(!row)return json({error:'profile_unavailable'},404);
  const profile=await publicGameProfile(row.public_no);
  return profile?json(profile):json({error:'profile_unavailable'},404);
 }
 const publicGameProfileId=path.startsWith('/api/center/profile/')?path.slice('/api/center/profile/'.length):'';
 if(/^[0-9]{8}$/.test(publicGameProfileId)&&req.method==='GET'){
  const profile=await publicGameProfile(publicGameProfileId);
  return profile?json(profile):json({error:'profile_unavailable'},404);
 }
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
  const file=await env.ASSETS.fetch(req);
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
  const originResult=await oldGameSite.fetch(req,env);
  if(!originResult.ok)return json({error:'catalog_unavailable'},503);
  const raw=await originResult.json(),shown=await catalog(env.DB);
  const games=mergeUniqueGames(
   withCatalogVisibility(raw.games||[],shown),
   withCatalogVisibility([{id:'greedy',name:'Monkey Greedy',category:'Original Game',asset:'/games/greedy/index.html',image:'/original-game-art/greedy/icon.webp',original_integration_pending:true}],shown),
   withCatalogVisibility(ORIGINAL_GAME_CATALOG_READY,shown),
   ORIGINAL_GAME_CATALOG_PENDING,
   LEGACY_GAME_CATALOG_PENDING,
   withCatalogVisibility(STAR_GAME_CATALOG,shown)
  ).filter(game=>shown.has(game.id)||game.original_integration_pending===true);
  return json({games,total_games:games.length,virtual_only:true,browser_demo:false,requires_sharika_app:true});
 }
 let entry=null;
 if(path.startsWith('/games/')){
  entry=gameForPath(path);
  if(!entry&&/\.html$/i.test(path))return json({error:'unknown_game_entry'},404);
  if(entry){
   if(LOCKED_GAME_IDS.has(entry))return json({error:'game_adapter_pending'},423);
   if(entry==='mrmar')return json({error:'mrmar_asset_origin_required'},403);
   const active=await centerPublished(env.DB,'game',entry);
   const enabled=await env.DB.prepare('SELECT enabled FROM sharika_game_catalog WHERE id=?')
     .bind(entry).first();
   if(!active||enabled?.enabled!==1)return json({error:'game_hidden'},403);
  }
 }
 if(!['GET','HEAD'].includes(req.method))return json({error:'method_not_allowed'},405);
 let result;
 if(entry==='greedy'){
  if(!env.GAME_ASSETS||typeof env.GAME_ASSETS.get!=='function')
   return json({error:'greedy_asset_storage_unavailable'},503);
  const relative=path==='/games/greedy'||path==='/games/greedy/'?'index.html':path.slice('/games/greedy/'.length);
  if(!relative||relative.split('/').some(part=>!part||part==='.'||part==='..'))
   return json({error:'greedy_asset_not_found'},404);
  const object=await env.GAME_ASSETS.get('games/greedy/'+relative);
  if(!object)return json({error:'greedy_asset_not_found'},404);
  const headers=new Headers();
  object.writeHttpMetadata(headers);
  if(object.httpEtag)headers.set('etag',object.httpEtag);
  headers.set('cache-control','private, no-store');
  headers.set('x-content-type-options','nosniff');
  headers.set('referrer-policy','no-referrer');
  if(relative.endsWith('.html'))headers.set('content-security-policy',"default-src 'none'; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; media-src 'self' data: blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
  result=new Response(req.method==='HEAD'?null:object.body,{status:200,headers});
 }else if(['arabnations','b45','crashrocket','oceanhunter','geyzargreedy','kurdishwolf','kurdistanbridge','lucky77','luckywheel','roulette','teenpatti','blackbeard','egyptianqueen','gateszagros','kawayasngar','zeustreasures'].includes(entry)){
  if(!env.ORIGINAL_GAME_ASSETS)return json({error:'original_game_storage_unavailable'},503);
  const bridge=recoveredOriginalBridgeForPath(path)||recoveredOriginalSlotBridgeForPath(path);
  if(bridge)result=new Response(bridge,{status:200,headers:{'content-type':'application/javascript; charset=utf-8'}});
  else{
   const relative=path.slice(('/games/'+entry+'/').length)||'index.html';
   const assetUrl=new URL('https://original-game-assets.internal/play/'+entry+'/'+relative);
   assetUrl.search=url.search;
   result=await env.ORIGINAL_GAME_ASSETS.fetch(new Request(assetUrl,req));
  }
 }else result=await oldGameSite.fetch(req,env);
 const h=new Headers(result.headers);
 Object.entries(hdr).forEach(([k,v])=>h.set(k,v));
 // The page itself must not be framed, but game HTML is intentionally framed
 // by the SAME authenticated site. DENY here breaks every game iframe.
 if(path.startsWith('/games/'))h.set('x-frame-options','SAMEORIGIN');
 // The original public site's CSP was designed for demo only. Keep a strict
 // no-external-fetch policy on this private hosted frontend.
 const frontendDocumentOrCode=path==='/'||path==='/index.html'||/\.(?:js|css|html)$/.test(path);
 const cacheableStaticMedia=/\.(?:png|jpe?g|webp|svg|gif|mp3|woff2?|json)$/.test(path);
 // Keep the private shell, JS and CSS fresh after staging deploys; never let
 // an Android WebView retain an old catalog or repeated cover for an hour.
 h.set('cache-control',frontendDocumentOrCode?'private,no-store':
   cacheableStaticMedia?'private,max-age=3600,stale-while-revalidate=86400':'private,no-store');
 // An opaque-origin sandboxed iframe cannot use CSP 'self'. The original
 // static host's CSP names the OLD public game origin; replace it with this
 // private, authenticated origin or game scripts/styles will silently fail.
const originalOrigin='https://sharika-games-web-staging.soverixnet.workers.dev';
 let policy=h.get('content-security-policy')||'';
const extraOrigins='https://sharika-games-unified-staging.soverixnet.workers.dev https://sharika-games-web-production.soverixnet.workers.dev https://sharika-games-web-staging.soverixnet.workers.dev https://star-games-wallet-staging.soverixnet.workers.dev https://games-private-staging.sharika.app https://sharika-private-center-production.soverixnet.workers.dev https://sharika-private-center-staging.soverixnet.workers.dev https://sharika-api-production.soverixnet.workers.dev https://sharika-api-staging.soverixnet.workers.dev';for(const d of ['frame-src','child-src','connect-src','img-src','script-src','style-src','font-src','media-src','default-src']){if(policy.includes(d+' '))policy=policy.replace(new RegExp(d+' ([^;]*)'),d+' $1 '+extraOrigins);else if(d==='frame-src'||d==='child-src')policy+='; '+d+" 'self' "+extraOrigins;}
 if(policy.includes(originalOrigin))
   policy=policy.replaceAll(originalOrigin,url.origin);
 policy=privateGameFramePolicy(policy,path);
 // Public game assets are framed only from the authenticated private shell.
 // Keep CSP and app bridge origin restrictions intact.
 if(path==='/'||path==='/index.html')
   policy=policy.replace("frame-src 'self'","frame-src 'self' "+originalOrigin);
 if(policy)h.set('content-security-policy',policy);
 // No simulated browser wallet in a signed-in member session.
 let responseBody=req.method==='HEAD'?null:result.body;
 if(path.startsWith('/games/')&&req.method==='GET'&&result.ok&&
    (h.get('content-type')||'').toLowerCase().includes('text/html')){
  const html=stripOriginalGameDemoMarkup(await result.text());
  const profileScript=`<script>
  (()=>{if(window.__sharikaPlayerProfileMounted)return;window.__sharikaPlayerProfileMounted=true;
   const flag=c=>{const x=String(c||'').toUpperCase();return /^[A-Z]{2}$/.test(x)?String.fromCodePoint(...[...x].map(v=>127397+v.charCodeAt(0))):''};
   const mount=async()=>{try{const r=await fetch('/api/center/me/profile',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const p=await r.json();if(!p?.id)return;
    const host=document.createElement('button');host.type='button';host.setAttribute('aria-label','Open Sharika profile');
    host.style.cssText='position:fixed;z-index:2147483000;top:8px;left:8px;display:flex;align-items:center;gap:8px;max-width:min(76vw,310px);padding:6px 11px 6px 6px;border:1px solid rgba(255,218,132,.72);border-radius:28px;background:linear-gradient(135deg,rgba(22,17,43,.96),rgba(61,37,83,.94));color:#fff;font:600 12px/1.2 system-ui;box-shadow:0 3px 16px #0007;cursor:pointer;text-align:left;backdrop-filter:blur(8px)';
    const avatar=document.createElement('img');avatar.alt='';avatar.src=p.pic||'';avatar.style.cssText='width:34px;height:34px;border-radius:50%;object-fit:cover;background:#8a6b9b;border:1px solid #e9c77b';avatar.onerror=()=>{avatar.style.display='none'};
    const details=document.createElement('span');details.style.cssText='min-width:0;display:flex;flex-direction:column;gap:2px';
    const name=document.createElement('span');name.textContent=(flag(p.country)+' '+p.name).trim();name.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:230px';
    const meta=document.createElement('span');meta.textContent='ID '+(p.display_id||p.id)+' • Wealth Lv.'+p.wealth_level+' • Charm Lv.'+p.charm_level;meta.style.cssText='color:#f4d99a;font-size:10px;font-weight:500';
    details.append(name,meta);host.append(avatar,details);
    host.addEventListener('click',()=>{const detail={publicId:p.id,displayId:p.display_id,source:'game'};window.dispatchEvent(new CustomEvent('sharika:open-profile',{detail}));window.parent?.postMessage({type:'SHARIKA_OPEN_PROFILE',...detail},location.origin)});
    document.body.append(host);
   }catch{}};
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
  })();
  </script>`;
  responseBody=html.includes('</body>')?html.replace('</body>',profileScript+'</body>'):html+profileScript;
  h.delete('content-length');
 }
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
