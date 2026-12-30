import {readMemberCountry} from './event-audience.mjs';
import {activeSpecialSelect} from './special-ids.mjs';
import {ensureGameEngineMatch,getGameEngineTicket} from './game-engine-bridge.mjs';
import {GAME_DEFINITIONS} from './game-catalog.mjs';
// Sharika Private Center: authenticated, server-side publishing boundary.
// Explicitly shipped as STAGING-ONLY until all external game providers honor
// the same visibility policy. Never infer permissions from client flags.
const ALLOWED_KINDS=new Set(['game','ranking','event','module']);
const SAFE_KEY=/^[a-z][a-z0-9:-]{1,79}$/;
// Each published website game must have a real hosted HTML entry point.
// The legacy food-wheel engine currently has no separate hosted asset;
// exclude it rather than showing an unusable duplicate card.
const HOSTED_GAME_IDS=new Set(['royal-slots','royal-ace','cleopatra','greedy','greedy-classic',
 'food-deluxe','greedybaby','sovera-gaddy','sovera-food','night-food','greedy-wheel',
 'fruit-royale','jackpot-fruit',
 // Recovered Original titles with completed server-owned wallet adapters.
 'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros','mrmar',
 'geyzargreedy','kawayasngar','kurdishwolf','lucky77','luckywheel','oceanhunter',
 'roulette','teenpatti','zeustreasures',
 'star-royal-1',
 'star-royal-2',
 'star-royal-3',
 'star-orbit-1',
 'star-orbit-2',
 'star-orbit-3',
 'star-football-1',
 'star-football-2',
 'star-football-3',
 'star-racing-1',
 'star-racing-2',
 'star-racing-3',
 'star-monkey-1',
 'star-monkey-2',
 'star-monkey-3',
 'star-forest-1',
 'star-forest-2',
 'star-forest-3',
 'star-77',
 'star-777',
 'star-777-pro',
 'star-rocket',
 'star-food',
 'lantern',
 'star-fruit',
 'star-tp',
 'star-tpjp',
 'star-lion',
 'star-ludo-1',
 'star-ludo-2',
 'star-ludo-3',
 'star-domino-1',
 'star-domino-2',
 'star-domino-3',
 'star-jackaroo-1',
 'star-jackaroo-2',
 'star-jackaroo-3']);
// Kurdistan Bridge is a free server-replayed game, not a wallet game.
const HOSTED_FREE_GAME_IDS=new Set(['kurdistanbridge']);
export const HOSTED_WALLET_GAME_IDS=new Set([
 'star-royal-1','star-royal-2','star-royal-3',
 'star-orbit-1','star-orbit-2','star-orbit-3',
 'star-football-1','star-football-2','star-football-3',
 'star-racing-1','star-racing-2','star-racing-3',
 'star-monkey-1','star-monkey-2','star-monkey-3',
 'star-forest-1','star-forest-2','star-forest-3',
 'star-77','star-777','star-777-pro','star-rocket',
 'star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion','mrmar'
]);
// Ludo, Domino and Jackaroo are hosted multiplayer games, but never wallet games.
export const HOSTED_MATCH_GAME_IDS=new Set(
 Array.from({length:3},(_,i)=>i+1).flatMap(n=>
  ['ludo','domino','jackaroo'].map(kind=>'star-'+kind+'-'+n))
);
const corsNoStore={'cache-control':'private, no-store'};

function rows(value){return value?.results||[];}
function safeItem(row){return {
  id:row.id,kind:row.kind,title:row.title,
  sort_order:Number(row.sort_order)||0,
  ...(row.published===undefined?{}:{published:!!row.published})
};}
async function superAdmin(db,uid){
 const role=await db.prepare("SELECT role FROM sharika_admin_roles WHERE auth_uid=? AND role='super'")
   .bind(uid).first();
 return role?.role==='super';
}
async function bodyJson(request){
 if(Number(request.headers.get('content-length')||0)>4096)throw Error('request_too_large');
 const raw=await request.text();
 if(raw.length>4096)throw Error('request_too_large');
 let result;
 try{result=JSON.parse(raw)}catch(_){throw Error('invalid_json')}
 if(!result||Array.isArray(result)||typeof result!=='object')throw Error('invalid_json');
 return result;
}
export async function centerPublished(db,kind,id){
 if(!ALLOWED_KINDS.has(kind)||!SAFE_KEY.test(id||''))return false;
 const row=await db.prepare('SELECT published FROM sharika_center_publishing WHERE kind=? AND id=?')
  .bind(kind,id).first();
 return row?.published===1;
}

