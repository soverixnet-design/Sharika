const __name = (target) => target;
var ENGINE_ORIGIN = "https://games.sharika.app";
var BOARD_GAMES = /^(star-(?:ludo|domino|jackaroo)-[1-3])$/;
var unixNow = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "unixNow");
async function engineRequest(path, method = "GET", body, ticket) {
  const headers = { "accept": "application/json" };
  if (ticket) headers.authorization = "Bearer " + ticket;
  if (body !== void 0) headers["content-type"] = "application/json";
  const response2 = await fetch(ENGINE_ORIGIN + path, {
    method,
    headers,
    cache: "no-store",
    ...body === void 0 ? {} : { body: JSON.stringify(body) }
  });
  const data = await response2.json().catch(() => ({}));
  if (!response2.ok) {
    const error2 = new Error(String(data.error || data.code || "game_engine_request_failed").slice(0, 120));
    error2.status = response2.status;
    throw error2;
  }
  return data;
}
__name(engineRequest, "engineRequest");
async function engineTicket(db, matchId, gameSlug, player2) {
  const current = await db.prepare(
    "SELECT engine_ticket,expires_at FROM sharika_game_engine_accounts WHERE user_id=? AND game_slug=?"
  ).bind(player2.user_id, gameSlug).first();
  let ticket = current && Number(current.expires_at) > unixNow() + 60 ? current.engine_ticket : "";
  let expiresAt = current && Number(current.expires_at) > unixNow() + 60 ? Number(current.expires_at) : 0;
  if (!ticket) {
    const issued = await engineRequest("/api/new-games/dev-ticket", "POST", {
      gameId: gameSlug,
      playerName: String(player2.name || "Sharika Player").slice(0, 24)
    });
    if (!issued.ticket) throw new Error("game_engine_ticket_missing");
    ticket = issued.ticket;
    expiresAt = Math.floor(Date.parse(String(issued.expiresAt || "").replace(" ", "T") + "Z") / 1e3) || unixNow() + 23 * 3600;
    await db.prepare(
      "INSERT INTO sharika_game_engine_accounts(user_id,game_slug,engine_ticket,expires_at,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,game_slug) DO UPDATE SET engine_ticket=excluded.engine_ticket,expires_at=excluded.expires_at,created_at=excluded.created_at"
    ).bind(player2.user_id, gameSlug, ticket, expiresAt, unixNow()).run();
  }
  await db.prepare(
    "INSERT INTO sharika_game_engine_sessions(match_id,user_id,game_slug,engine_ticket,expires_at,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(match_id,user_id) DO UPDATE SET game_slug=excluded.game_slug,engine_ticket=excluded.engine_ticket,expires_at=excluded.expires_at,created_at=excluded.created_at"
  ).bind(matchId, player2.user_id, gameSlug, ticket, expiresAt, unixNow()).run();
  return ticket;
}
__name(engineTicket, "engineTicket");
async function getGameEngineTicket(db, matchId, userId) {
  const row = await db.prepare(
    "SELECT engine_ticket,expires_at FROM sharika_game_engine_sessions WHERE match_id=? AND user_id=?"
  ).bind(matchId, userId).first();
  if (!row || Number(row.expires_at) <= unixNow() + 30) return null;
  return row.engine_ticket;
}
__name(getGameEngineTicket, "getGameEngineTicket");
async function ensureGameEngineMatch(db, matchId) {
  const match = await db.prepare(
    "SELECT match_id,game_slug,table_id,source_room_id,engine_match_id,engine_status FROM sharika_game_matches WHERE match_id=?"
  ).bind(matchId).first();
  if (!match || !BOARD_GAMES.test(match.game_slug)) throw new Error("game_match_not_found");
  const playersResult = await db.prepare(
    "SELECT p.user_id,p.seat_index,u.name,u.public_no,u.country,u.pic,u.wealth_level,u.charm_level,u.frame_style,u.entry_style,u.medal_style,u.name_tag_style FROM sharika_game_match_players p JOIN sharika_users u ON u.auth_uid=p.user_id AND u.status='active' WHERE p.match_id=? AND p.state='joined' ORDER BY p.seat_index LIMIT 4"
  ).bind(matchId).all();
  const players = await Promise.all((playersResult.results || []).map(async player=>{
    const rawPublicNo=String(player.public_no||'');
    const publicId=/^\\d{1,8}$/.test(rawPublicNo)?rawPublicNo.padStart(8,'0'):'';
    const special=await db.prepare(
      "SELECT special_id,frame FROM sharika_special_ids WHERE auth_uid=? AND (expires_at IS NULL OR expires_at>datetime('now')) LIMIT 1"
    ).bind(player.user_id).first().catch(()=>null);
    return {...player,profile:publicId.length===8?{
      publicId,name:String(player.name||'Sharika Player').slice(0,80),
      country:String(player.country||'').slice(0,16),
      pic:typeof player.pic==='string'?player.pic.slice(0,2048):'',
      wealthLevel:Number(player.wealth_level)||1,charmLevel:Number(player.charm_level)||1,
      frameStyle:String(player.frame_style||'').slice(0,100),
      entryStyle:String(player.entry_style||'').slice(0,100),
      medalStyle:String(player.medal_style||'').slice(0,100),
      nameTagStyle:String(player.name_tag_style||'').slice(0,100),
      displayId:String(special?.special_id||publicId),specialFrame:special?.frame||null
    }:null};
  }));
  if (players.length < 2) throw new Error("game_match_waiting_for_players");
  if (players.length > 4) throw new Error("game_match_capacity_exceeded");
  if (match.engine_status === "ready" && match.engine_match_id) {
    const own2 = players[0];
    const ticket = await getGameEngineTicket(db, matchId, own2.user_id);
    if (ticket) return { engine_match_id: match.engine_match_id, players };
  }
  const claimed = await db.prepare(
    "UPDATE sharika_game_matches SET engine_status='provisioning',engine_error=NULL WHERE match_id=? AND engine_status IN ('pending','failed')"
  ).bind(matchId).run();
  if (Number(claimed.meta?.changes ?? claimed.changes ?? 0) !== 1) {
    const latest = await db.prepare(
      "SELECT engine_match_id,engine_status FROM sharika_game_matches WHERE match_id=?"
    ).bind(matchId).first();
    if (latest?.engine_status === "ready" && latest.engine_match_id) return { engine_match_id: latest.engine_match_id, players };
    throw new Error("game_engine_provisioning");
  }
  try {
    const tickets = [];
    for (const player2 of players) tickets.push(await engineTicket(db, matchId, match.game_slug, player2));
    let engineMatchId = match.engine_match_id || "";
    let view4;
    if (engineMatchId) {
      view4 = await engineRequest("/api/matches/" + encodeURIComponent(engineMatchId), "GET", void 0, tickets[0]);
    } else {
      view4 = await engineRequest("/api/matches", "POST", {
        gameId: match.game_slug,
        name: String(players[0].name || "Sharika Player").slice(0, 24),
        roomId: match.source_room_id || "friends",
        tableId: match.table_id
      }, tickets[0]);
      engineMatchId = String(view4.id || "");
      if (!engineMatchId) throw new Error("game_engine_match_id_missing");
      await db.prepare(
        "UPDATE sharika_game_matches SET engine_match_id=?,engine_status='provisioning' WHERE match_id=?"
      ).bind(engineMatchId, matchId).run();
    }
    for (let i = 0; i < players.length; i++) {
      view4 = await engineRequest("/api/matches/" + encodeURIComponent(engineMatchId) + "/join", "POST", {
        name: String(players[i].name || "Sharika Player").slice(0, 24)
      }, tickets[i]);
    }
    view4 = await engineRequest("/api/matches/" + encodeURIComponent(engineMatchId), "GET", void 0, tickets[0]);
    if (view4.phase === "lobby") {
      view4 = await engineRequest("/api/matches/" + encodeURIComponent(engineMatchId) + "/start", "POST", {
        options: { mode: "quick" },
        version: Number(view4.version) || 0
      }, tickets[0]);
    }
    if (!["active", "running", "finished"].includes(String(view4.phase))) throw new Error("game_engine_match_not_started");
    await db.prepare(
      "UPDATE sharika_game_matches SET engine_match_id=?,engine_status='ready',engine_error=NULL WHERE match_id=?"
    ).bind(engineMatchId, matchId).run();
    return { engine_match_id: engineMatchId, players };
  } catch (error2) {
    await db.prepare(
      "UPDATE sharika_game_matches SET engine_status='failed',engine_error=? WHERE match_id=? AND engine_status='provisioning'"
    ).bind(String(error2?.message || "game_engine_unavailable").slice(0, 160), matchId).run();
    throw error2;
  }
}
__name(ensureGameEngineMatch, "ensureGameEngineMatch");
export { ensureGameEngineMatch, getGameEngineTicket };
