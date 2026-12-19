import {handleSharikaBoardMatchGameplay} from './sharika-board-match-gameplay.mjs';
// Sharika-authenticated, free-play board-match lobby adapter.
// Gameplay start/commands remain fail-closed until the original engine rules are
// ported and verified against the isolated Sharika match tables.
const SLUG=/^star-(?:domino|jackaroo|ludo)-[123]$/;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const uuid=()=>crypto.randomUUID();

function validSession(session) {
  return session && typeof session.authUid==='string' && session.authUid.length>0 &&
    typeof session.gameSlug==='string' && SLUG.test(session.gameSlug) &&
    typeof session.roomId==='string' && session.roomId.length>0 &&
    typeof session.tableId==='string' && session.tableId.length>0 &&
    ['room','center'].includes(session.gameMode) && typeof session.displayName==='string' &&
    session.displayName.length>0;
}
async function bodyJson(request,allowed) {
  const raw=await request.text();
  if(raw.length>8192) throw Object.assign(new Error('request_too_large'),{status:413});
  let value;
  try{value=JSON.parse(raw)}catch{throw Object.assign(new Error('invalid_json'),{status:400})}
  if(!value||Array.isArray(value)||typeof value!=='object'||
     Object.keys(value).some(key=>!allowed.includes(key)))
    throw Object.assign(new Error('invalid_request'),{status:400});
  return value;
}
async function loadMatch(db,id) {
  const match=await db.prepare('SELECT * FROM sharika_board_matches WHERE id=?').bind(id).first();
  if(!match)return null;
  const players=await db.prepare(
    'SELECT auth_uid,seat,display_name FROM sharika_board_match_players WHERE match_id=? ORDER BY seat'
  ).bind(id).all();
  return {match,players:players.results||[]};
}
async function publicPlayerProfile(db,authUid,displayName) {
  if(!db||typeof db.prepare!=='function')return null;
  const row=await db.prepare(
    "SELECT public_no,name,country,pic,wealth_level,charm_level,frame_style,entry_style,medal_style,name_tag_style FROM sharika_users WHERE auth_uid=? AND status='active' LIMIT 1"
  ).bind(authUid).first().catch(()=>null);
  if(!row)return null;
  const publicId=String(row.public_no).padStart(8,'0');
  const special=await db.prepare(
    "SELECT special_id,frame FROM sharika_special_ids WHERE auth_uid=? AND (expires_at IS NULL OR expires_at>datetime('now')) LIMIT 1"
  ).bind(authUid).first().catch(()=>null);
  return {publicId,name:String(row.name||displayName||'Sharika Player').slice(0,80),
    country:String(row.country||'').slice(0,16),pic:typeof row.pic==='string'?row.pic.slice(0,2048):'',
    wealthLevel:Number(row.wealth_level)||1,charmLevel:Number(row.charm_level)||1,
    frameStyle:String(row.frame_style||'').slice(0,100),entryStyle:String(row.entry_style||'').slice(0,100),
    medalStyle:String(row.medal_style||'').slice(0,100),nameTagStyle:String(row.name_tag_style||'').slice(0,100),
    displayId:String(special?.special_id||publicId),specialFrame:special?.frame||null};
}
async function view(record,session,profileDB) {
  const {match,players}=record;
  const profiles=await Promise.all(players.map(p=>publicPlayerProfile(profileDB,p.auth_uid,p.display_name).catch(()=>null)));
  return {id:match.id,gameId:match.game_slug,phase:match.phase==='running'?'active':match.phase,
    players:players.map((p,i)=>({uid:p.auth_uid,name:p.display_name,color:Number(p.seat),seat:Number(p.seat),ready:true,profile:profiles[i]})),
    state:match.state_json&&match.state_json!=='{}'?JSON.parse(match.state_json):null,
    version:Number(match.version),viewerUID:session.authUid,ownerUID:match.created_by_uid,mode:match.mode,
    maxPlayers:Number(match.max_players)};
}
function sameScope(match,session) {
  return match.game_slug===session.gameSlug &&
    match.room_id===session.roomId && match.table_id===session.tableId;
}