const HOSTED_SESSION_TTL_SECONDS=1800;
const HOSTED_TICKET_PATTERN=/^[A-Za-z0-9_-]{43}$/;
function hostedSha256Hex(value){
 const bytes=new TextEncoder().encode(value);
 return crypto.subtle.digest('SHA-256',bytes).then(digest=>
  Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join(''));
}
function hostedSecretMatches(request,secret){
 const authorization=request.headers.get('authorization')||'';
 const expected='Bearer '+secret;
 const a=new TextEncoder().encode(authorization),b=new TextEncoder().encode(expected);
 let diff=a.length^b.length;
 const length=Math.max(a.length,b.length);
 for(let i=0;i<length;i++)diff|=(a[i]||0)^(b[i]||0);
 return diff===0;
}
function hostedRandomTicket(){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function hostedInternalBody(request){
 if(Number(request.headers.get('content-length')||0)>2048)throw Error('request_too_large');
 const raw=await request.text();
 if(raw.length>2048)throw Error('request_too_large');
 let body;
 try{body=JSON.parse(raw)}catch(_){throw Error('invalid_json')}
 if(!body||Array.isArray(body)||typeof body!=='object')throw Error('invalid_json');
 return body;
}

/**
 * Private service-to-service redemption used only by star-games-wallet-staging.
 * The one-use launch ticket is consumed atomically with creation of the server
 * session. This endpoint must run before Firebase auth and requires the
 * HOSTED_GAME_REDEEM_SECRET on both staging Workers.
 */
export async function handleHostedGameInternal({request,path,db,env,reply,fail}){
 const redeemPath='/internal/v1/hosted-games/redeem';
 const validatePath='/internal/v1/hosted-games/session/validate';
 if(path!==redeemPath&&path!==validatePath)return null;
 const send=(data,status=200)=>reply(data,status,{'cache-control':'no-store'});
 const deny=(code,status=401)=>fail(code,status,{'cache-control':'no-store'});
 if(request.method!=='POST')return deny('method_not_allowed',405);
 const secret=env?.HOSTED_GAME_REDEEM_SECRET;
 if(typeof secret!=='string'||secret.length<32||secret.length>256)
  return deny('service_auth_not_configured',503);
 if(!hostedSecretMatches(request,secret))return deny('service_unauthorized',401);
 if(!db)return deny('database_unavailable',503);
 let body;
 try{body=await hostedInternalBody(request)}catch(error){return deny(error.message,400)}

 if(path===redeemPath){
  if(Object.keys(body).some(key=>!['launch_ticket','game_slug'].includes(key))||
     typeof body.launch_ticket!=='string'||!HOSTED_TICKET_PATTERN.test(body.launch_ticket)||
     typeof body.game_slug!=='string'||!SAFE_KEY.test(body.game_slug))
   return deny('invalid_redemption',400);
  const slug=body.game_slug;
  if(!HOSTED_WALLET_GAME_IDS.has(slug)&&!HOSTED_MATCH_GAME_IDS.has(slug))
   return deny('game_not_enabled',403);
  const now=Math.floor(Date.now()/1000);
  const ticketHash=await hostedSha256Hex(body.launch_ticket);
  let launch;
  try{
   launch=await db.prepare(
    "SELECT s.id,s.auth_uid,s.game_slug,s.room_id,s.table_id,s.game_mode,s.expires_at,"+
    "u.status,u.minor,i.enabled AS integration_enabled,i.wallet_mode,c.enabled AS catalog_enabled,p.published "+
    "FROM sharika_game_launch_sessions s "+
    "JOIN sharika_users u ON u.auth_uid=s.auth_uid "+
    "JOIN sharika_game_integrations i ON i.game_slug=s.game_slug "+
    "JOIN sharika_game_catalog c ON c.id=s.game_slug "+
    "JOIN sharika_center_publishing p ON p.id=s.game_slug AND p.kind='game' "+
    "WHERE s.ticket_hash=? AND s.game_slug=? AND s.consumed_at IS NULL AND s.expires_at>? LIMIT 1"
   ).bind(ticketHash,slug,now).first();
  }catch(_){return deny('game_launch_store_unavailable',503)}
  if(!launch)return deny('launch_ticket_invalid_or_expired',401);
  if(launch.status!=='active')return deny('account_unavailable',403);
  if(Number(launch.minor)!==0)return deny('game_not_eligible',403);
  if(Number(launch.integration_enabled)!==1||launch.wallet_mode!=='sharika-coins'||
     Number(launch.catalog_enabled)!==1||Number(launch.published)!==1)
   return deny('game_not_enabled',403);
  if(!['room','center'].includes(launch.game_mode)||
     !/^[A-Za-z0-9_-]{1,40}$/.test(String(launch.table_id||'')))
   return deny('invalid_launch_context',409);
  const roomId=launch.game_mode==='center'?'center':String(launch.room_id||'');
  if(!roomId||launch.game_mode==='room'&&!/^[A-Za-z0-9_-]{8}$/.test(roomId))
   return deny('invalid_launch_context',409);

  const gameSession=hostedRandomTicket();
  const sessionHash=await hostedSha256Hex(gameSession);
  const sessionId='hosted-'+launch.id;
  const expiresAt=now+HOSTED_SESSION_TTL_SECONDS;
  let results;
  try{
   results=await db.batch([
    db.prepare(
     "UPDATE sharika_game_launch_sessions SET consumed_at=? "+
     "WHERE id=? AND ticket_hash=? AND game_slug=? AND consumed_at IS NULL AND expires_at>? "+
     "AND EXISTS (SELECT 1 FROM sharika_users u "+
     "JOIN sharika_game_integrations i ON i.game_slug=sharika_game_launch_sessions.game_slug "+
     "JOIN sharika_game_catalog c ON c.id=sharika_game_launch_sessions.game_slug "+
     "JOIN sharika_center_publishing p ON p.id=sharika_game_launch_sessions.game_slug AND p.kind='game' "+
     "WHERE u.auth_uid=sharika_game_launch_sessions.auth_uid AND u.status='active' AND u.minor=0 "+
     "AND i.enabled=1 AND i.wallet_mode='sharika-coins' AND c.enabled=1 AND p.published=1)"
    ).bind(now,launch.id,ticketHash,slug,now),
    db.prepare(
     "INSERT INTO sharika_hosted_game_sessions("+
     "id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) "+
     "SELECT ?,s.id,?,?,?,?,?,?,?,? FROM sharika_game_launch_sessions s "+
     "WHERE s.id=? AND s.ticket_hash=? AND s.game_slug=? AND s.consumed_at=? AND s.expires_at>? "+
     "AND NOT EXISTS (SELECT 1 FROM sharika_hosted_game_sessions h WHERE h.launch_session_id=s.id)"
    ).bind(sessionId,sessionHash,slug,launch.auth_uid,roomId,launch.table_id,launch.game_mode,now,expiresAt,
      launch.id,ticketHash,slug,now,now)
   ]);
  }catch(_){return deny('hosted_game_session_unavailable',503)}
  const changed=Number(results?.[0]?.meta?.changes??results?.[0]?.meta?.rows_written??0);
  const inserted=Number(results?.[1]?.meta?.changes??results?.[1]?.meta?.rows_written??0);
  if(changed!==1||inserted!==1)return deny('launch_ticket_invalid_or_expired',401);
  return send({game_session:gameSession,auth_uid:launch.auth_uid,game_slug:slug,
   room_id:roomId,table_id:launch.table_id,game_mode:launch.game_mode,
   expires_in_seconds:HOSTED_SESSION_TTL_SECONDS},201);
 }

 if(Object.keys(body).some(key=>key!=='game_session')||
    typeof body.game_session!=='string'||!HOSTED_TICKET_PATTERN.test(body.game_session))
  return deny('invalid_game_session',400);
 const sessionHash=await hostedSha256Hex(body.game_session);
 const now=Math.floor(Date.now()/1000);
 let session;
 try{
  session=await db.prepare(
   "SELECT s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,"+
   "u.name AS display_name,u.public_no,u.coins "+
   "FROM sharika_hosted_game_sessions s "+
   "JOIN sharika_users u ON u.auth_uid=s.auth_uid "+
   "JOIN sharika_game_integrations i ON i.game_slug=s.game_slug "+
   "JOIN sharika_game_catalog c ON c.id=s.game_slug "+
   "JOIN sharika_center_publishing p ON p.id=s.game_slug AND p.kind='game' "+
   "WHERE s.session_hash=? AND s.expires_at>? AND s.revoked_at IS NULL "+
   "AND u.status='active' AND u.minor=0 AND i.enabled=1 AND i.wallet_mode='sharika-coins' "+
   "AND c.enabled=1 AND p.published=1 LIMIT 1"
  ).bind(sessionHash,now).first();
 }catch(_){return deny('hosted_game_session_unavailable',503)}
 if(!session||(!HOSTED_WALLET_GAME_IDS.has(session.game_slug)&&!HOSTED_MATCH_GAME_IDS.has(session.game_slug)))
  return deny('hosted_game_session_invalid',401);
 const roomId=session.game_mode==='center'?'center':String(session.room_id||'');
 const publicNo=Number(session.public_no),coins=Number(session.coins);
 if(!roomId||!['room','center'].includes(session.game_mode)||
    !Number.isSafeInteger(publicNo)||publicNo<1||!Number.isSafeInteger(coins)||coins<0||
    typeof session.display_name!=='string'||!session.display_name)
  return deny('hosted_game_session_invalid',401);
 return send({valid:true,game_slug:session.game_slug,auth_uid:session.auth_uid,
  room_id:roomId,table_id:session.table_id,game_mode:session.game_mode,
  display_name:session.display_name,public_no:publicNo,coins},200);
}

export async function handlePrivateCenter({request,path,db,uid,reply,fail,cors,env}){
 const send=(data,code=200)=>reply(data,code,{...cors,...corsNoStore});
 const deny=(msg,code=403)=>fail(msg,code,{...cors,...corsNoStore});
 if(!uid)return deny('not_authenticated',401);
 if(path==='/api/v1/center/manifest'&&request.method==='GET'){
  // No sensitive balance/admin data. Everything is an explicit server publication.
  const result=await db.prepare('SELECT p.id,p.kind,p.title,p.sort_order FROM sharika_center_publishing p '+
   'WHERE p.published=1 AND p.kind IN (\'game\',\'ranking\',\'module\') ORDER BY p.kind,p.sort_order,p.id').all();
  const active=rows(result).filter(item=>item.kind!=='game');
  const games=await db.prepare('SELECT p.id,p.kind,p.title,p.sort_order FROM sharika_center_publishing p '+
   'JOIN sharika_game_catalog c ON c.id=p.id AND c.enabled=1 '+
   "WHERE p.kind='game' AND p.published=1 ORDER BY p.sort_order,p.id").all();
  const now=new Date().toISOString();
  const recentEventBoundary=new Date(Date.now()-30*86400000).toISOString();
  // Event-specific publishing is not enough: the global Event module must
  // also be enabled. Scheduled events are shown only if explicitly published.
  const eventsEnabled=active.some(item=>item.kind==='module'&&item.id==='events');
  const events=eventsEnabled?await db.prepare(
   'SELECT e.id,e.title,e.kind,e.description,e.starts_at,e.ends_at,e.banner_id,'+
   'e.prize_1,e.prize_2,e.prize_3,e.reward_labels_json,e.template_id,e.scoring_mode,e.country_code,e.video_url,e.animation_style,'+
   'CASE WHEN i.image_bytes>0 THEN i.version ELSE 0 END AS banner_version '+
   'FROM sharika_events e JOIN sharika_center_publishing p ON p.id=(\'event:\'||e.id) '+
   "AND p.kind='event' AND p.published=1 " +
   'LEFT JOIN sharika_banner_images i ON i.banner_id=e.banner_id '+
   "WHERE e.status='published' AND e.ends_at>=? AND (e.country_code='GLOBAL' OR e.country_code=?) "+
   'ORDER BY e.starts_at DESC LIMIT 30')
   .bind(recentEventBoundary,await readMemberCountry(db,uid)).all():{results:[]};
  return send({
   games:rows(games).filter(x=>HOSTED_GAME_IDS.has(x.id)||HOSTED_FREE_GAME_IDS.has(x.id)).map(safeItem),
   rankings:active.filter(x=>x.kind==='ranking').map(safeItem),
   modules:active.filter(x=>x.kind==='module').map(safeItem),
   events:rows(events).map(e=>({id:Number(e.id),title:e.title,kind:e.kind,
    description:e.description,starts_at:e.starts_at,ends_at:e.ends_at,
    template_id:e.template_id||'royal_gold',scoring_mode:e.scoring_mode||'gift_points',
    video_url:e.video_url||'',animation_style:e.animation_style||'cinematic',
    country_code:e.country_code||'GLOBAL',
    status:e.starts_at>now?'scheduled':e.ends_at>now?'live':'ended',
    banner_url:Number(e.banner_version)>0?'/api/center/events/'+Number(e.id)+'/banner?v='+Number(e.banner_version):null,
    prizes:[Number(e.prize_1)||0,Number(e.prize_2)||0,Number(e.prize_3)||0],
    reward_labels:(()=>{try{const a=JSON.parse(e.reward_labels_json||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string').slice(0,7):[]}catch(_){return []}})()})),
   issued_at:now,virtual_coins_only:true
  });
 }

 if(path==='/api/v1/center/game-launch-session'&&request.method==='POST'){
  let body;
  try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  if(Object.keys(body).some(key=>!['game_slug','room_id','table_id','game_mode','match_id'].includes(key)))
   return deny('invalid_game_launch',400);
  const slug=String(body.game_slug||''),roomId=String(body.room_id||'');
  let tableId=String(body.table_id||'main'),gameMode=String(body.game_mode||'room');
  const matchId=String(body.match_id||'');
  if(!/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug)||
     !/^[A-Za-z0-9_-]{1,40}$/.test(tableId)||
     !['room','center'].includes(gameMode)||
     (gameMode==='room'&&!/^[A-Za-z0-9_-]{8}$/.test(roomId))||
     (gameMode==='center'&&roomId!==''))return deny('invalid_game_launch',400);
  const recent=await db.prepare("SELECT COUNT(*) AS n FROM sharika_game_launch_sessions WHERE auth_uid=? AND created_at>=datetime('now','-1 minute')")
   .bind(uid).first();
  if(Number(recent?.n||0)>=12)return deny('game_launch_rate_limited',429);
  const integration=await db.prepare('SELECT game_slug,launch_path,multiplayer,enabled,wallet_mode FROM sharika_game_integrations WHERE game_slug=?')
   .bind(slug).first();
  if(!integration||integration.enabled!==1)return deny('game_not_enabled',403);
  if(/^star-(ludo|domino|jackaroo)-[1-3]$/.test(slug)&&integration.multiplayer!==1)
   return deny('game_not_multiplayer',409);
  if(integration.wallet_mode!=='sharika-coins')return deny('wallet_mode_not_supported',409);
  const publication=await db.prepare("SELECT p.id FROM sharika_center_publishing p JOIN sharika_game_catalog c ON c.id=p.id WHERE p.id=? AND p.kind='game' AND p.published=1 AND c.enabled=1")
   .bind(slug).first();
  if(!publication)return deny('game_not_published',403);
  let match=null,player2=null,engineTicket2=null,matchPlayers=[];
  if(matchId){
   if(!/^[A-Za-z0-9_-]{12,120}$/.test(matchId))return deny('invalid_match_id',400);
   match=await db.prepare('SELECT match_id,game_slug,table_id,source_type,source_room_id,status,expires_at,engine_match_id FROM sharika_game_matches WHERE match_id=?')
    .bind(matchId).first();
   if(!match||match.game_slug!==slug||match.status!=='running'||Number(match.expires_at)<=Math.floor(Date.now()/1e3))
    return deny('match_unavailable',409);
   player2=await db.prepare("SELECT state,seat_index FROM sharika_game_match_players WHERE match_id=? AND user_id=?")
    .bind(matchId,uid).first();
   if(!player2||player2.state!=='joined')return deny('match_membership_required',403);
   if(HOSTED_MATCH_GAME_IDS.has(slug)){
    try{
     const engine=await ensureGameEngineMatch(db,matchId);
     match.engine_match_id=engine.engine_match_id;
     matchPlayers=engine.players||[];
     engineTicket2=await getGameEngineTicket(db,matchId,uid);
    }catch(_){return deny('game_engine_unavailable',503)}
    if(!engineTicket2)return deny('game_engine_ticket_unavailable',503);
   }
   if(match.source_type==='room'){
    if(gameMode!=='room'||roomId!==match.source_room_id)return deny('match_room_mismatch',403);
    const member=await db.prepare('SELECT 1 AS ok FROM sharika_room_members WHERE room_id=? AND user_id=?')
     .bind(roomId,uid).first();
    if(!member)return deny('room_membership_required',403);
    if(!env?.VOICE_ROOMS)return deny('room_presence_unavailable',503);
    try{
     const live=new Set(await env.VOICE_ROOMS.getByName('sharika:presence:staging').presenceRoomMembers(roomId));
     if(!live.has(uid))return deny('room_membership_required',403);
    }catch(_){return deny('room_presence_unavailable',503)}
   }else if(gameMode!=='center'||roomId!=='')return deny('match_mode_mismatch',400);
   if(body.table_id&&tableId!==match.table_id)return deny('match_table_mismatch',409);
   tableId=match.table_id;
  }else if(gameMode==='room'){
   const member=await db.prepare('SELECT 1 AS ok FROM sharika_room_members WHERE room_id=? AND user_id=?')
    .bind(roomId,uid).first();
   if(!member)return deny('room_membership_required',403);
  }
  const identity=await db.prepare('SELECT u.public_no,u.name,u.pic,u.minor,'+activeSpecialSelect('u')+
   " FROM sharika_users u WHERE u.auth_uid=? AND u.status='active'").bind(uid).first();
  if(!identity)return deny('account_unavailable',404);
  if((HOSTED_WALLET_GAME_IDS.has(slug)||HOSTED_MATCH_GAME_IDS.has(slug))&&Number(identity.minor)!==0)
   return deny('game_not_eligible',403);
  const publicId=String(identity.public_no).padStart(8,'0');
  if(integration.launch_path!=='/games/'+slug+'/index.html')return deny('invalid_game_launch_path',409);
  const hostedWalletGame=HOSTED_WALLET_GAME_IDS.has(slug);
  const hostedMatchGame=HOSTED_MATCH_GAME_IDS.has(slug);
  if(hostedWalletGame||hostedMatchGame){
   if(hostedWalletGame&&matchId)return deny('hosted_game_match_not_supported',409);
   const ticketBytes=crypto.getRandomValues(new Uint8Array(32));
   const ticket=btoa(String.fromCharCode(...ticketBytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket));
   const ticketHash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   const launchId=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   try{
    await db.prepare('INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,match_id,expires_at,table_id,game_mode) VALUES(?,?,?,?,?,?,?,?,?)')
     .bind(launchId,ticketHash,slug,uid,gameMode==='room'?roomId:null,match?.match_id||null,Math.floor(Date.now()/1e3)+90,tableId,gameMode).run();
   }catch(_){return deny('game_launch_ticket_unavailable',503)}
   return send({launch_allowed:true,ticket,game_slug:slug,launch_path:integration.launch_path,
    room_id:gameMode==='room'?roomId:null,table_id:tableId,game_mode:gameMode,wallet_mode:'sharika-coins',
    settlement_enabled:hostedWalletGame,play_mode:hostedWalletGame?'sharika-coins':'free-multiplayer',
    expires_in_seconds:90,match_id:match?.match_id||null,engine_match_id:match?.engine_match_id||null,
    engine_ticket:engineTicket2,engine_room_id:'friends',seat_index:player2?.seat_index??null,
     match_players:matchPlayers.map(p=>({seat_index:Number(p.seat_index),profile:p.profile||null})),
    source_type:match?.source_type||null,identity:{public_id:publicId,special_id:identity.special_id||null,
     display_id:identity.special_id||publicId,name:identity.name,pic:identity.pic||null}},201);
  }
  return send({launch_allowed:true,game_slug:slug,launch_path:integration.launch_path,
   room_id:match?.source_room_id||roomId||null,table_id:tableId,game_mode:gameMode,
   engine_room_id:'friends',match_id:match?.match_id||null,engine_match_id:match?.engine_match_id||null,
   engine_ticket:engineTicket2,seat_index:player2?.seat_index??null,source_type:match?.source_type||null,
    match_players:matchPlayers.map(p=>({seat_index:Number(p.seat_index),profile:p.profile||null})),
   wallet_mode:'sharika-coins',settlement_enabled:false,play_mode:'preview',
   identity:{public_id:publicId,special_id:identity.special_id||null,display_id:identity.special_id||publicId,
    name:identity.name,pic:identity.pic||null}});
 }

 if(path==='/api/v1/center/launch-ticket'&&request.method==='POST'){
  // Android must first authenticate through its existing Firebase token.
  // The URL carries ONLY this one-time 90-second random ticket, never an ID token.
  const now=Date.now();
  const recent=await db.prepare('SELECT COUNT(*) AS n FROM sharika_center_launch_tickets '+
    'WHERE auth_uid=? AND created_at_ms>?').bind(uid,now-60000).first();
  if(Number(recent?.n||0)>=8)return deny('launch_ticket_rate_limited',429);
  const random=crypto.getRandomValues(new Uint8Array(32));
  const ticket=btoa(String.fromCharCode(...random))
   .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket));
  const hashed=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  await db.prepare('INSERT INTO sharika_center_launch_tickets('+
    'token_sha256,auth_uid,created_at_ms,expires_at_ms) VALUES(?,?,?,?)')
    .bind(hashed,uid,now,now+90000).run();
  return send({ticket,expires_in_seconds:90},201);
 }
 if(!path.startsWith('/api/v1/center/admin'))return deny('not_found',404);
 if(!await superAdmin(db,uid))return deny('admin_forbidden');
 // This authenticated state also backs the Admin Panel's read-only recovery view
 // when the separate game-catalog management endpoint is unavailable.
 if(path==='/api/v1/center/admin/state'&&request.method==='GET'){
  const [items,events,rules,engine]=await Promise.all([
   db.prepare('SELECT * FROM sharika_center_publishing ORDER BY kind,sort_order,id').all(),
   db.prepare('SELECT id,title,kind,status,starts_at,ends_at FROM sharika_events ORDER BY id DESC LIMIT 100').all(),
   db.prepare('SELECT game_id,win_rate_basis_points,target_rtp_basis_points,status,notes,changed_at FROM sharika_center_odds_drafts ORDER BY game_id').all(),
   db.prepare('SELECT id,enabled FROM sharika_game_catalog ORDER BY id').all()
  ]);
  return send({
   items:[
    ...GAME_DEFINITIONS.map(game=>{
     const publication=rows(items).find(item=>item.kind==='game'&&item.id===game.id);
     return {id:game.id,kind:'game',title:game.name,
      sort_order:Number(publication?.sort_order)||0,
      published:publication?.published===1};
    }),
    ...rows(items).filter(item=>item.kind!=='game').map(safeItem)
   ],
   events:rows(events),
   odds_drafts:rows(rules),
   engine_games:rows(engine),
   notice:'Odds are drafts only until the game engine implements a verified published rule version.'
  });
 }
 if(path==='/api/v1/center/admin/visibility'&&request.method==='PATCH'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const id=String(body.id||''),kind=String(body.kind||'');
  if(!ALLOWED_KINDS.has(kind)||!SAFE_KEY.test(id)||typeof body.published!=='boolean')
   return deny('invalid_publication',400);
  if(kind==='event'){
   const eventId=/^event:([1-9][0-9]{0,10})$/.exec(id);
   if(!eventId)return deny('invalid_event',400);
   const event=await db.prepare('SELECT id,status,ends_at FROM sharika_events WHERE id=?')
    .bind(Number(eventId[1])).first();
   if(!event)return deny('event_not_found',404);
   // Publishing an unfinished or expired event would create a misleading
   // checked admin toggle with no corresponding member-visible event.
   if(body.published&&event.status!=='published')return deny('event_not_ready',409);
   if(body.published&&Date.parse(event.ends_at)<=Date.now())return deny('event_expired',409);
   await db.prepare("INSERT OR IGNORE INTO sharika_center_publishing(id,kind,title,published) VALUES(?,'event',?,0)")
    .bind(id,'Event '+eventId[1]).run();
  }
  const existed=await db.prepare('SELECT id,kind,published FROM sharika_center_publishing WHERE id=? AND kind=?')
   .bind(id,kind).first();
  if(!existed)return deny('item_not_found',404);
  // Do not publish rankings without a verified data source. Admin may
  // prepare unsupported categories, but members must never see fake winners.
  if(kind==='ranking'&&body.published&&
      !['rich','charm','room','games','recharge','noble','lucky','cp','bd','agency','host'].includes(id))
    return deny('ranking_source_not_ready',409);
  if(kind==='game'&&body.published){
   const ready=await db.prepare('SELECT enabled FROM sharika_game_catalog WHERE id=?')
    .bind(id).first();
   if(ready?.enabled!==1)return deny('game_engine_disabled',409);
  }
  await db.batch([
   db.prepare("UPDATE sharika_center_publishing SET published=?,updated_by=?,updated_at=datetime('now') WHERE id=? AND kind=?")
    .bind(body.published?1:0,uid,id,kind),
   db.prepare('INSERT INTO sharika_center_audit(actor_uid,action,target,details_json) VALUES(?,?,?,?)')
    .bind(uid,'visibility_update',kind+':'+id,JSON.stringify({from:!!existed.published,to:body.published}))
  ]);
  return send({id,kind,published:body.published,server_enforced:true});
 }
 if(path==='/api/v1/center/admin/odds-draft'&&request.method==='PATCH'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const game_id=String(body.game_id||'');
  const win=body.win_rate_basis_points,rtp=body.target_rtp_basis_points;
  if(!SAFE_KEY.test(game_id)||!Number.isInteger(win)||win<0||win>10000||
      !Number.isInteger(rtp)||rtp<0||rtp>10000||
      typeof body.notes!=='string'||body.notes.length>500)
   return deny('invalid_odds_draft',400);
  const game=await db.prepare('SELECT id FROM sharika_game_catalog WHERE id=?').bind(game_id).first();
  if(!game)return deny('game_not_found',404);
  // Important: no hidden probability changes. Enabling new odds requires
  // a versioned engine adapter, disclosure, full payout QA and round isolation.
  await db.batch([
   db.prepare("INSERT INTO sharika_center_odds_drafts(game_id,win_rate_basis_points,target_rtp_basis_points,notes,changed_by) "+
    "VALUES(?,?,?,?,?) ON CONFLICT(game_id) DO UPDATE SET "+
    "win_rate_basis_points=excluded.win_rate_basis_points,target_rtp_basis_points=excluded.target_rtp_basis_points,"+
    "notes=excluded.notes,changed_by=excluded.changed_by,changed_at=datetime('now')")
    .bind(game_id,win,rtp,body.notes,uid),
   db.prepare('INSERT INTO sharika_center_audit(actor_uid,action,target,details_json) VALUES(?,?,?,?)')
    .bind(uid,'odds_draft_update',game_id,JSON.stringify({win_rate_basis_points:win,target_rtp_basis_points:rtp}))
  ]);
  return send({game_id,status:'pending_engine_adapter',applied_to_live_games:false,
   notice:'Saved as a draft. Current game odds and active rounds remain unchanged.'});
 }
 return deny('center_route_not_found',404);
}