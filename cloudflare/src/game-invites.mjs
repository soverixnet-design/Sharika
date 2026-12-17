import {ensureGameEngineMatch} from './game-engine-bridge.mjs';

const ALLOWED_GAMES = new Set([
  'star-ludo-1','star-ludo-2','star-ludo-3',
  'star-domino-1','star-domino-2','star-domino-3',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
]);
const ID_RE = /^[A-Za-z0-9:_-]{12,60}$/;
const PUBLIC_RE = /^[0-9]{8}$/;
const TABLE_RE = /^[A-Za-z0-9_-]{1,40}$/;
const ROOM_RE = /^[A-Za-z0-9_-]{8}$/;
const now = () => Math.floor(Date.now()/1000);
const token = prefix => prefix + crypto.randomUUID().replace(/-/g,'');

async function activeUser(db, uid) {
  return db.prepare("SELECT auth_uid,public_no,name,status FROM sharika_users WHERE auth_uid=?")
    .bind(uid).first();
}

export async function handleGameInviteApp({request,path,db,uid,reply,fail,cors,pushMessage,env}) {
  const collection = path === '/api/v1/game-invites';
  const match = /^\/api\/v1\/game-invites\/([A-Za-z0-9_-]{12,80})(?:\/(respond|cancel))?$/.exec(path);
  if (!collection && !match) return null;
  if (!db) return fail('database_unavailable',503,cors);
  const actor = await activeUser(db,uid);
  if (!actor || actor.status !== 'active') return fail('profile_unavailable',403,cors);

  if (collection && request.method === 'POST') {
    const body = await request.json().catch(()=>null);
    const game = typeof body?.game_slug==='string' ? body.game_slug : '';
    const source = body?.source_type;
    const targetPublic = typeof body?.target_public_id==='string' ? body.target_public_id : '';
    const roomId = typeof body?.room_id==='string' ? body.room_id : '';
    const requestedTableId = typeof body?.table_id==='string' ? body.table_id : 'main';
    const requestId = typeof body?.request_id==='string' ? body.request_id : '';
    if (!ALLOWED_GAMES.has(game) || !['room','friend'].includes(source) ||
        !PUBLIC_RE.test(targetPublic) || !TABLE_RE.test(requestedTableId) || !ID_RE.test(requestId) ||
        source==='room'&&!ROOM_RE.test(roomId))
      return fail('invalid_game_invite',400,cors);
    if (targetPublic === String(actor.public_no)) return fail('cannot_invite_self',400,cors);
    const integration = await db.prepare(
      'SELECT game_slug,multiplayer,enabled,wallet_mode FROM sharika_game_integrations WHERE game_slug=?'
    ).bind(game).first();
    if (!integration || integration.enabled !== 1 || integration.multiplayer !== 1)
      return fail('game_unavailable',403,cors);
    if(integration.wallet_mode!=='sharika-coins')return fail('wallet_mode_not_supported',409,cors);
    const publication=await db.prepare("SELECT p.id FROM sharika_center_publishing p JOIN sharika_game_catalog c ON c.id=p.id WHERE p.id=? AND p.kind='game' AND p.published=1 AND c.enabled=1")
      .bind(game).first();
    if(!publication)return fail('game_not_published',403,cors);
    const target = await db.prepare(
      "SELECT auth_uid,public_no,name,status FROM sharika_users WHERE public_no=?"
    ).bind(Number(targetPublic)).first();
    if (!target || target.status !== 'active') return fail('invite_target_unavailable',404,cors);
    if(target.auth_uid===uid)return fail('cannot_invite_self',400,cors);
    const follows = await db.prepare(
      'SELECT COUNT(*) AS n FROM sharika_follows WHERE '+
      '(follower_uid=? AND followed_uid=?) OR (follower_uid=? AND followed_uid=?)'
    ).bind(uid,target.auth_uid,target.auth_uid,uid).first();
    if (Number(follows?.n||0)!==2) return fail('mutual_follow_required',403,cors);
    if (source === 'room') {
      if (!roomId) return fail('room_required',400,cors);
      const members = await db.prepare(
        'SELECT user_id FROM sharika_room_members WHERE room_id=? AND user_id IN (?,?)'
      ).bind(roomId,uid,target.auth_uid).all();
      const memberSet = new Set((members.results||[]).map(x=>x.user_id));
      if (!memberSet.has(uid) || !memberSet.has(target.auth_uid))
        return fail('room_membership_required',403,cors);
      if(!env?.VOICE_ROOMS)return fail('room_presence_unavailable',503,cors);
      let liveMembers;
      try{
        liveMembers=new Set(await env.VOICE_ROOMS.getByName('sharika:presence:staging')
          .presenceRoomMembers(roomId));
      }catch(_){return fail('room_presence_unavailable',503,cors);}
      if(!liveMembers.has(uid)||!liveMembers.has(target.auth_uid))
        return fail('room_membership_required',403,cors);
    }
    const blocked = await db.prepare(
      'SELECT 1 AS yes FROM sharika_private_message_blocks WHERE '+
      '(blocker_uid=? AND blocked_uid=?) OR (blocker_uid=? AND blocked_uid=?) LIMIT 1'
    ).bind(uid,target.auth_uid,target.auth_uid,uid).first();
    if (blocked) return fail('private_message_unavailable',403,cors);
    const existing = await db.prepare(
      "SELECT invite_id,match_id,status,invitee_user_id,game_slug FROM sharika_game_invites WHERE inviter_user_id=? AND invitee_user_id=? AND game_slug=? AND json_extract(metadata_json,'$.request_id')=? LIMIT 1"
    ).bind(uid,target.auth_uid,game,requestId).first();
    if(existing){
      if(existing.invitee_user_id!==target.auth_uid||existing.game_slug!==game)
        return fail('request_id_reused',409,cors);
      return reply({invite:{invite_id:existing.invite_id,match_id:existing.match_id,status:existing.status},duplicate:true},200,cors);
    }
    const recentInvites=await db.prepare(
      'SELECT COUNT(*) AS n FROM sharika_game_invites WHERE inviter_user_id=? AND created_at>?'
    ).bind(uid,now()-60).first();
    if(Number(recentInvites?.n||0)>=5)return fail('game_invite_rate_limited',429,cors);
    const inviterBusy=await db.prepare(
      "SELECT 1 AS busy FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
      "WHERE p.user_id=? AND p.state IN ('invited','accepted','joined') AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
    ).bind(uid,now()).first();
    if(inviterBusy)return fail('already_in_active_match',409,cors);
    const targetBusy=await db.prepare(
      "SELECT 1 AS busy FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
      "WHERE p.user_id=? AND p.state IN ('invited','accepted','joined') AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
    ).bind(target.auth_uid,now()).first();
    if(targetBusy)return fail('invite_target_busy',409,cors);
    const inviterSearching=await db.prepare(
      "SELECT queue_id FROM sharika_game_matchmaking_queue WHERE user_id=? AND status='searching' AND expires_at>? LIMIT 1"
    ).bind(uid,now()).first();
    if(inviterSearching)return fail('already_searching',409,cors);
    const targetSearching=await db.prepare(
      "SELECT queue_id FROM sharika_game_matchmaking_queue WHERE user_id=? AND status='searching' AND expires_at>? LIMIT 1"
    ).bind(target.auth_uid,now()).first();
    if(targetSearching)return fail('invite_target_busy',409,cors);

    const timestamp=now(), inviteId=token('gi_'), matchId=token('gm_');
    const tableId='mt_'+queueHash(matchId);
    const expires=timestamp+300, capacity=2;
    const messageBody = JSON.stringify({
      type:'sharika_game_invite',version:1,invite_id:inviteId,match_id:matchId,
      game_slug:game,game_name:game.includes('ludo')?'Ludo':game.includes('domino')?'Domino':'Jackaroo',
      table_id:tableId,source_type:source,source_room_id:source==='room'?roomId:null,
      inviter_public_id:String(actor.public_no).padStart(8,'0'),inviter_name:actor.name,
      status:'pending',expires_at:expires
    });
    const messageRequest='gameinvite:'+String(actor.public_no)+':'+requestId;
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO sharika_game_matches(match_id,game_slug,table_id,source_type,source_room_id,host_user_id,status,capacity,created_at,expires_at,metadata_json) VALUES(?,?,?,?,?,?,'waiting',?,?,?,?)"
        ).bind(matchId,game,tableId,source,source==='room'?roomId:null,uid,capacity,timestamp,expires,JSON.stringify({request_id:requestId})),
        db.prepare(
          "INSERT INTO sharika_game_match_players(match_id,user_id,seat_index,state,updated_at) VALUES(?,?,0,'joined',?)"
        ).bind(matchId,uid,timestamp),
        db.prepare(
          "INSERT INTO sharika_game_invites(invite_id,game_slug,match_id,inviter_user_id,invitee_user_id,source_type,source_room_id,status,created_at,expires_at,metadata_json) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)"
        ).bind(inviteId,game,matchId,uid,target.auth_uid,source,source==='room'?roomId:null,timestamp,expires,JSON.stringify({request_id:requestId,table_id:tableId})),
        db.prepare(
          "INSERT INTO sharika_game_match_players(match_id,user_id,seat_index,state,invite_id,updated_at) VALUES(?,?,1,'invited',?,?)"
        ).bind(matchId,target.auth_uid,inviteId,timestamp),
        db.prepare(
          "INSERT INTO sharika_private_messages(sender_uid,recipient_uid,body,request_id) VALUES(?,?,?,?)"
        ).bind(uid,target.auth_uid,messageBody,messageRequest)
      ]);
    } catch (_) { return fail('game_invite_create_failed',409,cors); }
    const saved=await db.prepare(
      'SELECT id,body,created_at FROM sharika_private_messages WHERE request_id=? AND sender_uid=?'
    ).bind(messageRequest,uid).first();
    if (saved && pushMessage) {
      try { await pushMessage(env,{recipientUid:target.auth_uid,senderUid:uid,
        senderName:actor.name,body:'Game invitation: '+(game.includes('ludo')?'Ludo':game.includes('domino')?'Domino':'Jackaroo'),
        messageId:saved.id}); } catch (_) {}
    }
    return reply({invite:{invite_id:inviteId,match_id:matchId,status:'pending',
      expires_at:expires,message_id:saved?.id||null}},201,cors);
  }

  if (!match) return fail('method_not_allowed',405,cors);
  const inviteId=match[1], action=match[2]||'';
  const invite=await db.prepare(
    'SELECT * FROM sharika_game_invites WHERE invite_id=?'
  ).bind(inviteId).first();
  if (!invite) return fail('game_invite_not_found',404,cors);
  if (request.method==='GET' && !action) {
    if (invite.inviter_user_id!==uid && invite.invitee_user_id!==uid)
      return fail('game_invite_forbidden',403,cors);
    if(invite.status==='pending'&&invite.expires_at<=now()){
      await db.batch([
        db.prepare("UPDATE sharika_game_invites SET status='expired',responded_at=? WHERE invite_id=? AND status='pending'")
          .bind(now(),inviteId),
        db.prepare("UPDATE sharika_game_matches SET status='expired' WHERE match_id=? AND status='waiting'")
          .bind(invite.match_id),
        db.prepare("UPDATE sharika_game_match_players SET state='left',updated_at=? WHERE match_id=? AND state='invited'")
          .bind(now(),invite.match_id)
      ]);
      invite.status='expired';
    }
    const safeInvite={
      invite_id:invite.invite_id,game_slug:invite.game_slug,match_id:invite.match_id,
      source_type:invite.source_type,source_room_id:invite.source_room_id,
      status:invite.status,created_at:invite.created_at,expires_at:invite.expires_at,
      responded_at:invite.responded_at,metadata_json:invite.metadata_json
    };
    return reply({invite:safeInvite},200,cors);
  }
  if (request.method!=='POST' || action!=='respond')
    return fail('method_not_allowed',405,cors);
  if (invite.invitee_user_id!==uid) return fail('game_invite_forbidden',403,cors);
  const body=await request.json().catch(()=>null);
  const decision=body?.decision;
  if (!['accept','decline'].includes(decision)) return fail('invalid_decision',400,cors);
  const timestamp=now();
  if (invite.status!=='pending') return fail('game_invite_resolved',409,cors);
  if (invite.expires_at<=timestamp) {
    await db.batch([
      db.prepare("UPDATE sharika_game_invites SET status='expired',responded_at=? WHERE invite_id=? AND status='pending'")
        .bind(timestamp,inviteId),
      db.prepare("UPDATE sharika_game_matches SET status='expired' WHERE match_id=? AND status='waiting'")
        .bind(invite.match_id),
      db.prepare("UPDATE sharika_game_match_players SET state='left',updated_at=? WHERE match_id=? AND user_id=? AND state='invited'")
        .bind(timestamp,invite.match_id,uid)
    ]);
    return fail('game_invite_expired',410,cors);
  }
  if(decision==='accept'){
    const blocked=await db.prepare(
      'SELECT 1 AS yes FROM sharika_private_message_blocks WHERE '+
      '(blocker_uid=? AND blocked_uid=?) OR (blocker_uid=? AND blocked_uid=?) LIMIT 1'
    ).bind(invite.inviter_user_id,uid,uid,invite.inviter_user_id).first();
    if(blocked)return fail('private_message_unavailable',403,cors);
  }
  if (decision==='decline') {
    await db.batch([
      db.prepare("UPDATE sharika_game_invites SET status='declined',responded_at=? WHERE invite_id=? AND status='pending'").bind(timestamp,inviteId),
      db.prepare("UPDATE sharika_game_match_players SET state='declined',updated_at=? WHERE match_id=? AND user_id=? AND EXISTS(SELECT 1 FROM sharika_game_invites WHERE invite_id=? AND status='declined')").bind(timestamp,invite.match_id,uid,inviteId),
      db.prepare("UPDATE sharika_game_matches SET status='cancelled' WHERE match_id=? AND status='waiting' AND EXISTS(SELECT 1 FROM sharika_game_invites WHERE invite_id=? AND status='declined')").bind(invite.match_id,inviteId)
    ]);
    const finalInvite=await db.prepare('SELECT status FROM sharika_game_invites WHERE invite_id=?')
      .bind(inviteId).first();
    if(finalInvite?.status!=='declined')return fail('game_invite_resolved',409,cors);
    return reply({status:'declined',invite_id:inviteId},200,cors);
  }
  const matchRow=await db.prepare(
    "SELECT match_id,game_slug,table_id,status,expires_at FROM sharika_game_matches WHERE match_id=?"
  ).bind(invite.match_id).first();
  if (!matchRow || matchRow.status!=='waiting' || matchRow.expires_at<=timestamp)
    return fail('match_unavailable',409,cors);
  const alreadyPlaying=await db.prepare(
    "SELECT 1 AS busy FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
    "WHERE p.user_id=? AND p.state IN ('invited','accepted','joined') AND m.match_id<>? AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
  ).bind(uid,invite.match_id,timestamp).first();
  if(alreadyPlaying)return fail('already_in_active_match',409,cors);
  await db.batch([
    db.prepare("UPDATE sharika_game_invites SET status='accepted',responded_at=? WHERE invite_id=? AND status='pending'").bind(timestamp,inviteId),
    db.prepare("UPDATE sharika_game_match_players SET state='joined',joined_at=?,updated_at=? WHERE match_id=? AND user_id=? AND state='invited' AND EXISTS(SELECT 1 FROM sharika_game_invites WHERE invite_id=? AND status='accepted')").bind(timestamp,timestamp,invite.match_id,uid,inviteId),
    db.prepare("UPDATE sharika_game_matches SET status='running',started_at=?,expires_at=? WHERE match_id=? AND status='waiting' AND EXISTS(SELECT 1 FROM sharika_game_invites WHERE invite_id=? AND status='accepted')").bind(timestamp,timestamp+7200,invite.match_id,inviteId)
  ]);
  const player=await db.prepare(
    "SELECT seat_index,state FROM sharika_game_match_players WHERE match_id=? AND user_id=?"
  ).bind(invite.match_id,uid).first();
  if (!player || player.state!=='joined') {
    const finalInvite=await db.prepare('SELECT status FROM sharika_game_invites WHERE invite_id=?')
      .bind(inviteId).first();
    return fail(finalInvite?.status==='declined'?'game_invite_resolved':'match_join_failed',409,cors);
  }
  let engineMatchId=null,enginePending=false;
  try {
    const engine=await ensureGameEngineMatch(db,matchRow.match_id);
    engineMatchId=engine.engine_match_id;
  } catch (_) { enginePending=true; }
  return reply({status:'accepted',invite_id:inviteId,match_id:matchRow.match_id,
    game_slug:matchRow.game_slug,table_id:matchRow.table_id,seat_index:player.seat_index,
    same_match:true,engine_match_id:engineMatchId,engine_pending:enginePending},200,cors);
}


