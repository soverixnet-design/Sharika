const ALLOWED_GAMES = new Set([
  'star-ludo-1','star-ludo-2','star-ludo-3',
  'star-domino-1','star-domino-2','star-domino-3',
  'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
]);
const ID_RE = /^[A-Za-z0-9:_-]{12,80}$/;
const PUBLIC_RE = /^[0-9]{8}$/;
const TABLE_RE = /^[A-Za-z0-9_-]{1,40}$/;
const now = () => Math.floor(Date.now()/1000);
const token = prefix => prefix + crypto.randomUUID().replace(/-/g,'');

async function activeUser(db, uid) {
  return db.prepare("SELECT auth_uid,public_no,name,status FROM sharika_users WHERE auth_uid=?")
    .bind(uid).first();
}

export async function handleGameInviteApp({request,path,db,uid,reply,fail,cors,pushMessage}) {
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
    const tableId = typeof body?.table_id==='string' ? body.table_id : 'main';
    const requestId = typeof body?.request_id==='string' ? body.request_id : '';
    if (!ALLOWED_GAMES.has(game) || !['room','friend'].includes(source) ||
        !PUBLIC_RE.test(targetPublic) || !TABLE_RE.test(tableId) || !ID_RE.test(requestId))
      return fail('invalid_game_invite',400,cors);
    if (targetPublic === String(actor.public_no)) return fail('cannot_invite_self',400,cors);
    const integration = await db.prepare(
      'SELECT game_slug,multiplayer,enabled FROM sharika_game_integrations WHERE game_slug=?'
    ).bind(game).first();
    if (!integration || integration.enabled !== 1 || integration.multiplayer !== 1)
      return fail('game_unavailable',403,cors);
    const target = await db.prepare(
      "SELECT auth_uid,public_no,name,status FROM sharika_users WHERE public_no=?"
    ).bind(Number(targetPublic)).first();
    if (!target || target.status !== 'active') return fail('invite_target_unavailable',404,cors);
    if (source === 'friend') {
      const follows = await db.prepare(
        'SELECT COUNT(*) AS n FROM sharika_follows WHERE '+
        '(follower_uid=? AND followed_uid=?) OR (follower_uid=? AND followed_uid=?)'
      ).bind(uid,target.auth_uid,target.auth_uid,uid).first();
      if (Number(follows?.n||0)!==2) return fail('mutual_follow_required',403,cors);
    } else {
      if (!roomId) return fail('room_required',400,cors);
      const members = await db.prepare(
        'SELECT user_id FROM sharika_room_members WHERE room_id=? AND user_id IN (?,?)'
      ).bind(roomId,uid,target.auth_uid).all();
      const memberSet = new Set((members.results||[]).map(x=>x.user_id));
      if (!memberSet.has(uid) || !memberSet.has(target.auth_uid))
        return fail('room_membership_required',403,cors);
    }
    const blocked = await db.prepare(
      'SELECT 1 AS yes FROM sharika_private_message_blocks WHERE '+
      '(blocker_uid=? AND blocked_uid=?) OR (blocker_uid=? AND blocked_uid=?) LIMIT 1'
    ).bind(uid,target.auth_uid,target.auth_uid,uid).first();
    if (blocked) return fail('private_message_unavailable',403,cors);
    const existing = await db.prepare(
      'SELECT invite_id,match_id,status FROM sharika_game_invites WHERE inviter_user_id=? AND metadata_json LIKE ? LIMIT 1'
    ).bind(uid,'%'+requestId+'%').first();
    if (existing) return reply({invite:existing,duplicate:true},200,cors);

    const timestamp=now(), inviteId=token('gi_'), matchId=token('gm_');
    const expires=timestamp+90, capacity=game.includes('domino')?4:4;
    const messageBody = JSON.stringify({
      type:'sharika_game_invite',version:1,invite_id:inviteId,match_id:matchId,
      game_slug:game,game_name:game.includes('ludo')?'Ludo':game.includes('domino')?'Domino':'Jackaroo',
      table_id:tableId,source_type:source,source_room_id:source==='room'?roomId:null,
      inviter_public_id:String(actor.public_no).padStart(8,'0'),inviter_name:actor.name,
      status:'pending',expires_at:expires
    });
    const messageRequest='gameinvite:'+requestId;
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO sharika_game_matches(match_id,game_slug,table_id,source_type,source_room_id,host_user_id,status,capacity,created_at,expires_at,metadata_json) VALUES(?,?,?,?,?,?,'waiting',?,?,?,?)"
        ).bind(matchId,game,tableId,source,source==='room'?roomId:null,uid,capacity,timestamp,expires,JSON.stringify({request_id:requestId})),
        db.prepare(
          "INSERT INTO sharika_game_match_players(match_id,user_id,seat_index,state,updated_at) VALUES(?,?,0,'joined',?)"
        ).bind(matchId,uid,timestamp),
        db.prepare(
          "INSERT INTO sharika_game_match_players(match_id,user_id,seat_index,state,invite_id,updated_at) VALUES(?,?,1,'invited',?,?)"
        ).bind(matchId,target.auth_uid,inviteId,timestamp),
        db.prepare(
          "INSERT INTO sharika_game_invites(invite_id,game_slug,match_id,inviter_user_id,invitee_user_id,source_type,source_room_id,status,created_at,expires_at,metadata_json) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)"
        ).bind(inviteId,game,matchId,uid,target.auth_uid,source,source==='room'?roomId:null,timestamp,expires,JSON.stringify({request_id:requestId,table_id:tableId})),
        db.prepare(
          "INSERT INTO sharika_private_messages(sender_uid,recipient_uid,body,request_id) VALUES(?,?,?,?)"
        ).bind(uid,target.auth_uid,messageBody,messageRequest)
      ]);
    } catch (_) { return fail('game_invite_create_failed',409,cors); }
    const saved=await db.prepare(
      'SELECT id,body,created_at FROM sharika_private_messages WHERE request_id=? AND sender_uid=?'
    ).bind(messageRequest,uid).first();
    if (saved && pushMessage) {
      try { await pushMessage({recipientUid:target.auth_uid,senderUid:uid,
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
    return reply({invite},200,cors);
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
    await db.prepare("UPDATE sharika_game_invites SET status='expired',responded_at=? WHERE invite_id=? AND status='pending'")
      .bind(timestamp,inviteId).run();
    await db.prepare("UPDATE sharika_game_matches SET status='expired' WHERE match_id=? AND status='waiting'")
      .bind(invite.match_id).run();
    return fail('game_invite_expired',410,cors);
  }
  if (decision==='decline') {
    await db.batch([
      db.prepare("UPDATE sharika_game_invites SET status='declined',responded_at=? WHERE invite_id=? AND status='pending'").bind(timestamp,inviteId),
      db.prepare("UPDATE sharika_game_match_players SET state='declined',updated_at=? WHERE match_id=? AND user_id=?").bind(timestamp,invite.match_id,uid),
      db.prepare("UPDATE sharika_game_matches SET status='cancelled' WHERE match_id=? AND status='waiting'").bind(invite.match_id)
    ]);
    return reply({status:'declined',invite_id:inviteId},200,cors);
  }
  const matchRow=await db.prepare(
    "SELECT match_id,game_slug,table_id,status,expires_at FROM sharika_game_matches WHERE match_id=?"
  ).bind(invite.match_id).first();
  if (!matchRow || matchRow.status!=='waiting' || matchRow.expires_at<=timestamp)
    return fail('match_unavailable',409,cors);
  await db.batch([
    db.prepare("UPDATE sharika_game_invites SET status='accepted',responded_at=? WHERE invite_id=? AND status='pending'").bind(timestamp,inviteId),
    db.prepare("UPDATE sharika_game_match_players SET state='joined',joined_at=?,updated_at=? WHERE match_id=? AND user_id=? AND state='invited'").bind(timestamp,timestamp,invite.match_id,uid),
    db.prepare("UPDATE sharika_game_matches SET status='running',started_at=? WHERE match_id=? AND status='waiting'").bind(timestamp,invite.match_id)
  ]);
  const player=await db.prepare(
    "SELECT seat_index,state FROM sharika_game_match_players WHERE match_id=? AND user_id=?"
  ).bind(invite.match_id,uid).first();
  if (!player || player.state!=='joined') return fail('match_join_failed',409,cors);
  return reply({status:'accepted',invite_id:inviteId,match_id:matchRow.match_id,
    game_slug:matchRow.game_slug,table_id:matchRow.table_id,seat_index:player.seat_index,
    same_match:true,engine_match_id:null},200,cors);
}
