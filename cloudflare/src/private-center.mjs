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
 'geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77','luckywheel','oceanhunter',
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
export const HOSTED_WALLET_GAME_IDS=new Set([
 'greedy',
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
// These games use no Sharika coin wallet. Kurdistan Bridge is a score-only
// runner: its server verifies distance and leaderboard entries, but never
// debits an entry fee or credits a coin reward.
export const NO_WALLET_GAME_IDS=new Set([...HOSTED_MATCH_GAME_IDS,'kurdistanbridge']);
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
// Runtime enforcement is opt-in per product to preserve existing launches during
// staged migration. Once activated, every launch and ticket redemption checks
// the active tenant grant; suspension/revocation therefore blocks new sessions.
export async function gameLicenseAllowsLaunch(db,tenantId,gameId){
 const product=await db.prepare(
  "SELECT p.license_enforced,p.adapter_state,p.wallet_mode,i.enabled AS integration_enabled,"+
  "i.launch_path,i.wallet_mode AS integration_wallet,c.enabled AS game_enabled,cp.published "+
  "FROM sharika_game_license_products p "+
  "LEFT JOIN sharika_game_integrations i ON i.game_slug=p.game_id "+
  "LEFT JOIN sharika_game_catalog c ON c.id=p.game_id "+
  "LEFT JOIN sharika_center_publishing cp ON cp.id=p.game_id AND cp.kind='game' "+
  "WHERE p.game_id=?")
  .bind(gameId).first();
 if(!product)return {allowed:false,reason:'license_product_not_registered'};
 // Never let an imported legacy row bypass an explicitly pending/blocked adapter.
 // This prevents catalogue-enabled cards from reaching a preview or incomplete game.
 if(product.adapter_state==='pending_adapter'||product.adapter_state==='blocked')
  return {allowed:false,reason:'game_adapter_not_ready'};
 if(Number(product.license_enforced)!==1)return {allowed:true,license_required:false};
 // Legacy integration rows constrain wallet_mode to sharika-coins/demo-only.
 // Free multiplayer Ludo/Domino/Jackaroo are explicitly no-wallet games.
 const effectiveIntegrationWallet=NO_WALLET_GAME_IDS.has(gameId)?'none':product.integration_wallet;
 const adapterReady=product.adapter_state==='active'&&product.integration_enabled===1&&
  product.game_enabled===1&&product.published===1&&
  product.launch_path==='/games/'+gameId+'/index.html'&&
  ['none','sharika-coins'].includes(product.wallet_mode)&&product.wallet_mode===effectiveIntegrationWallet;
 if(!adapterReady)return {allowed:false,license_required:true,reason:'game_adapter_or_launch_qa_not_ready'};
 const grant=await db.prepare(
  "SELECT l.license_id,l.status,l.expires_at,t.status AS tenant_status "+
  "FROM sharika_game_licenses l JOIN sharika_game_license_tenants t ON t.tenant_id=l.tenant_id "+
  "WHERE l.tenant_id=? AND l.game_id=? LIMIT 1")
  .bind(tenantId,gameId).first();
 const valid=grant?.status==='active'&&grant.tenant_status==='active'&&
  (!grant.expires_at||Date.parse(grant.expires_at)>Date.now());
 if(!valid&&grant?.license_id){
  await db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,detail_code) VALUES(?,?,?,'validation_denied',?)")
   .bind(grant.license_id,tenantId,gameId,grant.tenant_status!=='active'?'tenant_inactive':grant.status==='active'?'license_expired':'license_'+grant.status).run();
 }
 return {allowed:!!valid,license_required:true,reason:valid?null:!grant?'license_missing':grant.tenant_status!=='active'?'tenant_inactive':grant.status==='active'?'license_expired':'license_'+grant.status};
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
   games:rows(games).filter(x=>HOSTED_GAME_IDS.has(x.id)).map(safeItem),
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
  const licenseGate=await gameLicenseAllowsLaunch(db,'sharika-primary',slug);
  if(!licenseGate.allowed)return deny('game_license_required',403);
  if(/^star-(ludo|domino|jackaroo)-[1-3]$/.test(slug)&&integration.multiplayer!==1)
   return deny('game_not_multiplayer',409);
  const hostedWalletGame=HOSTED_WALLET_GAME_IDS.has(slug);
  const hostedMatchGame=HOSTED_MATCH_GAME_IDS.has(slug);
  // Generic registry games may launch only with an explicit no-wallet mode.
  // Keep the legacy allowlist until the signed license registry replaces it.
  const freeWebGame=integration.wallet_mode==='none'&&
   HOSTED_GAME_IDS.has(slug)&&!hostedWalletGame&&!hostedMatchGame;
  if(integration.wallet_mode!=='sharika-coins'&&!freeWebGame&&!hostedMatchGame)
   return deny('wallet_mode_not_supported',409);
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
  if(hostedWalletGame||hostedMatchGame||freeWebGame){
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
    room_id:gameMode==='room'?roomId:null,table_id:tableId,game_mode:gameMode,
    wallet_mode:(freeWebGame||hostedMatchGame)?'none':'sharika-coins',
    settlement_enabled:hostedWalletGame,
    play_mode:hostedWalletGame?'sharika-coins':hostedMatchGame?'free-multiplayer':'free',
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
 // Game License Registry: super-admin-only control plane. Raw secrets are
 // returned exactly once at issue/rotation; only SHA-256 hashes are persisted.
 const licenseSecret=async()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const secret='shl_live_'+btoa(String.fromCharCode(...bytes)).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));
  const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  return {secret,hash};
 };
 if(path==='/api/v1/center/admin/tenant-wallet-integrations'&&request.method==='GET'){
  const result=await db.prepare(
   'SELECT w.tenant_id,t.tenant_name,w.adapter_key,w.credential_binding_name,w.currency_code,'+
   'w.status,w.supports_debit,w.supports_credit,w.requires_idempotency,w.last_verified_at,'+
   'w.readiness_note,w.created_at,w.updated_at FROM sharika_game_tenant_wallet_integrations w '+
   'JOIN sharika_game_license_tenants t ON t.tenant_id=w.tenant_id ORDER BY w.tenant_id').all();
  return send({integrations:rows(result),secrets_returned:false});
 }
 if(path==='/api/v1/center/admin/tenant-wallet-integrations'&&request.method==='POST'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const tenantId=String(body.tenant_id||''),adapterKey=String(body.adapter_key||'');
  const binding=String(body.credential_binding_name||''),currency=String(body.currency_code||'COIN');
  if(Object.keys(body).some(k=>!['tenant_id','adapter_key','credential_binding_name','currency_code'].includes(k))||
   !/^[a-z0-9][a-z0-9_-]{2,79}$/.test(tenantId)||
   !/^[a-zA-Z0-9._:-]{3,100}$/.test(adapterKey)||
   !/^[A-Z][A-Z0-9_]{2,119}$/.test(binding)||
   !/^[A-Z][A-Z0-9]{2,11}$/.test(currency))return deny('invalid_tenant_wallet_integration',400);
  const tenant=await db.prepare("SELECT tenant_id FROM sharika_game_license_tenants WHERE tenant_id=? AND status='active'").bind(tenantId).first();
  if(!tenant)return deny('license_tenant_unavailable',404);
  try{
   await db.batch([
    db.prepare("INSERT INTO sharika_game_tenant_wallet_integrations(tenant_id,adapter_key,credential_binding_name,currency_code) VALUES(?,?,?,?)")
     .bind(tenantId,adapterKey,binding,currency),
    db.prepare("INSERT INTO sharika_game_tenant_wallet_audit(tenant_id,action,actor_uid,detail_code) VALUES(?,'created',?,'connector_configured_pending_qa')")
     .bind(tenantId,uid)
   ]);
  }catch(_){return deny('tenant_wallet_integration_exists_or_unavailable',409)}
  return send({tenant_id:tenantId,adapter_key:adapterKey,credential_binding_name:binding,currency_code:currency,status:'pending',secrets_returned:false,activation_requires_signed_sandbox_qa:true},201);
 }
 if(path==='/api/v1/center/admin/tenant-wallet-integrations/status'&&request.method==='PATCH'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const tenantId=String(body.tenant_id||''),status=String(body.status||'');
  if(Object.keys(body).some(k=>!['tenant_id','status'].includes(k))||
   !/^[a-z0-9][a-z0-9_-]{2,79}$/.test(tenantId)||!['suspended','blocked'].includes(status))
   return deny('invalid_tenant_wallet_status',400);
  const result=await db.prepare('UPDATE sharika_game_tenant_wallet_integrations SET status=?,updated_at=datetime(\'now\') WHERE tenant_id=?')
   .bind(status,tenantId).run();
  if(Number(result?.meta?.changes||0)!==1)return deny('tenant_wallet_integration_not_found',404);
  await db.prepare("INSERT INTO sharika_game_tenant_wallet_audit(tenant_id,action,actor_uid,detail_code) VALUES(?,?,?,?)")
   .bind(tenantId,status,uid,'admin_'+status).run();
  return send({tenant_id:tenantId,status,activation_requires_signed_sandbox_qa:true});
 }
 if(path==='/api/v1/center/admin/game-licenses'&&request.method==='GET'){
  const result=await db.prepare(
   'SELECT l.license_id,l.tenant_id,t.tenant_name,l.game_id,l.status,l.issued_at,l.expires_at,l.activated_at,l.revoked_at,'+
   'p.adapter_state,p.wallet_mode FROM sharika_game_licenses l '+
   'JOIN sharika_game_license_tenants t ON t.tenant_id=l.tenant_id '+
   'JOIN sharika_game_license_products p ON p.game_id=l.game_id '+
   'ORDER BY l.tenant_id,l.game_id').all();
  return send({licenses:rows(result),secrets_returned:false});
 }
 if(path==='/api/v1/center/admin/game-license-tenants'&&request.method==='POST'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const tenantId=String(body.tenant_id||''),tenantName=String(body.tenant_name||'');
  if(Object.keys(body).some(k=>!['tenant_id','tenant_name'].includes(k))||
    !/^[a-z0-9][a-z0-9_-]{2,79}$/.test(tenantId)||tenantName.length<1||tenantName.length>120)
   return deny('invalid_license_tenant',400);
  try{
   await db.prepare('INSERT INTO sharika_game_license_tenants(tenant_id,tenant_name,status) VALUES(?,?,\'active\')')
    .bind(tenantId,tenantName).run();
  }catch(_){return deny('license_tenant_exists_or_unavailable',409)}
  return send({tenant_id:tenantId,tenant_name:tenantName,status:'active'},201);
 }
 if(path==='/api/v1/center/admin/game-license-issue'&&request.method==='POST'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const tenantId=String(body.tenant_id||'sharika-primary'),gameId=String(body.game_id||'');
  const expiresAt=body.expires_at==null?null:String(body.expires_at);
  if(Object.keys(body).some(k=>!['tenant_id','game_id','expires_at'].includes(k))||
    !/^[a-z0-9][a-z0-9_-]{2,79}$/.test(tenantId)||!SAFE_KEY.test(gameId)||
    (expiresAt!==null&&(!/^\\d{4}-\\d{2}-\\d{2}T/.test(expiresAt)||!Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=Date.now())))
   return deny('invalid_license_issue',400);
  const tenant=await db.prepare("SELECT tenant_id FROM sharika_game_license_tenants WHERE tenant_id=? AND status='active'").bind(tenantId).first();
  if(!tenant)return deny('license_tenant_unavailable',404);
  const product=await db.prepare('SELECT game_id FROM sharika_game_license_products WHERE game_id=?').bind(gameId).first();
  if(!product)return deny('license_product_not_found',404);
  const grant=await db.prepare('SELECT license_id,status,secret_sha256 FROM sharika_game_licenses WHERE tenant_id=? AND game_id=?')
   .bind(tenantId,gameId).first();
  if(grant&&(grant.status!=='pending'||grant.secret_sha256))return deny('license_not_issuable',409);
  const issued=await licenseSecret();
  const licenseId=grant?.license_id||('shl_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''));
  const statements=grant?[
   db.prepare("UPDATE sharika_game_licenses SET secret_sha256=?,expires_at=?,issued_at=datetime('now'),updated_at=datetime('now') WHERE license_id=? AND status='pending' AND secret_sha256 IS NULL")
    .bind(issued.hash,expiresAt,licenseId),
   db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) SELECT license_id,tenant_id,game_id,'secret_issued',?,'admin_issue' FROM sharika_game_licenses WHERE license_id=? AND secret_sha256=?")
    .bind(uid,licenseId,issued.hash)
  ]:[
   db.prepare("INSERT OR IGNORE INTO sharika_game_licenses(license_id,tenant_id,game_id,secret_sha256,status,expires_at,created_by) VALUES(?,?,?,?,'pending',?,?)")
    .bind(licenseId,tenantId,gameId,issued.hash,expiresAt,uid),
   db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) SELECT license_id,tenant_id,game_id,'secret_issued',?,'admin_issue' FROM sharika_game_licenses WHERE license_id=? AND secret_sha256=?")
    .bind(uid,licenseId,issued.hash)
  ];
  try{
   const result=await db.batch(statements);
   if(Number(result?.[0]?.meta?.changes||0)!==1)return deny('license_issue_conflict_retry',409);
  }catch(_){return deny('license_issue_conflict_retry',409)}
  return send({license_id:licenseId,tenant_id:tenantId,game_id:gameId,status:'pending',license_secret:issued.secret,secret_displayed_once:true,activation_requires_verified_adapter:true},201);
 }
 if(path==='/api/v1/center/admin/game-license-rotate'&&request.method==='POST'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const licenseId=String(body.license_id||'');
  if(Object.keys(body).some(k=>k!=='license_id')||!/^shl_[a-f0-9]{32}$/.test(licenseId))return deny('invalid_license_id',400);
  const grant=await db.prepare('SELECT license_id,tenant_id,game_id,status FROM sharika_game_licenses WHERE license_id=?').bind(licenseId).first();
  if(!grant||['revoked','expired'].includes(grant.status))return deny('license_not_rotatable',409);
  const issued=await licenseSecret();
  await db.batch([
   db.prepare("UPDATE sharika_game_licenses SET secret_sha256=?,status='pending',activated_at=NULL,updated_at=datetime('now') WHERE license_id=?")
    .bind(issued.hash,licenseId),
   db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) VALUES(?,?,?,'rotated',?,'old_secret_invalidated')")
    .bind(licenseId,grant.tenant_id,grant.game_id,uid)
  ]);
  return send({license_id:licenseId,status:'pending',license_secret:issued.secret,secret_displayed_once:true,old_secret_invalidated:true},200);
 }
 if(path==='/api/v1/center/admin/game-license-product'&&request.method==='PATCH'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const gameId=String(body.game_id||''),adapterState=String(body.adapter_state||'');
  const walletMode=String(body.wallet_mode||''),launchPath=String(body.launch_path||''),adapterKey=String(body.adapter_key||'');
  const readinessNote=String(body.readiness_note||'');
  if(Object.keys(body).some(k=>!['game_id','adapter_state','wallet_mode','launch_path','adapter_key','readiness_note'].includes(k))||
    !SAFE_KEY.test(gameId)||!['pending_adapter','ready_for_qa','active','blocked'].includes(adapterState)||
    !['none','sharika-coins','external','pending'].includes(walletMode)||
    (launchPath!==''&&launchPath!=='/games/'+gameId+'/index.html')||
    (adapterKey!==''&&!/^[a-zA-Z0-9._:-]{2,100}$/.test(adapterKey))||readinessNote.length>300)
   return deny('invalid_license_product',400);
  const product=await db.prepare('SELECT game_id FROM sharika_game_license_products WHERE game_id=?').bind(gameId).first();
  if(!product)return deny('license_product_not_found',404);
  if(adapterState==='active'){
   const integration=await db.prepare('SELECT enabled,launch_path,wallet_mode FROM sharika_game_integrations WHERE game_slug=?').bind(gameId).first();
   const catalog=await db.prepare('SELECT enabled FROM sharika_game_catalog WHERE id=?').bind(gameId).first();
   const publication=await db.prepare("SELECT published FROM sharika_center_publishing WHERE id=? AND kind='game'").bind(gameId).first();
   const integrationWallet=NO_WALLET_GAME_IDS.has(gameId)?'none':integration?.wallet_mode;
  if(!adapterKey||launchPath!=='/games/'+gameId+'/index.html'||walletMode==='pending'||
      !integration||integration.enabled!==1||integration.launch_path!==launchPath||
      integrationWallet!==walletMode||catalog?.enabled!==1||publication?.published!==1)
    return deny('game_adapter_or_launch_qa_not_ready',409);
  }
  await db.batch([
   db.prepare("UPDATE sharika_game_license_products SET adapter_state=?,wallet_mode=?,launch_path=?,adapter_key=?,readiness_note=?,updated_at=datetime('now') WHERE game_id=?")
    .bind(adapterState,walletMode,launchPath||null,adapterKey||null,readinessNote,gameId),
   db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) SELECT license_id,tenant_id,game_id,'adapter_updated',?,? FROM sharika_game_licenses WHERE tenant_id='sharika-primary' AND game_id=?")
    .bind(uid,'adapter_'+adapterState,gameId)
  ]);
  return send({game_id:gameId,adapter_state:adapterState,wallet_mode:walletMode,launch_path:launchPath||null,license_enforcement_activated:false,notice:'Adapter readiness saved; issue and activate the license separately after QA.'});
 }
 if(path==='/api/v1/center/admin/game-license-status'&&request.method==='PATCH'){
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  const licenseId=String(body.license_id||''),action=String(body.action||'');
  if(Object.keys(body).some(k=>!['license_id','action'].includes(k))||
    !/^shl_[a-f0-9]{32}$/.test(licenseId)||!['activate','suspend','revoke'].includes(action))
   return deny('invalid_license_status_change',400);
  const grant=await db.prepare('SELECT license_id,tenant_id,game_id,status,secret_sha256,expires_at FROM sharika_game_licenses WHERE license_id=?').bind(licenseId).first();
  if(!grant)return deny('license_not_found',404);
  if(action==='activate'){
   if(!grant.secret_sha256||['revoked','expired'].includes(grant.status)||
      (grant.expires_at&&Date.parse(grant.expires_at)<=Date.now()))return deny('license_not_activatable',409);
   const gate=await db.prepare(
    "SELECT p.adapter_state,p.wallet_mode,i.enabled,i.launch_path,i.wallet_mode AS integration_wallet,c.enabled AS game_enabled,cp.published "+
    "FROM sharika_game_license_products p JOIN sharika_game_integrations i ON i.game_slug=p.game_id "+
    "JOIN sharika_game_catalog c ON c.id=p.game_id LEFT JOIN sharika_center_publishing cp ON cp.id=p.game_id AND cp.kind='game' "+
    "WHERE p.game_id=?").bind(grant.game_id).first();
   const integrationWallet=NO_WALLET_GAME_IDS.has(grant.game_id)?'none':gate?.integration_wallet;
   if(!gate||gate.adapter_state!=='active'||gate.enabled!==1||gate.game_enabled!==1||gate.published!==1||
      gate.launch_path!=='/games/'+grant.game_id+'/index.html'||
      !['none','sharika-coins'].includes(gate.wallet_mode)||gate.wallet_mode!==integrationWallet)
    return deny('game_adapter_or_launch_qa_not_ready',409);
   await db.batch([
    db.prepare("UPDATE sharika_game_licenses SET status='active',activated_at=datetime('now'),updated_at=datetime('now') WHERE license_id=?")
     .bind(licenseId),
    db.prepare("UPDATE sharika_game_license_products SET license_enforced=1,updated_at=datetime('now') WHERE game_id=?")
     .bind(grant.game_id),
    db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) VALUES(?,?,?,'activated',?,'adapter_catalog_publish_gate_passed')")
     .bind(licenseId,grant.tenant_id,grant.game_id,uid)
   ]);
   return send({license_id:licenseId,status:'active',launch_authorized:true});
  }
  if(action==='suspend'&&['revoked','expired'].includes(grant.status))return deny('license_not_suspendable',409);
  if(action==='revoke'&&grant.status==='revoked')return deny('license_already_revoked',409);
  const next=action==='suspend'?'suspended':'revoked';
  await db.batch([
   db.prepare("UPDATE sharika_game_licenses SET status=?,revoked_at=CASE WHEN ?='revoked' THEN datetime('now') ELSE revoked_at END,updated_at=datetime('now') WHERE license_id=?")
    .bind(next,next,licenseId),
   db.prepare("INSERT INTO sharika_game_license_audit(license_id,tenant_id,game_id,action,actor_uid,detail_code) VALUES(?,?,?,?,?,?)")
    .bind(licenseId,grant.tenant_id,grant.game_id,next,uid,'admin_'+action)
  ]);
  return send({license_id:licenseId,status:next});
 }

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