function queueHash(value) {
  let hash=2166136261;
  for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return (hash>>>0).toString(16).padStart(8,'0');
}

async function pairRandomQueue(db, queue) {
  if(!queue || queue.status!=='searching') return null;
  const timestamp=now();
  if(queue.expires_at<=timestamp){
    await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='timed_out' WHERE queue_id=? AND status='searching'")
      .bind(queue.queue_id).run();
    return null;
  }
  const opponent=await db.prepare(
    "SELECT q.queue_id,q.user_id,q.game_slug,q.table_id,q.created_at,q.expires_at "+
    "FROM sharika_game_matchmaking_queue q JOIN sharika_users u ON u.auth_uid=q.user_id AND u.status='active' "+
    "WHERE q.game_slug=? AND q.table_id=? AND q.status='searching' AND q.user_id<>? AND q.expires_at>? "+
    "ORDER BY q.created_at ASC,q.queue_id ASC LIMIT 1"
  ).bind(queue.game_slug,queue.table_id,queue.user_id,timestamp).first();
  if(!opponent) return null;
  const busy=await db.prepare(
    "SELECT p.user_id FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
    "WHERE p.user_id IN (?,?) AND p.state IN ('invited','accepted','joined') AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
  ).bind(queue.user_id,opponent.user_id,timestamp).first();
  if(busy){
    await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='cancelled' WHERE queue_id IN (?,?) AND status='searching'")
      .bind(queue.queue_id,opponent.queue_id).run();
    return await db.prepare(
      'SELECT queue_id,status,match_id FROM sharika_game_matchmaking_queue WHERE queue_id=?'
    ).bind(queue.queue_id).first();
  }
  const pair=[queue,opponent].sort((a,b)=>a.queue_id.localeCompare(b.queue_id));
  const [first,second]=pair;
  const matchId='mm_'+first.queue_id+'_'+second.queue_id;
  const tableId='mt_'+queueHash(matchId);
  const matchExpires=timestamp+7200;
  await db.batch([
    db.prepare(
      "INSERT OR IGNORE INTO sharika_game_matches(match_id,game_slug,table_id,source_type,source_room_id,host_user_id,status,capacity,created_at,expires_at,metadata_json) "+
      "SELECT ?,game_slug,?,'random',NULL,user_id,'running',2,?,?,? FROM sharika_game_matchmaking_queue "+
      "WHERE queue_id=? AND status='searching' AND expires_at>? AND EXISTS("+
      "SELECT 1 FROM sharika_game_matchmaking_queue WHERE queue_id=? AND status='searching' AND expires_at>?)"
    ).bind(matchId,tableId,timestamp,matchExpires,JSON.stringify({queue_ids:[first.queue_id,second.queue_id]}),first.queue_id,timestamp,second.queue_id,timestamp),
    db.prepare(
      "UPDATE sharika_game_matchmaking_queue SET status='matched',match_id=? WHERE queue_id IN (?,?) "+
      "AND status='searching' AND expires_at>? AND EXISTS(SELECT 1 FROM sharika_game_matches WHERE match_id=?)"
    ).bind(matchId,first.queue_id,second.queue_id,timestamp,matchId),
    db.prepare(
      "INSERT OR IGNORE INTO sharika_game_match_players(match_id,user_id,seat_index,state,joined_at,updated_at) "+
      "SELECT ?,user_id,CASE WHEN queue_id=? THEN 0 ELSE 1 END,'joined',?,? "+
      "FROM sharika_game_matchmaking_queue WHERE queue_id IN (?,?) AND status='matched' AND match_id=? "+
      "AND (SELECT COUNT(*) FROM sharika_game_matchmaking_queue WHERE queue_id IN (?,?) AND status='matched' AND match_id=?)=2"
    ).bind(matchId,first.queue_id,timestamp,timestamp,first.queue_id,second.queue_id,matchId,first.queue_id,second.queue_id,matchId)
  ]);
  try { await ensureGameEngineMatch(db,matchId); } catch (_) {}
  return await db.prepare(
    "SELECT q.queue_id,q.status,q.match_id,m.game_slug,m.table_id,m.status AS match_status "+
    "FROM sharika_game_matchmaking_queue q LEFT JOIN sharika_game_matches m ON m.match_id=q.match_id "+
    "WHERE q.queue_id=?"
  ).bind(queue.queue_id).first();
}

