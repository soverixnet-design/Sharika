import {readMemberCountry} from './event-audience.mjs';
// Sharika Private Center: authenticated, server-side publishing boundary.
// Explicitly shipped as STAGING-ONLY until all external game providers honor
// the same visibility policy. Never infer permissions from client flags.
const ALLOWED_KINDS=new Set(['game','ranking','event','module']);
const SAFE_KEY=/^[a-z][a-z0-9:-]{1,79}$/;
// Each published website game must have a real hosted HTML entry point.
// The legacy food-wheel engine currently has no separate hosted asset;
// exclude it rather than showing an unusable duplicate card.
const HOSTED_GAME_IDS=new Set(['royal-slots','royal-ace','cleopatra','greedy-classic',
 'food-deluxe','greedybaby','sovera-gaddy','sovera-food','night-food','greedy-wheel',
 'fruit-royale','jackpot-fruit','star-ludo-1','star-ludo-2','star-ludo-3',
 'star-domino-1','star-domino-2','star-domino-3',
 'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3']);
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
export async function handlePrivateCenter({request,path,db,uid,reply,fail,cors}){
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
  let body;try{body=await bodyJson(request)}catch(e){return deny(e.message,400)}
  if(Object.keys(body).some(key=>!['game_slug','room_id','table_id','game_mode','match_id'].includes(key)))
   return deny('invalid_game_launch',400);
  const slug=String(body.game_slug||''),roomId=String(body.room_id||'');
  let tableId=String(body.table_id||'main'),gameMode=String(body.game_mode||'room');
  const matchId=String(body.match_id||'');
  if(!/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug)||
     !/^[A-Za-z0-9_-]{1,40}$/.test(tableId)||
     !['room','center'].includes(gameMode)||
     gameMode==='room'&&!/^[A-Za-z0-9_-]{8}$/.test(roomId)||
     gameMode==='center'&&roomId!=='')
   return deny('invalid_game_launch',400);
  const recent=await db.prepare("SELECT COUNT(*) AS n FROM sharika_game_launch_sessions WHERE auth_uid=? AND created_at>=datetime('now','-1 minute')")
   .bind(uid).first();
  if(Number(recent?.n||0)>=12)return deny('game_launch_rate_limited',429);
  const integration=await db.prepare('SELECT game_slug,launch_path,multiplayer,enabled,wallet_mode FROM sharika_game_integrations WHERE game_slug=?')
   .bind(slug).first();
  if(!integration||integration.enabled!==1)return deny('game_not_enabled',403);
  if(integration.wallet_mode!=='sharika-coins')return deny('wallet_mode_not_supported',409);
  const publication=await db.prepare("SELECT p.id FROM sharika_center_publishing p JOIN sharika_game_catalog c ON c.id=p.id WHERE p.id=? AND p.kind='game' AND p.published=1 AND c.enabled=1")
   .bind(slug).first();
  if(!publication)return deny('game_not_published',403);
  let match=null;
  if(matchId){
   if(!/^[A-Za-z0-9_-]{12,120}$/.test(matchId))return deny('invalid_match_id',400);
   match=await db.prepare("SELECT match_id,game_slug,table_id,source_type,source_room_id,status,expires_at,engine_match_id FROM sharika_game_matches WHERE match_id=?")
    .bind(matchId).first();
   if(!match||match.game_slug!==slug||!['waiting','running'].includes(match.status)||
      Number(match.expires_at)<=Math.floor(Date.now()/1000))
    return deny('match_unavailable',409);
   const player=await db.prepare("SELECT state,seat_index FROM sharika_game_match_players WHERE match_id=? AND user_id=?")
    .bind(matchId,uid).first();
   if(!player||player.state!=='joined')return deny('match_membership_required',403);
   if(match.source_type==='room'){
    if(gameMode!=='room'||roomId!==match.source_room_id)return deny('match_room_mismatch',403);
    const member=await db.prepare('SELECT 1 AS ok FROM sharika_room_members WHERE room_id=? AND user_id=?')
     .bind(roomId,uid).first();
    if(!member)return deny('room_membership_required',403);
   }else if(gameMode!=='center'||roomId!=='')return deny('match_mode_mismatch',400);
   if(body.table_id&&tableId!==match.table_id)return deny('match_table_mismatch',409);
   tableId=match.table_id;
  }else if(gameMode==='room'){
   const member=await db.prepare('SELECT 1 AS ok FROM sharika_room_members WHERE room_id=? AND user_id=?')
    .bind(roomId,uid).first();
   if(!member)return deny('room_membership_required',403);
  }
  const identity=await db.prepare("SELECT u.public_no,u.name,u.pic,"+
    "(SELECT si.special_id FROM sharika_special_ids si WHERE si.auth_uid=u.auth_uid AND (si.expires_at IS NULL OR si.expires_at>datetime('now')) LIMIT 1) AS special_id "+
    "FROM sharika_users u WHERE u.auth_uid=? AND u.status='active'")
   .bind(uid).first();
  if(!identity)return deny('account_unavailable',404);
  const publicId=String(identity.public_no).padStart(8,'0');
  if(integration.launch_path!=='/games/'+slug+'/index.html')
   return deny('invalid_game_launch_path',409);
  return send({launch_allowed:true,game_slug:slug,launch_path:integration.launch_path,
   room_id:match?.source_room_id||roomId||null,table_id:tableId,game_mode:gameMode,
   match_id:match?.match_id||null,engine_match_id:match?.engine_match_id||null,
   source_type:match?.source_type||null,wallet_mode:'sharika-coins',settlement_enabled:false,
   play_mode:'preview',identity:{public_id:publicId,special_id:identity.special_id||null,
    display_id:identity.special_id||publicId,name:identity.name,pic:identity.pic||null}});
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
 if(path==='/api/v1/center/admin/state'&&request.method==='GET'){
  const [items,events,rules,engine]=await Promise.all([
   db.prepare('SELECT * FROM sharika_center_publishing ORDER BY kind,sort_order,id').all(),
   db.prepare('SELECT id,title,kind,status,starts_at,ends_at FROM sharika_events ORDER BY id DESC LIMIT 100').all(),
   db.prepare('SELECT game_id,win_rate_basis_points,target_rtp_basis_points,status,notes,changed_at FROM sharika_center_odds_drafts ORDER BY game_id').all(),
   db.prepare('SELECT id,enabled FROM sharika_game_catalog ORDER BY id').all()
  ]);
  return send({
   items:rows(items).map(safeItem),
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
}).test(integration.launch_path||''))
   return deny('invalid_game_launch_path',409);
  return send({launch_allowed:true,game_slug:slug,launch_path:integration.launch_path,
   room_id:match?.source_room_id||roomId||null,table_id:tableId,game_mode:gameMode,
   match_id:match?.match_id||null,engine_match_id:match?.engine_match_id||null,
   source_type:match?.source_type||null,wallet_mode:'sharika-coins',settlement_enabled:false,
   play_mode:'preview',identity:{public_id:publicId,special_id:identity.special_id||null,
    display_id:identity.special_id||publicId,name:identity.name,pic:identity.pic||null}});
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
 if(path==='/api/v1/center/admin/state'&&request.method==='GET'){
  const [items,events,rules,engine]=await Promise.all([
   db.prepare('SELECT * FROM sharika_center_publishing ORDER BY kind,sort_order,id').all(),
   db.prepare('SELECT id,title,kind,status,starts_at,ends_at FROM sharika_events ORDER BY id DESC LIMIT 100').all(),
   db.prepare('SELECT game_id,win_rate_basis_points,target_rtp_basis_points,status,notes,changed_at FROM sharika_center_odds_drafts ORDER BY game_id').all(),
   db.prepare('SELECT id,enabled FROM sharika_game_catalog ORDER BY id').all()
  ]);
  return send({
   items:rows(items).map(safeItem),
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