export async function handleSharikaBoardMatchLobby({request,env,session}) {
  if(!validSession(session))return reply({error:'sharika_board_match_session_required'},401);
  if(!env?.DB)return reply({error:'board_match_store_unavailable'},503);
  const url=new URL(request.url),path=url.pathname;
  if(path==='/api/matches'&&request.method==='GET') {
    const game=url.searchParams.get('gameId')||session.gameSlug;
    if(game!==session.gameSlug)return reply({error:'wrong_game'},403);
    const result=await env.DB.prepare(
      "SELECT m.id,m.game_slug,m.phase,m.mode,m.max_players,m.created_at,COUNT(p.auth_uid) AS players " +
      "FROM sharika_board_matches m LEFT JOIN sharika_board_match_players p ON p.match_id=m.id " +
      "WHERE m.game_slug=? AND m.room_id=? AND m.table_id=? AND m.phase IN ('lobby','running') " +
      "GROUP BY m.id ORDER BY m.created_at DESC LIMIT 30"
    ).bind(session.gameSlug,session.roomId,session.tableId).all();
    return reply({matches:(result.results||[]).map(row=>({
      id:row.id,gameId:row.game_slug,phase:row.phase==='running'?'active':row.phase,
      mode:row.mode,players:Number(row.players),maxPlayers:Number(row.max_players),createdAt:row.created_at
    }))});
  }
  if(path==='/api/matches'&&request.method==='POST') {
    let body;
    try{body=await bodyJson(request,['gameId','mode','roomId','tableId'])}
    catch(error){return reply({error:error.message},error.status||400)}
    if(body.gameId!==session.gameSlug)return reply({error:'wrong_game'},403);
    if(body.roomId!==undefined&&body.roomId!==session.roomId)return reply({error:'wrong_room'},403);
    if(body.tableId!==undefined&&body.tableId!==session.tableId)return reply({error:'wrong_table'},403);
    const domino=session.gameSlug.startsWith('star-domino-');
    const jackaroo=session.gameSlug.startsWith('star-jackaroo-');
    const mode=(domino||jackaroo)?'standard':String(body.mode||'quick');
    if(!domino&&!jackaroo&&!['quick','classic','master'].includes(mode))
      return reply({error:'invalid_mode'},400);
    const id=uuid();
    try {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO sharika_board_matches(id,game_slug,room_id,table_id,phase,mode,max_players,created_by_uid,state_json,version) VALUES(?,?,?,?, 'lobby',?,4,?,'{}',0)"
        ).bind(id,session.gameSlug,session.roomId,session.tableId,mode,session.authUid),
        env.DB.prepare(
          'INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) VALUES(?,?,0,?)'
        ).bind(id,session.authUid,session.displayName)
      ]);
    } catch {
      return reply({error:'board_match_create_failed'},503);
    }
    const record=await loadMatch(env.DB,id);
    if(!record)return reply({error:'board_match_create_unconfirmed'},503);
    return reply(await view(record,session,env.SHARIKA_ID_DB),201);
  }
  const matchPath=/^\/api\/matches\/([A-Za-z0-9-]+)(?:\/(join|start|commands))?$/.exec(path);
  if(!matchPath)return reply({error:'not_found'},404);
  const [,id,action='']=matchPath;
  const record=await loadMatch(env.DB,id);
  if(!record)return reply({error:'match_not_found'},404);
  if(!sameScope(record.match,session))return reply({error:'match_scope_mismatch'},403);
  if(request.method==='GET'&&!action)return reply(await view(record,session,env.SHARIKA_ID_DB));
  if(request.method==='POST'&&action==='join') {
    const existing=record.players.find(p=>p.auth_uid===session.authUid);
    if(existing)return reply(await view(record,session,env.SHARIKA_ID_DB));
    if(record.match.phase!=='lobby')return reply({error:'match_already_started'},409);
    if(record.players.length>=Number(record.match.max_players))return reply({error:'match_full'},409);
    const occupied=new Set(record.players.map(p=>Number(p.seat)));
    const seat=[0,1,2,3].find(value=>!occupied.has(value));
    if(seat===undefined)return reply({error:'match_full'},409);
    try {
      await env.DB.prepare(
        'INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) '+
        'SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM sharika_board_matches WHERE id=? AND phase=\'lobby\')'
      ).bind(id,session.authUid,seat,session.displayName,id).run();
    } catch {
      return reply({error:'seat_unavailable_retry'},409);
    }
    const updated=await loadMatch(env.DB,id);
    if(!updated||!updated.players.some(p=>p.auth_uid===session.authUid))
      return reply({error:'join_not_confirmed'},409);
    return reply(await view(updated,session,env.SHARIKA_ID_DB));
  }
  if(request.method==='POST'&&(action==='start'||action==='commands'))
    return handleSharikaBoardMatchGameplay({request,env,session});
  return reply({error:'not_found'},404);
}