export async function handleGameMatchmakingApp({request,path,db,uid,reply,fail,cors}) {
  const collection=path==='/api/v1/game-matchmaking/queue';
  const match=/^\/api\/v1\/game-matchmaking\/queue\/([A-Za-z0-9_-]{12,80})$/.exec(path);
  const leaveMatch=/^\/api\/v1\/game-matches\/([A-Za-z0-9_-]{12,120})\/leave$/.exec(path);
  if(!collection&&!match&&!leaveMatch)return null;
  if(!db)return fail('database_unavailable',503,cors);
  const actor=await activeUser(db,uid);
  if(!actor||actor.status!=='active')return fail('profile_unavailable',403,cors);
  if(leaveMatch){
    if(request.method!=='POST')return fail('method_not_allowed',405,cors);
    const matchId=leaveMatch[1];
    const player=await db.prepare(
      'SELECT state FROM sharika_game_match_players WHERE match_id=? AND user_id=?'
    ).bind(matchId,uid).first();
    if(!player||!['joined','left'].includes(player.state))return fail('game_match_forbidden',403,cors);
    if(player.state==='joined'){
      await db.prepare(
        "UPDATE sharika_game_match_players SET state='left',updated_at=? WHERE match_id=? AND user_id=? AND state='joined'"
      ).bind(now(),matchId,uid).run();
    }
    const remaining=await db.prepare(
      "SELECT COUNT(*) AS n FROM sharika_game_match_players WHERE match_id=? AND state='joined'"
    ).bind(matchId).first();
    const remainingPlayers=Number(remaining?.n||0);
    if(remainingPlayers===0){
      await db.prepare(
        "UPDATE sharika_game_matches SET status='finished',finished_at=? WHERE match_id=? AND status='running'"
      ).bind(now(),matchId).run();
    }
    return reply({match_id:matchId,status:'left',remaining_players:remainingPlayers},200,cors);
  }
  if(collection&&request.method==='POST'){
    const body=await request.json().catch(()=>null);
    const game=typeof body?.game_slug==='string'?body.game_slug:'';
    const clientRequest=typeof body?.request_id==='string'?body.request_id:'';
    const timeout=Number.isInteger(body?.timeout_seconds)?Math.max(30,Math.min(120,body.timeout_seconds)):60;
    if(!ALLOWED_GAMES.has(game)||!ID_RE.test(clientRequest))
      return fail('invalid_matchmaking_request',400,cors);
    const integration=await db.prepare(
      'SELECT game_slug,multiplayer,enabled,wallet_mode FROM sharika_game_integrations WHERE game_slug=?'
    ).bind(game).first();
    if(!integration||integration.enabled!==1||integration.multiplayer!==1)
      return fail('game_unavailable',403,cors);
    if(integration.wallet_mode!=='sharika-coins')return fail('wallet_mode_not_supported',409,cors);
    const publication=await db.prepare("SELECT p.id FROM sharika_center_publishing p JOIN sharika_game_catalog c ON c.id=p.id WHERE p.id=? AND p.kind='game' AND p.published=1 AND c.enabled=1")
      .bind(game).first();
    if(!publication)return fail('game_not_published',403,cors);
    const requestId='queue:'+uid+':'+clientRequest;
    let createdNew=false;
    let queue=await db.prepare(
      "SELECT * FROM sharika_game_matchmaking_queue WHERE request_id=? LIMIT 1"
    ).bind(requestId).first();
    if(queue&&queue.game_slug!==game)return fail('request_id_reused',409,cors);
    if(!queue)queue=await db.prepare(
      "SELECT * FROM sharika_game_matchmaking_queue WHERE user_id=? AND game_slug=? AND status='searching' LIMIT 1"
    ).bind(uid,game).first();
    if(queue&&queue.status==='searching'&&queue.expires_at<=now()){
      await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='timed_out' WHERE queue_id=? AND status='searching'")
        .bind(queue.queue_id).run();
      queue.status='timed_out';
      if(queue.request_id!==requestId)queue=null;
    }
    if(queue&&queue.status==='searching'){
      const busy=await db.prepare(
        "SELECT m.match_id FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
        "WHERE p.user_id=? AND p.state IN ('invited','accepted','joined') AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
      ).bind(uid,now()).first();
      if(busy){
        await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='cancelled' WHERE queue_id=? AND status='searching'")
          .bind(queue.queue_id).run();
        return fail('already_in_active_match',409,cors);
      }
    }
    if(!queue){
      const recentQueues=await db.prepare(
        'SELECT COUNT(*) AS n FROM sharika_game_matchmaking_queue WHERE user_id=? AND created_at>?'
      ).bind(uid,now()-60).first();
      if(Number(recentQueues?.n||0)>=12)return fail('matchmaking_rate_limited',429,cors);
      const otherSearch=await db.prepare(
        "SELECT queue_id FROM sharika_game_matchmaking_queue WHERE user_id=? AND game_slug<>? AND status='searching' AND expires_at>? LIMIT 1"
      ).bind(uid,game,now()).first();
      if(otherSearch)return fail('already_searching',409,cors);
      const busy=await db.prepare(
        "SELECT m.match_id FROM sharika_game_match_players p JOIN sharika_game_matches m ON m.match_id=p.match_id "+
        "WHERE p.user_id=? AND p.state IN ('invited','accepted','joined') AND m.status IN ('waiting','running') AND m.expires_at>? LIMIT 1"
      ).bind(uid,now()).first();
      if(busy)return fail('already_in_active_match',409,cors);
      const timestamp=now(),queueId=token('mq_');
      try{
        await db.prepare(
          "INSERT INTO sharika_game_matchmaking_queue(queue_id,game_slug,user_id,table_id,status,request_id,created_at,expires_at,metadata_json) "+
          "VALUES(?,?,?,'main','searching',?,?,?,'{}')"
        ).bind(queueId,game,uid,requestId,timestamp,timestamp+timeout).run();
        createdNew=true;
      }catch(_){
        queue=await db.prepare(
          "SELECT * FROM sharika_game_matchmaking_queue WHERE user_id=? AND game_slug=? AND status='searching' LIMIT 1"
        ).bind(uid,game).first();
        if(!queue)return fail('matchmaking_queue_conflict',409,cors);
      }
      if(!queue)queue=await db.prepare(
        'SELECT * FROM sharika_game_matchmaking_queue WHERE queue_id=?'
      ).bind(queueId).first();
    }
    const result=queue.status==='searching'?await pairRandomQueue(db,queue):null;
    const final=await db.prepare(
      "SELECT q.queue_id,q.status,q.match_id,q.expires_at,m.table_id FROM sharika_game_matchmaking_queue q "+
      "LEFT JOIN sharika_game_matches m ON m.match_id=q.match_id WHERE q.queue_id=?"
    ).bind(queue.queue_id).first();
    return reply({queue_id:queue.queue_id,status:final?.status||result?.status||queue.status,
      match_id:final?.match_id||result?.match_id||queue.match_id||null,game_slug:game,
      table_id:final?.table_id||result?.table_id||null,expires_at:final?.expires_at||queue.expires_at},
      createdNew?201:200,cors);
  }
  if(!match)return fail('method_not_allowed',405,cors);
  const queueId=match[1];
  let queue=await db.prepare(
    'SELECT * FROM sharika_game_matchmaking_queue WHERE queue_id=?'
  ).bind(queueId).first();
  if(!queue)return fail('matchmaking_queue_not_found',404,cors);
  if(queue.user_id!==uid)return fail('matchmaking_queue_forbidden',403,cors);
  if(request.method==='DELETE'){
    if(queue.status==='searching'){
      await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='cancelled' WHERE queue_id=? AND status='searching'")
        .bind(queueId).run();
      queue.status='cancelled';
    }
    const current=await db.prepare(
      "SELECT q.status,q.match_id,m.table_id FROM sharika_game_matchmaking_queue q "+
      "LEFT JOIN sharika_game_matches m ON m.match_id=q.match_id WHERE q.queue_id=?"
    ).bind(queueId).first();
    return reply({queue_id:queueId,status:current?.status||queue.status,
      match_id:current?.match_id||null,table_id:current?.table_id||null},200,cors);
  }
  if(request.method!=='GET')return fail('method_not_allowed',405,cors);
  if(queue.status==='searching'){
    const paired=await pairRandomQueue(db,queue);
    if(paired)queue={...queue,...paired};
    else if(queue.expires_at<=now()){
      await db.prepare("UPDATE sharika_game_matchmaking_queue SET status='timed_out' WHERE queue_id=? AND status='searching'")
        .bind(queueId).run();
      queue.status='timed_out';
    }
  }
  const result=await db.prepare(
    "SELECT q.queue_id,q.status,q.match_id,q.expires_at,m.game_slug,m.table_id,m.status AS match_status,p.seat_index "+
    "FROM sharika_game_matchmaking_queue q LEFT JOIN sharika_game_matches m ON m.match_id=q.match_id "+
    "LEFT JOIN sharika_game_match_players p ON p.match_id=q.match_id AND p.user_id=q.user_id WHERE q.queue_id=?"
  ).bind(queueId).first();
  return reply({queue_id:queueId,status:result?.status||queue.status,
    match_id:result?.match_id||null,game_slug:result?.game_slug||queue.game_slug,
    table_id:result?.table_id||null,seat_index:result?.seat_index??null,
    match_status:result?.match_status||null,expires_at:result?.expires_at||queue.expires_at,
    same_match:!!result?.match_id},200,cors);
}
