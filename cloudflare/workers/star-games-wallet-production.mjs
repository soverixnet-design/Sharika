var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// sharika-app-session.mjs
var COOKIE = "__Host-sharika_game_session";
function gameOrigin(env) {
  const value = env?.GAME_ORIGIN || "https://games.sharika.app";
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("game_origin_invalid");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash)
    throw new Error("game_origin_invalid");
  return parsed.origin;
}
__name(gameOrigin, "gameOrigin");
var JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var TICKET = /^[A-Za-z0-9_-]{43}$/;
var SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
function isRecoveredGameEngineApi(path) {
  return typeof path === "string" && (path === "/api/matches" || path.startsWith("/api/matches/") || path === "/api/room-round" || path.startsWith("/api/room-round/") || path === "/api/new-games" || path.startsWith("/api/new-games/") || path.startsWith("/v1/"));
}
__name(isRecoveredGameEngineApi, "isRecoveredGameEngineApi");
function isTrustedGameEngineRequest(request, env) {
  if (!request || request.headers.get("sec-fetch-site") !== "same-origin") return false;
  let expected;
  try {
    expected = gameOrigin(env);
  } catch {
    return false;
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== expected) return false;
  if (!["GET", "HEAD"].includes(request.method) && origin !== expected) return false;
  return true;
}
__name(isTrustedGameEngineRequest, "isTrustedGameEngineRequest");
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}
__name(json, "json");
function allowedOrigin(request, env, allowMissing = false) {
  let expected;
  try {
    expected = gameOrigin(env);
  } catch {
    return false;
  }
  const origin = request.headers.get("origin");
  return origin === expected || allowMissing && !origin;
}
__name(allowedOrigin, "allowedOrigin");
function cookieValue(request) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const item = part.trim();
    if (item.startsWith(COOKIE + "=")) return item.slice(COOKIE.length + 1);
  }
  return "";
}
__name(cookieValue, "cookieValue");
async function sha(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(sha, "sha");
function config(env) {
  const origin = env?.SHARIKA_API_ORIGIN, secret = env?.HOSTED_GAME_REDEEM_SECRET;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error("sharika_api_not_configured");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash)
    throw new Error("sharika_api_origin_invalid");
  if (typeof secret !== "string" || !/^[\x21-\x7E]{32,256}$/.test(secret))
    throw new Error("hosted_game_service_auth_not_configured");
  return { origin: parsed.origin, secret };
}
__name(config, "config");
async function privateApi(env, path, payload) {
  const { origin, secret } = config(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5e3);
  try {
    const init = { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" }, body: JSON.stringify(payload), signal: controller.signal, redirect: "follow" };
    if (env?.SHARIKA_API && typeof env.SHARIKA_API.fetch === "function")
      return await env.SHARIKA_API.fetch(new Request(origin + path, init));
    return await fetch(origin + path, init);
  } finally {
    clearTimeout(timer);
  }
}
__name(privateApi, "privateApi");
async function redeemSharikaAppSession({ request, env }) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!allowedOrigin(request, env)) return json({ error: "origin_not_allowed" }, 403);
  if (!env?.DB) return json({ error: "session_store_unavailable" }, 503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 2048) return json({ error: "request_too_large" }, 413);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2048) return json({ error: "request_too_large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => !["launch_ticket", "game_slug"].includes(k)) || typeof body.launch_ticket !== "string" || !TICKET.test(body.launch_ticket) || typeof body.game_slug !== "string" || !SLUG.test(body.game_slug)) return json({ error: "invalid_redemption" }, 400);
  let upstream;
  try {
    upstream = await privateApi(env, "/internal/v1/hosted-games/redeem", body);
  } catch (error) {
    console.error("sharika_redemption_unavailable", error?.name || "Error", error?.message || "");
    return json({ error: "sharika_redemption_unavailable" }, 503);
  }
  if (upstream.status !== 201) {
    const upstreamBody = await upstream.json().catch(() => ({}));
    if (upstreamBody?.error === "service_unauthorized" || upstreamBody?.error === "service_auth_not_configured")
      return json({ error: "sharika_service_auth_failed" }, 502);
    return json({ error: upstream.status === 401 ? "launch_ticket_invalid_or_expired" : "sharika_redemption_failed" }, upstream.status === 401 ? 401 : 503);
  }
  let redeemed;
  try {
    redeemed = await upstream.json();
  } catch {
    return json({ error: "sharika_redemption_invalid_response" }, 502);
  }
  const ttl = Number(redeemed?.expires_in_seconds);
  if (typeof redeemed?.game_session !== "string" || !TICKET.test(redeemed.game_session) || redeemed.game_slug !== body.game_slug || typeof redeemed.auth_uid !== "string" || !redeemed.auth_uid || typeof redeemed.room_id !== "string" || !redeemed.room_id || typeof redeemed.table_id !== "string" || !redeemed.table_id || !["room", "center"].includes(redeemed.game_mode) || !Number.isInteger(ttl) || ttl < 1 || ttl > 1800) return json({ error: "sharika_redemption_invalid_response" }, 502);
  const tokenHash = await sha(redeemed.game_session), now = Math.floor(Date.now() / 1e3);
  const id = [...crypto.getRandomValues(new Uint8Array(18))].map((x) => x.toString(16).padStart(2, "0")).join("");
  try {
    await env.DB.prepare("INSERT INTO sharika_app_game_sessions(id,token_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id, tokenHash, redeemed.game_slug, redeemed.auth_uid, redeemed.room_id, redeemed.table_id, redeemed.game_mode, now, now + ttl).run();
  } catch {
    return json({ error: "session_store_write_failed" }, 503);
  }
  return json({ ok: true, game_slug: redeemed.game_slug, room_id: redeemed.room_id, table_id: redeemed.table_id, expires_in_seconds: ttl }, 201, {
    "set-cookie": COOKIE + "=" + redeemed.game_session + "; Path=/; Max-Age=" + ttl + "; HttpOnly; Secure; SameSite=None",
    "vary": "Origin"
  });
}
__name(redeemSharikaAppSession, "redeemSharikaAppSession");
async function resolveSharikaAppSession({ request, env }) {
  const token2 = cookieValue(request);
  if (!token2 || !TICKET.test(token2)) return { ok: false, status: 401, error: "sharika_app_session_required" };
  if (!env?.DB) return { ok: false, status: 503, error: "session_store_unavailable" };
  let row;
  try {
    row = await env.DB.prepare("SELECT id,game_slug,auth_uid,room_id,table_id,game_mode,expires_at FROM sharika_app_game_sessions WHERE token_hash=? AND expires_at>? AND revoked_at IS NULL LIMIT 1").bind(await sha(token2), Math.floor(Date.now() / 1e3)).first();
  } catch {
    return { ok: false, status: 503, error: "session_store_unavailable" };
  }
  if (!row) return { ok: false, status: 401, error: "sharika_app_session_invalid" };
  let upstream;
  try {
    upstream = await privateApi(env, "/internal/v1/hosted-games/session/validate", { game_session: token2 });
  } catch (error) {
    console.error("sharika_session_validation_unavailable", error?.name || "Error", error?.message || "");
    return { ok: false, status: 503, error: "sharika_session_validation_unavailable" };
  }
  if (!upstream.ok) return { ok: false, status: 401, error: "sharika_app_session_revoked_or_expired" };
  let result2;
  try {
    result2 = await upstream.json();
  } catch {
    return { ok: false, status: 502, error: "sharika_session_validation_invalid" };
  }
  if (result2?.valid !== true || result2.game_slug !== row.game_slug || result2.auth_uid !== row.auth_uid || result2.room_id !== row.room_id || result2.table_id !== row.table_id || !["room", "center"].includes(result2.game_mode) || typeof result2.display_name !== "string" || !result2.display_name || !Number.isSafeInteger(result2.public_no) || result2.public_no < 1 || !Number.isSafeInteger(result2.coins) || result2.coins < 0)
    return { ok: false, status: 401, error: "sharika_app_session_context_mismatch" };
  return { ok: true, session: Object.freeze({
    gameSlug: row.game_slug,
    authUid: row.auth_uid,
    roomId: row.room_id,
    tableId: row.table_id,
    gameMode: row.game_mode,
    displayName: result2.display_name,
    publicNo: result2.public_no,
    coins: result2.coins,
    gameSessionToken: token2
  }) };
}
__name(resolveSharikaAppSession, "resolveSharikaAppSession");
async function handleSharikaAppSessionStatus({ request, env }) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!allowedOrigin(request, env, true)) return json({ error: "origin_not_allowed" }, 403);
  const result2 = await resolveSharikaAppSession({ request, env });
  if (!result2.ok) return json({ error: result2.error }, result2.status);
  return json({ ok: true, game_slug: result2.session.gameSlug, room_id: result2.session.roomId, table_id: result2.session.tableId, game_mode: result2.session.gameMode });
}
__name(handleSharikaAppSessionStatus, "handleSharikaAppSessionStatus");
async function handleSharikaAppSessionRevoke({ request, env }) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!allowedOrigin(request, env)) return json({ error: "origin_not_allowed" }, 403);
  const token2 = cookieValue(request);
  if (token2 && TICKET.test(token2) && env?.DB) {
    await env.DB.prepare("UPDATE sharika_app_game_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(Math.floor(Date.now() / 1e3), await sha(token2)).run().catch(() => {
    });
  }
  return json({ ok: true }, 200, { "set-cookie": COOKIE + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None" });
}
__name(handleSharikaAppSessionRevoke, "handleSharikaAppSessionRevoke");

// sharika-board-match.mjs
var SLUG2 = /^star-(?:domino|jackaroo|ludo)-[123]$/;
var JSON_HEADERS2 = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var reply = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS2 }), "reply");
var uuid = /* @__PURE__ */ __name(() => crypto.randomUUID(), "uuid");
function validSession(session) {
  return session && typeof session.authUid === "string" && session.authUid.length > 0 && typeof session.gameSlug === "string" && SLUG2.test(session.gameSlug) && typeof session.roomId === "string" && session.roomId.length > 0 && typeof session.tableId === "string" && session.tableId.length > 0 && ["room", "center"].includes(session.gameMode) && typeof session.displayName === "string" && session.displayName.length > 0;
}
__name(validSession, "validSession");
async function bodyJson(request, allowed) {
  const raw = await request.text();
  if (raw.length > 8192) throw Object.assign(new Error("request_too_large"), { status: 413 });
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
  if (!value || Array.isArray(value) || typeof value !== "object" || Object.keys(value).some((key) => !allowed.includes(key)))
    throw Object.assign(new Error("invalid_request"), { status: 400 });
  return value;
}
__name(bodyJson, "bodyJson");
async function loadMatch(db, id) {
  const match = await db.prepare("SELECT * FROM sharika_board_matches WHERE id=?").bind(id).first();
  if (!match) return null;
  const players = await db.prepare(
    "SELECT auth_uid,seat,display_name FROM sharika_board_match_players WHERE match_id=? ORDER BY seat"
  ).bind(id).all();
  return { match, players: players.results || [] };
}
__name(loadMatch, "loadMatch");
function view(record, session) {
  const { match, players } = record;
  return {
    id: match.id,
    gameId: match.game_slug,
    phase: match.phase === "running" ? "active" : match.phase,
    players: players.map((p) => ({ uid: p.auth_uid, name: p.display_name, color: Number(p.seat), seat: Number(p.seat), ready: true })),
    state: match.state_json && match.state_json !== "{}" ? JSON.parse(match.state_json) : null,
    version: Number(match.version),
    viewerUID: session.authUid,
    viewerProfile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName },
    ownerUID: match.created_by_uid,
    mode: match.mode,
    maxPlayers: Number(match.max_players)
  };
}
__name(view, "view");
function sameScope(match, session) {
  return match.game_slug === session.gameSlug && match.room_id === session.roomId && match.table_id === session.tableId;
}
__name(sameScope, "sameScope");
async function handleSharikaBoardMatchLobby({ request, env, session }) {
  if (!validSession(session)) return reply({ error: "sharika_board_match_session_required" }, 401);
  if (!env?.DB) return reply({ error: "board_match_store_unavailable" }, 503);
  const url = new URL(request.url), path = url.pathname;
  if (path === "/api/matches" && request.method === "GET") {
    const game = url.searchParams.get("gameId") || session.gameSlug;
    if (game !== session.gameSlug) return reply({ error: "wrong_game" }, 403);
    const result2 = await env.DB.prepare(
      "SELECT m.id,m.game_slug,m.phase,m.mode,m.max_players,m.created_at,COUNT(p.auth_uid) AS players FROM sharika_board_matches m LEFT JOIN sharika_board_match_players p ON p.match_id=m.id WHERE m.game_slug=? AND m.room_id=? AND m.table_id=? AND m.phase IN ('lobby','running') GROUP BY m.id ORDER BY m.created_at DESC LIMIT 30"
    ).bind(session.gameSlug, session.roomId, session.tableId).all();
    return reply({ matches: (result2.results || []).map((row) => ({
      id: row.id,
      gameId: row.game_slug,
      phase: row.phase === "running" ? "active" : row.phase,
      mode: row.mode,
      players: Number(row.players),
      maxPlayers: Number(row.max_players),
      createdAt: row.created_at
    })) });
  }
  if (path === "/api/matches" && request.method === "POST") {
    let body;
    try {
      body = await bodyJson(request, ["gameId", "mode", "roomId", "tableId", "name"]);
    } catch (error) {
      return reply({ error: error.message }, error.status || 400);
    }
    if (body.gameId !== session.gameSlug) return reply({ error: "wrong_game" }, 403);
    if (body.roomId !== void 0 && body.roomId !== session.roomId) return reply({ error: "wrong_room" }, 403);
    if (body.tableId !== void 0 && body.tableId !== session.tableId) return reply({ error: "wrong_table" }, 403);
    const domino = session.gameSlug.startsWith("star-domino-");
    const jackaroo = session.gameSlug.startsWith("star-jackaroo-");
    const mode = domino || jackaroo ? "standard" : String(body.mode || "quick");
    if (!domino && !jackaroo && !["quick", "classic", "master"].includes(mode))
      return reply({ error: "invalid_mode" }, 400);
    const id2 = uuid();
    try {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO sharika_board_matches(id,game_slug,room_id,table_id,phase,mode,max_players,created_by_uid,state_json,version) VALUES(?,?,?,?, 'lobby',?,4,?,'{}',0)"
        ).bind(id2, session.gameSlug, session.roomId, session.tableId, mode, session.authUid),
        env.DB.prepare(
          "INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) VALUES(?,?,0,?)"
        ).bind(id2, session.authUid, session.displayName)
      ]);
    } catch {
      return reply({ error: "board_match_create_failed" }, 503);
    }
    const record2 = await loadMatch(env.DB, id2);
    if (!record2) return reply({ error: "board_match_create_unconfirmed" }, 503);
    return reply(view(record2, session), 201);
  }
  const matchPath = /^\/api\/matches\/([A-Za-z0-9-]+)(?:\/(join|start|commands))?$/.exec(path);
  if (!matchPath) return reply({ error: "not_found" }, 404);
  const [, id, action = ""] = matchPath;
  const record = await loadMatch(env.DB, id);
  if (!record) return reply({ error: "match_not_found" }, 404);
  if (!sameScope(record.match, session)) return reply({ error: "match_scope_mismatch" }, 403);
  if (request.method === "GET" && !action) return reply(view(record, session));
  if (request.method === "POST" && action === "join") {
    const existing = record.players.find((p) => p.auth_uid === session.authUid);
    if (existing) return reply(view(record, session));
    if (record.match.phase !== "lobby") return reply({ error: "match_already_started" }, 409);
    if (record.players.length >= Number(record.match.max_players)) return reply({ error: "match_full" }, 409);
    const occupied = new Set(record.players.map((p) => Number(p.seat)));
    const seat = [0, 1, 2, 3].find((value) => !occupied.has(value));
    if (seat === void 0) return reply({ error: "match_full" }, 409);
    try {
      await env.DB.prepare(
        "INSERT INTO sharika_board_match_players(match_id,auth_uid,seat,display_name) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM sharika_board_matches WHERE id=? AND phase='lobby')"
      ).bind(id, session.authUid, seat, session.displayName, id).run();
    } catch {
      return reply({ error: "seat_unavailable_retry" }, 409);
    }
    const updated = await loadMatch(env.DB, id);
    if (!updated || !updated.players.some((p) => p.auth_uid === session.authUid))
      return reply({ error: "join_not_confirmed" }, 409);
    return reply(view(updated, session));
  }
  if (request.method === "POST" && (action === "start" || action === "commands"))
    return reply({ error: "board_match_gameplay_adapter_not_ready" }, 503);
  return reply({ error: "not_found" }, 404);
}
__name(handleSharikaBoardMatchLobby, "handleSharikaBoardMatchLobby");

// sharika-board-match-gameplay.mjs
var SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
var json2 = /* @__PURE__ */ __name((v, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }), "json");
var rand = /* @__PURE__ */ __name((n) => crypto.getRandomValues(new Uint32Array(1))[0] % n, "rand");
var shuffle = /* @__PURE__ */ __name((a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}, "shuffle");
var phase = /* @__PURE__ */ __name((m) => m.phase === "running" ? "active" : m.phase, "phase");
var playersView = /* @__PURE__ */ __name((ps) => ps.map((p) => ({ uid: p.auth_uid, name: p.display_name, color: Number(p.seat), seat: Number(p.seat), ready: true })), "playersView");
var ludoLegal = /* @__PURE__ */ __name((p, d, mode) => p.tokens.map((v, i) => i).filter((i) => {
  const v = p.tokens[i];
  if (v >= 57) return false;
  if (v < 0) return d === 6;
  if (mode === "master" && !p.captures && v < 52) return true;
  return v + d <= 57;
}), "ludoLegal");
function ludoMove(st, idx, token2) {
  const p = st.players[idx], from = p.tokens[token2], d = Number(st.dice);
  const to = st.mode === "master" && !p.captures && from >= 0 && from < 52 ? (from + d) % 52 : from < 0 ? 0 : from + d;
  if (to > 57) throw Error("Cannot overshoot home");
  p.tokens[token2] = to;
  p.moves = Number(p.moves || 0) + 1;
  const track = (p.color * 13 + to) % 52;
  let capture = false;
  if (to < 52 && !SAFE.includes(track)) for (const enemy of st.players) {
    if (enemy.uid === p.uid) continue;
    enemy.tokens.forEach((v, j) => {
      if (v >= 0 && v < 52 && (enemy.color * 13 + v) % 52 === track) {
        enemy.tokens[j] = -1;
        capture = true;
      }
    });
  }
  if (capture) p.captures++;
  if (p.tokens.filter((v) => v === 57).length >= (st.mode === "classic" ? 4 : 1)) {
    st.phase = "finished";
    st.winner = p.uid;
    st.message = "Winner";
  } else if (d === 6 || capture || to === 57) {
    st.phase = "roll";
    st.dice = null;
    st.message = "Bonus turn \u2014 roll again";
  } else {
    st.phase = "roll";
    st.dice = null;
    st.message = "";
    st.turn = (st.turn + 1) % st.players.length;
  }
  st.turnEndsAt = Date.now() + 3e4;
}
__name(ludoMove, "ludoMove");
function ludoView(m, ps, session) {
  const raw = m.state_json && m.state_json !== "{}" ? JSON.parse(m.state_json) : null;
  const viewerSeat = raw?.players?.findIndex((p) => p.uid === session.authUid) ?? -1;
  const legal2 = raw && viewerSeat >= 0 && raw.turn === viewerSeat && raw.phase === "move" ? ludoLegal(raw.players[viewerSeat], Number(raw.dice), raw.mode) : [];
  const state2 = raw ? {
    ...raw,
    turnPlayer: raw.players?.[raw.turn]?.uid || null,
    legal: legal2,
    players: (raw.players || []).map((p) => ({
      ...p,
      moves: Number(p.moves || 0),
      finishedTokens: (p.tokens || []).filter((v) => v === 57).length,
      progress: (p.tokens || []).reduce((n, v) => n + (v < 0 ? 0 : v === 57 ? 57 : v + 1), 0)
    }))
  } : null;
  return {
    id: m.id,
    gameId: m.game_slug,
    phase: phase(m),
    players: playersView(ps),
    state: state2,
    version: Number(m.version),
    viewerUID: session.authUid,
    viewerProfile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName },
    ownerUID: m.created_by_uid,
    mode: m.mode
  };
}
__name(ludoView, "ludoView");
var dPips = /* @__PURE__ */ __name((h) => h.reduce((n, t) => n + t.a + t.b, 0), "dPips");
function dDeck() {
  const a = [];
  for (let i = 0; i <= 6; i++) for (let j = i; j <= 6; j++) a.push({ id: "d" + i + j, a: i, b: j });
  return shuffle(a);
}
__name(dDeck, "dDeck");
function dLegal(st, uid) {
  const h = st.hands[uid] || [], b = st.board || [];
  if (!b.length) return [];
  const left = b[0].a, right = b[b.length - 1].b;
  return h.map((t) => ({ tile: t.id, left: t.a === left || t.b === left, right: t.a === right || t.b === right })).filter((x) => x.left || x.right);
}
__name(dLegal, "dLegal");
function dRefresh(st) {
  st.players = st.players.map((p) => ({ ...p, count: (st.hands[p.uid] || []).length, pips: dPips(st.hands[p.uid] || []) }));
  st.totals = st.totals || {};
  for (const p of st.players) if (st.totals[p.uid] === void 0) st.totals[p.uid] = 0;
}
__name(dRefresh, "dRefresh");
function dNewRound(ps, totals, round) {
  const deck = dDeck(), per = ps.length === 2 ? 7 : 5, hands = {};
  for (const p of ps) hands[p.auth_uid] = deck.splice(0, per);
  let opener = null, opening = null;
  for (const p of ps) for (const t of hands[p.auth_uid]) if (t.a === t.b && (!opening || t.a > opening.a)) {
    opening = t;
    opener = p.auth_uid;
  }
  if (!opening) {
    for (const p of ps) for (const t of hands[p.auth_uid]) if (!opening || t.a + t.b > opening.a + opening.b) {
      opening = t;
      opener = p.auth_uid;
    }
  }
  hands[opener] = hands[opener].filter((t) => t.id !== opening.id);
  const players = ps.map((p, i) => ({ uid: p.auth_uid, name: p.display_name, color: i, count: hands[p.auth_uid].length, pips: dPips(hands[p.auth_uid]) }));
  return { round, target: 50, turn: opener, players, totals: { ...totals }, hands, stock: deck, board: [{ ...opening }], roundFinished: false, finished: false, winners: [], reason: "", passes: 0, turnEndsAt: Date.now() + 3e4, lastAction: { type: "deal", by: opener } };
}
__name(dNewRound, "dNewRound");
function dFinish(st, reason, winners) {
  st.roundFinished = true;
  st.reason = reason;
  st.winners = winners;
  st.turnEndsAt = null;
  if (winners.length === 1) {
    const w = winners[0], gain = st.players.filter((p) => p.uid !== w).reduce((n, p) => n + (st.hands[p.uid] || []).reduce((a, t) => a + t.a + t.b, 0), 0);
    st.totals[w] = (st.totals[w] || 0) + gain;
  }
  const high = Math.max(...st.players.map((p) => st.totals[p.uid] || 0));
  if (high >= 50) {
    st.finished = true;
    st.winners = st.players.filter((p) => (st.totals[p.uid] || 0) === high).map((p) => p.uid);
  }
  dRefresh(st);
}
__name(dFinish, "dFinish");
function dPass(st, uid) {
  st.passes = (st.passes || 0) + 1;
  st.lastAction = { type: "pass", by: uid };
  if (st.passes >= st.players.length) {
    const scores = st.players.map((p) => ({ uid: p.uid, pips: (st.hands[p.uid] || []).reduce((a, t) => a + t.a + t.b, 0) })), low = Math.min(...scores.map((x) => x.pips));
    dFinish(st, "blocked", scores.filter((x) => x.pips === low).map((x) => x.uid));
    return;
  }
  const i = st.players.findIndex((p) => p.uid === uid);
  st.turn = st.players[(i + 1) % st.players.length].uid;
  st.turnEndsAt = Date.now() + 3e4;
}
__name(dPass, "dPass");
function dPlay(st, uid, tileId, side) {
  if (st.roundFinished || st.finished || st.turn !== uid) throw Error("Not your turn");
  const legal2 = dLegal(st, uid).find((x) => x.tile === tileId);
  if (!legal2 || !legal2[side]) throw Error("Illegal tile or side");
  const hand = st.hands[uid], at = hand.findIndex((t2) => t2.id === tileId);
  if (at < 0) throw Error("Tile not in hand");
  let t = hand.splice(at, 1)[0];
  if (!st.board.length) st.board.push(t);
  else if (side === "right") {
    const end = st.board.at(-1).b;
    if (t.a !== end) t = { ...t, a: t.b, b: t.a };
    st.board.push(t);
  } else {
    const end = st.board[0].a;
    if (t.b !== end) t = { ...t, a: t.b, b: t.a };
    st.board.unshift(t);
  }
  st.passes = 0;
  st.lastAction = { type: "play", by: uid, tile: tileId, side, automatic: false };
  dRefresh(st);
  if (!hand.length) {
    dFinish(st, "empty", [uid]);
    return;
  }
  st.turnEndsAt = Date.now() + 3e4;
  const i = st.players.findIndex((p) => p.uid === uid);
  st.turn = st.players[(i + 1) % st.players.length].uid;
}
__name(dPlay, "dPlay");
function jShuffle(a) {
  return shuffle(a);
}
__name(jShuffle, "jShuffle");
function jRank(c) {
  return c % 13 + 1;
}
__name(jRank, "jRank");
function jCell(st, s, pos) {
  return (Number(st.boardSeats[s]) * 19 + pos) % 76;
}
__name(jCell, "jCell");
function jOccupied(st, seat, token2, pos) {
  if (pos < 0 || pos >= 76) return [];
  const cell = jCell(st, seat, pos), out = [];
  for (let s = 0; s < st.tokens.length; s++) for (let t = 0; t < 4; t++) {
    if (s === seat && t === token2) continue;
    const q = st.tokens[s][t];
    if (q >= 0 && q < 76 && jCell(st, s, q) === cell) out.push({ seat: s, token: t, pos: q, safe: q === 0 });
  }
  return out;
}
__name(jOccupied, "jOccupied");
function jMoveTokens(st, active, seat, token2, distance, outer) {
  const ts = st.tokens.map((x) => x.slice()), from = ts[seat][token2];
  if (from < 0) return null;
  if (seat !== active && (from === 0 || from >= 76)) return null;
  if (distance === 0 || distance < 0 && from >= 76) return null;
  let cur = from;
  for (let step = 0; step < Math.abs(distance); step++) {
    let next;
    if (distance < 0) {
      if (cur >= 76) return null;
      next = (cur + 75) % 76;
    } else if (cur >= 76) {
      next = cur + 1;
      if (next > 79) return null;
    } else if (outer || seat !== active) next = (cur + 1) % 76;
    else if (cur === 74) next = 76;
    else if (cur === 75) next = 0;
    else next = cur + 1;
    if (next < 76) {
      const occ = jOccupied({ ...st, tokens: ts }, seat, token2, next);
      for (const o of occ) {
        if (o.safe) return null;
        if (step < Math.abs(distance) - 1 && o.seat === seat) return null;
        if (step === Math.abs(distance) - 1) ts[o.seat][o.token] = -1;
      }
    } else for (let s = 0; s < ts.length; s++) for (let t = 0; t < 4; t++) if (!(s === seat && t === token2) && s === seat && ts[s][t] === next) return null;
    cur = next;
  }
  ts[seat][token2] = cur;
  return ts;
}
__name(jMoveTokens, "jMoveTokens");
function jSpawn(st, seat, token2) {
  const ts = st.tokens.map((x) => x.slice());
  if (ts[seat][token2] !== -1) return null;
  const cell = Number(st.boardSeats[seat]) * 19;
  for (let s = 0; s < ts.length; s++) for (let t = 0; t < 4; t++) {
    if (s === seat && t === token2) continue;
    const q = ts[s][t];
    if (q >= 0 && q < 76 && jCell(st, s, q) === cell) {
      if (q === 0) return null;
      ts[s][t] = -1;
    }
  }
  ts[seat][token2] = 0;
  return ts;
}
__name(jSpawn, "jSpawn");
function jClone(st, tokens) {
  return { ...st, tokens: tokens.map((x) => x.slice()) };
}
__name(jClone, "jClone");
function jLegal(st, seat) {
  const hand = st.hands[st.players[seat].uid] || [], out = [];
  const add = /* @__PURE__ */ __name((card, s, t, d, outer) => {
    if (jMoveTokens(st, seat, s, t, d, Boolean(outer))) out.push({ card, action: "move", seat: s, token: t, distance: d });
  }, "add");
  for (const card of hand) {
    const r = jRank(card);
    if (r === 1 || r === 13) {
      for (let t = 0; t < 4; t++) if (jSpawn(st, seat, t)) out.push({ card, action: "spawn", seat, token: t });
    }
    if (r === 1) {
      for (let t = 0; t < 4; t++) for (const d of [1, 11]) add(card, seat, t, d, false);
    } else if (r === 4) {
      for (let t = 0; t < 4; t++) add(card, seat, t, -4, false);
    } else if (r === 5) {
      for (let s = 0; s < st.tokens.length; s++) for (let t = 0; t < 4; t++) add(card, s, t, 5, s !== seat);
    } else if (r === 7) {
      for (let t = 0; t < 4; t++) add(card, seat, t, 7, false);
      for (let t1 = 0; t1 < 4; t1++) for (let t2 = 0; t2 < 4; t2++) if (t1 !== t2) for (let d = 1; d <= 6; d++) {
        const first = jMoveTokens(st, seat, seat, t1, d, false);
        if (first && jMoveTokens(jClone(st, first), seat, seat, t2, 7 - d, false)) out.push({ card, action: "split", seat, steps: [{ token: t1, distance: d }, { token: t2, distance: 7 - d }] });
      }
    } else if (r === 10) {
      for (let t = 0; t < 4; t++) add(card, seat, t, 10, false);
      out.push({ card, action: "ban", seat });
    } else if (r === 11) {
      for (let t = 0; t < 4; t++) {
        const own = st.tokens[seat][t];
        if (own < 0 || own >= 76 || own === 0) continue;
        for (let s = 0; s < st.tokens.length; s++) if (s !== seat) for (let u = 0; u < 4; u++) {
          const pos = st.tokens[s][u];
          if (pos >= 0 && pos < 76 && pos !== 0) out.push({ card, action: "swap", seat, token: t, other: { seat: s, token: u } });
        }
      }
    } else if (r === 12) {
      for (let t = 0; t < 4; t++) add(card, seat, t, 12, false);
    } else if ([2, 3, 6, 8, 9].includes(r)) {
      for (let t = 0; t < 4; t++) add(card, seat, t, r, false);
    }
  }
  return out;
}
__name(jLegal, "jLegal");
function jRefresh(st) {
  st.handCount = st.players.map((p) => (st.hands[p.uid] || []).length);
  st.deckCount = st.deck.length;
  st.discardTop = st.discard.length ? st.discard.at(-1) : null;
}
__name(jRefresh, "jRefresh");
function jDeal(st) {
  st.deck = jShuffle(st.deck.concat(st.discard));
  st.discard = [];
  for (const p of st.players) {
    st.hands[p.uid] = [];
    for (let i = 0; i < 4; i++) st.hands[p.uid].push(st.deck.pop());
  }
  st.round = (st.round || 1) + 1;
  st.lastPlay = null;
  st.turnEndsAt = Date.now() + 45e3;
  jRefresh(st);
}
__name(jDeal, "jDeal");
function jNext(st, from, skip) {
  const n = st.players.length;
  let next = (from + 1) % n;
  if (skip) {
    const uid = st.players[next].uid, h = st.hands[uid] || [];
    if (h.length) {
      const card = h.splice(rand(h.length), 1)[0];
      st.discard.push(card);
      st.lastPlay.burned = { seat: next, card };
    }
    next = (next + 1) % n;
  }
  if (st.players.every((p) => !(st.hands[p.uid] || []).length)) {
    jDeal(st);
    st.turn = next;
    st.turnEndsAt = Date.now() + 45e3;
    return;
  }
  let tries = 0;
  while (!(st.hands[st.players[next].uid] || []).length && tries < n) {
    next = (next + 1) % n;
    tries++;
  }
  st.turn = next;
  st.turnEndsAt = Date.now() + 45e3;
  jRefresh(st);
}
__name(jNext, "jNext");
function jNew(ps) {
  const n = ps.length, deck = jShuffle(Array.from({ length: 52 }, (_, i) => i)), boardSeats = n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3], hands = {}, players = ps.map((p) => ({ uid: p.auth_uid, name: p.display_name }));
  for (const p of players) {
    hands[p.uid] = [];
    for (let i = 0; i < 4; i++) hands[p.uid].push(deck.pop());
  }
  const st = { round: 1, players, boardSeats, tokens: players.map(() => [-1, -1, -1, -1]), hands, deck, discard: [], discardTop: null, handCount: players.map(() => 4), deckCount: deck.length, turn: 0, turnEndsAt: Date.now() + 45e3, winner: -1, lastPlay: null, layoutUnsupported: false };
  jRefresh(st);
  return st;
}
__name(jNew, "jNew");
function jApply(st, seat, a) {
  const uid = st.players[seat].uid, h = st.hands[uid], ix = h.indexOf(Number(a.card));
  if (ix < 0) throw Error("Card not in hand");
  if (!jLegal(st, seat).some((x) => JSON.stringify(x) === JSON.stringify(a))) throw Error("Illegal card action");
  h.splice(ix, 1);
  if (a.action === "spawn") {
    const ts = jSpawn(st, seat, a.token);
    if (!ts) throw Error("Cannot spawn");
    st.tokens = ts;
  } else if (a.action === "move") {
    const ts = jMoveTokens(st, seat, a.seat, a.token, a.distance, a.seat !== seat);
    if (!ts) throw Error("Illegal path");
    st.tokens = ts;
  } else if (a.action === "split") {
    for (const step of a.steps) {
      const ts = jMoveTokens(st, seat, seat, step.token, step.distance, false);
      if (!ts) throw Error("Illegal split");
      st.tokens = ts;
    }
  } else if (a.action === "swap") {
    const x = st.tokens[a.seat][a.token], y = st.tokens[a.other.seat][a.other.token];
    if (x < 0 || x >= 76 || y < 0 || y >= 76 || x === 0 || y === 0) throw Error("Invalid swap");
    const gx = jCell(st, a.seat, x), gy = jCell(st, a.other.seat, y);
    st.tokens[a.seat][a.token] = (gy - Number(st.boardSeats[a.seat]) * 19 + 76) % 76;
    st.tokens[a.other.seat][a.other.token] = (gx - Number(st.boardSeats[a.other.seat]) * 19 + 76) % 76;
  } else if (a.action !== "ban") throw Error("Unknown action");
  st.discard.push(Number(a.card));
  st.lastPlay = { n: (st.lastPlay?.n || 0) + 1, seat, type: "play", play: a };
  if (st.tokens[seat].every((x) => x >= 76)) {
    st.winner = seat;
    st.turnEndsAt = null;
    jRefresh(st);
    return;
  }
  jNext(st, seat, a.action === "ban");
  jRefresh(st);
}
__name(jApply, "jApply");
function jDiscard(st, seat, card) {
  const uid = st.players[seat].uid, h = st.hands[uid], ix = h.indexOf(Number(card));
  if (ix < 0) throw Error("Card not in hand");
  if (jLegal(st, seat).some((x) => x.card === Number(card))) throw Error("This card has a legal move");
  h.splice(ix, 1);
  st.discard.push(Number(card));
  st.lastPlay = { n: (st.lastPlay?.n || 0) + 1, seat, type: "discard", play: { card: Number(card) } };
  jNext(st, seat, false);
  jRefresh(st);
}
__name(jDiscard, "jDiscard");
function jView(m, ps, session) {
  const raw = JSON.parse(m.state_json || "{}"), uid = session.authUid, seat = raw.players?.findIndex((x) => x.uid === uid) ?? -1, state2 = raw.players ? { round: raw.round, players: raw.players, boardSeats: raw.boardSeats, tokens: raw.tokens, hand: raw.hands?.[uid] || [], handCount: raw.handCount, deckCount: raw.deckCount, discardTop: raw.discardTop, turn: raw.turn, turnEndsAt: raw.turnEndsAt, winner: raw.winner, lastPlay: raw.lastPlay, layoutUnsupported: Boolean(raw.layoutUnsupported), legal: seat >= 0 && raw.turn === seat && raw.winner < 0 ? jLegal(raw, seat) : [] } : null;
  return { id: m.id, gameId: m.game_slug, phase: phase(m), players: playersView(ps), state: state2, version: Number(m.version), viewerUID: uid, viewerProfile: { userId: uid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, ownerUID: m.created_by_uid, mode: "standard" };
}
__name(jView, "jView");
function dViewResponse(m, ps, session) {
  const raw = JSON.parse(m.state_json || "{}"), uid = session.authUid, hand = raw.hands?.[uid] || [], legal2 = raw.turn === uid && !raw.roundFinished && !raw.finished ? dLegal(raw, uid) : [];
  return { id: m.id, gameId: m.game_slug, phase: phase(m), players: playersView(ps), state: { round: raw.round, target: 50, turn: raw.turn, viewer: uid, players: raw.players, totals: raw.totals, board: raw.board, anchor: 0, left: raw.board?.length ? raw.board[0].a : null, right: raw.board?.length ? raw.board.at(-1).b : null, hand, legal: legal2, stockCount: raw.stock?.length || 0, canDraw: raw.turn === uid && !raw.roundFinished && !raw.finished && !legal2.length && (raw.stock?.length || 0) > 0, canPass: raw.turn === uid && !raw.roundFinished && !raw.finished && !legal2.length && (raw.stock?.length || 0) === 0, canNext: Boolean(raw.roundFinished && !raw.finished), roundFinished: Boolean(raw.roundFinished), finished: Boolean(raw.finished), winners: raw.winners || [], reason: raw.reason || "", turnEndsAt: raw.turnEndsAt || null }, version: Number(m.version), viewerUID: uid, viewerProfile: { userId: uid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, ownerUID: m.created_by_uid, mode: "standard" };
}
__name(dViewResponse, "dViewResponse");
async function getMatch(db, id) {
  const m = await db.prepare("SELECT * FROM sharika_board_matches WHERE id=?").bind(id).first();
  if (!m) return null;
  const q = await db.prepare("SELECT auth_uid,seat,display_name FROM sharika_board_match_players WHERE match_id=? ORDER BY seat").bind(id).all();
  return { m, ps: q.results || [] };
}
__name(getMatch, "getMatch");
async function startGame(db, record, session, body) {
  const { m, ps } = record;
  if (m.created_by_uid !== session.authUid) return json2({ error: "host_only" }, 403);
  if (m.phase !== "lobby") return json2({ error: "match_not_in_lobby" }, 409);
  if (ps.length < 2) return json2({ error: "at_least_two_players_required" }, 409);
  if (Number(body.version) !== Number(m.version)) return json2({ error: "match_version_changed" }, 409);
  let state2, mode = m.mode;
  if (m.game_slug.startsWith("star-jackaroo-")) {
    state2 = jNew(ps);
    mode = "standard";
  } else if (m.game_slug.startsWith("star-domino-")) {
    state2 = dNewRound(ps, {}, 1);
    mode = "standard";
  } else {
    mode = String(body.options?.mode || m.mode);
    if (!["quick", "classic", "master"].includes(mode)) return json2({ error: "invalid_mode" }, 400);
    const boardSeats = ps.length === 2 ? [0, 2] : ps.length === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    state2 = { phase: "roll", mode, players: ps.map((p, i) => ({
      uid: p.auth_uid,
      name: p.display_name,
      color: boardSeats[i],
      boardSeat: boardSeats[i],
      tokens: mode === "master" ? [0, -1, -1, -1] : [-1, -1, -1, -1],
      captures: 0,
      moves: 0
    })), turn: 0, dice: null, sixes: 0, message: "", winner: null, turnEndsAt: Date.now() + 3e4 };
  }
  const next = { ...m, phase: "running", mode, state_json: JSON.stringify(state2), version: Number(m.version) + 1 };
  const res = await db.prepare("UPDATE sharika_board_matches SET phase='running',mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND phase='lobby' AND version=?").bind(mode, JSON.stringify(state2), m.id, m.version).run();
  if (Number(res.meta?.changes ?? res.changes ?? 0) !== 1) return json2({ error: "match_version_changed" }, 409);
  const updated = { ...next };
  return json2(m.game_slug.startsWith("star-jackaroo-") ? jView(updated, ps, session) : m.game_slug.startsWith("star-domino-") ? dViewResponse(updated, ps, session) : ludoView(updated, ps, session));
}
__name(startGame, "startGame");
async function commandGame(db, record, session, body) {
  const { m, ps } = record, cid = String(body.id || "");
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(cid)) return json2({ error: "invalid_command_id" }, 400);
  if (m.phase !== "running") return json2({ error: "match_not_running" }, 409);
  const raw = JSON.stringify(body), hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)).then((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""));
  const old = await db.prepare("SELECT request_hash,response_json FROM sharika_board_match_commands WHERE match_id=? AND auth_uid=? AND command_id=?").bind(m.id, session.authUid, cid).first();
  if (old) {
    if (old.request_hash !== hash) return json2({ error: "command_id_reused_with_different_payload" }, 409);
    return json2(JSON.parse(old.response_json));
  }
  if (Number(body.version) !== Number(m.version)) return json2({ error: "match_version_changed" }, 409);
  let st;
  try {
    st = JSON.parse(m.state_json);
  } catch {
    return json2({ error: "match_state_invalid" }, 503);
  }
  const type = String(body.type || ""), payload = body.payload || {};
  let resultPhase = "running";
  try {
    if (m.game_slug.startsWith("star-jackaroo-")) {
      const seat = st.players.findIndex((p) => p.uid === session.authUid);
      if (seat < 0 || st.turn !== seat) return json2({ error: "not_your_turn" }, 409);
      if (st.winner >= 0) return json2({ error: "game_finished" }, 409);
      if (type === "play") jApply(st, seat, payload);
      else if (type === "discard") jDiscard(st, seat, payload.card);
      else return json2({ error: "unknown_command" }, 400);
      resultPhase = st.winner >= 0 ? "finished" : "running";
    } else if (m.game_slug.startsWith("star-domino-")) {
      if (st.roundFinished && !st.finished && type === "next") {
        st = dNewRound(ps, st.totals || {}, Number(st.round) + 1);
      } else {
        if (st.finished || st.roundFinished) return json2({ error: "round_is_over" }, 409);
        if (st.turn !== session.authUid) return json2({ error: "not_your_turn" }, 409);
        if (type === "play") dPlay(st, session.authUid, String(payload.tile || ""), String(payload.side || ""));
        else if (type === "draw") {
          if (dLegal(st, session.authUid).length || !st.stock.length) throw Error("Cannot draw now");
          st.hands[session.authUid].push(st.stock.pop());
          st.lastAction = { type: "draw", by: session.authUid, count: 1 };
          st.turnEndsAt = Date.now() + 3e4;
          dRefresh(st);
        } else if (type === "pass") {
          if (dLegal(st, session.authUid).length || st.stock.length) throw Error("Cannot pass now");
          dPass(st, session.authUid);
        } else return json2({ error: "unknown_command" }, 400);
      }
      resultPhase = st.finished ? "finished" : "running";
    } else {
      const idx = st.players.findIndex((p) => p.uid === session.authUid);
      if (idx < 0) return json2({ error: "not_seated" }, 403);
      if (idx !== st.turn) return json2({ error: "not_your_turn" }, 409);
      if (type === "roll") {
        if (st.phase !== "roll") return json2({ error: "move_first" }, 409);
        const d = 1 + rand(6);
        st.dice = d;
        st.sixes = d === 6 ? st.sixes + 1 : 0;
        if (st.sixes >= 3) {
          st.dice = null;
          st.sixes = 0;
          st.message = "Three consecutive sixes; turn lost";
          st.turn = (st.turn + 1) % st.players.length;
        } else if (ludoLegal(st.players[idx], d, st.mode).length) {
          st.phase = "move";
          st.message = "";
        } else {
          st.dice = null;
          if (d !== 6) {
            st.turn = (st.turn + 1) % st.players.length;
            st.message = "No legal move; turn passed";
          } else st.message = "Bonus turn \u2014 roll again";
        }
        st.turnEndsAt = Date.now() + 3e4;
      } else if (type === "move") {
        if (st.phase !== "move" || !Number.isInteger(payload.token) || payload.token < 0 || payload.token > 3) throw Error("Invalid token");
        if (!ludoLegal(st.players[idx], Number(st.dice), st.mode).includes(payload.token)) throw Error("Illegal move");
        ludoMove(st, idx, payload.token);
        if (st.phase === "finished") resultPhase = "finished";
      } else return json2({ error: "unknown_command" }, 400);
    }
  } catch (error) {
    return json2({ error: error.message || "invalid_move" }, 422);
  }
  const version = Number(m.version) + 1, updated = { ...m, phase: resultPhase, state_json: JSON.stringify(st), version };
  const response = m.game_slug.startsWith("star-jackaroo-") ? jView(updated, ps, session) : m.game_slug.startsWith("star-domino-") ? dViewResponse(updated, ps, session) : ludoView(updated, ps, session);
  const writes = await db.batch([db.prepare("UPDATE sharika_board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(resultPhase, JSON.stringify(st), m.id, m.version), db.prepare("INSERT INTO sharika_board_match_commands(match_id,auth_uid,command_id,request_hash,response_json,resulting_version) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(m.id, session.authUid, cid, hash, JSON.stringify(response), version)]);
  const changes = Number(writes[0]?.meta?.changes ?? writes[0]?.changes ?? 0);
  if (changes !== 1) return json2({ error: "match_version_changed" }, 409);
  return json2(response);
}
__name(commandGame, "commandGame");
async function advanceExpiredTurn(db, record) {
  const { m } = record;
  if (m.phase !== "running") return record;
  let st;
  try {
    st = JSON.parse(m.state_json);
  } catch {
    return record;
  }
  if (st.turnEndsAt === void 0 || st.turnEndsAt === null || !Number.isFinite(Number(st.turnEndsAt)) || Date.now() < Number(st.turnEndsAt)) return record;
  let nextPhase = "running";
  try {
    if (m.game_slug.startsWith("star-jackaroo-")) {
      const seat = Number(st.turn), uid = st.players?.[seat]?.uid;
      if (!uid) return record;
      const legal2 = jLegal(st, seat), hand = st.hands[uid] || [];
      if (legal2.length) jApply(st, seat, legal2[0]);
      else if (hand.length) jDiscard(st, seat, hand[0]);
      else jNext(st, seat, false);
      if (st.winner >= 0) nextPhase = "finished";
    } else if (m.game_slug.startsWith("star-domino-")) {
      const uid = st.turn;
      if (!uid) return record;
      let legal2 = dLegal(st, uid);
      while (!legal2.length && st.stock.length) {
        st.hands[uid].push(st.stock.pop());
        st.lastAction = { type: "draw", by: uid, count: 1 };
        legal2 = dLegal(st, uid);
      }
      if (legal2.length) {
        const move = legal2[0];
        dPlay(st, uid, move.tile, move.right ? "right" : "left");
      } else dPass(st, uid);
      if (st.finished) nextPhase = "finished";
    } else {
      const idx = Number(st.turn);
      if (!st.players?.[idx]) return record;
      if (st.phase === "roll") {
        const d = 1 + rand(6);
        st.dice = d;
        st.sixes = d === 6 ? Number(st.sixes || 0) + 1 : 0;
        if (st.sixes >= 3) {
          st.dice = null;
          st.sixes = 0;
          st.message = "Three consecutive sixes; turn lost";
          st.turn = (idx + 1) % st.players.length;
          st.turnEndsAt = Date.now() + 3e4;
        } else {
          const opts = ludoLegal(st.players[idx], d, st.mode);
          if (opts.length) ludoMove(st, idx, opts[0]);
          else {
            st.dice = null;
            if (d !== 6) {
              st.turn = (idx + 1) % st.players.length;
              st.message = "No legal move; turn passed";
            } else st.message = "Bonus turn \u2014 roll again";
            st.turnEndsAt = Date.now() + 3e4;
          }
        }
      } else if (st.phase === "move") {
        const opts = ludoLegal(st.players[idx], Number(st.dice), st.mode);
        if (opts.length) ludoMove(st, idx, opts[0]);
        else {
          st.phase = "roll";
          st.dice = null;
          st.turn = (idx + 1) % st.players.length;
          st.message = "No legal move; turn passed";
          st.turnEndsAt = Date.now() + 3e4;
        }
      } else return record;
      if (st.phase === "finished") nextPhase = "finished";
    }
  } catch {
    return record;
  }
  const result2 = await db.prepare("UPDATE sharika_board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(nextPhase, JSON.stringify(st), m.id, m.version).run();
  if (Number(result2.meta?.changes ?? result2.changes ?? 0) !== 1) return await getMatch(db, m.id);
  return await getMatch(db, m.id);
}
__name(advanceExpiredTurn, "advanceExpiredTurn");
async function handleSharikaBoardMatchGameplay({ request, env, session }) {
  const url = new URL(request.url), parts = url.pathname.split("/").filter(Boolean), id = parts[2], action = parts[3] || "";
  if (!id) return json2({ error: "not_found" }, 404);
  let record;
  try {
    record = await getMatch(env.DB, id);
  } catch {
    return json2({ error: "board_match_store_unavailable" }, 503);
  }
  if (!record) return json2({ error: "match_not_found" }, 404);
  if (record.m.game_slug !== session.gameSlug || record.m.room_id !== session.roomId || record.m.table_id !== session.tableId) return json2({ error: "match_scope_mismatch" }, 403);
  record = await advanceExpiredTurn(env.DB, record);
  if (!record) return json2({ error: "match_not_found" }, 404);
  if (!record.ps.some((p) => p.auth_uid === session.authUid)) return json2({ error: "not_seated" }, 403);
  if (request.method === "GET" && !action) {
    return json2(record.m.game_slug.startsWith("star-jackaroo-") ? jView(record.m, record.ps, session) : record.m.game_slug.startsWith("star-domino-") ? dViewResponse(record.m, record.ps, session) : ludoView(record.m, record.ps, session));
  }
  if (request.method === "POST" && action === "start") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json2({ error: "invalid_json" }, 400);
    }
    return startGame(env.DB, record, session, body);
  }
  if (request.method === "POST" && action === "commands") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json2({ error: "invalid_json" }, 400);
    }
    return commandGame(env.DB, record, session, body);
  }
  return json2({ error: "not_found" }, 404);
}
__name(handleSharikaBoardMatchGameplay, "handleSharikaBoardMatchGameplay");

// sharika-room-round.mjs
var CONFIGS = Object.freeze({
  "star-77": { slots: 3, results: 3, mult: [2, 2, 8], kind: "super77", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 32e3, revealMs: 16e3, settleMs: 26e3 },
  "star-tp": { slots: 3, results: 3, mult: [3, 3, 3], kind: "teenpatti", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 2e4, settleMs: 26e3 },
  "star-tpjp": { slots: 3, results: 3, mult: [3, 3, 3], kind: "teenpatti", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 2e4, settleMs: 26e3 },
  lantern: { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45], kind: "lantern", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 18e3, settleMs: 26e3 },
  "star-food": { slots: 8, results: 8, mult: [10, 15, 25, 45, 5, 5, 5, 5], kind: "food", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 33e3, revealMs: 21e3, settleMs: 27e3 },
  "star-fruit": { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 10, 20, 40], kind: "fruit", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 44e3, revealMs: 21e3, settleMs: 38e3 },
  "star-lion": { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45], kind: "lion", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 39e3, revealMs: 21e3, settleMs: 33e3 },
  "star-monkey-1": { slots: 10, results: 8, mult: [50, 24, 14, 10, 9, 7, 5, 3, 4.3, 1.27], kind: "monkey", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-monkey-2": { slots: 10, results: 8, mult: [50, 24, 14, 10, 9, 7, 5, 3, 4.3, 1.27], kind: "monkey", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-monkey-3": { slots: 10, results: 8, mult: [50, 24, 14, 10, 9, 7, 5, 3, 4.3, 1.27], kind: "monkey", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-football-1": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "football", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-football-2": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "football", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-football-3": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "football", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-racing-1": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "racing", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-racing-2": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "racing", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-racing-3": { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "racing", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-forest-1": { slots: 10, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45, 9.7, 9.7], kind: "forest", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-forest-2": { slots: 10, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45, 9.7, 9.7], kind: "forest", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-forest-3": { slots: 10, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45, 9.7, 9.7], kind: "forest", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-royal-1": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-royal-2": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-royal-3": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-orbit-1": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-orbit-2": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] },
  "star-orbit-3": { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] }
});
var REDS = /* @__PURE__ */ new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
var assertInt = /* @__PURE__ */ __name((v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max, "assertInt");
function roomRoundConfig(gameSlug) {
  const c = CONFIGS[gameSlug];
  if (!c) throw new Error("unsupported_room_round_game");
  return c;
}
__name(roomRoundConfig, "roomRoundConfig");
function roomRoundPhase(gameSlug, now = Date.now()) {
  const c = roomRoundConfig(gameSlug), duration = c.roundMs || 3e4, n = Math.floor(now / duration), elapsed = now - n * duration;
  const betEnd = c.revealMs || 2e4, revealEnd = c.settleMs || 26e3;
  const phase2 = elapsed < betEnd ? "bet" : elapsed < revealEnd ? "reveal" : "settle";
  const end = phase2 === "bet" ? betEnd : phase2 === "reveal" ? revealEnd : duration;
  return { roundNo: n, roundId: String(n), phase: phase2, msLeft: Math.max(0, end - elapsed), endsAt: n * duration + end, revealAt: n * duration + betEnd, settleAt: n * duration + revealEnd };
}
__name(roomRoundPhase, "roomRoundPhase");
function evaluateTeenPattiHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 3 || !cards.every((c) => Number.isInteger(c?.rank) && c.rank >= 0 && c.rank <= 12 && Number.isInteger(c?.suit) && c.suit >= 0 && c.suit <= 3)) {
    throw new Error("invalid_teen_patti_hand");
  }
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  const flush = cards.every((c) => c.suit === cards[0].suit), trio = ranks[0] === ranks[2];
  const aceLow = ranks[0] === 0 && ranks[1] === 1 && ranks[2] === 12;
  const straight = aceLow || ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1;
  const category = trio ? 6 : straight && flush ? 5 : flush ? 4 : straight ? 3 : ranks[0] === ranks[1] || ranks[1] === ranks[2] ? 2 : 1;
  const pairRank = ranks[0] === ranks[1] ? ranks[0] : ranks[2];
  const kicker = ranks[0] === ranks[1] ? ranks[2] : ranks[0];
  const tie = trio ? [ranks[0]] : category === 5 || category === 3 ? [aceLow ? 13 : ranks[2]] : category === 2 ? [pairRank, kicker] : ranks.slice().reverse();
  return { category, tie };
}
__name(evaluateTeenPattiHand, "evaluateTeenPattiHand");
var tpHand = evaluateTeenPattiHand;
function tpDeal(seed) {
  let x = seed >>> 0 || 1;
  const rnd = /* @__PURE__ */ __name(() => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  }, "rnd");
  const deck = Array.from({ length: 52 }, (_, i) => ({ rank: i % 13, suit: Math.floor(i / 13) }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rnd() % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const pokers = [0, 1, 2].map((i) => deck.slice(i * 3, i * 3 + 3)), hands = pokers.map(tpHand);
  let best = 0;
  for (let i = 1; i < 3; i++) {
    let cmp = hands[i].category - hands[best].category;
    if (!cmp) {
      for (let j = 0; j < Math.max(hands[i].tie.length, hands[best].tie.length); j++) {
        cmp = (hands[i].tie[j] || 0) - (hands[best].tie[j] || 0);
        if (cmp) break;
      }
    }
    if (cmp > 0) best = i;
  }
  const lit = hands.map((h, i) => ({ h, i })).filter((x2) => x2.h.category === hands[best].category && x2.h.tie.join(",") === hands[best].tie.join(",")).map((x2) => x2.i);
  return { main: best, lit, pokers, hand: hands[best].category };
}
__name(tpDeal, "tpDeal");
function pick(c, seed) {
  if (c.kind === "roulette") return seed % c.results;
  const weights = c.mult.slice(0, c.results).map((x) => 1 / Number(x)), sum = weights.reduce((a, x) => a + x, 0);
  let target = seed / 4294967296 * sum;
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i];
    if (target < 0) return i;
  }
  return weights.length - 1;
}
__name(pick, "pick");
function roomRoundWinningSlots(gameSlug, resultIndex, extra = null) {
  const c = roomRoundConfig(gameSlug), n = resultIndex;
  if (c.kind === "super77" || c.kind === "teenpatti") return extra?.lit || [n];
  if (c.kind === "food" || c.kind === "fruit" || c.kind === "lion" || c.kind === "lantern" || c.kind === "forest") return extra?.lit || [n];
  if (c.kind === "monkey") return n < 4 ? [n, 8] : [n, 9];
  if (c.kind === "football" || c.kind === "racing") return [n];
  if (n === 0) return [0];
  return [Math.floor((n - 1) / 12) + 1, REDS.has(n) ? 4 : 5, n % 2 === 0 ? 6 : 7];
}
__name(roomRoundWinningSlots, "roomRoundWinningSlots");
function createRoomRoundResult(gameSlug, seedA, seedB = seedA) {
  const c = roomRoundConfig(gameSlug);
  const deal = c.kind === "teenpatti" ? tpDeal((seedA ^ seedB) >>> 0) : null;
  const main = deal ? deal.main : pick(c, seedA >>> 0);
  let extra = deal ? { lit: deal.lit, pokers: deal.pokers, hand: deal.hand } : null;
  if (c.kind === "forest" && seedB % 10 === 0) extra = { lit: [main, 8 + seedB % 2] };
  if (c.kind === "lion") extra = { slot: -1 };
  return { main, extra, lit: roomRoundWinningSlots(gameSlug, main, extra) };
}
__name(createRoomRoundResult, "createRoomRoundResult");
function validateRoomRoundBets(gameSlug, bets) {
  const MAX_ROOM_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / 45);
  const c = roomRoundConfig(gameSlug);
  if (!Array.isArray(bets) || bets.length < 1 || bets.length > 24) throw new Error("invalid_bet_list");
  const normalized = bets.map((x) => ({ slot: Number(x?.slot), amount: Number(x?.amount) }));
  if (!normalized.every((x) => assertInt(x.slot, 0, c.slots - 1) && assertInt(x.amount, 1, MAX_ROOM_STAKE))) throw new Error("invalid_bet_slot_or_amount");
  const total = normalized.reduce((sum, x) => sum + x.amount, 0);
  if (!assertInt(total, 1, MAX_ROOM_STAKE)) throw new Error("round_bet_limit_exceeded");
  return { bets: normalized, total };
}
__name(validateRoomRoundBets, "validateRoomRoundBets");
function calculateRoomRoundPayout(gameSlug, bets, result2) {
  const c = roomRoundConfig(gameSlug), winning = new Set(roomRoundWinningSlots(gameSlug, result2.main, result2.extra));
  let stake = 0, payout = 0;
  for (const b of bets) {
    const amount = Number(b.amount), slot = Number(b.slot);
    if (!assertInt(slot, 0, c.slots - 1) || !assertInt(amount, 1, Math.floor(Number.MAX_SAFE_INTEGER / 45))) throw new Error("invalid_persisted_bet");
    stake += amount;
    if (winning.has(slot)) payout += Math.floor(amount * c.mult[slot]);
  }
  if (!Number.isSafeInteger(stake) || !Number.isSafeInteger(payout)) throw new Error("room_round_amount_overflow");
  return { stake, payout, net: payout - stake, winningSlots: [...winning] };
}
__name(calculateRoomRoundPayout, "calculateRoomRoundPayout");
var ROOM_ROUND_GAME_SLUGS = Object.freeze(Object.keys(CONFIGS));

// sharika-session-client.mjs
var SECRET_RE = /^[\x21-\x7E]{32,256}$/;
function apiBase(env) {
  const raw = env?.SHARIKA_API_ORIGIN;
  if (typeof raw !== "string" || raw.length > 300) throw new Error("sharika_api_not_configured");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("sharika_api_not_configured");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("sharika_api_origin_invalid");
  }
  return url.origin;
}
__name(apiBase, "apiBase");
function serviceSecret(env) {
  const value = env?.HOSTED_GAME_REDEEM_SECRET;
  if (typeof value !== "string" || !SECRET_RE.test(value)) {
    throw new Error("hosted_game_service_auth_not_configured");
  }
  return value;
}
__name(serviceSecret, "serviceSecret");
async function postPrivate(env, path, payload) {
  const origin = apiBase(env);
  const secret = serviceSecret(env);
  let response;
  const init = {
    method: "POST",
    headers: {
      "authorization": "Bearer " + secret,
      "content-type": "application/json",
      "cache-control": "no-store"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5e3)
  };
  try {
    if (env?.SHARIKA_API && typeof env.SHARIKA_API.fetch === "function")
      response = await env.SHARIKA_API.fetch(new Request(origin + path, init));
    else
      response = await fetch(origin + path, init);
  } catch {
    throw new Error("sharika_session_service_unavailable");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("sharika_session_bad_response");
  }
  if (!response.ok) {
    const code = typeof data?.error === "string" ? data.error : "sharika_session_rejected";
    throw new Error(code);
  }
  return data;
}
__name(postPrivate, "postPrivate");
async function transactSharikaGameCoins(env, gameSession, action, amount, requestId4, roundId) {
  if (typeof gameSession !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(gameSession) || !["debit", "credit"].includes(action) || !Number.isSafeInteger(amount) || amount < 1 || amount > 25e13 || typeof requestId4 !== "string" || !/^[A-Za-z0-9:_-]{12,80}$/.test(requestId4) || typeof roundId !== "string" || !/^[A-Za-z0-9:_-]{1,100}$/.test(roundId)) {
    throw new Error("invalid_hosted_game_wallet_transaction");
  }
  const result2 = await postPrivate(env, "/internal/v1/hosted-games/wallet/transaction", {
    game_session: gameSession,
    action,
    amount,
    request_id: requestId4,
    round_id: roundId
  });
  if (result2?.ok !== true || result2.action !== action || result2.amount !== amount || typeof result2.coins !== "number" || !Number.isSafeInteger(result2.coins) || result2.coins < 0 || typeof result2.game_slug !== "string" || result2.round_id !== roundId || typeof result2.duplicate !== "boolean") {
    throw new Error("sharika_wallet_transaction_response_invalid");
  }
  return Object.freeze({
    action,
    amount,
    coins: result2.coins,
    gameSlug: result2.game_slug,
    roundId,
    duplicate: result2.duplicate
  });
}
__name(transactSharikaGameCoins, "transactSharikaGameCoins");
async function refundSharikaGameCoins(env, gameSession, amount, requestId4, roundId, originalDebitRequestId) {
  if (typeof gameSession !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(gameSession) || !Number.isSafeInteger(amount) || amount < 1 || amount > 25e13 || typeof requestId4 !== "string" || !/^[A-Za-z0-9:_-]{12,80}$/.test(requestId4) || typeof roundId !== "string" || !/^[A-Za-z0-9:_-]{1,100}$/.test(roundId) || typeof originalDebitRequestId !== "string" || !/^[A-Za-z0-9:_-]{12,80}$/.test(originalDebitRequestId))
    throw new Error("invalid_hosted_game_refund");
  const result2 = await postPrivate(env, "/internal/v1/hosted-games/wallet/refund", {
    game_session: gameSession,
    amount,
    request_id: requestId4,
    round_id: roundId,
    original_debit_request_id: originalDebitRequestId
  });
  if (result2?.ok !== true || result2.action !== "refund" || result2.amount !== amount || typeof result2.coins !== "number" || !Number.isSafeInteger(result2.coins) || result2.coins < 0 || typeof result2.game_slug !== "string" || result2.round_id !== roundId || result2.original_debit_request_id !== originalDebitRequestId || typeof result2.duplicate !== "boolean")
    throw new Error("sharika_wallet_refund_response_invalid");
  return Object.freeze({
    action: "refund",
    amount,
    coins: result2.coins,
    gameSlug: result2.game_slug,
    roundId,
    originalDebitRequestId,
    duplicate: result2.duplicate
  });
}
__name(refundSharikaGameCoins, "refundSharikaGameCoins");

// sharika-wallet-saga.mjs
var SLUG3 = /^[a-z0-9][a-z0-9-]{1,63}$/;
var UID = /^[A-Za-z0-9:_-]{1,128}$/;
var KEY = /^[A-Za-z0-9:_-]{12,80}$/;
var ROUND = /^[A-Za-z0-9:_-]{1,100}$/;
var sha2 = /* @__PURE__ */ __name(async (value) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "sha");
var result = /* @__PURE__ */ __name((intent, replayed = false) => Object.freeze({
  id: intent.id,
  status: intent.status,
  action: (() => {
    try {
      return JSON.parse(intent.payload_json || "{}").kind === "game-refund" ? "refund" : intent.action;
    } catch {
      return intent.action;
    }
  })(),
  amount: Number(intent.amount),
  requestId: intent.request_id,
  roundId: intent.round_id,
  coins: intent.receipt_coins === null ? null : Number(intent.receipt_coins),
  replayed
}), "result");
async function createHostedGameWalletIntent({ db, session, action, amount, requestId: requestId4, roundId, payload }) {
  if (!db || !session || !SLUG3.test(session.gameSlug || "") || !UID.test(session.authUid || "") || !["debit", "credit"].includes(action) || !Number.isSafeInteger(amount) || amount < 1 || amount > 25e13 || !KEY.test(requestId4 || "") || !ROUND.test(roundId || "") || payload === void 0) throw new Error("invalid_hosted_game_wallet_intent");
  const canonical = JSON.stringify(payload);
  if (canonical.length > 16e3) throw new Error("hosted_game_intent_payload_too_large");
  const payloadHash = await sha2(canonical);
  const id = await sha2([session.gameSlug, session.authUid, requestId4].join(":"));
  await db.prepare(`INSERT OR IGNORE INTO hosted_game_wallet_intents
    (id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,payload_hash,payload_json,status)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending')`).bind(id, session.gameSlug, session.authUid, session.roomId, session.tableId, action, amount, requestId4, roundId, payloadHash, canonical).run();
  const intent = await db.prepare("SELECT * FROM hosted_game_wallet_intents WHERE game_slug=? AND auth_uid=? AND request_id=?").bind(session.gameSlug, session.authUid, requestId4).first();
  if (!intent || intent.id !== id || intent.action !== action || Number(intent.amount) !== amount || intent.round_id !== roundId || intent.payload_hash !== payloadHash || intent.room_id !== session.roomId || intent.table_id !== session.tableId)
    throw new Error("hosted_game_wallet_intent_conflict");
  return result(intent, intent.status === "complete");
}
__name(createHostedGameWalletIntent, "createHostedGameWalletIntent");
async function executeHostedGameWalletIntent({ db, env, session, intentId: intentId2 }) {
  if (!db || !session || typeof intentId2 !== "string" || !/^[a-f0-9]{64}$/.test(intentId2))
    throw new Error("invalid_hosted_game_wallet_execution");
  const intent = await db.prepare("SELECT * FROM hosted_game_wallet_intents WHERE id=?").bind(intentId2).first();
  if (!intent || intent.game_slug !== session.gameSlug || intent.auth_uid !== session.authUid || intent.room_id !== session.roomId || intent.table_id !== session.tableId)
    throw new Error("hosted_game_wallet_intent_not_found");
  if (intent.status === "complete") return result(intent, true);
  if (intent.status !== "pending") throw new Error("hosted_game_wallet_intent_not_pending");
  let receipt;
  let payload;
  try {
    payload = JSON.parse(intent.payload_json || "{}");
  } catch {
    throw new Error("hosted_game_intent_payload_invalid");
  }
  if (payload.kind === "game-refund") {
    receipt = await refundSharikaGameCoins(
      env,
      session.gameSessionToken,
      Number(intent.amount),
      intent.request_id,
      intent.round_id,
      payload.original_debit_request_id
    );
  } else {
    receipt = await transactSharikaGameCoins(
      env,
      session.gameSessionToken,
      intent.action,
      Number(intent.amount),
      intent.request_id,
      intent.round_id
    );
  }
  const update = await db.prepare(`UPDATE hosted_game_wallet_intents
    SET status='complete',receipt_coins=?,receipt_duplicate=?,completed_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='pending'`).bind(receipt.coins, receipt.duplicate ? 1 : 0, intent.id).run();
  const saved = await db.prepare("SELECT * FROM hosted_game_wallet_intents WHERE id=?").bind(intent.id).first();
  if (!saved || saved.status !== "complete" || Number(saved.receipt_coins) !== receipt.coins)
    throw new Error("hosted_game_wallet_receipt_persist_failed");
  return result(saved, Number(update.meta?.changes ?? update.changes ?? 0) === 0 || receipt.duplicate);
}
__name(executeHostedGameWalletIntent, "executeHostedGameWalletIntent");

// sharika-tpjp-jackpot.mjs
var DEFAULT_GRADES = Object.freeze([10001, 1e5, 1e6]);
var DEFAULT_PCTS = Object.freeze([0.1, 0.3, 0.5]);
var integer = /* @__PURE__ */ __name((v) => Number.isSafeInteger(v) && v >= 0, "integer");
function tpjpContribution(stake) {
  if (!Number.isSafeInteger(stake) || stake < 1 || stake > Math.floor(Number.MAX_SAFE_INTEGER / 45)) throw new Error("invalid_tpjp_stake");
  return Math.floor(stake * 0.01);
}
__name(tpjpContribution, "tpjpContribution");
function calculateTpjpJackpot({ poolBefore, hand, mainSlot, bets, grades = DEFAULT_GRADES, pcts = DEFAULT_PCTS }) {
  if (!integer(poolBefore)) throw new Error("invalid_tpjp_pool");
  if (!Number.isInteger(hand) || hand < 0 || hand > 6) throw new Error("invalid_tpjp_hand");
  if (!Number.isInteger(mainSlot) || mainSlot < 0 || mainSlot > 2) throw new Error("invalid_tpjp_main_slot");
  if (!Array.isArray(bets)) throw new Error("invalid_tpjp_bets");
  if (!Array.isArray(grades) || !Array.isArray(pcts) || grades.length !== 3 || pcts.length !== 3) throw new Error("invalid_tpjp_grade_config");
  if (!grades.every((x, i) => Number.isSafeInteger(x) && x > 0 && (i === 0 || x > grades[i - 1])) || !pcts.every((x, i) => typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 1 && (i === 0 || x >= pcts[i - 1])))
    throw new Error("invalid_tpjp_grade_config");
  const byPlayer = /* @__PURE__ */ new Map();
  for (const bet2 of bets) {
    if (!bet2 || typeof bet2.authUid !== "string" || !bet2.authUid || !Number.isInteger(bet2.slot) || bet2.slot < 0 || bet2.slot > 2 || !Number.isSafeInteger(bet2.amount) || bet2.amount < 1 || bet2.amount > Math.floor(Number.MAX_SAFE_INTEGER / 45)) throw new Error("invalid_tpjp_bet");
    if (bet2.slot === mainSlot) byPlayer.set(bet2.authUid, (byPlayer.get(bet2.authUid) || 0) + bet2.amount);
  }
  let mainTotal = 0;
  for (const amount of byPlayer.values()) {
    if (!Number.isSafeInteger(amount)) throw new Error("tpjp_total_overflow");
    mainTotal += amount;
  }
  if (!Number.isSafeInteger(mainTotal)) throw new Error("tpjp_total_overflow");
  let grade = 0, pct = 0;
  if (hand === 6) {
    for (let i = 0; i < grades.length; i++) if (mainTotal >= grades[i]) {
      grade = grades[i];
      pct = pcts[i];
    }
  }
  const event = grade > 0 && mainTotal > 0;
  const distributable = event ? Math.floor(poolBefore * pct) : 0;
  const shares = event ? [...byPlayer.entries()].map(([authUid, mainStake]) => ({
    authUid,
    mainStake,
    share: Number(BigInt(distributable) * BigInt(mainStake) / BigInt(mainTotal))
  })).filter((x) => x.share > 0) : [];
  const paid = shares.reduce((sum, x) => sum + x.share, 0);
  if (!Number.isSafeInteger(paid) || paid > distributable || paid > poolBefore) throw new Error("tpjp_pool_overdraw");
  return {
    event,
    grade,
    pct,
    hand,
    mainSlot,
    mainTotal,
    poolBefore,
    distributable,
    paid,
    poolAfter: poolBefore - paid,
    winners: shares.length,
    shares
  };
}
__name(calculateTpjpJackpot, "calculateTpjpJackpot");

// sharika-room-round-api.mjs
var JSON_HEADERS3 = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var json3 = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS3 }), "json");
var sha3 = /* @__PURE__ */ __name(async (value) => {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "sha");
var parseExtra = /* @__PURE__ */ __name((value) => {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}, "parseExtra");
var commandPattern = /^[A-Za-z0-9:_-]{8,80}$/;
var validSession2 = /* @__PURE__ */ __name((s) => s && ROOM_ROUND_GAME_SLUGS.includes(s.gameSlug) && ["room", "center"].includes(s.gameMode) && typeof s.authUid === "string" && typeof s.roomId === "string" && s.roomId.length > 0 && typeof s.tableId === "string" && typeof s.gameSessionToken === "string", "validSession");
async function ensureRoundRecord(db, slug, roundNo) {
  let row = await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?").bind(slug, roundNo).first();
  if (!row) {
    const seeds = crypto.getRandomValues(new Uint32Array(2));
    const result2 = createRoomRoundResult(slug, seeds[0], seeds[1]);
    const extra2 = result2.extra ? JSON.stringify(result2.extra) : null;
    const resultHash = await sha3(JSON.stringify({ slug, roundNo, result: result2 }));
    await db.prepare("INSERT OR IGNORE INTO hosted_game_rounds(game_slug,round_no,result_index,result_extra_json,result_hash) VALUES(?,?,?,?,?)").bind(slug, roundNo, result2.main, extra2, resultHash).run();
    row = await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?").bind(slug, roundNo).first();
  }
  if (!row || !Number.isSafeInteger(Number(row.result_index)) || typeof row.result_hash !== "string")
    throw new Error("room_round_result_unavailable");
  const main = Number(row.result_index), extra = parseExtra(row.result_extra_json);
  return { roundNo, main, extra, lit: roomRoundWinningSlots(slug, main, extra), resultHash: row.result_hash };
}
__name(ensureRoundRecord, "ensureRoundRecord");
async function ensureRound(db, slug, now) {
  const phase2 = roomRoundPhase(slug, now), record = await ensureRoundRecord(db, slug, phase2.roundNo);
  return { ...phase2, ...record };
}
__name(ensureRound, "ensureRound");
var roundIdOf = /* @__PURE__ */ __name((r) => String(r.roundNo), "roundIdOf");
var betPayload = /* @__PURE__ */ __name((roundId, bets) => ({ round_id: roundId, bets }), "betPayload");
var requestId = /* @__PURE__ */ __name(async (prefix, value) => prefix + ":" + await sha3(value), "requestId");
function roomRoundCurrentBalance(session, settlement, freshWalletBalance = null) {
  if (Number.isSafeInteger(freshWalletBalance) && freshWalletBalance >= 0) return freshWalletBalance;
  return settlement?._freshReceipt === true && Number.isSafeInteger(Number(settlement.receipt_coins)) ? Number(settlement.receipt_coins) : Number(session?.coins || 0);
}
__name(roomRoundCurrentBalance, "roomRoundCurrentBalance");
function roomRoundJackpotAmount(claim) {
  return claim?.status === "paid" && Number.isSafeInteger(Number(claim.share)) && Number(claim.share) > 0 ? Number(claim.share) : 0;
}
__name(roomRoundJackpotAmount, "roomRoundJackpotAmount");
async function postTpjpContribution(db, session, command) {
  if (session.gameSlug !== "star-tpjp") return null;
  const stake = Number(command.stake), contribution = tpjpContribution(stake);
  const id = await sha3(["tpjp-contribution", session.authUid, command.id].join(":"));
  const ledgerId = contribution > 0 ? await sha3(["tpjp-pool-contribution", command.id].join(":")) : null;
  const request = "tpjp:contrib:" + await sha3([session.authUid, command.id].join(":"));
  await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_contributions
    (id,game_slug,auth_uid,room_id,table_id,round_no,command_id,stake,contribution,bets_json,payload_hash,status)
    VALUES(?,'star-tpjp',?,?,?,?,?,?,?,?,?,'pending')`).bind(
    id,
    session.authUid,
    session.roomId,
    session.tableId,
    Number(command.round_no),
    command.command_id,
    stake,
    contribution,
    command.bets_json,
    command.payload_hash
  ).run();
  const saved = await db.prepare("SELECT * FROM hosted_game_tpjp_contributions WHERE game_slug='star-tpjp' AND auth_uid=? AND command_id=?").bind(session.authUid, command.command_id).first();
  if (!saved || saved.id !== id || Number(saved.stake) !== stake || Number(saved.contribution) !== contribution || saved.payload_hash !== command.payload_hash) throw new Error("tpjp_contribution_conflict");
  if (contribution > 0) {
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
      (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
      VALUES(?,'star-tpjp',?,'contribution',?,?,?)`).bind(ledgerId, Number(command.round_no), contribution, request, id).run();
    const ledger = await db.prepare("SELECT id,amount,reference_id FROM hosted_game_tpjp_pool_ledger WHERE request_id=?").bind(request).first();
    if (!ledger || ledger.id !== ledgerId || Number(ledger.amount) !== contribution || ledger.reference_id !== id)
      throw new Error("tpjp_contribution_ledger_conflict");
  }
  await db.prepare("UPDATE hosted_game_tpjp_contributions SET ledger_id=?,status='posted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending','posted')").bind(ledgerId, id).run();
  const posted = await db.prepare("SELECT status,ledger_id FROM hosted_game_tpjp_contributions WHERE id=?").bind(id).first();
  if (!posted || posted.status !== "posted" || posted.ledger_id !== (ledgerId || null)) throw new Error("tpjp_contribution_post_failed");
  return { stake, contribution };
}
__name(postTpjpContribution, "postTpjpContribution");
async function completePendingDebit({ db, env, session, command }) {
  let intent = null;
  if (["debit_pending", "debited", "settlement_pending", "settled"].includes(command.status)) {
    intent = await executeHostedGameWalletIntent({ db, env, session, intentId: command.debit_intent_id });
    if (intent.status !== "complete") throw new Error("room_round_debit_not_complete");
    if (command.status === "debit_pending") {
      await db.prepare("UPDATE hosted_game_round_commands SET status='debited',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('debit_pending','debited')").bind(command.id).run();
    }
  }
  await postTpjpContribution(db, session, command);
  return intent;
}
__name(completePendingDebit, "completePendingDebit");
async function settlePlayerRound({ db, env, session, round }) {
  let saved = await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND round_no=?").bind(session.gameSlug, session.authUid, round.roundNo).first();
  if (saved?.status === "settled") return saved;
  if (!saved) {
    const rows = await db.prepare("SELECT id,bets_json,status FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no=? AND status IN ('debited','settlement_pending','settled') ORDER BY created_at ASC").bind(session.gameSlug, session.authUid, session.roomId, session.tableId, round.roundNo).all();
    if (!rows.results?.length) return null;
    const allBets = [];
    for (const row of rows.results) {
      let bets;
      try {
        bets = JSON.parse(row.bets_json);
      } catch {
        throw new Error("room_round_persisted_bets_invalid");
      }
      allBets.push(...bets);
    }
    const payout = calculateRoomRoundPayout(session.gameSlug, allBets, { main: round.main, extra: round.extra });
    const settlementId = await sha3([session.gameSlug, session.authUid, String(round.roundNo)].join(":"));
    const creditRequest = payout.payout > 0 ? await requestId("win", settlementId) : null;
    let creditIntent = null;
    if (payout.payout > 0) {
      creditIntent = await createHostedGameWalletIntent({
        db,
        session,
        action: "credit",
        amount: payout.payout,
        requestId: creditRequest,
        roundId: String(round.roundNo),
        payload: { kind: "room-round-payout", round_no: round.roundNo, result_hash: round.resultHash, bets: allBets, payout: payout.payout }
      });
    }
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_round_settlements
      (id,game_slug,auth_uid,room_id,table_id,round_no,stake,payout,net,result_hash,credit_intent_id,status)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      settlementId,
      session.gameSlug,
      session.authUid,
      session.roomId,
      session.tableId,
      round.roundNo,
      payout.stake,
      payout.payout,
      payout.net,
      round.resultHash,
      creditIntent?.id || null,
      payout.payout > 0 ? "credit_pending" : "settled"
    ).run();
    saved = await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND round_no=?").bind(session.gameSlug, session.authUid, round.roundNo).first();
    if (!saved || Number(saved.stake) !== payout.stake || Number(saved.payout) !== payout.payout || saved.result_hash !== round.resultHash || saved.credit_intent_id !== (creditIntent?.id || null))
      throw new Error("room_round_settlement_conflict");
    await db.prepare("UPDATE hosted_game_round_commands SET status='settlement_pending',updated_at=CURRENT_TIMESTAMP WHERE game_slug=? AND auth_uid=? AND round_no=? AND status='debited'").bind(session.gameSlug, session.authUid, round.roundNo).run();
  }
  if (saved.status === "credit_pending") {
    const receipt = await executeHostedGameWalletIntent({ db, env, session, intentId: saved.credit_intent_id });
    if (receipt.status !== "complete") throw new Error("room_round_credit_not_complete");
    await db.prepare("UPDATE hosted_game_round_settlements SET status='settled',receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='credit_pending'").bind(receipt.coins, saved.id).run();
    saved = await db.prepare("SELECT * FROM hosted_game_round_settlements WHERE id=?").bind(saved.id).first();
    if (saved) saved = { ...saved, _freshReceipt: receipt.replayed !== true };
  }
  await db.prepare("UPDATE hosted_game_round_commands SET status='settled',updated_at=CURRENT_TIMESTAMP WHERE game_slug=? AND auth_uid=? AND round_no=? AND status IN ('debited','settlement_pending')").bind(session.gameSlug, session.authUid, round.roundNo).run();
  return saved;
}
__name(settlePlayerRound, "settlePlayerRound");
async function ensureTpjpRunArtifacts({ db, run }) {
  if (Number(run.paid) > 0) {
    const existingLedger = await db.prepare("SELECT amount,reference_id FROM hosted_game_tpjp_pool_ledger WHERE entry_type='jackpot_reserve' AND reference_id=?").bind(run.id).first();
    if (!existingLedger || Number(existingLedger.amount) !== Number(run.paid) || existingLedger.reference_id !== run.id)
      throw new Error("tpjp_pool_reserve_conflict");
  }
  let shares;
  try {
    shares = JSON.parse(run.shares_json);
  } catch {
    throw new Error("tpjp_saved_shares_invalid");
  }
  if (!Array.isArray(shares) || shares.length !== Number(run.winners)) throw new Error("tpjp_saved_shares_invalid");
  for (const share of shares) {
    if (!share || typeof share.authUid !== "string" || !share.authUid || !Number.isSafeInteger(share.mainStake) || share.mainStake < 1 || !Number.isSafeInteger(share.share) || share.share < 1) throw new Error("tpjp_saved_share_invalid");
    const claimId = await sha3(["tpjp-claim", run.id, share.authUid].join(":"));
    await db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_claims
      (id,run_id,game_slug,round_no,auth_uid,main_stake,share,status)
      VALUES(?,?,'star-tpjp',?,?,?,?,'pending')`).bind(claimId, run.id, Number(run.round_no), share.authUid, share.mainStake, share.share).run();
    const claim = await db.prepare("SELECT id,main_stake,share FROM hosted_game_tpjp_claims WHERE run_id=? AND auth_uid=?").bind(run.id, share.authUid).first();
    if (!claim || claim.id !== claimId || Number(claim.main_stake) !== share.mainStake || Number(claim.share) !== share.share)
      throw new Error("tpjp_claim_conflict");
  }
  const count = await db.prepare("SELECT COUNT(*) AS n FROM hosted_game_tpjp_claims WHERE run_id=?").bind(run.id).first();
  if (Number(count?.n || 0) !== shares.length) throw new Error("tpjp_claim_count_conflict");
  return run;
}
__name(ensureTpjpRunArtifacts, "ensureTpjpRunArtifacts");
async function finalizeTpjpRound({ db, round }) {
  const existing = await db.prepare("SELECT * FROM hosted_game_tpjp_runs WHERE game_slug='star-tpjp' AND round_no=?").bind(round.roundNo).first();
  if (existing) {
    if (existing.result_hash !== round.resultHash) throw new Error("tpjp_run_conflict");
    return ensureTpjpRunArtifacts({ db, run: existing });
  }
  const pending = await db.prepare(`SELECT COUNT(*) AS n
    FROM hosted_game_round_commands c
    LEFT JOIN hosted_game_tpjp_contributions t
      ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
    WHERE c.game_slug='star-tpjp' AND c.round_no=?
      AND c.status IN ('debit_pending','debited','settlement_pending','settled')
      AND (t.id IS NULL OR t.status<>'posted')`).bind(round.roundNo).first();
  if (Number(pending?.n || 0) > 0) throw new Error("tpjp_contributions_pending");
  const pool = await db.prepare("SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp'").first();
  if (!pool) throw new Error("tpjp_pool_state_missing");
  const rows = await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug='star-tpjp' AND round_no=? AND status IN ('debited','settlement_pending','settled')").bind(round.roundNo).all();
  const bets = [];
  for (const row of rows.results || []) {
    let list;
    try {
      list = JSON.parse(row.bets_json);
    } catch {
      throw new Error("tpjp_persisted_bets_invalid");
    }
    for (const bet2 of list) bets.push({ authUid: row.auth_uid, slot: Number(bet2.slot), amount: Number(bet2.amount) });
  }
  const result2 = calculateTpjpJackpot({
    poolBefore: Number(pool.pool_balance),
    hand: Number(round.extra?.hand || 0),
    mainSlot: Number(round.main),
    bets
  });
  const runId = await sha3(["tpjp-run", String(round.roundNo), round.resultHash].join(":"));
  const sharesJson = JSON.stringify(result2.shares);
  const statements = [db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_runs
    (id,game_slug,round_no,result_hash,hand,main_slot,main_total,grade,pct,pool_before,distributable,paid,pool_after,winners,shares_json,status)
    SELECT ?,'star-tpjp',?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved'
    WHERE (SELECT pool_balance FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp')=?
      AND NOT EXISTS(
        SELECT 1 FROM hosted_game_round_commands c
        LEFT JOIN hosted_game_tpjp_contributions t
          ON t.game_slug=c.game_slug AND t.auth_uid=c.auth_uid AND t.command_id=c.command_id
        WHERE c.game_slug='star-tpjp' AND c.round_no=?
          AND c.status IN ('debit_pending','debited','settlement_pending','settled')
          AND (t.id IS NULL OR t.status<>'posted')
      )`).bind(
    runId,
    round.roundNo,
    round.resultHash,
    result2.hand,
    result2.mainSlot,
    result2.mainTotal,
    result2.grade,
    result2.pct,
    result2.poolBefore,
    result2.distributable,
    result2.paid,
    result2.poolAfter,
    result2.winners,
    sharesJson,
    Number(pool.pool_balance),
    round.roundNo
  )];
  if (result2.paid > 0) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO hosted_game_tpjp_pool_ledger
      (id,game_slug,round_no,entry_type,amount,request_id,reference_id)
      SELECT ?,'star-tpjp',round_no,'jackpot_reserve',paid,?,id
      FROM hosted_game_tpjp_runs r WHERE id=? AND result_hash=? AND paid>0
        AND NOT EXISTS(SELECT 1 FROM hosted_game_tpjp_pool_ledger l
          WHERE l.entry_type='jackpot_reserve' AND l.reference_id=r.id)`).bind(await sha3(["tpjp-reserve", runId].join(":")), "tpjp:reserve:" + runId, runId, round.resultHash));
  }
  await db.batch(statements);
  const saved = await db.prepare("SELECT * FROM hosted_game_tpjp_runs WHERE game_slug='star-tpjp' AND round_no=?").bind(round.roundNo).first();
  if (!saved) throw new Error("tpjp_pool_changed_retry");
  if (saved.id !== runId || saved.result_hash !== round.resultHash) throw new Error("tpjp_run_conflict");
  return ensureTpjpRunArtifacts({ db, run: saved });
}
__name(finalizeTpjpRound, "finalizeTpjpRound");
async function payTpjpClaims({ db, env, session, currentRoundNo }) {
  if (session.gameSlug !== "star-tpjp") return null;
  const due = await db.prepare(`SELECT c.* FROM hosted_game_tpjp_claims c
    WHERE c.game_slug='star-tpjp' AND c.round_no<=? AND c.auth_uid=? AND c.status<>'paid'
    ORDER BY c.round_no ASC LIMIT 25`).bind(currentRoundNo, session.authUid).all();
  let last = null, latestFreshBalance = null;
  for (const claim of due.results || []) {
    let intentId2 = claim.credit_intent_id;
    if (!intentId2) {
      const request = "tpjp-jackpot:" + await sha3([claim.run_id, claim.auth_uid].join(":"));
      const intent = await createHostedGameWalletIntent({
        db,
        session,
        action: "credit",
        amount: Number(claim.share),
        requestId: request,
        roundId: String(claim.round_no),
        payload: { kind: "star-tpjp-jackpot", run_id: claim.run_id, claim_id: claim.id, share: Number(claim.share) }
      });
      intentId2 = intent.id;
      await db.prepare("UPDATE hosted_game_tpjp_claims SET credit_intent_id=?,status='credit_pending',updated_at=CURRENT_TIMESTAMP WHERE id=? AND credit_intent_id IS NULL").bind(intentId2, claim.id).run();
    }
    const current = await db.prepare("SELECT * FROM hosted_game_tpjp_claims WHERE id=?").bind(claim.id).first();
    if (!current || current.credit_intent_id !== intentId2) throw new Error("tpjp_claim_intent_conflict");
    const receipt = await executeHostedGameWalletIntent({ db, env, session, intentId: intentId2 });
    if (receipt.status !== "complete") throw new Error("tpjp_claim_credit_pending");
    if (receipt.replayed !== true && Number.isSafeInteger(receipt.coins)) latestFreshBalance = receipt.coins;
    await db.prepare("UPDATE hosted_game_tpjp_claims SET status='paid',receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='credit_pending'").bind(receipt.coins, claim.id).run();
    last = await db.prepare("SELECT * FROM hosted_game_tpjp_claims WHERE id=?").bind(claim.id).first();
  }
  return last && latestFreshBalance !== null ? { ...last, _freshReceipt: true, _freshBalance: latestFreshBalance } : last;
}
__name(payTpjpClaims, "payTpjpClaims");
async function settleOutstandingPlayerRounds({ db, env, session, currentRoundNo }) {
  let latestFreshBalance = null;
  const debitQueue = await db.prepare("SELECT * FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no<=? AND status IN ('debit_pending','debited') ORDER BY round_no ASC,created_at ASC LIMIT 25").bind(session.gameSlug, session.authUid, session.roomId, session.tableId, currentRoundNo).all();
  for (const command of debitQueue.results || []) {
    const walletIntent = await db.prepare("SELECT status FROM hosted_game_wallet_intents WHERE id=?").bind(command.debit_intent_id).first();
    if (walletIntent?.status === "manual_review" && command.status === "debit_pending") {
      await db.prepare("UPDATE hosted_game_round_commands SET status='manual_review',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='debit_pending'").bind(command.id).run();
      continue;
    }
    const receipt = await completePendingDebit({ db, env, session, command });
    if (receipt?.status === "complete" && receipt.replayed !== true && Number.isSafeInteger(receipt.coins))
      latestFreshBalance = receipt.coins;
  }
  const q = await db.prepare("SELECT DISTINCT round_no FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no<? AND status IN ('debited','settlement_pending') ORDER BY round_no ASC LIMIT 25").bind(session.gameSlug, session.authUid, session.roomId, session.tableId, currentRoundNo).all();
  for (const item of q.results || []) {
    const roundNo = Number(item.round_no);
    const row = await db.prepare("SELECT result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug=? AND round_no=?").bind(session.gameSlug, roundNo).first();
    if (!row) throw new Error("room_round_historical_result_missing");
    const main = Number(row.result_index), extra = parseExtra(row.result_extra_json);
    const historicalRound = { roundNo, main, extra, resultHash: row.result_hash };
    const settled = await settlePlayerRound({ db, env, session, round: historicalRound });
    if (settled?._freshReceipt === true && Number.isSafeInteger(Number(settled.receipt_coins)))
      latestFreshBalance = Number(settled.receipt_coins);
  }
  if (session.gameSlug === "star-tpjp") {
    const prior = await db.prepare("SELECT round_no,result_index,result_extra_json,result_hash FROM hosted_game_rounds WHERE game_slug='star-tpjp' AND round_no<? ORDER BY round_no ASC LIMIT 25").bind(currentRoundNo).all();
    for (const row of prior.results || []) {
      await finalizeTpjpRound({ db, round: {
        roundNo: Number(row.round_no),
        main: Number(row.result_index),
        extra: parseExtra(row.result_extra_json),
        resultHash: row.result_hash
      } });
    }
  }
  return latestFreshBalance;
}
__name(settleOutstandingPlayerRounds, "settleOutstandingPlayerRounds");
async function collectBets(db, slug, roundNo, uid = null) {
  const sql = uid ? "SELECT bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND auth_uid=? AND status IN ('debited','settlement_pending','settled')" : "SELECT bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND status IN ('debited','settlement_pending','settled')";
  const q = uid ? await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND auth_uid=? AND status IN ('debited','settlement_pending','settled')").bind(slug, roundNo, uid).all() : await db.prepare("SELECT auth_uid,bets_json FROM hosted_game_round_commands WHERE game_slug=? AND round_no=? AND status IN ('debited','settlement_pending','settled')").bind(slug, roundNo).all();
  const totals = /* @__PURE__ */ Object.create(null), playerSets = /* @__PURE__ */ Object.create(null);
  for (const row of q.results || []) {
    let bets;
    try {
      bets = JSON.parse(row.bets_json);
    } catch {
      continue;
    }
    for (const b of bets) {
      const slot = Number(b.slot), amount = Number(b.amount);
      totals[slot] = (totals[slot] || 0) + amount;
      if (!playerSets[slot]) playerSets[slot] = /* @__PURE__ */ new Set();
      playerSets[slot].add(row.auth_uid);
    }
  }
  const players = /* @__PURE__ */ Object.create(null);
  for (const [slot, set] of Object.entries(playerSets)) players[slot] = set.size;
  return { totals, players };
}
__name(collectBets, "collectBets");
function roomRoundHistoryWindow(gameSlug, now = Date.now()) {
  const phase2 = roomRoundPhase(gameSlug, now);
  const endRound = phase2.roundNo - 1;
  return { startRound: Math.max(0, endRound - 19), endRound, count: Math.min(20, endRound + 1), phase: phase2.phase, currentRound: phase2.roundNo };
}
__name(roomRoundHistoryWindow, "roomRoundHistoryWindow");
async function completedRoundHistory(db, gameSlug, now) {
  const window = roomRoundHistoryWindow(gameSlug, now);
  if (window.endRound >= window.startRound) {
    const existing = await db.prepare(
      "SELECT round_no FROM hosted_game_rounds WHERE game_slug=? AND round_no BETWEEN ? AND ?"
    ).bind(gameSlug, window.startRound, window.endRound).all();
    const present = new Set((existing.results || []).map((row) => Number(row.round_no)));
    const inserts = [];
    for (let n = window.startRound; n <= window.endRound; n++) {
      if (present.has(n)) continue;
      const seeds = crypto.getRandomValues(new Uint32Array(2));
      const result2 = createRoomRoundResult(gameSlug, seeds[0], seeds[1]);
      const extra = result2.extra ? JSON.stringify(result2.extra) : null;
      const resultHash = await sha3(JSON.stringify({ slug: gameSlug, roundNo: n, result: result2 }));
      inserts.push(db.prepare("INSERT OR IGNORE INTO hosted_game_rounds(game_slug,round_no,result_index,result_extra_json,result_hash) VALUES(?,?,?,?,?)").bind(gameSlug, n, result2.main, extra, resultHash));
    }
    if (inserts.length) await db.batch(inserts);
  }
  const q = window.endRound < window.startRound ? { results: [] } : await db.prepare(
    "SELECT round_no,result_index,result_extra_json FROM hosted_game_rounds WHERE game_slug=? AND round_no BETWEEN ? AND ? ORDER BY round_no DESC LIMIT 20"
  ).bind(gameSlug, window.startRound, window.endRound).all();
  return (q.results || []).map((row) => roomRoundHistoryRow(gameSlug, row));
}
__name(completedRoundHistory, "completedRoundHistory");
function roomRoundHistoryRow(gameSlug, row) {
  const extra = parseExtra(row.result_extra_json), main = Number(row.result_index);
  const lit = roomRoundWinningSlots(gameSlug, main, extra);
  const isTeenPatti = gameSlug === "star-tp" || gameSlug === "star-tpjp";
  const isRoulette = gameSlug.startsWith("star-orbit-") || gameSlug.startsWith("star-royal-");
  const resultExtra = isTeenPatti && extra ? {
    pokers: extra.pokers || [],
    hand: extra.hand || 0,
    ...gameSlug === "star-tpjp" ? { slot: extra.slot ?? -1, slotShow: extra.slotShow || [] } : {}
  } : isRoulette ? { number: main } : extra;
  const result2 = { main, lit, ...isTeenPatti && extra ? { extra: resultExtra } : isRoulette ? { extra: resultExtra } : {} };
  return {
    roundId: String(row.round_no),
    main,
    lit,
    ...extra?.event ? { event: extra.event } : {},
    ...resultExtra ? { extra: resultExtra } : {},
    result: result2
  };
}
__name(roomRoundHistoryRow, "roomRoundHistoryRow");
async function stateResponse({ db, env, session, now }) {
  const cfg = roomRoundConfig(session.gameSlug), round = await ensureRound(db, session.gameSlug, now);
  const roundHistory = await completedRoundHistory(db, session.gameSlug, now);
  let freshWalletBalance = await settleOutstandingPlayerRounds({ db, env, session, currentRoundNo: round.roundNo });
  if (session.gameSlug === "star-tpjp" && round.phase === "settle") {
    await finalizeTpjpRound({ db, round });
  }
  if (session.gameSlug === "star-tpjp") {
    const paidClaims = await payTpjpClaims({ db, env, session, currentRoundNo: round.roundNo });
    if (paidClaims?._freshReceipt === true && Number.isSafeInteger(paidClaims._freshBalance))
      freshWalletBalance = paidClaims._freshBalance;
  }
  const pending = await db.prepare("SELECT * FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND round_no=? AND status='debit_pending'").bind(session.gameSlug, session.authUid, session.roomId, session.tableId, round.roundNo).all();
  for (const command of pending.results || []) {
    const receipt = await completePendingDebit({ db, env, session, command });
    if (receipt?.status === "complete" && receipt.replayed !== true && Number.isSafeInteger(receipt.coins))
      freshWalletBalance = receipt.coins;
  }
  const my = await collectBets(db, session.gameSlug, round.roundNo, session.authUid);
  const all = await collectBets(db, session.gameSlug, round.roundNo);
  const myBets = Array(cfg.slots).fill(0), slotTotals = Array(cfg.slots).fill(0), slotPlayers = Array(cfg.slots).fill(0);
  for (const [slot, amount] of Object.entries(my.totals)) if (Number(slot) >= 0 && Number(slot) < cfg.slots) myBets[Number(slot)] = amount;
  for (const [slot, amount] of Object.entries(all.totals)) if (Number(slot) >= 0 && Number(slot) < cfg.slots) {
    slotTotals[Number(slot)] = amount;
    slotPlayers[Number(slot)] = all.players[slot] || 0;
  }
  const settlement = round.phase === "settle" ? await settlePlayerRound({ db, env, session, round }) : null;
  if (settlement?._freshReceipt === true && Number.isSafeInteger(Number(settlement.receipt_coins)))
    freshWalletBalance = Number(settlement.receipt_coins);
  const result2 = round.phase === "bet" ? null : {
    main: round.main,
    lit: round.lit,
    ...round.extra || {},
    ...session.gameSlug === "star-tp" ? { extra: { pokers: round.extra?.pokers || [], hand: round.extra?.hand || 0 } } : {},
    ...session.gameSlug.startsWith("star-orbit-") || session.gameSlug.startsWith("star-royal-") ? { extra: { number: round.main } } : {}
  };
  const record = await db.prepare("SELECT round_no,stake,payout,net,receipt_coins FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND round_no=?").bind(session.gameSlug, session.authUid, round.roundNo).first();
  let canonicalWalletBalance = null;
  if (env?.SHARIKA_ID_DB) {
    try {
      const liveWallet = await env.SHARIKA_ID_DB.prepare("SELECT coins FROM sharika_users WHERE auth_uid=? AND status='active'").bind(session.authUid).first();
      if (liveWallet && Number.isSafeInteger(Number(liveWallet.coins)) && Number(liveWallet.coins) >= 0)
        canonicalWalletBalance = Number(liveWallet.coins);
    } catch (error) {
      console.error("room_round_wallet_balance_refresh_failed", error?.name || "Error");
    }
  }
  const currentBalance = canonicalWalletBalance ?? roomRoundCurrentBalance(session, settlement, freshWalletBalance);
  const jackpotState = session.gameSlug === "star-tpjp" ? await db.prepare("SELECT pool_balance,lifetime_contributions,lifetime_paid FROM hosted_game_tpjp_pool_state WHERE game_slug='star-tpjp'").first() : null;
  const jackpotClaim = session.gameSlug === "star-tpjp" ? await db.prepare("SELECT share,status FROM hosted_game_tpjp_claims WHERE game_slug='star-tpjp' AND auth_uid=? AND round_no=?").bind(session.authUid, round.roundNo).first() : null;
  const jackpotAmount = roomRoundJackpotAmount(jackpotClaim);
  const baseChips = cfg.chips || [50, 500, 5e3, 5e4];
  const maxChip = Math.min(Math.floor(Number.MAX_SAFE_INTEGER / 45), Math.max(Number(baseChips[3] || baseChips[baseChips.length - 1]), Math.floor(currentBalance / 10)));
  const wheelKinds = ["lantern", "food", "fruit", "lion", "monkey", "football", "racing", "forest", "roulette"];
  const chips = wheelKinds.includes(cfg.kind) ? baseChips.slice(0, 4) : cfg.kind === "monkey" ? baseChips.slice(0, 4) : maxChip > Number(baseChips[3] || baseChips[baseChips.length - 1]) ? [Math.max(Number(baseChips[0]), Math.floor(maxChip / 1e3)), Math.max(Number(baseChips[1]), Math.floor(maxChip / 100)), Math.max(Number(baseChips[2]), Math.floor(maxChip / 10)), maxChip] : baseChips.slice(0, 4);
  const recent = await db.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,net,receipt_coins balance FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? ORDER BY round_no DESC LIMIT 10").bind(session.gameSlug, session.authUid, session.roomId, session.tableId).all();
  return {
    serverTime: now,
    round: {
      id: roundIdOf(round),
      phase: round.phase,
      msLeft: round.msLeft,
      endsAt: round.endsAt,
      revealAt: round.revealAt,
      settleAt: round.settleAt,
      roundMs: cfg.roundMs || 3e4
    },
    result: result2,
    history: roundHistory,
    last20: roundHistory,
    results: roundHistory,
    profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName },
    balance: currentBalance,
    myBets,
    myTotal: myBets.reduce((a, x) => a + x, 0),
    slotTotals,
    slotPlayers,
    slotCaps: Array(cfg.slots).fill(Math.min(Math.floor(Number.MAX_SAFE_INTEGER / 45), currentBalance)),
    chips,
    chipValues: chips,
    online: 1,
    jackpot: jackpotState ? Number(jackpotState.pool_balance) : 0,
    jackpotRule: session.gameSlug === "star-tpjp" ? { contributionPercent: 1, hand: "three-of-a-kind", tiers: [{ minimum: 10001, poolPercent: 10 }, { minimum: 1e5, poolPercent: 30 }, { minimum: 1e6, poolPercent: 50 }] } : null,
    jackpotPaid: jackpotState ? Number(jackpotState.lifetime_paid) : null,
    mySettlement: record ? {
      roundId: String(record.round_no),
      stake: Number(record.stake),
      payout: Number(record.payout),
      jackpot: jackpotAmount,
      net: Number(record.net) + jackpotAmount,
      balance: currentBalance,
      settled: true
    } : null,
    myJackpotClaim: jackpotClaim ? { roundId: String(round.roundNo), amount: jackpotAmount, status: jackpotClaim.status } : null,
    settlementRecords: recent.results || []
  };
}
__name(stateResponse, "stateResponse");
async function handleSharikaRoomRound({ request, env, session, receivedAt = Date.now() }) {
  const requestReceivedAt = receivedAt;
  if (!validSession2(session)) return json3({ error: "sharika_room_round_session_invalid" }, 401);
  if (!env?.DB) return json3({ error: "room_round_store_unavailable" }, 503);
  const path = new URL(request.url).pathname;
  try {
    if (path.startsWith("/api/new-games/") && request.method === "POST") {
      if (!["/api/new-games/bootstrap", "/api/new-games/session-ticket"].includes(path))
        return json3({ code: "not_found" }, 404);
      let body;
      try {
        body = await request.json();
      } catch {
        return json3({ code: "malformed_request" }, 400);
      }
      const gameId = String(path.endsWith("/bootstrap") ? body?.game_id : body?.gameId || "");
      if (gameId !== session.gameSlug) return json3({ code: "game_session_context_mismatch" }, 401);
      const marker = "SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS";
      if (path.endsWith("/bootstrap")) {
        const state2 = body?.withState === false ? void 0 : await stateResponse({ db: env.DB, env, session, now: Date.now() });
        const result2 = { session: {
          session_token: marker,
          player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName || "Sharika Player" }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName || "Sharika Player" },
          balance: Number(state2?.balance ?? session.coins ?? 0),
          currency: "COIN"
        }, ticket: { ticket: marker } };
        if (state2 !== void 0) result2.state = state2;
        return json3(result2, 201);
      }
      return json3({ ticket: marker }, 200);
    }
    if (path === "/api/room-round/state" && request.method === "GET")
      return json3({ scope: { operator: "sharika", hostRoomId: session.roomId, gameId: session.gameSlug, tableId: session.tableId }, state: await stateResponse({ db: env.DB, env, session, now: Date.now() }) });
    if (path === "/api/room-round/bets" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch (error) {
        console.error("room_round_bet_invalid_json", {
          message: error?.message || "parse_failed",
          bodyUsed: request.bodyUsed,
          contentType: request.headers.get("content-type"),
          contentLength: request.headers.get("content-length")
        });
        return json3({ error: "invalid_json" }, 400);
      }
      if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => !["command_id", "round_id", "bets"].includes(k)) || typeof body.command_id !== "string" || !commandPattern.test(body.command_id) || typeof body.round_id !== "string" || !Array.isArray(body.bets)) return json3({ error: "invalid_bet_command" }, 400);
      let normalized;
      try {
        normalized = validateRoomRoundBets(session.gameSlug, body.bets);
      } catch (e) {
        return json3({ error: e.message }, e.message === "round_bet_limit_exceeded" ? 422 : 400);
      }
      const payload = betPayload(body.round_id, normalized.bets), canonical = JSON.stringify(payload), payloadHash = await sha3(canonical);
      const prior = await env.DB.prepare("SELECT * FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND command_id=?").bind(session.gameSlug, session.authUid, body.command_id).first();
      if (prior) {
        if (String(prior.round_no) !== body.round_id || prior.payload_hash !== payloadHash || prior.room_id !== session.roomId || prior.table_id !== session.tableId)
          return json3({ error: "bet_command_conflict" }, 409);
        if (prior.status === "manual_review") return json3({ error: "bet_requires_review", code: 1031 }, 409);
        const receipt2 = await completePendingDebit({ db: env.DB, env, session, command: prior });
        if (!receipt2 || receipt2.status !== "complete") throw new Error("room_round_debit_not_complete");
        const my2 = await collectBets(env.DB, session.gameSlug, Number(prior.round_no), session.authUid);
        return json3({
          roundId: body.round_id,
          bets: my2.totals,
          total: Number(prior.stake),
          balance: receipt2.replayed ? session.coins : receipt2.coins,
          replayed: true
        });
      }
      const round = await ensureRound(env.DB, session.gameSlug, requestReceivedAt);
      if (round.phase !== "bet" || body.round_id !== roundIdOf(round)) return json3({ error: "round_closed", code: 1030 }, 409);
      const walletRequestId = await requestId("bet", [session.gameSlug, session.authUid, body.round_id, body.command_id].join(":"));
      const intentId = await sha2([session.gameSlug, session.authUid, walletRequestId].join(":"));
      const intentPayloadHash = await sha2(canonical);
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO hosted_game_wallet_intents
          (id,game_slug,auth_uid,room_id,table_id,action,amount,request_id,round_id,payload_hash,payload_json,status)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending')`).bind(
          intentId, session.gameSlug, session.authUid, session.roomId, session.tableId,
          "debit", normalized.total, walletRequestId, body.round_id, intentPayloadHash, canonical
        ),
        env.DB.prepare(`INSERT OR IGNORE INTO hosted_game_round_commands
          (id,game_slug,auth_uid,room_id,table_id,round_no,command_id,payload_hash,bets_json,stake,debit_intent_id,status)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,'debit_pending')`).bind(
          intentId, session.gameSlug, session.authUid, session.roomId, session.tableId,
          round.roundNo, body.command_id, payloadHash, JSON.stringify(normalized.bets), normalized.total, intentId
        )
      ]);
      const intentRow = await env.DB.prepare("SELECT * FROM hosted_game_wallet_intents WHERE game_slug=? AND auth_uid=? AND request_id=?").bind(session.gameSlug, session.authUid, walletRequestId).first();
      if (!intentRow || intentRow.id !== intentId || intentRow.action !== "debit" || Number(intentRow.amount) !== normalized.total || intentRow.round_id !== body.round_id || intentRow.payload_hash !== intentPayloadHash || intentRow.room_id !== session.roomId || intentRow.table_id !== session.tableId)
        return json3({ error: "bet_command_conflict" }, 409);
      const intent = { id: intentId, replayed: intentRow.status === "complete" };
      const command = await env.DB.prepare("SELECT * FROM hosted_game_round_commands WHERE game_slug=? AND auth_uid=? AND command_id=?").bind(session.gameSlug, session.authUid, body.command_id).first();
      if (!command || command.id !== intent.id || command.round_no !== round.roundNo || command.payload_hash !== payloadHash || command.room_id !== session.roomId || command.table_id !== session.tableId)
        return json3({ error: "bet_command_conflict" }, 409);
      const receipt = await completePendingDebit({ db: env.DB, env, session, command });
      const my = await collectBets(env.DB, session.gameSlug, round.roundNo, session.authUid);
      return json3({ roundId: body.round_id, bets: my.totals, total: normalized.total, balance: receipt.replayed ? session.coins : receipt.coins, replayed: intent.replayed === true || receipt.replayed === true });
    }
    if (path === "/api/room-round/records" && request.method === "GET") {
      const q = await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,0 jackpot,net,receipt_coins balance FROM hosted_game_round_settlements WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? ORDER BY round_no DESC LIMIT 20").bind(session.gameSlug, session.authUid, session.roomId, session.tableId).all();
      return json3({ records: q.results || [] });
    }
    if (path === "/api/room-round/history" && request.method === "GET") {
      const results = await completedRoundHistory(env.DB, session.gameSlug, Date.now());
      return json3({ results, history: results, last20: results });
    }
    if (path === "/api/room-round/stream-ticket" && request.method === "POST") return json3({ error: "polling_mode" }, 404);
    return json3({ error: "room_round_route_not_found" }, 404);
  } catch (error) {
    const message = String(error?.message || "room_round_internal_error");
    const status = /insufficient|balance_low|coin_limit/i.test(message) ? 422 : /conflict|not_found|not_pending/i.test(message) ? 409 : 503;
    return json3({ error: message.slice(0, 120) }, status);
  }
}
__name(handleSharikaRoomRound, "handleSharikaRoomRound");

// sharika-star77-api.mjs
var HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var json4 = /* @__PURE__ */ __name((body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...headers } }), "json");
var sha4 = /* @__PURE__ */ __name(async (value) => {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "sha");
function toStar77State(state2) {
  const round = state2?.round || {}, duration = Number(round.roundMs) || 32e3;
  return {
    serverTime: Number(state2?.serverTime) || Date.now(),
    round: {
      id: Number(round.id),
      phase: round.phase,
      endsAt: Number(round.endsAt),
      roundMs: duration,
      revealAt: Number(round.revealAt),
      settleAt: Number(round.settleAt),
      timing: { startedAt: Number(round.endsAt) - duration, betMs: 16e3, revealAt: 16e3, settleAt: 26e3, roundMs: duration }
    },
    balance: Number(state2?.balance) || 0,
    myBets: Array.isArray(state2?.myBets) ? state2.myBets : [0, 0, 0],
    slotTotals: Array.isArray(state2?.slotTotals) ? state2.slotTotals : [0, 0, 0],
    slotCaps: Array.isArray(state2?.slotCaps) ? state2.slotCaps : [2e5, 2e5, 2e5],
    chips: Array.isArray(state2?.chips) ? state2.chips : [50, 500, 5e3, 5e4],
    last20: Array.isArray(state2?.settlementRecords) ? state2.settlementRecords : [],
    online: 1,
    jackpot: 0,
    jackpotRule: null,
    result: state2?.result ? { main: Number(state2.result.main), lit: Array.isArray(state2.result.lit) ? state2.result.lit : [Number(state2.result.main)], extra: { slot: -1 } } : null,
    mySettlement: state2?.mySettlement || null
  };
}
__name(toStar77State, "toStar77State");
function innerRequest(request, path, method = "GET", body) {
  const url = new URL(request.url);
  url.pathname = path;
  url.search = "";
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  if (body !== void 0) headers.set("content-type", "application/json");
  const init = { method, headers };
  if (body !== void 0) init.body = JSON.stringify(body);
  return new Request(url.toString(), init);
}
__name(innerRequest, "innerRequest");
async function roundApi({ request, env, session, path, method = "GET", body }) {
  return handleSharikaRoomRound({ request: innerRequest(request, path, method, body), env, session });
}
__name(roundApi, "roundApi");
async function readState(args) {
  const response = await roundApi({ ...args, path: "/api/room-round/state" });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data?.error || "star77_state_unavailable"), { status: response.status });
  return toStar77State(data.state);
}
__name(readState, "readState");
async function readCollection(args, path) {
  const response = await roundApi({ ...args, path });
  const data = await response.json();
  if (!response.ok) return json4({ code: data?.error || "star77_request_failed" }, response.status);
  return json4(data);
}
__name(readCollection, "readCollection");
async function streamResponse({ request, env, session }) {
  let closed = false, timer = null, lastRound = null, lastPhase = null, lastPing = Date.now();
  const enc = new TextEncoder();
  const stream2 = new ReadableStream({
    start(controller) {
      const send = /* @__PURE__ */ __name((event, data) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"));
        } catch {
          closed = true;
        }
      }, "send");
      const pump = /* @__PURE__ */ __name(async () => {
        if (closed) return;
        try {
          const state2 = await readState({ request, env, session }), r = state2.round, roundId = Number(r.id);
          if (roundId !== lastRound) {
            lastRound = roundId;
            lastPhase = "";
            send("phase", { roundId, phase: r.phase, endsAt: r.endsAt });
          }
          if (r.phase !== lastPhase) {
            lastPhase = r.phase;
            send("phase", { roundId, phase: r.phase, endsAt: r.endsAt });
            if (r.phase === "reveal" && state2.result) send("result", { roundId, ...state2.result, endsAt: r.endsAt, timing: r.timing });
            if (r.phase === "settle") {
              const me = state2.mySettlement || { stake: state2.myBets.reduce((a, x) => a + x, 0), payout: 0, net: 0, balance: state2.balance };
              send("settle", { roundId, endsAt: r.endsAt, result: state2.result || { main: 0, lit: [0], extra: { slot: -1 } }, me: { stake: me.stake, payout: me.payout, net: me.net, balance: me.balance, jackpot: 0 } });
            }
          }
          send("tick", { roundId, phase: r.phase, endsAt: r.endsAt, slotTotals: state2.slotTotals, slotCaps: state2.slotCaps, online: 1, jackpot: 0 });
          if (Date.now() - lastPing > 1e4) {
            send("ping", {});
            lastPing = Date.now();
          }
        } catch {
        }
        if (!closed) timer = setTimeout(pump, 1e3);
      }, "pump");
      pump();
      request.signal.addEventListener("abort", () => {
        closed = true;
        if (timer) clearTimeout(timer);
        try {
          controller.close();
        } catch {
        }
      }, { once: true });
    },
    cancel() {
      closed = true;
      if (timer) clearTimeout(timer);
    }
  });
  return new Response(stream2, { headers: { ...HEADERS, "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "connection": "keep-alive" } });
}
__name(streamResponse, "streamResponse");
async function handleSharikaStar77({ request, env, session }) {
  if (!session || session.gameSlug !== "star-77" || !["room", "center"].includes(session.gameMode) || !session.authUid || !session.roomId || !session.tableId)
    return json4({ code: "star77_session_invalid" }, 401);
  if (!env?.DB) return json4({ code: "star77_store_unavailable" }, 503);
  const path = new URL(request.url).pathname;
  try {
    if (path === "/v1/sessions" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json4({ code: "malformed_request" }, 400);
      }
      if (!body || !["star-77", "super77", "sg"].includes(String(body.game_id || ""))) return json4({ code: "invalid_game" }, 400);
      const state2 = await readState({ request, env, session });
      return json4({ session: { session_token: "sharika-cookie-session", player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, balance: state2.balance, currency: "SHARIKA_COINS" }, balance: state2.balance, currency: "SHARIKA_COINS" });
    }
    if (path === "/v1/games/super77/bootstrap" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json4({ code: "malformed_request" }, 400);
      }
      if (!body || !["star-77", "super77", "sg"].includes(String(body.game_id || ""))) return json4({ code: "invalid_game" }, 400);
      const state2 = await readState({ request, env, session }), expires = new Date(Date.now() + 6e4).toISOString();
      return json4({ session: { session_token: "sharika-cookie-session", player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, balance: state2.balance, currency: "SHARIKA_COINS" }, state: state2, stream_ticket: { ticket: "sharika-cookie-session", expires_at: expires } });
    }
    if (path === "/v1/games/super77/state" && request.method === "GET") return json4(await readState({ request, env, session }));
    if (path === "/v1/games/super77/bets" || path === "/v1/games/super77/bets/batch") {
      if (request.method !== "POST") return json4({ code: "method_not_allowed" }, 405);
      let body;
      try {
        body = await request.json();
      } catch {
        return json4({ code: "malformed_request" }, 400);
      }
      const key = request.headers.get("Idempotency-Key") || body?.command_id || "";
      if (typeof key !== "string" || key.length < 8 || key.length > 200 || !body || typeof body.round_id !== "string" && typeof body.round_id !== "number")
        return json4({ code: "invalid_bet_command" }, 400);
      const bets = path.endsWith("/batch") ? body.bets : [{ slot: body.slot, amount: body.amount }];
      if (!Array.isArray(bets) || !bets.length || bets.length > 24) return json4({ code: "invalid_bet_list" }, 400);
      const commandId = "star77:" + await sha4(key);
      const response = await roundApi({
        request,
        env,
        session,
        path: "/api/room-round/bets",
        method: "POST",
        body: { command_id: commandId, round_id: String(body.round_id), bets }
      });
      const result2 = await response.json();
      if (!response.ok) return json4({ code: result2?.error || "bet_rejected", detail: result2?.error || "Bet rejected" }, response.status);
      const state2 = await readState({ request, env, session });
      return json4({
        roundId: String(result2.roundId),
        balance: Number(result2.balance),
        myBets: state2.myBets,
        placed: bets.map((x) => ({ slot: Number(x.slot), amount: Number(x.amount) })),
        failed: [],
        replayed: result2.replayed === true
      });
    }
    if (path === "/v1/games/super77/history" && request.method === "GET") {
      const response = await roundApi({ request, env, session, path: "/api/room-round/history" });
      const data = await response.json();
      if (!response.ok) return json4({ code: data?.error || "history_unavailable" }, response.status);
      return json4({ results: (data.results || []).map((x) => ({ roundId: String(x.roundId), main: Number(x.result?.main), lit: x.result?.lit || [Number(x.result?.main)], extra: { slot: -1 } })) });
    }
    if (path === "/v1/games/super77/records" && request.method === "GET") return await readCollection({ request, env, session }, "/api/room-round/records");
    const detail = /^\/v1\/games\/super77\/rounds\/(\d+)$/.exec(path);
    if (detail && request.method === "GET") {
      const [historyResponse, recordsResponse] = await Promise.all([
        roundApi({ request, env, session, path: "/api/room-round/history" }),
        roundApi({ request, env, session, path: "/api/room-round/records" })
      ]);
      const history3 = await historyResponse.json(), records2 = await recordsResponse.json(), roundId = detail[1];
      const found = (history3.results || []).find((x) => String(x.roundId) === roundId);
      if (!found) return json4({ code: "round_not_found" }, 404);
      const me = (records2.records || []).find((x) => String(x.roundId) === roundId) || { stake: 0, payout: 0, net: 0, balance: session.coins };
      const duration = 32e3;
      return json4({
        settled: true,
        roundId,
        endsAt: (Number(roundId) + 1) * duration,
        result: { main: Number(found.result?.main), lit: found.result?.lit || [Number(found.result?.main)], extra: { slot: -1 } },
        me: { stake: Number(me.stake), payout: Number(me.payout), net: Number(me.net), balance: Number(me.balance ?? session.coins), jackpot: 0 }
      });
    }
    if (path === "/v1/games/super77/settings" && request.method === "GET")
      return json4({ settings: { muted: false, vibration: true, lowFx: false, musicVolume: 70, sfxVolume: 70, lang: "en" } });
    if (path === "/v1/games/super77/settings" && request.method === "PUT")
      return json4({ ok: true });
    if (path === "/v1/games/super77/leaderboard/daily" && request.method === "GET")
      return json4({ board: [], me: { rank: 0, payout: 0 } });
    if (path === "/v1/games/super77/stream-tickets" && request.method === "POST")
      return json4({ ticket: "sharika-cookie-session", expires_at: new Date(Date.now() + 6e4).toISOString() });
    if (path === "/v1/games/super77/stream" && request.method === "GET") return await streamResponse({ request, env, session });
    return json4({ code: "not_found" }, 404);
  } catch (error) {
    return json4({ code: String(error?.message || "star77_internal_error").slice(0, 120) }, Number(error?.status) || 503);
  }
}
__name(handleSharikaStar77, "handleSharikaStar77");

// sharika-slot.mjs
var SLUGS = /* @__PURE__ */ new Set(["star-777", "star-777-pro", "star-box"]);
var LINES = [[0, 1, 2], [0, 4, 8], [3, 4, 5], [6, 7, 8], [6, 4, 2]];
var assert = /* @__PURE__ */ __name((ok, code) => {
  if (!ok) throw new Error(code);
}, "assert");
function validateSlotSpin(gameSlug, amount, idempotencyKey) {
  assert(SLUGS.has(gameSlug), "unsupported_slot_game");
  assert(Number.isSafeInteger(amount) && amount > 0 && amount <= Math.floor(Number.MAX_SAFE_INTEGER / 100), "slot_stake_limit");
  if (gameSlug === "star-box") assert(amount >= 50, "star_box_stake_limit");
  assert(typeof idempotencyKey === "string" && idempotencyKey.length >= 8 && idempotencyKey.length <= 200 && /^[A-Za-z0-9:_-]+$/.test(idempotencyKey), "invalid_slot_idempotency_key");
  return Object.freeze({ gameSlug, amount, idempotencyKey });
}
__name(validateSlotSpin, "validateSlotSpin");
function slot777(random) {
  assert(Array.isArray(random) && random.length >= 12 && random.slice(0, 12).every((x) => Number.isSafeInteger(x) && x >= 0), "invalid_slot_random_source");
  const symbols = [0, 1, 2, 3, 4, 5, 6, 7], grid = Array.from({ length: 9 }, (_, i) => symbols[random[i] % symbols.length]), row = grid.slice(3, 6);
  let lineOdds = 0;
  if (row[0] === row[1] && row[1] === row[2] && row[0] !== 7) lineOdds = [2, 4, 6, 8, 15, 25, 50][row[0]];
  else if (row.every((x) => [4, 5, 6].includes(x))) lineOdds = 5;
  else if (row.every((x) => [1, 2, 3].includes(x))) lineOdds = 1;
  const bonus = [];
  let chain = false, cum = 0;
  const values = [0, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 5, 10, 0];
  for (let i = 0; i < 3; i++) {
    const v = random[9 + i] % 100, mid = v < 22 ? 8 : v < 44 ? 9 : v < 60 ? 10 : v < 72 ? 11 : v < 80 ? 12 : 13;
    if (i === 0) {
      chain = mid === 13;
      cum = chain ? 1 : values[mid] || 0;
    } else if (chain) cum = Math.min(50, cum + (values[mid] || 0));
    bonus.push([7, mid, 7]);
  }
  const odds = lineOdds > 0 ? Math.min(50, lineOdds * cum) : 0;
  return { odds, detail: { grid, bonusReel: bonus, lineOdds, lit: lineOdds > 0 ? [3, 4, 5] : [] } };
}
__name(slot777, "slot777");
function slotPro(random) {
  assert(Array.isArray(random) && random.length >= 9 && random.slice(0, 9).every((x) => Number.isSafeInteger(x) && x >= 0), "invalid_slot_random_source");
  const grid = Array.from({ length: 9 }, (_, i) => random[i] % 7), lineDetails = [];
  for (let i = 0; i < LINES.length; i++) {
    const [x, y, z] = LINES[i].map((n) => grid[n]);
    if (x === y && y === z) lineDetails.push({ lineIndex: i, symbolIndex: x, matchCount: 3, mult: [1, 3, 6, 10, 20, 60, 100][x] });
    else if (x === y && x === 0) lineDetails.push({ lineIndex: i, symbolIndex: 0, matchCount: 2, mult: 0.6 });
  }
  const odds = Math.round(lineDetails.reduce((s, x) => s + x.mult, 0) * 1e6) / 1e6;
  const lit = [...new Set(lineDetails.flatMap((x) => LINES[x.lineIndex].slice(0, x.matchCount)))].sort((a, b) => a - b);
  return { odds, detail: { grid, lineDetails, lit } };
}
__name(slotPro, "slotPro");
var STAR_BOX_MULTIPLIERS = Object.freeze([0, 0, 0, 0, 0, 1, 2, 4]);
function evaluateStarBox(amount, randomValues, pick) {
  assert(Number.isSafeInteger(amount) && amount >= 50 && amount <= Math.floor(Number.MAX_SAFE_INTEGER / 100), "star_box_stake_limit");
  assert(Number.isSafeInteger(pick) && pick >= 0 && pick <= 7, "star_box_invalid_chest");
  assert(Array.isArray(randomValues) && randomValues.length >= 1 && Number.isSafeInteger(randomValues[0]) && randomValues[0] >= 0 && randomValues[0] <= 4294967295, "star_box_random_source_invalid");
  const prizeIndex = randomValues[0] % 8, multiplier = STAR_BOX_MULTIPLIERS[prizeIndex], win = amount * multiplier;
  assert(Number.isSafeInteger(win) && win >= 0, "star_box_payout_overflow");
  return Object.freeze({ gameSlug: "star-box", bet: amount, win, odds: multiplier, detail: { selectedChest: pick, prizeIndex, multiplier, prize: win, won: win > 0, outcome: multiplier === 0 ? "empty" : "treasure" } });
}
function evaluateSlotSpin(gameSlug, amount, randomValues, options = {}) {
  assert(SLUGS.has(gameSlug), "unsupported_slot_game");
  assert(Number.isSafeInteger(amount) && amount > 0 && amount <= Math.floor(Number.MAX_SAFE_INTEGER / 100), "slot_stake_limit");
  if (gameSlug === "star-box") return evaluateStarBox(amount, randomValues, options.pick);
  const result2 = gameSlug === "star-777" ? slot777(randomValues) : slotPro(randomValues);
  const win = Math.floor(amount * result2.odds + 0.5);
  assert(Number.isSafeInteger(win) && win >= 0, "slot_payout_overflow");
  return Object.freeze({ gameSlug, bet: amount, win, odds: result2.odds, detail: result2.detail });
}
__name(evaluateSlotSpin, "evaluateSlotSpin");
var SLOT_GAME_SLUGS = Object.freeze([...SLUGS]);

// sharika-slot-api.mjs
var SLUGS2 = /* @__PURE__ */ new Set(["star-777", "star-777-pro", "star-box"]);
var JSON_HEADERS4 = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var json5 = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS4 }), "json");
var sha5 = /* @__PURE__ */ __name(async (value) => {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "sha");
var requestId2 = /* @__PURE__ */ __name(async (prefix, value) => prefix + ":" + await sha5(value), "requestId");
var intentId = /* @__PURE__ */ __name(async (slug, uid, rid) => sha5([slug, uid, rid].join(":")), "intentId");
var parseDetail = /* @__PURE__ */ __name((value) => {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error("slot_spin_record_invalid");
  }
}, "parseDetail");
function slotSlug(path) {
  if (path.startsWith("/v1/games/starbox/")) return "star-box";
  if (path.startsWith("/v1/games/slot777pro/")) return "star-777-pro";
  if (path.startsWith("/v1/games/slot777/")) return "star-777";
  return null;
}
__name(slotSlug, "slotSlug");
function validSession3(s, slug) {
  return s && s.gameSlug === slug && SLUGS2.has(s.gameSlug) && ["room", "center"].includes(s.gameMode) && typeof s.authUid === "string" && typeof s.roomId === "string" && s.roomId.length > 0 && typeof s.tableId === "string" && typeof s.gameSessionToken === "string";
}
__name(validSession3, "validSession");
async function readSpin(db, slug, uid, roundId) {
  return db.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND round_id=?").bind(slug, uid, roundId).first();
}
__name(readSpin, "readSpin");
function slotSpinView(row, balance, replayed = false) {
  const detail = parseDetail(row.detail_json);
  return {
    roundId: row.round_id,
    bet: Number(row.bet),
    win: Number(row.win),
    odds: Number(row.odds),
    multiple: Number(row.odds),
    balance: Number(balance),
    detail,
    settled: false,
    replayed,
    at: Date.parse(row.created_at + " UTC") || Date.now(),
    serverTime: Date.now(),
    currency: "COIN"
  };
}
__name(slotSpinView, "slotSpinView");
function settledView(row, balance) {
  return { roundId: row.round_id, bet: Number(row.bet), win: Number(row.win), odds: Number(row.odds), multiple: Number(row.odds), settled: true, detail: parseDetail(row.detail_json), at: Date.parse(row.created_at + " UTC") || Date.now(), balance: Number(balance) };
}
__name(settledView, "settledView");
async function spin({ request, env, session, slug }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json5({ code: "malformed_request" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => slug === "star-box" ? !["amount", "pick"].includes(k) : k !== "amount")) return json5({ code: "invalid_spin_request" }, 400);
  const amount = Number(body.amount), pick = slug === "star-box" ? Number(body.pick) : null, key = request.headers.get("Idempotency-Key") || "";
  if (slug === "star-box" && (!Number.isSafeInteger(pick) || pick < 0 || pick > 7)) return json5({ code: "star_box_invalid_chest" }, 422);
  let validated;
  try {
    validated = validateSlotSpin(slug, amount, key);
  } catch (e) {
    return json5({ code: e.message }, 422);
  }
  const keyHash = await sha5(validated.idempotencyKey);
  let row = await env.DB.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND idempotency_key_hash=?").bind(slug, session.authUid, keyHash).first();
  if (row && (Number(row.bet) !== amount || slug === "star-box" && parseDetail(row.detail_json).selectedChest !== pick)) return json5({ code: "idempotency_key_conflict" }, 409);
  if (!row) {
    const random = crypto.getRandomValues(new Uint32Array(slug === "star-777" ? 12 : slug === "star-box" ? 1 : 9));
    const result2 = evaluateSlotSpin(slug, amount, Array.from(random), slug === "star-box" ? { pick } : {});
    const roundId = crypto.randomUUID(), rid = await requestId2("slot-debit", slug + ":" + session.authUid + ":" + keyHash);
    const iid = await intentId(slug, session.authUid, rid);
    await env.DB.prepare(`INSERT OR IGNORE INTO hosted_game_slot_spins
   (round_id,game_slug,auth_uid,room_id,table_id,idempotency_key_hash,debit_intent_id,bet,win,odds,detail_json,status)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,'debit_pending')`).bind(roundId, slug, session.authUid, session.roomId, session.tableId, keyHash, iid, amount, result2.win, result2.odds, JSON.stringify(result2.detail)).run();
    row = await env.DB.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND idempotency_key_hash=?").bind(slug, session.authUid, keyHash).first();
    if (!row) return json5({ code: "spin_record_unavailable" }, 503);
    if (Number(row.bet) !== amount || row.room_id !== session.roomId || row.table_id !== session.tableId || slug === "star-box" && parseDetail(row.detail_json).selectedChest !== pick) return json5({ code: "idempotency_key_conflict" }, 409);
  }
  const debitRequest = await requestId2("slot-debit", slug + ":" + session.authUid + ":" + keyHash);
  const debitPayload = { kind: "slot-spin", round_id: row.round_id, bet: Number(row.bet), win: Number(row.win), odds: Number(row.odds), detail: parseDetail(row.detail_json) };
  try {
    const intent = await createHostedGameWalletIntent({ db: env.DB, session, action: "debit", amount: Number(row.bet), requestId: debitRequest, roundId: row.round_id, payload: debitPayload });
    const receipt = await executeHostedGameWalletIntent({ db: env.DB, env, session, intentId: intent.id });
    if (receipt.status !== "complete") throw new Error("slot_debit_not_complete");
    await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='spin_pending',debit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status IN ('debit_pending','spin_pending')").bind(receipt.coins, row.round_id).run();
    const saved = await readSpin(env.DB, slug, session.authUid, row.round_id);
    return json5(slotSpinView(saved, receipt.replayed ? session.coins : receipt.coins, row.status !== "debit_pending" || intent.replayed || receipt.replayed));
  } catch (e) {
    return json5({ code: String(e?.message || "slot_debit_unavailable").slice(0, 100) }, /insufficient|balance_low/i.test(String(e?.message)) ? 422 : 503);
  }
}
__name(spin, "spin");
async function stop({ request, env, session, slug }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json5({ code: "malformed_request" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => k !== "round_id") || typeof body.round_id !== "string" || !/^[A-Za-z0-9-]{8,100}$/.test(body.round_id)) return json5({ code: "invalid_stop_request" }, 400);
  let row = await readSpin(env.DB, slug, session.authUid, body.round_id);
  if (!row || row.room_id !== session.roomId || row.table_id !== session.tableId) return json5({ code: "not_found" }, 404);
  if (row.status === "settled") return json5(settledView(row, session.coins));
  if (row.status === "debit_pending" || row.debit_receipt_coins === null) return json5({ code: "spin_debit_pending" }, 409);
  if (Number(row.win) === 0) {
    await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='settled',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status='spin_pending'").bind(row.round_id).run();
    row = await readSpin(env.DB, slug, session.authUid, row.round_id);
    return json5(settledView(row, session.coins));
  }
  const creditRequest = await requestId2("slot-credit", slug + ":" + session.authUid + ":" + row.round_id);
  const creditPayload = { kind: "slot-spin-payout", round_id: row.round_id, bet: Number(row.bet), win: Number(row.win), odds: Number(row.odds), detail: parseDetail(row.detail_json) };
  try {
    const intent = await createHostedGameWalletIntent({ db: env.DB, session, action: "credit", amount: Number(row.win), requestId: creditRequest, roundId: row.round_id, payload: creditPayload });
    await env.DB.prepare("UPDATE hosted_game_slot_spins SET credit_intent_id=?,status='credit_pending',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status IN ('spin_pending','credit_pending') AND (credit_intent_id IS NULL OR credit_intent_id=?)").bind(intent.id, row.round_id, intent.id).run();
    row = await readSpin(env.DB, slug, session.authUid, row.round_id);
    if (row.credit_intent_id !== intent.id) return json5({ code: "slot_credit_intent_conflict" }, 409);
    const receipt = await executeHostedGameWalletIntent({ db: env.DB, env, session, intentId: intent.id });
    if (receipt.status !== "complete") throw new Error("slot_credit_not_complete");
    await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='settled',credit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status='credit_pending'").bind(receipt.coins, row.round_id).run();
    row = await readSpin(env.DB, slug, session.authUid, row.round_id);
    return json5(settledView(row, receipt.replayed ? session.coins : receipt.coins));
  } catch (e) {
    return json5({ code: String(e?.message || "slot_credit_unavailable").slice(0, 100) }, 503);
  }
}
__name(stop, "stop");
async function recoverPending({ request, env, session, slug }) {
  let body;
  try { body = await request.json(); } catch { return json5({ code: "malformed_request" }, 400); }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => k !== "round_id") || typeof body.round_id !== "string" || !/^[A-Za-z0-9-]{8,100}$/.test(body.round_id)) return json5({ code: "invalid_recovery_request" }, 400);
  let row = await readSpin(env.DB, slug, session.authUid, body.round_id);
  if (!row || row.room_id !== session.roomId || row.table_id !== session.tableId) return json5({ code: "not_found" }, 404);
  if (row.status === "settled") return json5(settledView(row, session.coins));
  if (row.status !== "debit_pending") return json5(slotSpinView(row, session.coins, true));
  const debitRequest = await requestId2("slot-debit", slug + ":" + session.authUid + ":" + row.idempotency_key_hash);
  const debitPayload = { kind: "slot-spin", round_id: row.round_id, bet: Number(row.bet), win: Number(row.win), odds: Number(row.odds), detail: parseDetail(row.detail_json) };
  try {
    const intent = await createHostedGameWalletIntent({ db: env.DB, session, action: "debit", amount: Number(row.bet), requestId: debitRequest, roundId: row.round_id, payload: debitPayload });
    const receipt = await executeHostedGameWalletIntent({ db: env.DB, env, session, intentId: intent.id });
    if (receipt.status !== "complete") throw new Error("slot_debit_not_complete");
    await env.DB.prepare("UPDATE hosted_game_slot_spins SET status='spin_pending',debit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND status IN ('debit_pending','spin_pending')").bind(receipt.coins, row.round_id).run();
    row = await readSpin(env.DB, slug, session.authUid, row.round_id);
    return json5(slotSpinView(row, receipt.replayed ? session.coins : receipt.coins, true));
  } catch (e) { return json5({ code: String(e?.message || "slot_debit_recovery_unavailable").slice(0, 100) }, 503); }
}
__name(recoverPending, "recoverPending");
async function history(env, session, slug) {
  const rows = await env.DB.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? ORDER BY created_at DESC LIMIT 50").bind(slug, session.authUid, session.roomId, session.tableId).all();
  return (rows.results || []).map((row) => ({ roundId: row.round_id, bet: Number(row.bet), win: Number(row.win), odds: Number(row.odds), multiple: Number(row.odds), settled: row.status === "settled", detail: parseDetail(row.detail_json), at: Date.parse(row.created_at + " UTC") || Date.now() }));
}
__name(history, "history");
async function state(env, session, slug) {
  const records2 = await history(env, session, slug), rows = await env.DB.prepare("SELECT * FROM hosted_game_slot_spins WHERE game_slug=? AND auth_uid=? AND room_id=? AND table_id=? AND status<>'settled' ORDER BY created_at DESC LIMIT 1").bind(slug, session.authUid, session.roomId, session.tableId).first();
  const balance = session.coins;
  return {
    serverTime: Date.now(),
    balance: Number(balance),
    bets: slug === "star-box" ? [50, 500, 5000, 50000] : [10, 50, 100, 500],
    recent: records2.filter((x) => x.settled).slice(0, 20),
    history: records2.filter((x) => x.settled).slice(0, 20).map((x) => ({ roundId: x.roundId, result: x.detail, bet: x.bet, win: x.win, odds: x.odds, settled: true, at: x.at })),
    results: records2.filter((x) => x.settled).slice(0, 20).map((x) => ({ roundId: x.roundId, result: x.detail, bet: x.bet, win: x.win, odds: x.odds, settled: true, at: x.at })),
    pending: rows ? { roundId: rows.round_id, bet: Number(rows.bet), win: Number(rows.win), odds: Number(rows.odds), multiple: Number(rows.odds), status: rows.status, debitReceiptCoins: rows.debit_receipt_coins === null ? null : Number(rows.debit_receipt_coins), settled: false, detail: parseDetail(rows.detail_json), at: Date.parse(rows.created_at + " UTC") || Date.now() } : null,
    last: records2.find((x) => x.settled) || null,
    rank: 0,
    cooldown: 0
  };
}
__name(state, "state");
async function handleSharikaSlot({ request, env, session }) {
  const path = new URL(request.url).pathname, slug = slotSlug(path) || (SLUGS2.has(session?.gameSlug) ? session.gameSlug : null);
  if (!slug || !validSession3(session, slug)) return json5({ error: "sharika_slot_session_invalid" }, 401);
  if (!env?.DB) return json5({ error: "slot_store_unavailable" }, 503);
  try {
    const action = path.split("/").at(-1);
    const marker = "SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS";
    // The recovered shared engine calls /api/new-games/bootstrap before the slot API.
    // Resolve that request through this authenticated cookie-bound session.
    if ((path === "/api/new-games/bootstrap" || path === "/api/new-games/session-ticket") && request.method === "POST") {
      let body; try { body = await request.json(); } catch { return json5({ code: "malformed_request" }, 400); }
      const gameId = String(path.endsWith("/bootstrap") ? body?.game_id : body?.gameId || "");
      if (gameId !== slug) return json5({ code: "game_session_context_mismatch" }, 401);
      if (path.endsWith("/session-ticket")) return json5({ ticket: marker });
      const initial = body?.withState === false ? null : await state(env, session, slug);
      return json5({ session: { session_token: marker, player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName || "Sharika Player" }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName || "Sharika Player" }, balance: Number(initial?.balance ?? session.coins) || 0, currency: "COIN" }, ticket: { ticket: marker }, ...initial ? { state: initial } : {} }, 201);
    }
    if (path === "/v1/dev/launch-codes" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json5({ code: "malformed_request" }, 400);
      }
      const gameId = String(body?.game_id || "");
      if (!["slot777pro", "slot777", "star-777-pro", "star-777", "sg"].includes(gameId) || gameId.includes("777pro") && slug !== "star-777-pro" || gameId === "slot777" && slug !== "star-777") return json5({ code: "game_session_context_mismatch" }, 401);
      return json5({ launch_code: marker, expires_at: new Date(Date.now() + 9e5).toISOString() }, 201);
    }
    if (path === "/v1/sessions" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json5({ code: "malformed_request" }, 400);
      }
      const gameId = String(body?.game_id || "");
      if (body?.launch_code !== marker || !["slot777pro", "slot777", "star-777-pro", "star-777", "sg"].includes(gameId) || gameId.includes("777pro") && slug !== "star-777-pro" || gameId === "slot777" && slug !== "star-777") return json5({ code: "game_session_context_mismatch" }, 401);
      return json5({
        session_token: marker,
        player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName || "Sharika Player" }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName || "Sharika Player" },
        balance: Number(session.coins) || 0,
        currency: "COIN"
      });
    }
    if (action === "state" && request.method === "GET") return json5(await state(env, session, slug));
    if (action === "history" && request.method === "GET") return json5({ recent: await history(env, session, slug) });
    if (action === "records" && request.method === "GET") return json5({ records: await history(env, session, slug) });
    if (action === "spin" && request.method === "POST") return await spin({ request, env, session, slug });
    if (action === "stop" && request.method === "POST") return await stop({ request, env, session, slug });
    if (action === "recover" && request.method === "POST") return await recoverPending({ request, env, session, slug });
    return json5({ code: "slot_route_not_found" }, 404);
  } catch (e) {
    return json5({ code: String(e?.message || "slot_internal_error").slice(0, 100) }, 503);
  }
}
__name(handleSharikaSlot, "handleSharikaSlot");

// sharika-rocket.mjs
var assert2 = /* @__PURE__ */ __name((ok, code) => {
  if (!ok) throw new Error(code);
}, "assert");
var ROCKET_MAX_CRASH_POINT = 1e3;
var ROCKET_MAX_SLOT_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / ROCKET_MAX_CRASH_POINT);
var ROCKET_MAX_ROUND_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / ROCKET_MAX_CRASH_POINT);
function validateRocketBet({ roundId, slot, amount, idempotencyKey, phase: phase2 }) {
  assert2(typeof roundId === "string" && /^rocket-[A-Za-z0-9-]{8,100}$/.test(roundId), "invalid_rocket_round");
  assert2(Number.isInteger(slot) && [0, 1].includes(slot), "invalid_rocket_slot");
  assert2(Number.isSafeInteger(amount) && amount > 0 && amount <= ROCKET_MAX_SLOT_STAKE, "rocket_stake_limit");
  assert2(typeof idempotencyKey === "string" && /^[A-Za-z0-9:_-]{8,200}$/.test(idempotencyKey), "invalid_rocket_idempotency_key");
  assert2(phase2 === "bet", "rocket_round_locked");
  return Object.freeze({ roundId, slot, amount, idempotencyKey });
}
__name(validateRocketBet, "validateRocketBet");
function rocketMultiplier(rate, elapsedMs) {
  assert2(Number.isFinite(rate) && rate > 0 && rate <= 1, "invalid_rocket_rate");
  assert2(Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= 864e5, "invalid_rocket_elapsed");
  return Math.floor(Math.exp(rate * elapsedMs / 1e3) * 100) / 100;
}
__name(rocketMultiplier, "rocketMultiplier");
function rocketCashout({ amount, rate, elapsedMs, crashPoint: crashPoint2, phase: phase2 }) {
  assert2(Number.isSafeInteger(amount) && amount > 0 && amount <= ROCKET_MAX_SLOT_STAKE, "rocket_stake_limit");
  assert2(Number.isFinite(crashPoint2) && crashPoint2 >= 1.01 && crashPoint2 <= ROCKET_MAX_CRASH_POINT, "invalid_rocket_crash_point");
  assert2(phase2 === "run", "rocket_round_locked");
  const point = rocketMultiplier(rate, elapsedMs);
  assert2(point < crashPoint2, "rocket_already_crashed");
  const reward = Math.floor(amount * point);
  assert2(Number.isSafeInteger(reward) && reward >= 0, "rocket_payout_overflow");
  return Object.freeze({ point, reward });
}
__name(rocketCashout, "rocketCashout");
function rocketAutoCashout({ amount, target, rate, elapsedMs, crashPoint: crashPoint2, phase: phase2 }) {
  assert2(Number.isFinite(target) && target >= 1.01 && target <= 1e6, "invalid_rocket_auto_target");
  assert2(Number.isSafeInteger(amount) && amount > 0 && amount <= ROCKET_MAX_SLOT_STAKE, "rocket_stake_limit");
  assert2(phase2 === "run" || phase2 === "crashed" || phase2 === "settle", "rocket_round_locked");
  if (target >= crashPoint2) return Object.freeze({ triggered: false, reason: "target_at_or_above_crash" });
  const point = rocketMultiplier(rate, elapsedMs);
  if (point < target) return Object.freeze({ triggered: false, reason: "target_not_reached" });
  const reward = Math.floor(amount * target);
  assert2(Number.isSafeInteger(reward) && reward >= 0, "rocket_payout_overflow");
  return Object.freeze({ triggered: true, point: target, reward });
}
__name(rocketAutoCashout, "rocketAutoCashout");
function validateRocketRoundTotal(existingTotal, amount) {
  assert2(Number.isSafeInteger(existingTotal) && existingTotal >= 0, "invalid_rocket_existing_total");
  assert2(Number.isSafeInteger(amount) && amount > 0 && amount <= ROCKET_MAX_SLOT_STAKE, "rocket_stake_limit");
  assert2(existingTotal + amount <= ROCKET_MAX_ROUND_STAKE, "rocket_round_stake_limit");
  return existingTotal + amount;
}
__name(validateRocketRoundTotal, "validateRocketRoundTotal");
function rocketCrashPoint(randomWord) {
  assert2(Number.isInteger(randomWord) && randomWord >= 0 && randomWord <= 4294967295, "invalid_rocket_random_word");
  const u = (randomWord + 1) / 4294967297;
  return Math.max(1.01, Math.min(1e3, Math.floor(1 / (1 - u) * 100) / 100));
}
__name(rocketCrashPoint, "rocketCrashPoint");

// sharika-rocket-api.mjs
var SLUG4 = "star-rocket";
var JSON_HEADERS5 = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var json6 = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS5 }), "json");
var sha6 = /* @__PURE__ */ __name(async (value) => {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "sha");
var requestId3 = /* @__PURE__ */ __name(async (prefix, value) => prefix + ":" + await sha6(value), "requestId");
var validSession4 = /* @__PURE__ */ __name((s) => s && s.gameSlug === SLUG4 && ["room", "center"].includes(s.gameMode) && typeof s.authUid === "string" && typeof s.roomId === "string" && typeof s.tableId === "string" && typeof s.gameSessionToken === "string", "validSession");
var token = /* @__PURE__ */ __name(() => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""), "token");
var crashAt = /* @__PURE__ */ __name((r) => Number(r.takeoff_at) + Math.ceil(Math.log(Number(r.crash_point)) / Number(r.rate) * 1e3), "crashAt");
var phaseAt = /* @__PURE__ */ __name((r, now) => now < Number(r.takeoff_at) ? "bet" : now < crashAt(r) ? "run" : now < crashAt(r) + 4e3 ? "crashed" : "settle", "phaseAt");
async function ensureCurrentRound(db, now) {
  await db.prepare("INSERT OR IGNORE INTO hosted_game_rocket_control(game_slug,round_id,updated_at) VALUES('star-rocket',NULL,?)").bind(now).run();
  let control = await db.prepare("SELECT round_id FROM hosted_game_rocket_control WHERE game_slug='star-rocket'").first();
  let round = control?.round_id ? await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(control.round_id).first() : null;
  if (!round || now >= crashAt(round) + 4e3) {
    if (round) await db.prepare("UPDATE hosted_game_rocket_rounds SET phase='settle',updated_at=? WHERE round_id=?").bind(now, round.round_id).run();
    const id = "rocket-" + crypto.randomUUID(), word = crypto.getRandomValues(new Uint32Array(1))[0], point = rocketCrashPoint(word), takeoff = now + 8e3;
    await db.prepare("INSERT INTO hosted_game_rocket_rounds(round_id,rate,takeoff_at,crash_point,phase,created_at,updated_at) VALUES(?,0.06,?,?,'bet',CURRENT_TIMESTAMP,?)").bind(id, takeoff, point, now).run();
    await db.prepare("UPDATE hosted_game_rocket_control SET round_id=?,updated_at=? WHERE game_slug='star-rocket' AND round_id IS ?").bind(id, now, control?.round_id ?? null).run();
    control = await db.prepare("SELECT round_id FROM hosted_game_rocket_control WHERE game_slug='star-rocket'").first();
    if (control?.round_id !== id) {
      await db.prepare("DELETE FROM hosted_game_rocket_rounds WHERE round_id=? AND NOT EXISTS(SELECT 1 FROM hosted_game_rocket_control WHERE round_id=?)").bind(id, id).run();
    }
    round = await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(control.round_id).first();
  }
  if (!round) throw new Error("rocket_round_unavailable");
  const phase2 = phaseAt(round, now);
  if (round.phase !== phase2) await db.prepare("UPDATE hosted_game_rocket_rounds SET phase=?,updated_at=? WHERE round_id=?").bind(phase2, now, round.round_id).run();
  return { ...round, phase: phase2 };
}
__name(ensureCurrentRound, "ensureCurrentRound");
async function ensureDebitIntent({ db, session, row }) {
  const rid = await requestId3("rocket-bet", [SLUG4, session.authUid, row.bet_request_hash].join(":"));
  const payload = { kind: "star-rocket-bet", round_id: row.round_id, slot: Number(row.slot), amount: Number(row.amount) };
  const intent = await createHostedGameWalletIntent({ db, session, action: "debit", amount: Number(row.amount), requestId: rid, roundId: row.round_id, payload });
  if (intent.id !== row.debit_intent_id) throw new Error("rocket_debit_intent_conflict");
  return intent;
}
__name(ensureDebitIntent, "ensureDebitIntent");
async function completeDebit({ db, env, session, row }) {
  await ensureDebitIntent({ db, session, row });
  const receipt = await executeHostedGameWalletIntent({ db, env, session, intentId: row.debit_intent_id });
  if (receipt.status !== "complete") throw new Error("rocket_debit_not_complete");
  await db.prepare("UPDATE hosted_game_rocket_positions SET status='joined',debit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'").bind(receipt.coins, row.round_id, session.authUid, row.slot).run();
  return receipt;
}
__name(completeDebit, "completeDebit");
async function createCreditIntent({ db, session, row }) {
  const rid = await requestId3("rocket-cashout", [session.gameSlug, session.authUid, row.round_id, row.slot].join(":"));
  const payload = { kind: "star-rocket-cashout", round_id: row.round_id, slot: Number(row.slot), stake: Number(row.amount), point: Number(row.cashout_point), reward: Number(row.reward) };
  const intent = await createHostedGameWalletIntent({ db, session, action: "credit", amount: Number(row.reward), requestId: rid, roundId: row.round_id, payload });
  await db.prepare("UPDATE hosted_game_rocket_positions SET credit_intent_id=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='cashout_pending' AND credit_intent_id IS NULL").bind(intent.id, row.round_id, session.authUid, row.slot).run();
  const saved = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(row.round_id, session.authUid, row.slot).first();
  if (!saved || saved.credit_intent_id !== intent.id) throw new Error("rocket_credit_intent_conflict");
  return saved;
}
__name(createCreditIntent, "createCreditIntent");
async function completeCredit({ db, env, session, row }) {
  let saved = row;
  if (!saved.credit_intent_id) saved = await createCreditIntent({ db, session, row: saved });
  const receipt = await executeHostedGameWalletIntent({ db, env, session, intentId: saved.credit_intent_id });
  if (receipt.status !== "complete") throw new Error("rocket_credit_not_complete");
  await db.prepare("UPDATE hosted_game_rocket_positions SET status='cashed',credit_receipt_coins=?,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='cashout_pending'").bind(receipt.coins, saved.round_id, session.authUid, saved.slot).run();
  const result2 = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(saved.round_id, session.authUid, saved.slot).first();
  if (!result2 || result2.status !== "cashed") throw new Error("rocket_cashout_receipt_persist_failed");
  return { row: result2, receipt };
}
__name(completeCredit, "completeCredit");
async function markCashoutPending({ db, session, row, point, reward, requestHash, round, now = Date.now(), allowAfterCrash = false, cashoutType = "manual" }) {
  const end = crashAt(round);
  await db.prepare("UPDATE hosted_game_rocket_positions SET status='cashout_pending',cashout_point=?,reward=?,cashout_request_hash=?,cashout_type=?,credit_intent_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='joined' AND EXISTS(SELECT 1 FROM hosted_game_rocket_rounds r WHERE r.round_id=? AND ? >= r.takeoff_at AND (? < ? OR ?=1))").bind(point, reward, requestHash, cashoutType, row.round_id, session.authUid, row.slot, round.round_id, now, now, end, allowAfterCrash ? 1 : 0).run();
  const saved = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(row.round_id, session.authUid, row.slot).first();
  if (!saved || !["cashout_pending", "cashed"].includes(saved.status)) throw new Error("rocket_cashout_state_conflict");
  return saved;
}
__name(markCashoutPending, "markCashoutPending");
async function processPosition({ db, env, session, row, round, auto, now }) {
  let current = row, freshCoins = null;
  if (current.status === "debit_pending") {
    if (round.phase !== "bet") {
      await db.prepare("UPDATE hosted_game_rocket_positions SET status='manual_review',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'").bind(current.round_id, session.authUid, current.slot).run();
      current = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id, session.authUid, current.slot).first();
      return { row: current, freshCoins };
    }
    const receipt = await completeDebit({ db, env, session, row: current });
    if (!receipt.replayed) freshCoins = receipt.coins;
    current = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id, session.authUid, current.slot).first();
  }
  if (current.status === "cashout_pending") {
    const done = await completeCredit({ db, env, session, row: current });
    if (!done.receipt.replayed) freshCoins = done.receipt.coins;
    return { row: done.row, freshCoins };
  }
  if (current.status !== "joined") return { row: current, freshCoins };
  const enabled = !!auto?.["enabled_" + (Number(current.slot) === 0 ? "a" : "b")];
  const target = Number(auto?.["target_" + (Number(current.slot) === 0 ? "a" : "b")]);
  if (enabled && Number.isFinite(target) && target >= 1.01) {
    if (round.phase === "run") {
      const result2 = rocketAutoCashout({ amount: Number(current.amount), target, rate: Number(round.rate), elapsedMs: Math.max(0, now - Number(round.takeoff_at)), crashPoint: Number(round.crash_point), phase: "run" });
      if (result2.triggered) {
        const requestHash = await sha6("auto:" + current.round_id + ":" + session.authUid + ":" + current.slot);
        current = await markCashoutPending({ db, session, row: current, point: result2.point, reward: result2.reward, requestHash, round, now, allowAfterCrash: false, cashoutType: "auto" });
        const done = await completeCredit({ db, env, session, row: current });
        if (!done.receipt.replayed) freshCoins = done.receipt.coins;
        return { row: done.row, freshCoins };
      }
    } else if ((round.phase === "crashed" || round.phase === "settle") && target < Number(round.crash_point)) {
      const result2 = rocketAutoCashout({ amount: Number(current.amount), target, rate: Number(round.rate), elapsedMs: Math.max(0, crashAt(round) - Number(round.takeoff_at)), crashPoint: Number(round.crash_point), phase: round.phase });
      if (result2.triggered) {
        const requestHash = await sha6("auto:" + current.round_id + ":" + session.authUid + ":" + current.slot);
        current = await markCashoutPending({ db, session, row: current, point: target, reward: Math.floor(Number(current.amount) * target), requestHash, round, now, allowAfterCrash: true, cashoutType: "auto" });
        const done = await completeCredit({ db, env, session, row: current });
        if (!done.receipt.replayed) freshCoins = done.receipt.coins;
        return { row: done.row, freshCoins };
      }
    }
  }
  if (round.phase === "crashed" || round.phase === "settle") {
    await db.prepare("UPDATE hosted_game_rocket_positions SET status='lost',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='joined'").bind(current.round_id, session.authUid, current.slot).run();
    current = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(current.round_id, session.authUid, current.slot).first();
  }
  return { row: current, freshCoins };
}
__name(processPosition, "processPosition");
async function settleOpenPositions({ db, env, session, now }) {
  const q = await db.prepare("SELECT p.*,r.rate,r.takeoff_at,r.crash_point,r.phase round_phase FROM hosted_game_rocket_positions p JOIN hosted_game_rocket_rounds r ON r.round_id=p.round_id WHERE p.auth_uid=? AND p.room_id=? AND p.table_id=? AND p.status IN ('debit_pending','joined','cashout_pending') ORDER BY r.takeoff_at ASC LIMIT 25").bind(session.authUid, session.roomId, session.tableId).all();
  const auto = await db.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM hosted_game_rocket_auto_settings WHERE auth_uid=? AND room_id=? AND table_id=?").bind(session.authUid, session.roomId, session.tableId).first();
  let freshCoins = null;
  for (const row of q.results || []) {
    const round = { ...row, phase: phaseAt(row, now) };
    if (row.round_phase !== round.phase) await db.prepare("UPDATE hosted_game_rocket_rounds SET phase=?,updated_at=? WHERE round_id=?").bind(round.phase, now, row.round_id).run();
    const processed = await processPosition({ db, env, session, row, round, auto, now });
    if (processed?.freshCoins !== null && processed?.freshCoins !== void 0) freshCoins = processed.freshCoins;
  }
  return { freshCoins };
}
__name(settleOpenPositions, "settleOpenPositions");
async function rocketState({ db, env, session, now = Date.now() }) {
  const round = await ensureCurrentRound(db, now);
  const settlement = await settleOpenPositions({ db, env, session, now });
  const rows = await db.prepare("SELECT slot,amount,status,cashout_point,reward,cashout_type FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? ORDER BY slot").bind(round.round_id, session.authUid).all();
  const auto = await db.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM hosted_game_rocket_auto_settings WHERE auth_uid=? AND room_id=? AND table_id=?").bind(session.authUid, session.roomId, session.tableId).first();
  const positions = [0, 1].map((slot) => {
    const x = (rows.results || []).find((v) => Number(v.slot) === slot);
    return x ? { amount: Number(x.amount), status: x.status === "joined" || x.status === "debit_pending" || x.status === "cashout_pending" || x.status === "manual_review" ? "open" : x.status === "cashed" ? "cashed" : "lost", point: x.cashout_point == null ? null : Number(x.cashout_point), reward: Number(x.reward) || 0, type: x.status === "cashed" ? x.cashout_type || "manual" : null } : { amount: 0, status: "none", point: null, reward: null, type: null };
  });
  const hist = await db.prepare("SELECT round_id,crash_point FROM hosted_game_rocket_rounds WHERE phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 12").all();
  return { server_time: now, round_id: round.round_id, phase: round.phase, take_off_at: Number(round.takeoff_at), countdown: Math.max(0, Math.ceil((Number(round.takeoff_at) - now) / 1e3)), rate: Number(round.rate), crash_point: round.phase === "crashed" || round.phase === "settle" ? Number(round.crash_point) : null, balance: Number(settlement.freshCoins ?? session.coins), currency: "SHARIKA_COINS", chips: [1e3, 5e3, 5e4, 15e4], limits: { min_target: 1.01, max_target: 1e6 }, positions, bettors: 0, auto: { enabled: [!!auto?.enabled_a, !!auto?.enabled_b], targets: [Number(auto?.target_a) || 2, Number(auto?.target_b) || 2] }, history: (hist.results || []).map((x) => ({ round_id: x.round_id, point: Number(x.crash_point) })) };
}
__name(rocketState, "rocketState");
async function activeLifecycle({ db, session }) {
  return await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1").bind(session.authUid, session.roomId, session.tableId, Date.now()).first();
}
__name(activeLifecycle, "activeLifecycle");
async function requireActiveLifecycle({ request, db, session, required = false }) {
  const supplied = request.headers.get("X-Crash-Lifecycle") || "";
  const active = await activeLifecycle({ db, session });
  if (!active) return !required;
  return !supplied || supplied === active.lifecycle;
}
__name(requireActiveLifecycle, "requireActiveLifecycle");
async function enter({ db, session }) {
  const lifecycle = token(), now = Date.now();
  await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active'").bind(session.authUid, session.roomId, session.tableId).run();
  await db.prepare("INSERT INTO hosted_game_rocket_visits(lifecycle,auth_uid,room_id,table_id,last_seen_at,expires_at,status) VALUES(?,?,?,?,?,?,'active')").bind(lifecycle, session.authUid, session.roomId, session.tableId, now, now + 864e5).run();
  return lifecycle;
}
__name(enter, "enter");
async function bootstrap({ request, db, env, session }) {
  let lifecycle = await enter({ db, session });
  const state2 = await rocketState({ db, env, session });
  const stream2 = await createStreamTicket({ db, session, lifecycle });
  return json6({ session: { session_token: "sharika-cookie-session", player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, balance: state2.balance, currency: "SHARIKA_COINS" }, lifecycle, state: state2, stream_ticket: { ticket: stream2, expires_at: new Date(Date.now() + 6e4).toISOString() } });
}
__name(bootstrap, "bootstrap");
async function createStreamTicket({ db, session, lifecycle }) {
  const active = await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE lifecycle=? AND auth_uid=? AND room_id=? AND table_id=? AND status='active' AND expires_at>?").bind(lifecycle, session.authUid, session.roomId, session.tableId, Date.now()).first();
  if (!active) throw new Error("rocket_lifecycle_closed");
  const ticket = token(), exp = Date.now() + 6e4;
  await db.prepare("INSERT INTO hosted_game_rocket_stream_tickets(ticket_hash,auth_uid,room_id,table_id,lifecycle,expires_at) VALUES(?,?,?,?,?,?)").bind(await sha6(ticket), session.authUid, session.roomId, session.tableId, lifecycle, exp).run();
  return ticket;
}
__name(createStreamTicket, "createStreamTicket");
async function stream({ request, db, env, session }) {
  const params = new URL(request.url).searchParams;
  const ticket = String(params.get("ticket") || "");
  const lifecycle = String(params.get("lifecycle") || "");
  if (!/^[a-f0-9]{64}$/.test(ticket)) return json6({ code: "invalid_stream_ticket" }, 401);
  const hash = await sha6(ticket), row = await db.prepare("SELECT * FROM hosted_game_rocket_stream_tickets WHERE ticket_hash=? AND auth_uid=? AND room_id=? AND table_id=? AND used_at IS NULL AND expires_at>?").bind(hash, session.authUid, session.roomId, session.tableId, Date.now()).first();
  if (!row || lifecycle && row.lifecycle !== lifecycle) return json6({ code: "invalid_stream_ticket" }, 401);
  const used = await db.prepare("UPDATE hosted_game_rocket_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(), hash).run();
  if (Number(used.meta?.changes ?? used.changes ?? 0) !== 1) return json6({ code: "invalid_stream_ticket" }, 401);
  let closed = false;
  const body = new ReadableStream({ start(controller) {
    const enc = new TextEncoder();
    let seq = 0, lastRound = "", lastPhase = "";
    const pump = /* @__PURE__ */ __name(async () => {
      if (closed) return;
      try {
        const visit = await db.prepare("SELECT lifecycle FROM hosted_game_rocket_visits WHERE lifecycle=? AND auth_uid=? AND status='active' AND expires_at>?").bind(row.lifecycle, session.authUid, Date.now()).first();
        if (!visit) {
          closed = true;
          controller.close();
          return;
        }
        const state2 = await rocketState({ db, env, session });
        const changed = state2.round_id !== lastRound || state2.phase !== lastPhase;
        const event = changed ? "state" : "tick", data = changed ? state2 : { server_time: state2.server_time };
        controller.enqueue(enc.encode("id: " + ++seq + "\nevent: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"));
        lastRound = state2.round_id;
        lastPhase = state2.phase;
      } catch {
        closed = true;
        try {
          controller.close();
        } catch {
        }
        return;
      }
      if (!closed) setTimeout(pump, 1e3);
    }, "pump");
    pump();
  }, cancel() {
    closed = true;
  } });
  request.signal.addEventListener("abort", () => {
    closed = true;
  });
  return new Response(body, { headers: { ...JSON_HEADERS5, "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "connection": "keep-alive" } });
}
__name(stream, "stream");
async function bet({ request, db, env, session }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json6({ code: "malformed_request" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => !["round_id", "slot", "amount"].includes(k))) return json6({ code: "invalid_bet_request" }, 400);
  const key = request.headers.get("Idempotency-Key") || "";
  let input;
  try {
    input = validateRocketBet({ roundId: String(body.round_id || ""), slot: Number(body.slot), amount: Number(body.amount), idempotencyKey: key, phase: "bet" });
  } catch (e) {
    return json6({ code: e.message }, 422);
  }
  const keyHash = await sha6(input.idempotencyKey);
  let old = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE game_slug=? AND auth_uid=? AND bet_request_hash=?").bind(SLUG4, session.authUid, keyHash).first();
  if (old) {
    if (old.round_id !== input.roundId || Number(old.slot) !== input.slot || Number(old.amount) !== input.amount || old.room_id !== session.roomId || old.table_id !== session.tableId) return json6({ code: "idempotency_key_conflict" }, 409);
    if (old.status === "manual_review") return json6({ code: "bet_needs_review" }, 409);
    try {
      if (old.status === "debit_pending") {
        const oldRound = await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(old.round_id).first();
        if (!oldRound || phaseAt(oldRound, Date.now()) !== "bet") {
          await db.prepare("UPDATE hosted_game_rocket_positions SET status='manual_review',updated_at=CURRENT_TIMESTAMP WHERE round_id=? AND auth_uid=? AND slot=? AND status='debit_pending'").bind(old.round_id, session.authUid, old.slot).run();
          return json6({ code: "round_locked" }, 409);
        }
        await completeDebit({ db, env, session, row: old });
      }
      const fresh = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(old.round_id, session.authUid, old.slot).first();
      return json6({ round_id: fresh.round_id, slot: Number(fresh.slot), amount: Number(fresh.amount), balance: session.coins, replayed: true });
    } catch (e) {
      return json6({ code: String(e?.message || "rocket_bet_unavailable").slice(0, 100) }, /insufficient|balance_low/i.test(String(e?.message)) ? 422 : 503);
    }
  }
  const round = await ensureCurrentRound(db, Date.now());
  if (round.round_id !== input.roundId || round.phase !== "bet") return json6({ code: "round_locked" }, 409);
  const occupied = await db.prepare("SELECT 1 FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(input.roundId, session.authUid, input.slot).first();
  if (occupied) return json6({ code: "position_already_joined" }, 409);
  const total = await db.prepare("SELECT COALESCE(SUM(amount),0) total FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND status IN ('debit_pending','joined','cashout_pending','cashed')").bind(input.roundId, session.authUid).first();
  try {
    validateRocketRoundTotal(Number(total?.total || 0), input.amount);
  } catch (e) {
    return json6({ code: e.message }, 422);
  }
  const rid = await requestId3("rocket-bet", [SLUG4, session.authUid, keyHash].join(":"));
  const debitIntentId = await sha6([SLUG4, session.authUid, rid].join(":"));
  await db.prepare("INSERT OR IGNORE INTO hosted_game_rocket_positions(round_id,game_slug,auth_uid,room_id,table_id,slot,amount,status,bet_request_hash,debit_intent_id) VALUES(?,?,?,?,?,?,?,'debit_pending',?,?)").bind(input.roundId, SLUG4, session.authUid, session.roomId, session.tableId, input.slot, input.amount, keyHash, debitIntentId).run();
  let saved = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(input.roundId, session.authUid, input.slot).first();
  if (!saved || saved.debit_intent_id !== debitIntentId || saved.bet_request_hash !== keyHash) return json6({ code: "position_already_joined" }, 409);
  try {
    const receipt = await completeDebit({ db, env, session, row: saved });
    saved = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND slot=?").bind(input.roundId, session.authUid, input.slot).first();
    return json6({ round_id: input.roundId, slot: input.slot, amount: input.amount, balance: receipt.replayed ? session.coins : receipt.coins, replayed: receipt.replayed });
  } catch (e) {
    return json6({ code: String(e?.message || "rocket_bet_unavailable").slice(0, 100) }, /insufficient|balance_low/i.test(String(e?.message)) ? 422 : 503);
  }
}
__name(bet, "bet");
async function cashout({ request, db, env, session }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json6({ code: "malformed_request" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => !["round_id", "slot"].includes(k)) || typeof body.round_id !== "string" || ![0, 1].includes(Number(body.slot))) return json6({ code: "invalid_cashout_request" }, 400);
  const key = request.headers.get("Idempotency-Key") || "";
  if (!/^[A-Za-z0-9:_-]{8,200}$/.test(key)) return json6({ code: "invalid_rocket_idempotency_key" }, 422);
  let row = await db.prepare("SELECT * FROM hosted_game_rocket_positions WHERE round_id=? AND auth_uid=? AND room_id=? AND table_id=? AND slot=?").bind(body.round_id, session.authUid, session.roomId, session.tableId, Number(body.slot)).first();
  if (!row) return json6({ code: "not_found" }, 404);
  if (row.status === "cashed") return json6({ round_id: row.round_id, slot: Number(row.slot), point: Number(row.cashout_point), reward: Number(row.reward), balance: session.coins, replayed: true });
  if (row.status === "cashout_pending") {
    try {
      const done = await completeCredit({ db, env, session, row });
      return json6({ round_id: done.row.round_id, slot: Number(done.row.slot), point: Number(done.row.cashout_point), reward: Number(done.row.reward), balance: done.receipt.replayed ? session.coins : done.receipt.coins, replayed: done.receipt.replayed });
    } catch (e) {
      return json6({ code: String(e?.message || "rocket_cashout_unavailable").slice(0, 100) }, 503);
    }
  }
  if (row.status !== "joined") return json6({ code: "position_not_open" }, 409);
  const round = await db.prepare("SELECT * FROM hosted_game_rocket_rounds WHERE round_id=?").bind(row.round_id).first();
  if (!round) return json6({ code: "rocket_round_unavailable" }, 503);
  const now = Date.now(), phase2 = phaseAt(round, now);
  if (phase2 !== "run") return json6({ code: "round_locked" }, 409);
  let result2;
  try {
    result2 = rocketCashout({ amount: Number(row.amount), rate: Number(round.rate), elapsedMs: Math.max(0, now - Number(round.takeoff_at)), crashPoint: Number(round.crash_point), phase: "run" });
  } catch (e) {
    return json6({ code: e.message }, 409);
  }
  const requestHash = await sha6(key);
  try {
    row = await markCashoutPending({ db, session, row, point: result2.point, reward: result2.reward, requestHash, round, now, allowAfterCrash: false, cashoutType: "manual" });
    const done = await completeCredit({ db, env, session, row });
    return json6({ round_id: done.row.round_id, slot: Number(done.row.slot), point: Number(done.row.cashout_point), reward: Number(done.row.reward), balance: done.receipt.replayed ? session.coins : done.receipt.coins, replayed: done.receipt.replayed });
  } catch (e) {
    return json6({ code: String(e?.message || "rocket_cashout_unavailable").slice(0, 100) }, 503);
  }
}
__name(cashout, "cashout");
async function autoSettings({ request, db, session }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json6({ code: "malformed_request" }, 400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((k) => !["enabled", "targets"].includes(k))) return json6({ code: "invalid_auto_settings" }, 400);
  const enabled = body.enabled, targets = body.targets;
  if (!Array.isArray(enabled) || enabled.length !== 2 || enabled.some((x) => typeof x !== "boolean") || !Array.isArray(targets) || targets.length !== 2 || targets.some((x) => typeof x !== "number" || !Number.isFinite(x) || x < 1.01 || x > 1e6))
    return json6({ code: "invalid_auto_settings" }, 422);
  await db.prepare("INSERT INTO hosted_game_rocket_auto_settings(game_slug,auth_uid,room_id,table_id,enabled_a,enabled_b,target_a,target_b,updated_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(auth_uid,room_id,table_id) DO UPDATE SET enabled_a=excluded.enabled_a,enabled_b=excluded.enabled_b,target_a=excluded.target_a,target_b=excluded.target_b,updated_at=CURRENT_TIMESTAMP").bind(SLUG4, session.authUid, session.roomId, session.tableId, enabled[0] ? 1 : 0, enabled[1] ? 1 : 0, Number(targets[0]), Number(targets[1])).run();
  return json6({ saved: true });
}
__name(autoSettings, "autoSettings");
async function history2({ db }) {
  const rows = await db.prepare("SELECT round_id,crash_point,created_at FROM hosted_game_rocket_rounds WHERE phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 50").all();
  return json6({ history: (rows.results || []).map((x) => ({ round_id: x.round_id, point: Number(x.crash_point), time: x.created_at })) });
}
__name(history2, "history");
async function records({ db, session }) {
  const rows = await db.prepare("SELECT p.round_id,p.slot,p.amount,p.reward,p.cashout_point,p.cashout_type,p.status,p.created_at,r.crash_point FROM hosted_game_rocket_positions p JOIN hosted_game_rocket_rounds r ON r.round_id=p.round_id WHERE p.auth_uid=? AND p.room_id=? AND p.table_id=? AND r.phase IN ('crashed','settle') ORDER BY r.created_at DESC LIMIT 50").bind(session.authUid, session.roomId, session.tableId).all();
  return json6({ records: (rows.results || []).map((x) => ({ round_id: x.round_id, slot: Number(x.slot), amount: Number(x.amount), reward: Number(x.reward) || 0, point: x.cashout_point == null ? null : Number(x.cashout_point), crash_point: Number(x.crash_point), time: Date.parse(x.created_at + " UTC") || null, type: x.cashout_type || null, status: x.status })) });
}
__name(records, "records");
async function legacySessionShim({ request, session, path }) {
  if (path === "/v1/dev/launch-codes" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json6({ code: "malformed_request" }, 400);
    }
    const game = String(body?.game_id || "");
    if (!["crash", "star-rocket", "sg"].includes(game)) return json6({ code: "invalid_game" }, 400);
    return json6({ launch_code: "sharika-cookie-session", expires_at: new Date(Date.now() + 6e4).toISOString() }, 201);
  }
  if (path === "/v1/sessions" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json6({ code: "malformed_request" }, 400);
    }
    if (!body || !["crash", "star-rocket", "sg"].includes(String(body.game_id || "")) || body.launch_code !== "sharika-cookie-session") return json6({ code: "invalid_session" }, 401);
    return json6({ session_token: "sharika-cookie-session", player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, balance: session.coins, currency: "SHARIKA_COINS", development: false });
  }
  return null;
}
__name(legacySessionShim, "legacySessionShim");
async function handleSharikaRocket({ request, env, session }) {
  const path = new URL(request.url).pathname;
  if (!validSession4(session)) return json6({ error: "sharika_rocket_session_invalid" }, 401);
  if (!env?.DB) return json6({ error: "rocket_store_unavailable" }, 503);
  const db = env.DB;
  try {
    // HostRoomAccess bootstraps before Rocket's own crash lifecycle API.
    if (path === "/api/new-games/bootstrap" && request.method === "POST") {
      let body; try { body = await request.json(); } catch { return json6({ code: "malformed_request" }, 400); }
      if (String(body?.game_id || "") !== SLUG4) return json6({ code: "game_session_context_mismatch" }, 401);
      const marker = "sharika-cookie-session";
      return json6({ session: { session_token: marker, player: { id: session.authUid, public_id: String(session.publicNo || ""), name: session.displayName }, profile: { userId: session.authUid, publicId: String(session.publicNo || ""), public_id: String(session.publicNo || ""), displayName: session.displayName }, balance: Number(session.coins) || 0, currency: "SHARIKA_COINS" }, ticket: { ticket: marker } }, 201);
    }
    if (path === "/api/new-games/session-ticket" && request.method === "POST") {
      let body; try { body = await request.json(); } catch { return json6({ code: "malformed_request" }, 400); }
      if (String(body?.gameId || "") !== SLUG4) return json6({ code: "game_session_context_mismatch" }, 401);
      return json6({ ticket: "sharika-cookie-session" });
    }
    if (path === "/v1/dev/launch-codes" || path === "/v1/sessions") {
      const shim = await legacySessionShim({ request, session, path });
      if (shim) return shim;
    }
    if (path === "/v1/games/crash/bootstrap" && request.method === "POST") return await bootstrap({ request, db, env, session });
    if (path === "/v1/games/crash/enter" && request.method === "POST") return json6({ lifecycle: await enter({ db, session }) });
    if (path === "/v1/games/crash/leave" && request.method === "POST") {
      const life = request.headers.get("X-Crash-Lifecycle") || "";
      if (life) {
        await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE lifecycle=? AND auth_uid=? AND room_id=? AND table_id=? AND status='active'").bind(life, session.authUid, session.roomId, session.tableId).run();
      } else {
        await db.prepare("UPDATE hosted_game_rocket_visits SET status='closed' WHERE auth_uid=? AND room_id=? AND table_id=? AND status='active'").bind(session.authUid, session.roomId, session.tableId).run();
      }
      return json6({ left: true });
    }
    if (path === "/v1/games/crash/state" && request.method === "GET") {
      if (!await requireActiveLifecycle({ request, db, session, required: true })) return json6({ code: "lifecycle_closed" }, 409);
      return json6(await rocketState({ db, env, session }));
    }
    if (path === "/v1/games/crash/bets" && request.method === "POST") {
      if (!await requireActiveLifecycle({ request, db, session, required: true })) return json6({ code: "lifecycle_closed" }, 409);
      return await bet({ request, db, env, session });
    }
    if (path === "/v1/games/crash/cashouts" && request.method === "POST") {
      if (!await requireActiveLifecycle({ request, db, session, required: true })) return json6({ code: "lifecycle_closed" }, 409);
      return await cashout({ request, db, env, session });
    }
    if (path === "/v1/games/crash/auto" && request.method === "PUT") {
      if (!await requireActiveLifecycle({ request, db, session, required: true })) return json6({ code: "lifecycle_closed" }, 409);
      return await autoSettings({ request, db, session });
    }
    if (path === "/v1/games/crash/history" && request.method === "GET") return await history2({ db });
    if (path === "/v1/games/crash/records" && request.method === "GET") return await records({ db, session });
    if (path === "/v1/stream-tickets" && request.method === "POST") {
      const supplied = request.headers.get("X-Crash-Lifecycle") || "";
      if (!await requireActiveLifecycle({ request, db, session, required: true })) return json6({ code: "lifecycle_closed" }, 409);
      const active = await activeLifecycle({ db, session });
      const life = supplied || active?.lifecycle;
      const ticket = await createStreamTicket({ db, session, lifecycle: life });
      return json6({ ticket, expires_at: new Date(Date.now() + 6e4).toISOString() });
    }
    if (path === "/v1/games/crash/stream" && request.method === "GET") return await stream({ request, db, env, session });
    return json6({ code: "rocket_route_not_found" }, 404);
  } catch (e) {
    return json6({ code: String(e?.message || "rocket_internal_error").slice(0, 120) }, 503);
  }
}
__name(handleSharikaRocket, "handleSharikaRocket");

// sharika-wallet-reconciler.mjs
var MAX_SCAN = 100;
var MIN_AGE = 5;
async function scanStaleHostedGameWalletIntents(db, { olderThanMinutes = MIN_AGE, limit = MAX_SCAN } = {}) {
  if (!db || !Number.isInteger(olderThanMinutes) || olderThanMinutes < 1 || olderThanMinutes > 1440 || !Number.isInteger(limit) || limit < 1 || limit > MAX_SCAN) throw new Error("invalid_wallet_reconciliation_scan");
  const result2 = await db.prepare(`INSERT INTO hosted_game_wallet_reviews
    (id,intent_id,game_slug,reason,first_seen_at,last_seen_at,observations,status)
    SELECT lower(hex(randomblob(32))),i.id,i.game_slug,'stale_pending',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,1,'open'
    FROM hosted_game_wallet_intents i
    WHERE i.status='pending'
      AND datetime(i.created_at)<=datetime('now',?)
    ORDER BY i.created_at ASC LIMIT ?
    ON CONFLICT(intent_id) DO UPDATE SET
      last_seen_at=CURRENT_TIMESTAMP,
      observations=hosted_game_wallet_reviews.observations+1
    WHERE hosted_game_wallet_reviews.status='open'`).bind("-" + olderThanMinutes + " minutes", limit).run();
  const rows = await db.prepare(`SELECT COUNT(*) AS count FROM hosted_game_wallet_reviews WHERE status='open'`).bind().first();
  return { scanned: Number(result2.meta?.changes ?? result2.changes ?? 0), openReviews: Number(rows?.count || 0) };
}
__name(scanStaleHostedGameWalletIntents, "scanStaleHostedGameWalletIntents");
async function listOpenHostedGameWalletReviews(db, { limit = 50 } = {}) {
  if (!db || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("invalid_wallet_reconciliation_query");
  const rows = await db.prepare(`SELECT r.id AS review_id,r.intent_id,r.game_slug,r.reason,
      r.first_seen_at,r.last_seen_at,r.observations,
      i.room_id,i.table_id,i.action,i.amount,i.request_id,i.round_id,i.created_at
    FROM hosted_game_wallet_reviews r
    JOIN hosted_game_wallet_intents i ON i.id=r.intent_id
    WHERE r.status='open'
    ORDER BY r.last_seen_at ASC LIMIT ?`).bind(limit).all();
  return rows.results || [];
}
__name(listOpenHostedGameWalletReviews, "listOpenHostedGameWalletReviews");
function reconciliationSecretMatches(request, secret) {
  if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) return false;
  const header = request.headers.get("Authorization") || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = new TextEncoder().encode(supplied), b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}
__name(reconciliationSecretMatches, "reconciliationSecretMatches");
async function handleWalletReconciliationReview({ request, env }) {
  if (!reconciliationSecretMatches(request, env.HOSTED_GAME_RECONCILIATION_SECRET))
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Allow": "GET" } });
  if (!env.DB) return new Response(JSON.stringify({ error: "database_unavailable" }), { status: 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  const url = new URL(request.url), raw = Number(url.searchParams.get("limit") || 50), limit = Number.isInteger(raw) ? Math.max(1, Math.min(100, raw)) : 50;
  const reviews = await listOpenHostedGameWalletReviews(env.DB, { limit });
  return new Response(JSON.stringify({ ok: true, count: reviews.length, reviews }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
__name(handleWalletReconciliationReview, "handleWalletReconciliationReview");

// worker.sharika-production.js
var AC = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Cache-Control": "no-store" };
var AJ = /* @__PURE__ */ __name((x, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { ...AC, "Content-Type": "application/json" } }), "AJ");
var H = /* @__PURE__ */ __name(async (s) => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}, "H");
var T = /* @__PURE__ */ __name(() => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""), "T");
async function BP(req, env) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  return env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND (s.game_slug LIKE 'star-ludo-%' OR s.game_slug LIKE 'star-domino-%' OR s.game_slug LIKE 'star-jackaroo-%')").bind(await H(h.slice(7))).first();
}
__name(BP, "BP");
var SAFE2 = [0, 8, 13, 21, 26, 34, 39, 47];
function legal(p, d, mode) {
  return p.tokens.map((v, i) => i).filter((i) => {
    const v = p.tokens[i];
    if (v >= 57) return false;
    if (v < 0) return d === 6;
    if (mode === "master" && !p.captures && v < 52) return true;
    return v + d <= 57;
  });
}
__name(legal, "legal");
function bview(m, ps, p) {
  if (m.game_slug.startsWith("star-jackaroo-")) return jkView(m, ps, p);
  if (m.game_slug.startsWith("star-domino-")) return dominoView(m, ps, p);
  return { id: m.id, gameId: m.game_slug, phase: m.phase === "running" ? "active" : m.phase, players: ps.map((x) => ({ uid: x.player_id, name: x.display_name, color: x.seat, seat: x.seat, ready: true })), state: m.state_json && m.state_json !== "{}" ? JSON.parse(m.state_json) : null, version: Number(m.version), viewerUID: p.uid, ownerUID: m.created_by, mode: m.mode };
}
__name(bview, "bview");
async function bload(env, id) {
  const m = await env.DB.prepare("SELECT * FROM board_matches WHERE id=?").bind(id).first();
  if (!m) return null;
  const q = await env.DB.prepare("SELECT mp.player_id,mp.seat,p.display_name FROM board_match_players mp JOIN players p ON p.id=mp.player_id WHERE mp.match_id=? ORDER BY mp.seat").bind(id).all();
  return { m, ps: q.results || [] };
}
__name(bload, "bload");
function bmove(st, idx, token2) {
  const player = st.players[idx], from = player.tokens[token2], d = Number(st.dice);
  let to = st.mode === "master" && !player.captures && from >= 0 && from < 52 ? (from + d) % 52 : from < 0 ? 0 : from + d;
  if (to > 57) throw new Error("Cannot overshoot home");
  player.tokens[token2] = to;
  const track = (player.color * 13 + to) % 52;
  let capture = false;
  if (to < 52 && !SAFE2.includes(track)) {
    for (const enemy of st.players) {
      if (enemy.uid === player.uid) continue;
      enemy.tokens.forEach((v, j) => {
        if (v >= 0 && v < 52 && (enemy.color * 13 + v) % 52 === track) {
          enemy.tokens[j] = -1;
          capture = true;
        }
      });
    }
  }
  if (capture) player.captures++;
  if (player.tokens.filter((v) => v === 57).length >= (st.mode === "classic" ? 4 : 1)) {
    st.phase = "finished";
    st.winner = player.uid;
    st.message = "Winner";
  } else if (d === 6 || capture || to === 57) {
    st.phase = "roll";
    st.dice = null;
    st.message = "Bonus turn \u2014 roll again";
  } else {
    st.phase = "roll";
    st.dice = null;
    st.message = "";
    st.turn = (st.turn + 1) % st.players.length;
  }
  st.turnEndsAt = Date.now() + 3e4;
}
__name(bmove, "bmove");
async function bauto(env, id, x) {
  if (!x || x.m.phase !== "running") return x;
  let st;
  try {
    st = JSON.parse(x.m.state_json);
  } catch {
    return x;
  }
  if (st.turnEndsAt === void 0 || st.turnEndsAt === null || Date.now() < Number(st.turnEndsAt)) return x;
  const idx = Number(st.turn);
  if (!st.players?.[idx]) return x;
  if (st.phase === "roll") {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    const d = 1 + a[0] % 6;
    st.dice = d;
    st.sixes = d === 6 ? Number(st.sixes || 0) + 1 : 0;
    if (st.sixes >= 3) {
      st.dice = null;
      st.sixes = 0;
      st.message = "Three consecutive sixes; turn lost";
      st.turn = (idx + 1) % st.players.length;
      st.phase = "roll";
      st.turnEndsAt = Date.now() + 3e4;
    } else {
      const opts = legal(st.players[idx], d, st.mode);
      if (opts.length) {
        st.phase = "move";
        st.message = "";
        bmove(st, idx, opts[0]);
      } else {
        st.dice = null;
        if (d !== 6) {
          st.turn = (idx + 1) % st.players.length;
          st.message = "No legal move; turn passed";
        } else st.message = "Bonus turn \u2014 roll again";
        st.phase = "roll";
        st.turnEndsAt = Date.now() + 3e4;
      }
    }
  } else if (st.phase === "move") {
    const opts = legal(st.players[idx], Number(st.dice), st.mode);
    if (opts.length) bmove(st, idx, opts[0]);
    else {
      st.phase = "roll";
      st.dice = null;
      st.turn = (idx + 1) % st.players.length;
      st.message = "No legal move; turn passed";
      st.turnEndsAt = Date.now() + 3e4;
    }
  } else return x;
  const phase2 = st.phase === "finished" ? "finished" : "running";
  const saved = await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase2, JSON.stringify(st), id, x.m.version).run();
  if (Number(saved.meta?.changes ?? saved.changes ?? 0) !== 1) return await bload(env, id);
  return await bload(env, id);
}
__name(bauto, "bauto");
async function dominoCommand(env, x, p, id, b) {
  const cid = String(b.id || "");
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(cid)) return AJ({ error: "Invalid command id" }, 400);
  const old = await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid, cid).first();
  if (old) return AJ(JSON.parse(old.response_json));
  if (x.m.phase !== "running") return AJ({ error: "Match not running" }, 409);
  if (Number(b.version) !== Number(x.m.version)) return AJ({ error: "Match version changed" }, 409);
  const st = JSON.parse(x.m.state_json), type = String(b.type || ""), pl = b.payload || {};
  if (st.roundFinished && !st.finished && type === "next") {
    const next = dominoNewRound(x.ps, st.totals || {}, Number(st.round) + 1);
    const res = await env.DB.prepare("UPDATE board_matches SET state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(JSON.stringify(next), id, x.m.version).run();
    if (Number(res.meta?.changes ?? res.changes ?? 0) !== 1) return AJ({ error: "Match version changed" }, 409);
    const y2 = await bload(env, id);
    return AJ(dominoView(y2.m, y2.ps, p));
  }
  if (st.finished || st.roundFinished) return AJ({ error: "Round is over" }, 409);
  if (st.turn !== p.uid) return AJ({ error: "Not your turn" }, 409);
  try {
    if (type === "play") dominoPlay(st, p.uid, String(pl.tile || ""), String(pl.side || ""), false);
    else if (type === "draw") {
      if (dominoLegal(st, p.uid).length || !st.stock.length) throw new Error("Cannot draw now");
      st.hands[p.uid].push(st.stock.pop());
      st.lastAction = { type: "draw", by: p.uid, count: 1 };
      st.turnEndsAt = Date.now() + 3e4;
      dominoRefreshCounts(st);
    } else if (type === "pass") {
      if (dominoLegal(st, p.uid).length || st.stock.length) throw new Error("Cannot pass now");
      dominoPass(st, p.uid);
    } else return AJ({ error: "Unknown command" }, 400);
  } catch (e) {
    return AJ({ error: e.message || "Invalid move" }, 422);
  }
  const saved = await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(st.finished ? "finished" : "running", JSON.stringify(st), id, x.m.version).run();
  if (Number(saved.meta?.changes ?? saved.changes ?? 0) !== 1) return AJ({ error: "Match version changed" }, 409);
  const y = await bload(env, id), view2 = dominoView(y.m, y.ps, p);
  await env.DB.prepare("INSERT OR IGNORE INTO board_match_commands(player_id,command_id,match_id,response_json) VALUES(?,?,?,?)").bind(p.uid, cid, id, JSON.stringify(view2)).run();
  return AJ(view2);
}
__name(dominoCommand, "dominoCommand");
async function dominoAuto(env, id, x) {
  if (!x || !x.m.game_slug.startsWith("star-domino-") || x.m.phase !== "running") return x;
  let st;
  try {
    st = JSON.parse(x.m.state_json);
  } catch {
    return x;
  }
  if (!dominoAutoState(st)) return x;
  const res = await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(st.finished ? "finished" : "running", JSON.stringify(st), id, x.m.version).run();
  if (Number(res.meta?.changes ?? res.changes ?? 0) !== 1) return await bload(env, id);
  return await bload(env, id);
}
__name(dominoAuto, "dominoAuto");
function dominoNewRound(ps, totals, round) {
  const deck = dominoDeck(), n = ps.length, per = n === 2 ? 7 : 5, hands = {};
  for (const p of ps) hands[p.player_id] = deck.splice(0, per);
  let opener = null, opening = null;
  for (const p of ps) for (const t of hands[p.player_id]) if (t.a === t.b && (!opening || t.a > opening.a)) {
    opening = t;
    opener = p.player_id;
  }
  if (!opening) {
    for (const p of ps) for (const t of hands[p.player_id]) if (!opening || t.a + t.b > opening.a + opening.b) {
      opening = t;
      opener = p.player_id;
    }
  }
  hands[opener] = hands[opener].filter((t) => t.id !== opening.id);
  const players = ps.map((p, i) => ({ uid: p.player_id, name: p.display_name, color: i, count: hands[p.player_id].length, pips: dominoPips(hands[p.player_id]) }));
  return { round, target: 50, turn: opener, players, totals: { ...totals }, hands, stock: deck, board: [{ ...opening }], roundFinished: false, finished: false, winners: [], reason: "", passes: 0, turnEndsAt: Date.now() + 3e4, lastAction: { type: "deal", by: opener } };
}
__name(dominoNewRound, "dominoNewRound");
function dominoFinishRound(st, reason, winnerIds) {
  st.roundFinished = true;
  st.reason = reason;
  st.winners = winnerIds;
  st.turnEndsAt = null;
  if (winnerIds.length === 1) {
    const winner = winnerIds[0], gain = st.players.filter((p) => p.uid !== winner).reduce((n, p) => n + (st.hands[p.uid] || []).reduce((a, t) => a + t.a + t.b, 0), 0);
    st.totals[winner] = (st.totals[winner] || 0) + gain;
  }
  const high = Math.max(...st.players.map((p) => st.totals[p.uid] || 0));
  if (high >= 50) {
    st.finished = true;
    st.winners = st.players.filter((p) => (st.totals[p.uid] || 0) === high).map((p) => p.uid);
  }
  dominoRefreshCounts(st);
}
__name(dominoFinishRound, "dominoFinishRound");
function dominoPass(st, uid) {
  st.passes = (st.passes || 0) + 1;
  st.lastAction = { type: "pass", by: uid };
  if (st.passes >= st.players.length) {
    const scores = st.players.map((p) => ({ uid: p.uid, pips: (st.hands[p.uid] || []).reduce((a, t) => a + t.a + t.b, 0) })), low = Math.min(...scores.map((x) => x.pips)), winners = scores.filter((x) => x.pips === low).map((x) => x.uid);
    dominoFinishRound(st, "blocked", winners);
    return;
  }
  const i = st.players.findIndex((p) => p.uid === uid);
  st.turn = st.players[(i + 1) % st.players.length].uid;
  st.turnEndsAt = Date.now() + 3e4;
}
__name(dominoPass, "dominoPass");
function dominoPlay(st, uid, tileId, side, automatic = false) {
  if (st.roundFinished || st.finished || st.turn !== uid) throw new Error("Not your turn");
  const legal2 = dominoLegal(st, uid).find((x) => x.tile === tileId);
  if (!legal2 || !legal2[side]) throw new Error("Illegal tile or side");
  const hand = st.hands[uid], at = hand.findIndex((t2) => t2.id === tileId);
  if (at < 0) throw new Error("Tile not in hand");
  let t = hand.splice(at, 1)[0];
  if (!st.board.length) st.board.push(t);
  else if (side === "right") {
    const end = st.board[st.board.length - 1].b;
    if (t.a !== end) t = { ...t, a: t.b, b: t.a };
    st.board.push(t);
  } else {
    const end = st.board[0].a;
    if (t.b !== end) t = { ...t, a: t.b, b: t.a };
    st.board.unshift(t);
  }
  st.passes = 0;
  st.lastAction = { type: "play", by: uid, tile: tileId, side, automatic };
  dominoRefreshCounts(st);
  if (!hand.length) {
    dominoFinishRound(st, "empty", [uid]);
    return;
  }
  st.turnEndsAt = Date.now() + 3e4;
  const i = st.players.findIndex((p) => p.uid === uid);
  st.turn = st.players[(i + 1) % st.players.length].uid;
}
__name(dominoPlay, "dominoPlay");
function dominoAutoState(st) {
  if (st.roundFinished || st.finished || !st.turnEndsAt || Date.now() < st.turnEndsAt) return false;
  const uid = st.turn;
  let legal2 = dominoLegal(st, uid);
  while (!legal2.length && st.stock.length) {
    st.hands[uid].push(st.stock.pop());
    legal2 = dominoLegal(st, uid);
    st.lastAction = { type: "draw", by: uid, count: 1 };
  }
  if (legal2.length) {
    const m = legal2[0];
    dominoPlay(st, uid, m.tile, m.right ? "right" : "left", true);
  } else dominoPass(st, uid);
  return true;
}
__name(dominoAutoState, "dominoAutoState");
function dominoPips(hand) {
  return hand.reduce((n, t) => n + t.a + t.b, 0);
}
__name(dominoPips, "dominoPips");
function dominoShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const r = new Uint32Array(1);
    crypto.getRandomValues(r);
    const j = r[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
__name(dominoShuffle, "dominoShuffle");
function jkShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
__name(jkShuffle, "jkShuffle");
function jkRank(c) {
  return c % 13 + 1;
}
__name(jkRank, "jkRank");
function jkSeatCell(st, seat, pos) {
  return (Number(st.boardSeats[seat]) * 19 + pos) % 76;
}
__name(jkSeatCell, "jkSeatCell");
function jkOccupied(st, seat, token2, pos) {
  if (pos < 0 || pos >= 76) return [];
  const cell = jkSeatCell(st, seat, pos), out = [];
  for (let s = 0; s < st.tokens.length; s++) for (let t = 0; t < 4; t++) {
    if (s === seat && t === token2) continue;
    const q = st.tokens[s][t];
    if (q >= 0 && q < 76 && jkSeatCell(st, s, q) === cell) out.push({ seat: s, token: t, pos: q, safe: q === 0 });
  }
  return out;
}
__name(jkOccupied, "jkOccupied");
function jkMoveTokens(st, active, seat, token2, distance, outer) {
  const ts = st.tokens.map((x) => x.slice()), from = ts[seat][token2];
  if (from < 0) return null;
  if (seat !== active && (from === 0 || from >= 76)) return null;
  if (distance === 0) return null;
  if (distance < 0 && from >= 76) return null;
  let cur = from;
  for (let step = 0; step < Math.abs(distance); step++) {
    let next;
    if (distance < 0) {
      if (cur >= 76) return null;
      next = (cur + 75) % 76;
    } else if (cur >= 76) {
      next = cur + 1;
      if (next > 79) return null;
    } else if (outer || seat !== active) {
      next = (cur + 1) % 76;
    } else if (cur === 74) {
      next = 76;
    } else if (cur === 75) {
      next = 0;
    } else next = cur + 1;
    if (next < 76) {
      const occ = jkOccupied({ ...st, tokens: ts }, seat, token2, next);
      for (const o of occ) {
        if (o.safe) return null;
        if (step < Math.abs(distance) - 1 && o.seat === seat) return null;
        if (step === Math.abs(distance) - 1) {
          ts[o.seat][o.token] = -1;
        }
      }
    } else {
      for (let s = 0; s < ts.length; s++) for (let t = 0; t < 4; t++) if (!(s === seat && t === token2) && s === seat && ts[s][t] === next) return null;
    }
    cur = next;
  }
  ts[seat][token2] = cur;
  return ts;
}
__name(jkMoveTokens, "jkMoveTokens");
function jkSpawnTokens(st, seat, token2) {
  const ts = st.tokens.map((x) => x.slice());
  if (ts[seat][token2] !== -1) return null;
  const cell = Number(st.boardSeats[seat]) * 19;
  for (let s = 0; s < ts.length; s++) for (let t = 0; t < 4; t++) {
    if (s === seat && t === token2) continue;
    const q = ts[s][t];
    if (q >= 0 && q < 76 && jkSeatCell(st, s, q) === cell) {
      if (q === 0) return null;
      ts[s][t] = -1;
    }
  }
  ts[seat][token2] = 0;
  return ts;
}
__name(jkSpawnTokens, "jkSpawnTokens");
function jkClone(st, tokens) {
  return { ...st, tokens: tokens.map((x) => x.slice()) };
}
__name(jkClone, "jkClone");
function jkLegal(st, seat) {
  const hand = st.hands[st.players[seat].uid] || [], out = [];
  const addMove = /* @__PURE__ */ __name((card, s, t, d, outer) => {
    const nt = jkMoveTokens(st, seat, s, t, d, Boolean(outer));
    if (nt) out.push({ card, action: "move", seat: s, token: t, distance: d });
  }, "addMove");
  for (const card of hand) {
    const r = jkRank(card);
    if (r === 1 || r === 13) {
      for (let t = 0; t < 4; t++) {
        const nt = jkSpawnTokens(st, seat, t);
        if (nt) out.push({ card, action: "spawn", seat, token: t });
      }
    }
    if (r === 1) {
      for (let t = 0; t < 4; t++) for (const d of [1, 11]) addMove(card, seat, t, d, false);
    } else if (r === 4) {
      for (let t = 0; t < 4; t++) addMove(card, seat, t, -4, false);
    } else if (r === 5) {
      for (let s = 0; s < st.tokens.length; s++) for (let t = 0; t < 4; t++) addMove(card, s, t, 5, s !== seat);
    } else if (r === 7) {
      for (let t = 0; t < 4; t++) addMove(card, seat, t, 7, false);
      for (let t1 = 0; t1 < 4; t1++) for (let t2 = 0; t2 < 4; t2++) {
        if (t1 === t2) continue;
        for (let d = 1; d <= 6; d++) {
          const first = jkMoveTokens(st, seat, seat, t1, d, false);
          if (!first) continue;
          const mid = jkClone(st, first), second = jkMoveTokens(mid, seat, seat, t2, 7 - d, false);
          if (second) out.push({ card, action: "split", seat, steps: [{ token: t1, distance: d }, { token: t2, distance: 7 - d }] });
        }
      }
    } else if (r === 10) {
      for (let t = 0; t < 4; t++) addMove(card, seat, t, 10, false);
      out.push({ card, action: "ban", seat });
    } else if (r === 11) {
      for (let t = 0; t < 4; t++) {
        const own = st.tokens[seat][t];
        if (own < 0 || own >= 76 || own === 0) continue;
        for (let s = 0; s < st.tokens.length; s++) {
          if (s === seat) continue;
          for (let u = 0; u < 4; u++) {
            const pos = st.tokens[s][u];
            if (pos < 0 || pos >= 76 || pos === 0) continue;
            out.push({ card, action: "swap", seat, token: t, other: { seat: s, token: u } });
          }
        }
      }
    } else if (r === 12) {
      for (let t = 0; t < 4; t++) addMove(card, seat, t, 12, false);
    } else if ([2, 3, 6, 8, 9].includes(r)) {
      for (let t = 0; t < 4; t++) addMove(card, seat, t, r, false);
    }
  }
  return out;
}
__name(jkLegal, "jkLegal");
function jkRefresh(st) {
  st.handCount = st.players.map((p) => (st.hands[p.uid] || []).length);
  st.deckCount = st.deck.length;
  st.discardTop = st.discard.length ? st.discard[st.discard.length - 1] : null;
}
__name(jkRefresh, "jkRefresh");
function jkDeal(st) {
  const all = jkShuffle(st.deck.concat(st.discard));
  st.deck = all;
  st.discard = [];
  for (const p of st.players) {
    st.hands[p.uid] = [];
    for (let i = 0; i < 4; i++) st.hands[p.uid].push(st.deck.pop());
  }
  st.round = (st.round || 1) + 1;
  st.lastPlay = null;
  st.turnEndsAt = Date.now() + 45e3;
  jkRefresh(st);
}
__name(jkDeal, "jkDeal");
function jkNext(st, from, skip) {
  const n = st.players.length;
  let next = (from + 1) % n;
  if (skip) {
    const uid = st.players[next].uid, h = st.hands[uid] || [];
    if (h.length) {
      const ix = Math.floor(Math.random() * h.length), card = h.splice(ix, 1)[0];
      st.discard.push(card);
      st.lastPlay.burned = { seat: next, card };
    }
    next = (next + 1) % n;
  }
  if (st.players.every((p) => (st.hands[p.uid] || []).length === 0)) {
    jkDeal(st);
    st.turn = next;
    st.turnEndsAt = Date.now() + 45e3;
    return;
  }
  let tries = 0;
  while (!(st.hands[st.players[next].uid] || []).length && tries < n) {
    next = (next + 1) % n;
    tries++;
  }
  st.turn = next;
  st.turnEndsAt = Date.now() + 45e3;
  jkRefresh(st);
}
__name(jkNext, "jkNext");
function jkNew(ps, round) {
  const n = ps.length, deck = jkShuffle(Array.from({ length: 52 }, (_, i) => i)), boardSeats = n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3], hands = {};
  const players = ps.map((p, i) => ({ uid: p.player_id, name: p.display_name }));
  for (const p of players) {
    hands[p.uid] = [];
    for (let i = 0; i < 4; i++) hands[p.uid].push(deck.pop());
  }
  const st = { round: round || 1, players, boardSeats, tokens: players.map(() => [-1, -1, -1, -1]), hands, deck, discard: [], discardTop: null, handCount: players.map(() => 4), deckCount: deck.length, turn: 0, turnEndsAt: Date.now() + 45e3, winner: -1, lastPlay: null, layoutUnsupported: false };
  jkRefresh(st);
  return st;
}
__name(jkNew, "jkNew");
function jkView(m, ps, p) {
  const raw = JSON.parse(m.state_json || "{}"), uid = p.uid;
  if (!raw.players) return { id: m.id, gameId: m.game_slug, phase: m.phase === "running" ? "active" : m.phase, players: ps.map((x) => ({ uid: x.player_id, name: x.display_name, color: x.seat, seat: x.seat, ready: true })), state: null, version: Number(m.version), viewerUID: p.uid, ownerUID: m.created_by, mode: "standard" };
  const seat = raw.players.findIndex((x) => x.uid === uid), state2 = { round: raw.round, players: raw.players, boardSeats: raw.boardSeats, tokens: raw.tokens, hand: raw.hands?.[uid] || [], handCount: raw.handCount, deckCount: raw.deckCount, discardTop: raw.discardTop, turn: raw.turn, turnEndsAt: raw.turnEndsAt, winner: raw.winner, lastPlay: raw.lastPlay, layoutUnsupported: Boolean(raw.layoutUnsupported), legal: seat >= 0 && raw.turn === seat && raw.winner < 0 ? jkLegal(raw, seat) : [] };
  return { id: m.id, gameId: m.game_slug, phase: m.phase === "running" ? "active" : m.phase, players: ps.map((x) => ({ uid: x.player_id, name: x.display_name, color: x.seat, seat: x.seat, ready: true })), state: state2, version: Number(m.version), viewerUID: p.uid, ownerUID: m.created_by, mode: "standard" };
}
__name(jkView, "jkView");
function jkApplyAction(st, seat, a) {
  const uid = st.players[seat].uid, h = st.hands[uid], ix = h.indexOf(Number(a.card));
  if (ix < 0) throw new Error("Card not in hand");
  const legal2 = jkLegal(st, seat);
  if (!legal2.some((x) => JSON.stringify(x) === JSON.stringify(a))) throw new Error("Illegal card action");
  h.splice(ix, 1);
  let burned = null;
  if (a.action === "spawn") {
    const ts = jkSpawnTokens(st, seat, a.token);
    if (!ts) throw new Error("Cannot spawn");
    st.tokens = ts;
  } else if (a.action === "move") {
    const ts = jkMoveTokens(st, seat, a.seat, a.token, a.distance, a.seat !== seat);
    if (!ts) throw new Error("Illegal path");
    st.tokens = ts;
  } else if (a.action === "split") {
    for (const step of a.steps) {
      const ts = jkMoveTokens(st, seat, seat, step.token, step.distance, false);
      if (!ts) throw new Error("Illegal split");
      st.tokens = ts;
    }
  } else if (a.action === "swap") {
    const x = st.tokens[a.seat][a.token], y = st.tokens[a.other.seat][a.other.token];
    if (x < 0 || x >= 76 || y < 0 || y >= 76 || x === 0 || y === 0) throw new Error("Invalid swap");
    const gx = jkSeatCell(st, a.seat, x), gy = jkSeatCell(st, a.other.seat, y);
    st.tokens[a.seat][a.token] = (gy - Number(st.boardSeats[a.seat]) * 19 + 76) % 76;
    st.tokens[a.other.seat][a.other.token] = (gx - Number(st.boardSeats[a.other.seat]) * 19 + 76) % 76;
  } else if (a.action !== "ban") throw new Error("Unknown action");
  st.discard.push(Number(a.card));
  st.lastPlay = { n: (st.lastPlay?.n || 0) + 1, seat, type: "play", play: a };
  if (st.tokens[seat].every((x) => x >= 76)) {
    st.winner = seat;
    st.turnEndsAt = null;
    jkRefresh(st);
    return;
  }
  jkNext(st, seat, a.action === "ban");
  jkRefresh(st);
}
__name(jkApplyAction, "jkApplyAction");
function jkDiscard(st, seat, card) {
  const uid = st.players[seat].uid, h = st.hands[uid], ix = h.indexOf(Number(card));
  if (ix < 0) throw new Error("Card not in hand");
  if (jkLegal(st, seat).some((x) => x.card === Number(card))) throw new Error("This card has a legal move");
  h.splice(ix, 1);
  st.discard.push(Number(card));
  st.lastPlay = { n: (st.lastPlay?.n || 0) + 1, seat, type: "discard", play: { card: Number(card) } };
  jkNext(st, seat, false);
  jkRefresh(st);
}
__name(jkDiscard, "jkDiscard");
async function jackarooCommand(env, x, p, id, b) {
  const cid = String(b.id || "");
  if (!/^[a-zA-Z0-9-]{8,100}$/.test(cid)) return AJ({ error: "Invalid command id" }, 400);
  const old = await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid, cid).first();
  if (old) return AJ(JSON.parse(old.response_json));
  if (x.m.phase !== "running") return AJ({ error: "Match not running" }, 409);
  if (Number(b.version) !== Number(x.m.version)) return AJ({ error: "Match version changed" }, 409);
  const st = JSON.parse(x.m.state_json), seat = st.players.findIndex((z) => z.uid === p.uid);
  if (seat < 0 || st.turn !== seat) return AJ({ error: "Not your turn" }, 409);
  if (st.winner >= 0) return AJ({ error: "Game finished" }, 409);
  try {
    if (b.type === "play") jkApplyAction(st, seat, b.payload || {});
    else if (b.type === "discard") jkDiscard(st, seat, b.payload?.card);
    else return AJ({ error: "Unknown command" }, 400);
  } catch (e) {
    return AJ({ error: e.message || "Invalid move" }, 422);
  }
  const phase2 = st.winner >= 0 ? "finished" : "running", saved = await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase2, JSON.stringify(st), id, x.m.version).run();
  if (Number(saved.meta?.changes ?? saved.changes ?? 0) !== 1) return AJ({ error: "Match version changed" }, 409);
  const y = await bload(env, id), view2 = jkView(y.m, y.ps, p);
  await env.DB.prepare("INSERT OR IGNORE INTO board_match_commands(player_id,command_id,match_id,response_json) VALUES(?,?,?,?)").bind(p.uid, cid, id, JSON.stringify(view2)).run();
  return AJ(view2);
}
__name(jackarooCommand, "jackarooCommand");
async function jackarooAuto(env, id, x) {
  if (!x || !x.m.game_slug.startsWith("star-jackaroo-") || x.m.phase !== "running") return x;
  let st;
  try {
    st = JSON.parse(x.m.state_json);
  } catch {
    return x;
  }
  if (!st.turnEndsAt || Date.now() < st.turnEndsAt || st.winner >= 0) return x;
  const seat = st.turn, uid = st.players[seat].uid, legal2 = jkLegal(st, seat), hand = st.hands[uid] || [];
  try {
    if (legal2.length) jkApplyAction(st, seat, legal2[0]);
    else if (hand.length) jkDiscard(st, seat, hand[0]);
    else jkNext(st, seat, false);
  } catch {
    return x;
  }
  const phase2 = st.winner >= 0 ? "finished" : "running", res = await env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase2, JSON.stringify(st), id, x.m.version).run();
  if (Number(res.meta?.changes ?? res.changes ?? 0) !== 1) return await bload(env, id);
  return await bload(env, id);
}
__name(jackarooAuto, "jackarooAuto");
function dominoDeck() {
  const a = [];
  for (let i = 0; i <= 6; i++) for (let j = i; j <= 6; j++) a.push({ id: "d" + i + j, a: i, b: j });
  return dominoShuffle(a);
}
__name(dominoDeck, "dominoDeck");
function dominoLegal(st, uid) {
  const hand = st.hands[uid] || [], board = st.board || [];
  if (!board.length) return [];
  const left = board[0].a, right = board[board.length - 1].b;
  return hand.map((t) => ({ tile: t.id, left: t.a === left || t.b === left, right: t.a === right || t.b === right })).filter((x) => x.left || x.right);
}
__name(dominoLegal, "dominoLegal");
function dominoRefreshCounts(st) {
  st.players = st.players.map((p) => {
    const h = st.hands[p.uid] || [];
    return { ...p, count: h.length, pips: dominoPips(h) };
  });
  st.totals = st.totals || {};
  for (const p of st.players) if (st.totals[p.uid] === void 0) st.totals[p.uid] = 0;
}
__name(dominoRefreshCounts, "dominoRefreshCounts");
function dominoView(m, ps, p) {
  const raw = JSON.parse(m.state_json || "{}"), uid = p.uid, hand = raw.hands?.[uid] || [], legal2 = raw.turn === uid && !raw.roundFinished && !raw.finished ? dominoLegal(raw, uid) : [];
  const state2 = { round: raw.round, target: 50, turn: raw.turn, viewer: uid, players: raw.players, totals: raw.totals, board: raw.board, anchor: 0, left: raw.board?.length ? raw.board[0].a : null, right: raw.board?.length ? raw.board[raw.board.length - 1].b : null, hand, legal: legal2, stockCount: raw.stock?.length || 0, canDraw: raw.turn === uid && !raw.roundFinished && !raw.finished && legal2.length === 0 && (raw.stock?.length || 0) > 0, canPass: raw.turn === uid && !raw.roundFinished && !raw.finished && legal2.length === 0 && (raw.stock?.length || 0) === 0, canNext: Boolean(raw.roundFinished && !raw.finished), roundFinished: Boolean(raw.roundFinished), finished: Boolean(raw.finished), winners: raw.winners || [], reason: raw.reason || "", turnEndsAt: raw.turnEndsAt || null };
  return { id: m.id, gameId: m.game_slug, phase: m.phase === "running" ? "active" : m.phase, players: ps.map((x) => ({ uid: x.player_id, name: x.display_name, color: x.seat, seat: x.seat, ready: true })), state: state2, version: Number(m.version), viewerUID: p.uid, ownerUID: m.created_by, mode: "standard" };
}
__name(dominoView, "dominoView");
async function boardAPI(req, env, u, p) {
  const path = u.pathname, parts = path.split("/").filter(Boolean);
  if (path === "/api/matches" && req.method === "GET") {
    const game = u.searchParams.get("gameId") || p.game_slug;
    if (game !== p.game_slug) return AJ({ error: "Wrong game" }, 403);
    const q = await env.DB.prepare("SELECT m.id,m.game_slug,m.phase,m.mode,m.max_players,m.created_at,COUNT(mp.player_id) n FROM board_matches m LEFT JOIN board_match_players mp ON mp.match_id=m.id WHERE m.game_slug=? AND m.phase IN ('lobby','running') GROUP BY m.id ORDER BY m.created_at DESC LIMIT 30").bind(game).all();
    return AJ({ matches: (q.results || []).map((x) => ({ id: x.id, gameId: x.game_slug, phase: x.phase === "running" ? "active" : x.phase, mode: x.mode, players: Number(x.n), maxPlayers: Number(x.max_players), createdAt: x.created_at })) });
  }
  if (path === "/api/matches" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    if (b.gameId !== p.game_slug) return AJ({ error: "Wrong game" }, 403);
    const id = crypto.randomUUID(), isDomino = p.game_slug.startsWith("star-domino-"), isJackaroo = p.game_slug.startsWith("star-jackaroo-"), mode = isDomino || isJackaroo ? "standard" : String(b.mode || "quick");
    if (!isDomino && !isJackaroo && !["quick", "classic", "master"].includes(mode)) return AJ({ error: "Invalid mode" }, 400);
    await env.DB.batch([env.DB.prepare("INSERT INTO board_matches(id,game_slug,phase,mode,max_players,state_json,created_by,room_id,table_id) VALUES(?,?,'lobby',?,4,'{}',?,?,?)").bind(id, p.game_slug, mode, p.uid, String(b.roomId || "friends"), String(b.tableId || "main")), env.DB.prepare("INSERT INTO board_match_players(match_id,player_id,seat) VALUES(?,?,0)").bind(id, p.uid)]);
    const x = await bload(env, id);
    return AJ(bview(x.m, x.ps, p), 201);
  }
  if (parts[0] === "api" && parts[1] === "matches" && parts[2]) {
    const id = parts[2], act = parts[3] || "";
    let x = await bload(env, id);
    if (!x) return AJ({ error: "Match not found" }, 404);
    if (x.m.game_slug !== p.game_slug) return AJ({ error: "Wrong game" }, 403);
    x = x.m.game_slug.startsWith("star-jackaroo-") ? await jackarooAuto(env, id, x) : x.m.game_slug.startsWith("star-domino-") ? await dominoAuto(env, id, x) : await bauto(env, id, x);
    if (req.method === "POST" && act === "join") {
      if (!x.ps.some((z) => z.player_id === p.uid)) {
        if (x.m.phase !== "lobby") return AJ({ error: "Match already started" }, 409);
        if (x.ps.length >= Number(x.m.max_players)) return AJ({ error: "Match full" }, 409);
        let seat = 0;
        while (x.ps.some((z) => Number(z.seat) === seat)) seat++;
        await env.DB.prepare("INSERT INTO board_match_players(match_id,player_id,seat) VALUES(?,?,?)").bind(id, p.uid, seat).run();
      }
      const y = await bload(env, id);
      return AJ(bview(y.m, y.ps, p));
    }
    if (req.method === "GET" && !act) return AJ(bview(x.m, x.ps, p));
    if (req.method === "POST" && act === "start") {
      let b = {};
      try {
        b = await req.json();
      } catch {
      }
      if (x.m.phase !== "lobby") return AJ({ error: "Not in lobby" }, 409);
      if (x.m.created_by !== p.uid) return AJ({ error: "Host only" }, 403);
      if (Number(b.version) !== Number(x.m.version)) return AJ({ error: "Match version changed" }, 409);
      if (x.ps.length < 2) return AJ({ error: "At least two players required" }, 409);
      if (x.m.game_slug.startsWith("star-jackaroo-")) {
        const st2 = jkNew(x.ps, 1);
        await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running", "standard", JSON.stringify(st2), id, x.m.version).run();
        const y2 = await bload(env, id);
        return AJ(bview(y2.m, y2.ps, p));
      }
      if (x.m.game_slug.startsWith("star-domino-")) {
        const st2 = dominoNewRound(x.ps, {}, 1);
        await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running", "standard", JSON.stringify(st2), id, x.m.version).run();
        const y2 = await bload(env, id);
        return AJ(bview(y2.m, y2.ps, p));
      }
      const mode = String(b.options?.mode || x.m.mode);
      if (!["quick", "classic", "master"].includes(mode)) return AJ({ error: "Invalid mode" }, 400);
      const st = { phase: "roll", mode, players: x.ps.map((z) => ({ uid: z.player_id, name: z.display_name, color: Number(z.seat), tokens: mode === "master" ? [0, -1, -1, -1] : [-1, -1, -1, -1], captures: 0 })), turn: 0, dice: null, sixes: 0, message: "", winner: null, turnEndsAt: Date.now() + 3e4 };
      await env.DB.prepare("UPDATE board_matches SET phase=?,mode=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind("running", mode, JSON.stringify(st), id, x.m.version).run();
      const y = await bload(env, id);
      return AJ(bview(y.m, y.ps, p));
    }
    if (req.method === "POST" && act === "commands") {
      let b = {};
      try {
        b = await req.json();
      } catch {
      }
      if (x.m.game_slug.startsWith("star-jackaroo-")) return await jackarooCommand(env, x, p, id, b);
      if (x.m.game_slug.startsWith("star-domino-")) return await dominoCommand(env, x, p, id, b);
      const cid = String(b.id || "");
      if (!/^[a-zA-Z0-9-]{8,100}$/.test(cid)) return AJ({ error: "Invalid command id" }, 400);
      const old = await env.DB.prepare("SELECT response_json FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid, cid).first();
      if (old) return AJ(JSON.parse(old.response_json));
      if (x.m.phase !== "running") return AJ({ error: "Match not running" }, 409);
      if (Number(b.version) !== Number(x.m.version)) return AJ({ error: "Match version changed" }, 409);
      const st = JSON.parse(x.m.state_json), idx = st.players.findIndex((z) => z.uid === p.uid);
      if (idx < 0) return AJ({ error: "Not seated" }, 403);
      if (idx !== st.turn) return AJ({ error: "Not your turn" }, 409);
      const type = String(b.type || ""), pl = b.payload || {};
      let phase2 = "running";
      if (type === "roll") {
        if (st.phase !== "roll") return AJ({ error: "Move first" }, 409);
        const d = 1 + crypto.getRandomValues(new Uint32Array(1))[0] % 6;
        st.dice = d;
        st.sixes = d === 6 ? st.sixes + 1 : 0;
        if (st.sixes >= 3) {
          st.dice = null;
          st.sixes = 0;
          st.message = "Three consecutive sixes; turn lost";
          st.turn = (st.turn + 1) % st.players.length;
        } else if (legal(st.players[idx], d, st.mode).length) {
          st.phase = "move";
          st.message = "";
        } else {
          st.dice = null;
          if (d !== 6) {
            st.turn = (st.turn + 1) % st.players.length;
            st.message = "No legal move; turn passed";
          } else st.message = "Bonus turn \u2014 roll again";
        }
        st.turnEndsAt = Date.now() + 3e4;
      } else if (type === "move") {
        if (st.phase !== "move" || !Number.isInteger(pl.token) || pl.token < 0 || pl.token > 3) return AJ({ error: "Invalid token" }, 400);
        const token2 = pl.token;
        if (!legal(st.players[idx], Number(st.dice), st.mode).includes(token2)) return AJ({ error: "Illegal move" }, 422);
        bmove(st, idx, token2);
        if (st.phase === "finished") phase2 = "finished";
      } else return AJ({ error: "Unknown command" }, 400);
      const response = { id, gameId: x.m.game_slug, phase: phase2, players: x.ps.map((z) => ({ uid: z.player_id, name: z.display_name, color: z.seat, seat: z.seat, ready: true })), state: st, version: Number(x.m.version) + 1, viewerUID: p.uid, ownerUID: x.m.created_by, mode: st.mode };
      await env.DB.batch([env.DB.prepare("UPDATE board_matches SET phase=?,state_json=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?").bind(phase2, JSON.stringify(st), id, x.m.version), env.DB.prepare("INSERT INTO board_match_commands(player_id,command_id,match_id,response_json) SELECT ?,?,?,? WHERE changes()=1").bind(p.uid, cid, id, JSON.stringify(response))]);
      const saved = await env.DB.prepare("SELECT command_id FROM board_match_commands WHERE player_id=? AND command_id=?").bind(p.uid, cid).first();
      if (!saved) {
        const latest = await bload(env, id);
        return AJ(bview(latest.m, latest.ps, p), 409);
      }
      const y = await bload(env, id);
      return AJ(bview(y.m, y.ps, p));
    }
    return AJ({ error: "Not found" }, 404);
  }
  return AJ({ error: "Not found" }, 404);
}
__name(boardAPI, "boardAPI");
function roomConfig(gameId) {
  if (gameId === "super77" || gameId === "star-77") return { slots: 3, results: 3, mult: [2, 2, 8], kind: "super77", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 32e3, revealMs: 16e3, settleMs: 26e3 };
  if (gameId === "star-tp") return { slots: 3, results: 3, mult: [3, 3, 3], kind: "teenpatti", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 2e4, settleMs: 26e3 };
  if (gameId === "star-tpjp") return { slots: 3, results: 3, mult: [2.99, 2.99, 2.99], kind: "teenpattijp", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 27e3, revealMs: 2e4, settleMs: 23e3 };
  if (gameId === "lantern") return { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45], kind: "lantern", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 18e3, settleMs: 26e3 };
  if (/^star-food$/.test(gameId)) return { slots: 8, results: 8, mult: [10, 15, 25, 45, 5, 5, 5, 5], kind: "food", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 33e3, revealMs: 21e3, settleMs: 27e3 };
  if (/^star-fruit$/.test(gameId)) return { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 10, 20, 40], kind: "fruit", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 44e3, revealMs: 21e3, settleMs: 38e3 };
  if (/^star-lion$/.test(gameId)) return { slots: 8, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45], kind: "lion", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 39e3, revealMs: 21e3, settleMs: 33e3 };
  if (/^star-monkey-[123]$/.test(gameId)) return { slots: 10, results: 8, mult: [50, 24, 14, 10, 9, 7, 5, 3, 4.3, 1.27], kind: "monkey", chips: [1e3, 5e3, 5e4, 15e4] };
  if (/^star-football-[123]$/.test(gameId)) return { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "football", chips: [1e3, 5e3, 5e4, 15e4] };
  if (/^star-racing-[123]$/.test(gameId)) return { slots: 10, results: 10, mult: [2, 5, 8, 18, 66, 50, 100, 88, 30, 20], kind: "racing", chips: [1e3, 5e3, 5e4, 15e4] };
  if (/^star-forest-[123]$/.test(gameId)) return { slots: 10, results: 8, mult: [5, 5, 5, 5, 10, 15, 25, 45, 9.7, 9.7], kind: "forest", chips: [1e3, 5e3, 5e4, 15e4] };
  if (/^star-royal-[123]$/.test(gameId) || /^star-orbit-[123]$/.test(gameId)) return { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4] };
  return { slots: 8, results: 37, mult: [36, 3, 3, 3, 2, 2, 2, 2], kind: "roulette", chips: [1e3, 5e3, 5e4, 15e4], roundMs: 3e4, revealMs: 2e4, settleMs: 26e3 };
}
__name(roomConfig, "roomConfig");
function tpHand2(cards) {
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b), flush = cards.every((c) => c.suit === cards[0].suit), trio = ranks[0] === ranks[2];
  let straight = ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1 || ranks[0] === 0 && ranks[1] === 11 && ranks[2] === 12;
  let category = trio ? 6 : straight && flush ? 5 : flush ? 4 : straight ? 3 : ranks[0] === ranks[1] || ranks[1] === ranks[2] ? 2 : 1;
  const tie = trio ? [ranks[0]] : category === 2 ? [ranks[0] === ranks[1] ? ranks[0] : ranks[2], ranks[0] === ranks[1] ? ranks[2] : ranks[0]] : ranks.slice().reverse();
  return { category, tie };
}
__name(tpHand2, "tpHand");
function tpDeal2(seed) {
  let x = seed >>> 0 || 1;
  const rnd = /* @__PURE__ */ __name(() => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  }, "rnd");
  const deck = Array.from({ length: 52 }, (_, i) => ({ rank: i % 13, suit: Math.floor(i / 13) }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rnd() % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const pokers = [0, 1, 2].map((i) => deck.slice(i * 3, i * 3 + 3)), hands = pokers.map(tpHand2);
  let best = 0;
  for (let i = 1; i < 3; i++) {
    const a = hands[i], b = hands[best];
    let cmp = a.category - b.category;
    if (!cmp) {
      for (let j = 0; j < Math.max(a.tie.length, b.tie.length); j++) {
        cmp = (a.tie[j] || 0) - (b.tie[j] || 0);
        if (cmp) break;
      }
    }
    if (cmp > 0) best = i;
  }
  const lit = hands.map((h, i) => ({ h, i })).filter((x2) => x2.h.category === hands[best].category && x2.h.tie.join(",") === hands[best].tie.join(",")).map((x2) => x2.i);
  return { main: best, lit, pokers, hand: hands[best].category };
}
__name(tpDeal2, "tpDeal");
function roomPickResult(gameId, seed) {
  const c = roomConfig(gameId);
  if (c.kind === "roulette") return seed % c.results;
  const weights = c.mult.slice(0, c.results).map((x) => 1 / Number(x)), sum = weights.reduce((a, x) => a + x, 0);
  let target = seed / 4294967296 * sum;
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i];
    if (target < 0) return i;
  }
  return weights.length - 1;
}
__name(roomPickResult, "roomPickResult");
async function roomRoundResult(env, gameId, now = Date.now()) {
  const c = roomConfig(gameId), dur = c.roundMs || 3e4, n = Math.floor(now / dur), elapsed = now - n * dur, rnd = new Uint32Array(2);
  crypto.getRandomValues(rnd);
  const deal = c.kind === "teenpatti" || c.kind === "teenpattijp" ? tpDeal2(rnd[0] ^ rnd[1]) : null, main = deal ? deal.main : roomPickResult(gameId, rnd[0]);
  let extraObj = deal ? { lit: deal.lit, pokers: deal.pokers, hand: deal.hand } : null;
  if (c.kind === "teenpattijp" && extraObj) extraObj = { ...extraObj, slot: -1, slotShow: [] };
  if (c.kind === "forest" && rnd[1] % 10 === 0) extraObj = { lit: [main, 8 + rnd[1] % 2] };
  if (c.kind === "lion") extraObj = { slot: -1 };
  const extra = extraObj ? JSON.stringify(extraObj) : null;
  await env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_rounds(game_id,round_no,result_index,result_hash,result_extra) VALUES(?,?,?,?,?)").bind(gameId, n, main, await H(gameId + ":" + n + ":" + rnd[0]), extra).run();
  const row = await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(gameId, n).first(), betMs = c.revealMs || 2e4, settleMs = c.settleMs || 26e3, phase2 = elapsed < betMs ? "bet" : elapsed < settleMs ? "reveal" : "settle", end = phase2 === "bet" ? betMs : phase2 === "reveal" ? settleMs : dur;
  let ex = null;
  try {
    ex = row.result_extra ? JSON.parse(row.result_extra) : null;
  } catch {
  }
  const lit = roomWinningSlots(Number(row.result_index), gameId, ex);
  return { n, id: String(n), phase: phase2, msLeft: Math.max(0, end - elapsed), endsAt: n * dur + end, revealAt: n * dur + betMs, settleAt: n * dur + settleMs, main: Number(row.result_index), extra: ex, lit };
}
__name(roomRoundResult, "roomRoundResult");
async function roomRoundPlayer(req, env) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  return env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND (s.game_slug LIKE 'star-royal-%' OR s.game_slug LIKE 'star-orbit-%' OR s.game_slug LIKE 'star-monkey-%' OR s.game_slug LIKE 'star-football-%' OR s.game_slug LIKE 'star-racing-%' OR s.game_slug LIKE 'star-forest-%' OR s.game_slug IN ('star-food','star-fruit','star-lion','lantern','star-77','star-tp','star-tpjp'))").bind(await H(h.slice(7))).first();
}
__name(roomRoundPlayer, "roomRoundPlayer");
function roomWinningSlots(n, gameId, extra) {
  const c = roomConfig(gameId);
  if (c.kind === "super77" || c.kind === "teenpatti" || c.kind === "teenpattijp") return extra?.lit || [n];
  if (c.kind === "food" || c.kind === "fruit" || c.kind === "lion" || c.kind === "lantern") return extra?.lit || [n];
  if (c.kind === "monkey") return n < 4 ? [n, 8] : [n, 9];
  if (c.kind === "football" || c.kind === "racing") return [n];
  if (c.kind === "forest") return extra?.lit || [n];
  if (n === 0) return [0];
  const out = [Math.floor((n - 1) / 12) + 1], reds = /* @__PURE__ */ new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  out.push(reds.has(n) ? 4 : 5, n % 2 === 0 ? 6 : 7);
  return out;
}
__name(roomWinningSlots, "roomWinningSlots");
async function roomJackpotSettle(env, r) {
  const old = await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
  if (old) {
    if (Number(old.event)) r.extra = { ...r.extra || {}, slot: 4, slotShow: [Number(r.main)], event: "jp" };
    return old;
  }
  const rows = await env.DB.prepare("SELECT player_id,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-tpjp' AND round_no=? AND slot_index=? GROUP BY player_id").bind(r.n, Number(r.main)).all();
  const mainTotal = (rows.results || []).reduce((a, x) => a + Number(x.amount), 0);
  const state2 = await env.DB.prepare("SELECT pool,grade_json,pct_json FROM star_room_jackpot_state WHERE game_id='star-tpjp'").first();
  const pool = Number(state2?.pool || 0), grades = JSON.parse(state2?.grade_json || "[10001,100000,1000000]"), pcts = JSON.parse(state2?.pct_json || "[0.1,0.3,0.5]");
  let grade = 0, pct = 0;
  if (Number(r.extra?.hand) === 6) {
    for (let i = 0; i < grades.length; i++) if (mainTotal >= Number(grades[i])) {
      grade = Number(grades[i]);
      pct = Number(pcts[i]);
    }
  }
  const event = grade > 0 && mainTotal > 0, distributable = event ? Math.floor(pool * pct) : 0;
  const shares = event ? (rows.results || []).map((x) => ({ player_id: x.player_id, main_stake: Number(x.amount), share: Math.floor(distributable * Number(x.amount) / mainTotal) })).filter((x) => x.share > 0) : [];
  const paid = shares.reduce((a, x) => a + x.share, 0), after = Math.max(0, pool - paid), winnerCount = shares.length;
  const sharesJson = JSON.stringify(shares.map((x) => ({ mainStake: x.main_stake, share: x.share })));
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO star_room_jackpot_runs(game_id,round_no,event,pool_before,paid,pool_after,main_slot,main_total,grade,pct,winners,shares_json) VALUES('star-tpjp',?,?,?,?,?,?,?,?,?,?,?)").bind(r.n, event ? 1 : 0, pool, paid, after, Number(r.main), mainTotal, grade, pct, winnerCount, sharesJson),
    env.DB.prepare("UPDATE star_room_jackpot_state SET pool=?,updated_at=CURRENT_TIMESTAMP WHERE game_id='star-tpjp' AND changes()=1").bind(after),
    ...shares.map((x) => env.DB.prepare("INSERT OR IGNORE INTO star_room_jackpot_shares(game_id,round_no,player_id,main_stake,share) VALUES('star-tpjp',?,?,?,?)").bind(r.n, x.player_id, x.main_stake, x.share)),
    env.DB.prepare("UPDATE star_room_demo_rounds SET result_extra=? WHERE game_id='star-tpjp' AND round_no=? AND EXISTS(SELECT 1 FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=? AND event=1)").bind(JSON.stringify({ ...r.extra, slot: 4, slotShow: [Number(r.main)], event: "jp" }), r.n, r.n)
  ]);
  const run = await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
  if (Number(run?.event)) r.extra = { ...r.extra || {}, slot: 4, slotShow: [Number(r.main)], event: "jp" };
  return run;
}
__name(roomJackpotSettle, "roomJackpotSettle");
async function roomSettle(env, p, r) {
  const old = await env.DB.prepare("SELECT id,stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug, p.uid, r.n).first();
  if (old) return old;
  const jackpotRun = p.game_slug === "star-tpjp" ? await roomJackpotSettle(env, r) : null;
  const q = await env.DB.prepare("SELECT slot_index,amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug, p.uid, r.n).all();
  if (!q.results?.length) return null;
  const wins = new Set(roomWinningSlots(r.main, p.game_slug, r.extra)), mult = roomConfig(p.game_slug).mult;
  let stake = 0, payout = 0;
  for (const x of q.results) {
    stake += Number(x.amount);
    if (wins.has(Number(x.slot_index))) payout += Math.floor(Number(x.amount) * mult[Number(x.slot_index)]);
  }
  const shareRow = p.game_slug === "star-tpjp" ? await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug, p.uid, r.n).first() : null;
  const jackpot = Number(shareRow?.share || 0), credit = payout + jackpot, net = credit - stake;
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_settlements(id,game_id,player_id,round_no,stake,payout,jackpot,net,balance_after) SELECT ?,?,?,?,?,?,?,?,balance+? FROM wallets WHERE player_id=?").bind(crypto.randomUUID(), p.game_slug, p.uid, r.n, stake, payout, jackpot, net, credit, p.uid),
    env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(credit, p.uid),
    env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'round_settlement',?,'Virtual room demo settlement' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, "room-settle:" + p.game_slug + ":" + r.n, credit, String(r.n), p.uid)
  ]);
  return env.DB.prepare("SELECT id,stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(p.game_slug, p.uid, r.n).first();
}
__name(roomSettle, "roomSettle");
async function roomRoundAPI(req, env, path) {
  const p = await roomRoundPlayer(req, env);
  if (!p) return AJ({ error: "Invalid or expired demo ticket" }, 401);
  if (path === "/api/room-round/state" && req.method === "GET") {
    const state2 = await roomEngineState(env, p);
    return AJ({ scope: { operator: "star-games-demo", hostRoomId: "demo-friends", gameId: p.game_slug, tableId: "main" }, state: state2 });
  }
  if (path === "/api/room-round/bets" && req.method === "POST") {
    let b;
    try {
      b = await req.json();
    } catch {
      return AJ({ error: "Invalid JSON" }, 400);
    }
    const cid = String(b.command_id || ""), rid = String(b.round_id || "");
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(cid) || !Array.isArray(b.bets) || b.bets.length < 1 || b.bets.length > roomConfig(p.game_slug).slots) return AJ({ error: "Invalid bet command" }, 400);
    const old = await env.DB.prepare("SELECT round_no,stake FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?").bind(p.uid, p.game_slug, cid).first();
    if (old) {
      const w2 = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first(), q2 = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug, p.uid, old.round_no).all(), obj2 = {};
      for (const x of q2.results || []) obj2[x.slot_index] = Number(x.amount);
      return AJ({ roundId: String(old.round_no), bets: obj2, total: Number(old.stake), balance: Number(w2.balance), replayed: true });
    }
    const r = await roomRoundResult(env, p.game_slug);
    if (r.phase !== "bet" || r.id !== rid) return AJ({ error: "This round has closed", code: 1030 }, 409);
    const bets = b.bets.map((x) => ({ slot: Number(x.slot), amount: Number(x.amount) }));
    if (!bets.every((x) => Number.isInteger(x.slot) && x.slot >= 0 && x.slot < roomConfig(p.game_slug).slots && Number.isSafeInteger(x.amount) && x.amount > 0 && x.amount <= 2e5)) return AJ({ error: "Invalid slot or amount" }, 400);
    const stake = bets.reduce((a, x) => a + x.amount, 0);
    if (stake > 4e5) return AJ({ error: "Round coin limit reached", code: 1031 }, 422);
    await env.DB.batch([env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(stake, p.uid, stake), env.DB.prepare("INSERT INTO star_room_demo_commands(player_id,game_id,command_id,round_no,stake,bets_json) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(p.uid, p.game_slug, cid, r.n, stake, JSON.stringify(bets)), ...bets.map((x) => env.DB.prepare("INSERT INTO star_room_demo_wagers(id,game_id,player_id,round_no,command_id,slot_index,amount) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?)").bind(crypto.randomUUID(), p.game_slug, p.uid, r.n, cid, x.slot, x.amount, p.uid, p.game_slug, cid)), env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'bet',?,'Virtual room demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, "room-bet:" + p.game_slug + ":" + cid, stake, String(r.n), p.uid), ...p.game_slug === "star-tpjp" ? [env.DB.prepare("UPDATE star_room_jackpot_state SET pool=pool+?,updated_at=CURRENT_TIMESTAMP WHERE game_id='star-tpjp' AND EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?)").bind(Math.floor(stake * 0.01), p.uid, p.game_slug, cid)] : []]);
    const saved = await env.DB.prepare("SELECT stake FROM star_room_demo_commands WHERE player_id=? AND game_id=? AND command_id=?").bind(p.uid, p.game_slug, cid).first();
    if (!saved) return AJ({ error: "Insufficient demo coins" }, 422);
    const q = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug, p.uid, r.n).all(), obj = {};
    for (const x of q.results || []) obj[x.slot_index] = Number(x.amount);
    const w = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
    return AJ({ roundId: String(r.n), bets: obj, total: Number(saved.stake), balance: Number(w.balance) });
  }
  if (path === "/api/room-round/records" && req.method === "GET") {
    const q = await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,jackpot,net,balance_after balance FROM star_room_demo_settlements WHERE game_id=? AND player_id=? ORDER BY round_no DESC LIMIT 20").bind(p.game_slug, p.uid).all();
    return AJ({ records: q.results || [] });
  }
  if (path === "/api/room-round/history" && req.method === "GET") {
    const dur = roomConfig(p.game_slug).roundMs || 3e4, phase2 = await roomRoundResult(env, p.game_slug), end = phase2.phase === "bet" ? phase2.n - 1 : phase2.n, start = Math.max(0, end - 19);
    for (let n = start; n <= end; n++) {
      const rnd = new Uint32Array(1);
      crypto.getRandomValues(rnd);
      const deal = p.game_slug === "star-tp" || p.game_slug === "star-tpjp" ? tpDeal2(rnd[0]) : null;
      await env.DB.prepare("INSERT OR IGNORE INTO star_room_demo_rounds(game_id,round_no,result_index,result_hash,result_extra) VALUES(?,?,?,?,?)").bind(p.game_slug, n, deal ? deal.main : roomPickResult(p.game_slug, rnd[0]), await H(p.game_slug + ":" + n + ":" + rnd[0]), deal ? JSON.stringify({ lit: deal.lit, pokers: deal.pokers, hand: deal.hand }) : null).run();
    }
    const q = end < start ? { results: [] } : await env.DB.prepare("SELECT round_no,result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no BETWEEN ? AND ? ORDER BY round_no DESC LIMIT 20").bind(p.game_slug, start, end).all();
    const results = (q.results || []).map((x) => ({ roundId: String(x.round_no), result: { main: Number(x.result_index), lit: roomWinningSlots(Number(x.result_index), p.game_slug, x.result_extra ? JSON.parse(x.result_extra) : null), ...(p.game_slug === "star-tp" || p.game_slug === "star-tpjp") && x.result_extra ? { extra: { pokers: JSON.parse(x.result_extra).pokers || [], hand: JSON.parse(x.result_extra).hand || 0, slot: p.game_slug === "star-tpjp" ? JSON.parse(x.result_extra || "{}").slot ?? -1 : void 0, slotShow: JSON.parse(x.result_extra || "{}").slotShow || [] } } : {}, ...p.game_slug.startsWith("star-orbit-") || p.game_slug.startsWith("star-royal-") ? { extra: { number: Number(x.result_index) } } : {} } }));
    return AJ({ results, history: results, last20: results });
  }
  if (path === "/api/room-round/stream-ticket" && req.method === "POST") return AJ({ error: "Polling mode" }, 404);
  return AJ({ error: "Not found" }, 404);
}
__name(roomRoundAPI, "roomRoundAPI");
async function star77State(env, p, roundNo) {
  const dur = 32e3, now = Date.now(), n = roundNo == null ? Math.floor(now / dur) : Number(roundNo);
  const r = await roomRoundResult(env, "star-77", n * dur + Math.min(31999, now - n * dur));
  const mine = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-77' AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.uid, n).all();
  const all = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id='star-77' AND round_no=? GROUP BY slot_index").bind(n).all();
  const my = Array(3).fill(0), tot = Array(3).fill(0);
  for (const x of mine.results || []) my[Number(x.slot_index)] = Number(x.amount);
  for (const x of all.results || []) tot[Number(x.slot_index)] = Number(x.amount);
  const bal = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
  const settlement = r.phase === "settle" ? await roomSettle(env, p, r) : null;
  const result2 = r.phase === "bet" ? null : { main: r.main, lit: [r.main], extra: { slot: -1 } };
  return { serverTime: Date.now(), round: { id: r.n, phase: r.phase, endsAt: r.endsAt, roundMs: 32e3, revealAt: r.revealAt, settleAt: r.settleAt, timing: { startedAt: r.start, betMs: 16e3, revealAt: 16e3, settleAt: 26e3, roundMs: 32e3 } }, balance: Number(bal?.balance || 0), myBets: my, slotTotals: tot, slotCaps: [2e5, 2e5, 2e5], chips: [50, 500, 5e3, 5e4], last20: [], online: 1, jackpot: 0, jackpotRule: null, result: result2, mySettlement: settlement ? { roundId: String(n), stake: Number(settlement.stake), payout: Number(settlement.payout), net: Number(settlement.net), balance: Number(settlement.balance_after), settled: true } : null };
}
__name(star77State, "star77State");
function slotSlugFromRequest(req) {
  const ref = req.headers.get("Referer") || "";
  const m = ref.match(/\/games\/(star-777-pro|star-777)\//);
  return m ? m[1] : "";
}
__name(slotSlugFromRequest, "slotSlugFromRequest");
function slotEngineSlug(engine) {
  return engine === "slot777" ? "star-777" : engine === "slot777pro" ? "star-777-pro" : engine === "crash" ? "star-rocket" : "";
}
__name(slotEngineSlug, "slotEngineSlug");
async function slotGamePlayer(req, env, slug) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  const row = await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(h.slice(7))).first();
  return row && (!slug || row.game_slug === slug) ? row : null;
}
__name(slotGamePlayer, "slotGamePlayer");
function slotRand(n) {
  const a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return [...a];
}
__name(slotRand, "slotRand");
function slot777Result(a) {
  const sym = [0, 1, 2, 3, 4, 5, 6, 7], grid = Array.from({ length: 9 }, (_, i) => sym[a[i] % sym.length]), row = [grid[3], grid[4], grid[5]];
  let lineOdds = 0;
  if (row[0] === row[1] && row[1] === row[2] && row[0] !== 7) lineOdds = [2, 4, 6, 8, 15, 25, 50][row[0]];
  else if (row.every((x) => [4, 5, 6].includes(x))) lineOdds = 5;
  else if (row.every((x) => [1, 2, 3].includes(x))) lineOdds = 1;
  const bonus = [];
  let chain = false, cum = 0;
  for (let i = 0; i < 3; i++) {
    const v = a[9 + i] % 100;
    const mid = v < 22 ? 8 : v < 44 ? 9 : v < 60 ? 10 : v < 72 ? 11 : v < 80 ? 12 : 13;
    if (i === 0) {
      chain = mid === 13;
      cum = chain ? 1 : [0, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 5, 10, 0][mid] || 0;
    } else if (chain) cum = Math.min(50, cum + ([0, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 5, 10, 0][mid] || 0));
    bonus.push([7, mid, 7]);
  }
  const multiple = lineOdds > 0 ? Math.min(50, lineOdds * cum) : 0;
  return { win: Math.floor(0), odds: multiple, multiple, detail: { grid, bonusReel: bonus, lineOdds, lit: lineOdds > 0 ? [3, 4, 5] : [] } };
}
__name(slot777Result, "slot777Result");
function slotProResult(a) {
  const grid = Array.from({ length: 9 }, (_, i) => a[i] % 7), lines = [[0, 1, 2], [0, 4, 8], [3, 4, 5], [6, 7, 8], [6, 4, 2]], lineDetails = [];
  for (let li = 0; li < lines.length; li++) {
    const [x, y, z] = lines[li].map((i) => grid[i]);
    if (x === y && y === z) lineDetails.push({ lineIndex: li, symbolIndex: x, matchCount: 3, mult: [1, 3, 6, 10, 20, 60, 100][x] });
    else if (x === y && x === 0) lineDetails.push({ lineIndex: li, symbolIndex: 0, matchCount: 2, mult: 0.6 });
  }
  const odds = Math.round(lineDetails.reduce((s, x) => s + x.mult, 0) * 1e6) / 1e6;
  const lit = [...new Set(lineDetails.flatMap((x) => lines[x.lineIndex].slice(0, x.matchCount)))].sort((x, y) => x - y);
  return { odds, detail: { grid, lineDetails, lit } };
}
__name(slotProResult, "slotProResult");
async function crashPlayer(req, env) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  return env.DB.prepare("SELECT s.player_id uid,p.display_name name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND s.game_slug='star-rocket'").bind(await H(h.slice(7))).first();
}
__name(crashPlayer, "crashPlayer");
function crashPoint() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  const u = (a[0] + 1) / 4294967297;
  return Math.max(1.01, Math.min(1e3, Math.floor(1 / (1 - u) * 100) / 100));
}
__name(crashPoint, "crashPoint");
async function crashFinalize(env, r) {
  const autos = await env.DB.prepare("SELECT p.player_id,p.slot,p.amount,CASE p.slot WHEN 0 THEN a.target_a ELSE a.target_b END target FROM crash_positions p JOIN crash_auto_settings a ON a.player_id=p.player_id AND a.game_id='star-rocket' WHERE p.round_id=? AND p.status='joined' AND ((p.slot=0 AND a.enabled_a=1) OR (p.slot=1 AND a.enabled_b=1))").bind(r.round_id).all();
  for (const q of autos.results || []) {
    const target = Number(q.target);
    if (!Number.isFinite(target) || target < 1.01 || target >= Number(r.crash_point)) continue;
    const reward = Math.floor(Number(q.amount) * target), key = "rocket-auto:" + r.round_id + ":" + q.player_id + ":" + q.slot;
    await env.DB.batch([
      env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(target, reward, r.round_id, q.player_id, q.slot),
      env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward, q.player_id),
      env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_auto',?,'Star Rocket auto cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), q.player_id, key, reward, r.round_id, q.player_id)
    ]);
  }
  await env.DB.prepare("UPDATE crash_positions SET status='lost' WHERE round_id=? AND status='joined'").bind(r.round_id).run();
}
__name(crashFinalize, "crashFinalize");
async function crashRound(env, now = Date.now()) {
  let ctl = await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first();
  if (!ctl) {
    await env.DB.prepare("INSERT OR IGNORE INTO crash_round_control(game_id,round_id,updated_at) VALUES('star-rocket',NULL,0)").run();
    ctl = await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first();
  }
  let r = ctl?.round_id ? await env.DB.prepare("SELECT * FROM crash_rounds WHERE round_id=?").bind(ctl.round_id).first() : null;
  let expired = !r;
  if (r) {
    const end2 = Number(r.takeoff_at) + Math.ceil(Math.log(Number(r.crash_point)) / Number(r.rate) * 1e3) + 4e3;
    expired = now > end2;
  }
  if (expired) {
    if (r) {
      await crashFinalize(env, r);
      await env.DB.prepare("UPDATE crash_rounds SET phase='settle' WHERE round_id=?").bind(r.round_id).run();
    }
    const id = "rocket-" + crypto.randomUUID(), point = crashPoint(), takeoff = now + 8e3;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO crash_rounds(round_id,game_id,phase,rate,takeoff_at,crash_point) VALUES(? ,'star-rocket','bet',0.06,?,?)").bind(id, takeoff, point),
      env.DB.prepare("UPDATE crash_round_control SET round_id=?,updated_at=? WHERE game_id='star-rocket' AND round_id IS ?").bind(id, now, ctl?.round_id ?? null)
    ]);
    ctl = await env.DB.prepare("SELECT round_id FROM crash_round_control WHERE game_id='star-rocket'").first();
    if (ctl?.round_id !== id) {
      await env.DB.prepare("DELETE FROM crash_positions WHERE round_id=?").bind(id).run();
      await env.DB.prepare("DELETE FROM crash_rounds WHERE round_id=? AND NOT EXISTS(SELECT 1 FROM crash_round_control WHERE game_id='star-rocket' AND round_id=?)").bind(id, id).run();
    }
    r = await env.DB.prepare("SELECT * FROM crash_rounds WHERE round_id=?").bind(ctl.round_id).first();
  }
  const start = Number(r.takeoff_at), end = start + Math.ceil(Math.log(Number(r.crash_point)) / Number(r.rate) * 1e3), phase2 = now < start ? "bet" : now < end ? "run" : now < end + 4e3 ? "crashed" : "settle";
  await env.DB.prepare("UPDATE crash_rounds SET phase=? WHERE round_id=?").bind(phase2, r.round_id).run();
  if (phase2 === "run") {
    const mult = Math.floor(Math.exp(Number(r.rate) * Math.max(0, now - start) / 1e3) * 100) / 100;
    const autos = await env.DB.prepare("SELECT p.player_id,p.slot,p.amount,CASE p.slot WHEN 0 THEN a.target_a ELSE a.target_b END target FROM crash_positions p JOIN crash_auto_settings a ON a.player_id=p.player_id AND a.game_id='star-rocket' WHERE p.round_id=? AND p.status='joined' AND ((p.slot=0 AND a.enabled_a=1) OR (p.slot=1 AND a.enabled_b=1))").bind(r.round_id).all();
    for (const q of autos.results || []) {
      if (mult < Number(q.target) || mult >= Number(r.crash_point)) continue;
      const reward = Math.floor(Number(q.amount) * Number(q.target)), key = "rocket-auto:" + r.round_id + ":" + q.player_id + ":" + q.slot;
      await env.DB.batch([
        env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(Number(q.target), reward, r.round_id, q.player_id, q.slot),
        env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward, q.player_id),
        env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_auto',?,'Star Rocket auto cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), q.player_id, key, reward, r.round_id, q.player_id)
      ]);
    }
  }
  if (phase2 === "crashed" || phase2 === "settle") await crashFinalize(env, r);
  return { ...r, phase: phase2, crashAt: end };
}
__name(crashRound, "crashRound");
async function crashState(env, p) {
  const now = Date.now(), r = await crashRound(env, now), w = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
  const rows = await env.DB.prepare("SELECT slot,amount,status,cashout_point,reward FROM crash_positions WHERE round_id=? AND player_id=? ORDER BY slot").bind(r.round_id, p.uid).all();
  const hist = await env.DB.prepare("SELECT round_id,crash_point FROM crash_rounds WHERE game_id='star-rocket' AND phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 12").all();
  const auto = await env.DB.prepare("SELECT enabled_a,enabled_b,target_a,target_b FROM crash_auto_settings WHERE player_id=? AND game_id='star-rocket'").bind(p.uid).first();
  const positions = [0, 1].map((i) => {
    const x = (rows.results || []).find((z) => Number(z.slot) === i);
    return x ? { amount: Number(x.amount), status: x.status === "joined" ? "open" : x.status === "cashed" ? "cashed" : "lost", point: x.cashout_point == null ? null : Number(x.cashout_point), reward: Number(x.reward) || 0, type: x.status === "cashed" ? "manual" : null } : { amount: 0, status: "none", point: null, reward: null, type: null };
  });
  return { server_time: now, round_id: r.round_id, phase: r.phase, take_off_at: Number(r.takeoff_at), countdown: Math.max(0, Math.ceil((Number(r.takeoff_at) - now) / 1e3)), rate: Number(r.rate), crash_point: r.phase === "crashed" || r.phase === "settle" ? Number(r.crash_point) : null, balance: Number(w?.balance || 0), currency: "VCOIN", chips: [1e3, 5e3, 5e4, 15e4], limits: { min_target: 1.01, max_target: 1e6 }, positions, bettors: 0, auto: { enabled: [!!auto?.enabled_a, !!auto?.enabled_b], targets: [Number(auto?.target_a) || 2, Number(auto?.target_b) || 2] }, history: (hist.results || []).map((x) => ({ round_id: x.round_id, point: Number(x.crash_point) })) };
}
__name(crashState, "crashState");
async function crashGameV1(req, env, url) {
  const path = url.pathname;
  const rocketReferer = req.headers.get("Referer") || "", rocketOrigin = req.headers.get("Origin") || "";
  if (path === "/v1/dev/launch-codes" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    if (!(b.game_id === "crash" || b.game_id === "star-rocket" || rocketReferer.includes("/games/star-rocket/"))) return null;
    const uid = crypto.randomUUID(), sid = crypto.randomUUID(), code = T(), exp = new Date(Date.now() + 864e5).toISOString().slice(0, 19).replace("T", " "), name = String(b.nickname || "Star Rocket Demo").replace(/[<>]/g, "").trim().slice(0, 24) || "Star Rocket Demo";
    await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid, name), env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid), env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,'star-rocket',?,'active',?)").bind(sid, uid, await H(code), exp), env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Star Rocket virtual demo coins')").bind(crypto.randomUUID(), uid, "rocket-demo:" + sid, sid)]);
    return AJ({ launch_code: code, expires_at: exp }, 201);
  }
  if (path === "/v1/sessions" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    if (!b.launch_code || !["crash", "star-rocket", "sg"].includes(String(b.game_id || ""))) return null;
    const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-rocket' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code))).first();
    if (!row) return null;
    return AJ({ session_token: String(b.launch_code), player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" });
  }
  if (path === "/v1/games/crash/bootstrap" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-rocket' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code || ""))).first();
    if (!row) return AJ({ code: "invalid_launch_code" }, 401);
    const now = Date.now(), life = T(), exp = now + 864e5, ticket = T(), ticketExp = now + 6e4;
    await env.DB.batch([env.DB.prepare("INSERT INTO crash_visits(lifecycle,player_id,game_id,last_seen_at,expires_at) VALUES(?,?,'star-rocket',?,?)").bind(life, row.player_id, now, exp), env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), row.player_id, life, ticketExp)]);
    const state2 = await crashState(env, { uid: row.player_id });
    return AJ({ session: { session_token: String(b.launch_code), player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" }, lifecycle: life, state: state2, stream_ticket: { ticket, expires_at: new Date(ticketExp).toISOString() } });
  }
  if (path === "/v1/sessions" && req.method === "POST") return null;
  if (path === "/v1/stream-tickets" && req.method === "POST") {
    const sp = await crashPlayer(req, env);
    if (!sp) return null;
    const v = await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE player_id=? AND game_id='star-rocket' AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1").bind(sp.uid, Date.now()).first();
    if (!v) return AJ({ code: "lifecycle_closed" }, 409);
    const ticket = T(), exp = Date.now() + 6e4;
    await env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), sp.uid, v.lifecycle, exp).run();
    return AJ({ ticket, expires_at: new Date(exp).toISOString() });
  }
  if (!path.startsWith("/v1/games/crash/")) return null;
  const streamOnly = path === "/v1/games/crash/stream" && req.method === "GET";
  const p = streamOnly ? null : await crashPlayer(req, env);
  if (!streamOnly && !p) return AJ({ code: "invalid_session" }, 401);
  if (path === "/v1/games/crash/enter" && req.method === "POST") {
    const life = T(), now = Date.now();
    await env.DB.prepare("INSERT INTO crash_visits(lifecycle,player_id,game_id,last_seen_at,expires_at) VALUES(?,?,'star-rocket',?,?)").bind(life, p.uid, now, now + 864e5).run();
    return AJ({ lifecycle: life });
  }
  if (path === "/v1/games/crash/leave" && req.method === "POST") {
    const life = req.headers.get("X-Crash-Lifecycle") || "";
    await env.DB.prepare("UPDATE crash_visits SET status='closed' WHERE lifecycle=? AND player_id=?").bind(life, p.uid).run();
    return AJ({ left: true });
  }
  if (path === "/v1/games/crash/state" && req.method === "GET") {
    const life = req.headers.get("X-Crash-Lifecycle");
    if (life) {
      const v = await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE lifecycle=? AND player_id=? AND status='active' AND expires_at>?").bind(life, p.uid, Date.now()).first();
      if (!v) return AJ({ code: "lifecycle_closed" }, 409);
    }
    return AJ(await crashState(env, p));
  }
  if (path === "/v1/stream-tickets" && req.method === "POST") {
    const v = await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE player_id=? AND game_id='star-rocket' AND status='active' AND expires_at>? ORDER BY last_seen_at DESC LIMIT 1").bind(p.uid, Date.now()).first();
    if (!v) return AJ({ code: "lifecycle_closed" }, 409);
    const ticket = T(), exp = Date.now() + 6e4;
    await env.DB.prepare("INSERT INTO crash_stream_tickets(ticket_hash,player_id,lifecycle,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), p.uid, v.lifecycle, exp).run();
    return AJ({ ticket, expires_at: new Date(exp).toISOString() });
  }
  if (path === "/v1/games/crash/stream" && req.method === "GET") {
    const ticket = String(url.searchParams.get("ticket") || ""), th = await H(ticket), v = await env.DB.prepare("SELECT player_id,lifecycle FROM crash_stream_tickets WHERE ticket_hash=? AND used_at IS NULL AND expires_at>?").bind(th, Date.now()).first();
    if (!v) return new Response("invalid stream ticket", { status: 401 });
    await env.DB.prepare("UPDATE crash_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(), th).run();
    let streamClosed = false;
    const stream2 = new ReadableStream({ start(controller) {
      const enc = new TextEncoder();
      let lastRound = "", lastPhase = "", seq = 0;
      const send = /* @__PURE__ */ __name(async () => {
        if (streamClosed) return;
        try {
          const valid = await env.DB.prepare("SELECT lifecycle FROM crash_visits WHERE lifecycle=? AND player_id=? AND status='active' AND expires_at>?").bind(v.lifecycle, v.player_id, Date.now()).first();
          if (!valid) {
            streamClosed = true;
            controller.close();
            return;
          }
          const state2 = await crashState(env, { uid: v.player_id });
          const name = state2.round_id !== lastRound || state2.phase !== lastPhase ? "state" : "tick";
          const data = name === "state" ? state2 : { server_time: Date.now() };
          controller.enqueue(enc.encode("id: " + ++seq + "\nevent: " + name + "\ndata: " + JSON.stringify(data) + "\n\n"));
          lastRound = state2.round_id;
          lastPhase = state2.phase;
        } catch (e) {
          streamClosed = true;
          try {
            controller.close();
          } catch {
          }
        }
      }, "send");
      const pump = /* @__PURE__ */ __name(async () => {
        if (streamClosed) return;
        await send();
        if (!streamClosed) setTimeout(pump, 1e3);
      }, "pump");
      pump();
    }, cancel() {
      streamClosed = true;
    } });
    return new Response(stream2, { headers: { ...AC, "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });
  }
  if (path === "/v1/games/crash/auto" && req.method === "PUT") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const en = Array.isArray(b.enabled) ? b.enabled : [false, false], tg = Array.isArray(b.targets) ? b.targets : [2, 2], a = Number(tg[0]), c = Number(tg[1]);
    if (![a, c].every((x) => Number.isFinite(x) && x >= 1.01 && x <= 1e6)) return AJ({ code: "stake_limit" }, 422);
    await env.DB.prepare("INSERT INTO crash_auto_settings(player_id,game_id,enabled_a,enabled_b,target_a,target_b) VALUES(?,'star-rocket',?,?,?,?) ON CONFLICT(player_id,game_id) DO UPDATE SET enabled_a=excluded.enabled_a,enabled_b=excluded.enabled_b,target_a=excluded.target_a,target_b=excluded.target_b,updated_at=CURRENT_TIMESTAMP").bind(p.uid, en[0] ? 1 : 0, en[1] ? 1 : 0, a, c).run();
    return AJ({ saved: true });
  }
  if (path === "/v1/games/crash/bets" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const rid = String(b.round_id || ""), slot = Number(b.slot), amount = Number(b.amount), key = String(req.headers.get("Idempotency-Key") || "");
    if (!rid || ![0, 1].includes(slot) || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1e5 || key.length < 8) return AJ({ code: "stake_limit" }, 422);
    const old = await env.DB.prepare("SELECT round_id,slot,amount FROM crash_positions WHERE player_id=? AND idempotency_key=?").bind(p.uid, key).first();
    if (old) {
      const st = await crashState(env, p);
      return AJ({ round_id: old.round_id, slot: Number(old.slot), amount: Number(old.amount), balance: st.balance, replayed: true });
    }
    const r = await crashRound(env);
    if (r.round_id !== rid || r.phase !== "bet") return AJ({ code: "round_locked" }, 409);
    const occupied = await env.DB.prepare("SELECT 1 FROM crash_positions WHERE player_id=? AND round_id=? AND slot=?").bind(p.uid, rid, slot).first();
    if (occupied) return AJ({ code: "position_already_joined" }, 409);
    const sum = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) total FROM crash_positions WHERE player_id=? AND round_id=?").bind(p.uid, rid).first();
    if (Number(sum.total) + amount > 2e5) return AJ({ code: "stake_limit" }, 422);
    const bid = crypto.randomUUID();
    await env.DB.batch([env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(amount, p.uid, amount), env.DB.prepare("INSERT INTO crash_positions(round_id,player_id,slot,amount,status,idempotency_key) SELECT ?,?,?,?,'joined',? WHERE changes()=1").bind(rid, p.uid, slot, amount, key), env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'crash_bet',?,'Star Rocket virtual demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(bid, p.uid, "rocket-bet:" + key, amount, rid, p.uid)]);
    const saved = await env.DB.prepare("SELECT amount FROM crash_positions WHERE round_id=? AND player_id=? AND slot=?").bind(rid, p.uid, slot).first();
    if (!saved) return AJ({ code: "insufficient_funds" }, 422);
    return AJ({ round_id: rid, slot, amount, balance: (await crashState(env, p)).balance });
  }
  if (path === "/v1/games/crash/cashouts" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const rid = String(b.round_id || ""), slot = Number(b.slot), key = String(req.headers.get("Idempotency-Key") || "");
    if (!rid || ![0, 1].includes(slot) || key.length < 8) return AJ({ code: "malformed_request" }, 400);
    const old = await env.DB.prepare("SELECT amount,status,cashout_point,reward FROM crash_positions WHERE round_id=? AND player_id=? AND slot=?").bind(rid, p.uid, slot).first();
    if (!old) return AJ({ code: "not_found" }, 404);
    if (old.status === "cashed") return AJ({ round_id: rid, slot, point: Number(old.cashout_point), reward: Number(old.reward), balance: (await crashState(env, p)).balance, replayed: true });
    const r = await crashRound(env), now = Date.now(), mult = Math.floor(Math.exp(Number(r.rate) * Math.max(0, now - Number(r.takeoff_at)) / 1e3) * 100) / 100;
    if (r.round_id !== rid || r.phase !== "run" || mult >= Number(r.crash_point)) return AJ({ code: "round_locked" }, 409);
    const reward = Math.floor(Number(old.amount) * mult), reqid = "rocket-cashout:" + rid + ":" + slot + ":" + p.uid;
    const upd = await env.DB.batch([env.DB.prepare("UPDATE crash_positions SET status='cashed',cashout_point=?,reward=? WHERE round_id=? AND player_id=? AND slot=? AND status='joined'").bind(mult, reward, rid, p.uid, slot), env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(reward, p.uid), env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'crash_cashout',?,'Star Rocket virtual demo cash out' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, reqid, reward, rid, p.uid)]);
    if (!upd[0]?.meta?.changes) return AJ({ code: "round_locked" }, 409);
    return AJ({ round_id: rid, slot, point: mult, reward, balance: (await crashState(env, p)).balance });
  }
  if (path === "/v1/games/crash/history" && req.method === "GET") {
    const rows = await env.DB.prepare("SELECT round_id,crash_point,created_at FROM crash_rounds WHERE game_id='star-rocket' AND phase IN ('crashed','settle') ORDER BY created_at DESC LIMIT 50").all();
    return AJ({ history: (rows.results || []).map((x) => ({ round_id: x.round_id, point: Number(x.crash_point), time: x.created_at })) });
  }
  if (path === "/v1/games/crash/records" && req.method === "GET") {
    const rows = await env.DB.prepare("SELECT p.round_id,p.amount,p.reward,p.cashout_point,r.crash_point FROM crash_positions p JOIN crash_rounds r ON r.round_id=p.round_id WHERE p.player_id=? AND r.phase IN ('crashed','settle') ORDER BY r.created_at DESC LIMIT 50").bind(p.uid).all();
    return AJ({ records: (rows.results || []).map((x) => ({ round_id: x.round_id, amount: Number(x.amount), reward: Number(x.reward) || 0, point: x.cashout_point == null ? null : Number(x.cashout_point), crash_point: Number(x.crash_point) })) });
  }
  return AJ({ code: "not_found" }, 404);
}
__name(crashGameV1, "crashGameV1");
async function slotGameV1(req, env, url) {
  const path = url.pathname;
  if (path === "/v1/dev/launch-codes" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const slug2 = b.game_id === "slot777" ? "star-777" : b.game_id === "slot777pro" ? "star-777-pro" : slotSlugFromRequest(req);
    if (!["star-777", "star-777-pro"].includes(slug2)) return null;
    const uid = crypto.randomUUID(), sid = crypto.randomUUID(), code = T(), expires = new Date(Date.now() + 864e5).toISOString().slice(0, 19).replace("T", " "), name = String(b.nickname || "Local Demo").replace(/[<>]/g, "").trim().slice(0, 24) || "Local Demo";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid, name),
      env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),
      env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?, 'active',?)").bind(sid, uid, slug2, await H(code), expires),
      env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual game demo coins')").bind(crypto.randomUUID(), uid, "slot-demo:" + sid, sid)
    ]);
    return AJ({ launch_code: code, expires_at: expires }, 201);
  }
  if (path === "/v1/sessions" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const code = String(b.launch_code || "");
    const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code)).first();
    if (!row || !["star-777", "star-777-pro"].includes(row.game_slug) || !["sg", "star-777", "star-777-pro", "star-rocket"].includes(String(b.game_id || ""))) return null;
    return AJ({ session_token: code, player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" });
  }
  const m = path.match(/^\/v1\/games\/(slot777|slot777pro|crash)\/(bootstrap|state|spin|stop|history|records)(?:\/(batch))?$/);
  if (!m) return null;
  const engine = m[1], action = m[2], slug = slotEngineSlug(engine);
  if (engine === "crash") return AJ({ code: "operator_unavailable", detail: "Star Rocket crash engine is not enabled yet" }, 501);
  if (action === "bootstrap" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const code = String(b.launch_code || "");
    const p2 = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code), slug).first();
    if (!p2) return AJ({ code: "invalid_launch_code" }, 401);
    const state2 = await slotState(env, p2, slug);
    return AJ({ session: { session_token: code, player: { id: p2.player_id, name: p2.display_name }, balance: Number(p2.balance), currency: "VCOIN" }, state: state2, stream_ticket: null });
  }
  const p = await slotGamePlayer(req, env, slug);
  if (!p) return AJ({ code: "invalid_session" }, 401);
  if (action === "state" && req.method === "GET") return AJ(await slotState(env, p, slug));
  if (action === "history" && req.method === "GET") return AJ(await slotHistory(env, p, slug));
  if (action === "records" && req.method === "GET") return AJ({ records: await slotHistory(env, p, slug).then((x) => x.recent || []) });
  if (action === "spin" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const amount = Number(b.amount), key = String(req.headers.get("Idempotency-Key") || "");
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e5 || key.length < 8 || key.length > 200) return AJ({ code: "stake_limit" }, 422);
    const old = await env.DB.prepare("SELECT round_id,bet,balance_after_bet FROM slot_spin_rounds WHERE game_id=? AND player_id=? AND idempotency_key=?").bind(slug, p.uid, key).first();
    if (old) return AJ({ roundId: old.round_id, bet: Number(old.bet), balance: Number(old.balance_after_bet), replayed: true });
    const rand2 = slotRand(20), res = engine === "slot777" ? slot777Result(rand2) : slotProResult(rand2), win = Math.floor(amount * res.odds + 0.5), roundId = crypto.randomUUID(), now = Date.now(), detail = JSON.stringify(res.detail);
    await env.DB.batch([
      env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(amount, p.uid, amount),
      env.DB.prepare("INSERT INTO slot_spin_rounds(round_id,game_id,player_id,idempotency_key,bet,win,odds,detail_json,balance_after_bet,settled,created_at) SELECT ?,?,?,?,?,?,?,?,balance,0,CURRENT_TIMESTAMP FROM wallets WHERE player_id=? AND changes()=1").bind(roundId, slug, p.uid, key, amount, win, res.odds, detail, p.uid),
      env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'spin_bet',?,'Virtual slot demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, "slot-spin:" + key, amount, roundId, p.uid)
    ]);
    const saved = await env.DB.prepare("SELECT round_id,bet,balance_after_bet FROM slot_spin_rounds WHERE game_id=? AND player_id=? AND idempotency_key=?").bind(slug, p.uid, key).first();
    if (!saved) return AJ({ code: "insufficient_funds", detail: "Insufficient virtual coins" }, 422);
    return AJ({ roundId: saved.round_id, bet: Number(saved.bet), balance: Number(saved.balance_after_bet) });
  }
  if (action === "stop" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const rid = String(b.round_id || "");
    const round = await env.DB.prepare("SELECT * FROM slot_spin_rounds WHERE round_id=? AND game_id=? AND player_id=?").bind(rid, slug, p.uid).first();
    if (!round) return AJ({ code: "not_found" }, 404);
    if (!Number(round.settled)) {
      await env.DB.batch([
        env.DB.prepare("UPDATE slot_spin_rounds SET settled=1,balance_after=(SELECT balance FROM wallets WHERE player_id=?) WHERE round_id=? AND player_id=? AND settled=0").bind(p.uid, rid, p.uid),
        env.DB.prepare("UPDATE wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND changes()=1").bind(Number(round.win), p.uid),
        env.DB.prepare("UPDATE slot_spin_rounds SET balance_after=(SELECT balance FROM wallets WHERE player_id=?) WHERE round_id=? AND player_id=? AND settled=1").bind(p.uid, rid, p.uid),
        env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'credit',?,balance,'spin_payout',?,'Virtual slot demo payout' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, "slot-payout:" + rid, Number(round.win), rid, p.uid)
      ]);
    }
    const final = await env.DB.prepare("SELECT * FROM slot_spin_rounds WHERE round_id=? AND player_id=?").bind(rid, p.uid).first();
    const bal = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
    let detail = {};
    try {
      detail = JSON.parse(final.detail_json);
    } catch {
    }
    return AJ({ roundId: rid, bet: Number(final.bet), win: Number(final.win), odds: Number(final.odds), multiple: Number(final.odds), settled: true, detail, at: Date.parse(final.created_at + " UTC") || Date.now(), balance: Number(bal.balance) });
  }
  return AJ({ code: "not_found" }, 404);
}
__name(slotGameV1, "slotGameV1");
async function slotState(env, p, slug) {
  const uid = p.player_id || p.uid;
  const rows = await env.DB.prepare("SELECT round_id,bet,win,odds,detail_json,settled,created_at FROM slot_spin_rounds WHERE game_id=? AND player_id=? ORDER BY created_at DESC LIMIT 12").bind(slug, uid).all();
  const bal = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(uid).first();
  const recent = (rows.results || []).filter((x) => Number(x.settled)).map((x) => slotRecord(x));
  const pending = (rows.results || []).find((x) => !Number(x.settled));
  return { serverTime: Date.now(), balance: Number(bal?.balance || 0), bets: slug === "star-777" ? [10, 50, 100, 500] : [10, 50, 100, 500], recent, pending: pending ? slotRecord(pending) : null, last: recent[0] || null, rank: 0, cooldown: 0 };
}
__name(slotState, "slotState");
function slotRecord(x) {
  let detail = {};
  try {
    detail = JSON.parse(x.detail_json);
  } catch {
  }
  return { roundId: x.round_id, bet: Number(x.bet), win: Number(x.win), odds: Number(x.odds), multiple: Number(x.odds), settled: !!Number(x.settled), detail, at: Date.parse(x.created_at + " UTC") || Date.now() };
}
__name(slotRecord, "slotRecord");
async function slotHistory(env, p, slug) {
  const uid = p.player_id || p.uid;
  const rows = await env.DB.prepare("SELECT round_id,bet,win,odds,detail_json,settled,created_at FROM slot_spin_rounds WHERE game_id=? AND player_id=? ORDER BY created_at DESC LIMIT 50").bind(slug, uid).all();
  return { recent: (rows.results || []).map(slotRecord) };
}
__name(slotHistory, "slotHistory");
var ROOM_GAME_ENGINES = { delicious: "star-food", superfruit: "star-fruit", superlion: "star-lion", teenpatti: "star-tp", teenpattijp: "star-tpjp", lantern: "lantern" };
async function roomEngineState(env, p) {
  const r = await roomRoundResult(env, p.game_slug), cfg = roomConfig(p.game_slug);
  const mine = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug, p.uid, r.n).all();
  const all = await env.DB.prepare("SELECT slot_index,SUM(amount) amount,COUNT(DISTINCT player_id) players FROM star_room_demo_wagers WHERE game_id=? AND round_no=? GROUP BY slot_index").bind(p.game_slug, r.n).all();
  const myBets = Array(cfg.slots).fill(0), slotTotals = Array(cfg.slots).fill(0), slotPlayers = Array(cfg.slots).fill(0);
  for (const x of mine.results || []) myBets[Number(x.slot_index)] = Number(x.amount);
  for (const x of all.results || []) {
    slotTotals[Number(x.slot_index)] = Number(x.amount);
    slotPlayers[Number(x.slot_index)] = Number(x.players);
  }
  const settlement = r.phase === "settle" ? await roomSettle(env, p, r) : null;
  const bal = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
  const wins = r.phase === "bet" ? null : roomWinningSlots(r.main, p.game_slug, r.extra);
  let jpState = null, jpRun = null, jpShare = null;
  if (p.game_slug === "star-tpjp") {
    jpState = await env.DB.prepare("SELECT pool,seed,accrual_pct,grade_json,pct_json FROM star_room_jackpot_state WHERE game_id='star-tpjp'").first();
    jpRun = await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id='star-tpjp' AND round_no=?").bind(r.n).first();
    jpShare = await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id='star-tpjp' AND player_id=? AND round_no=?").bind(p.uid, r.n).first();
  }
  let jackpotRule = null, jackpotPaid = null;
  if (jpState) jackpotRule = { accrualAt: "bet", accrualPct: Number(jpState.accrual_pct), grade: JSON.parse(jpState.grade_json), pct: JSON.parse(jpState.pct_json), shareBasis: "main", tierBasis: "slotTotal" };
  if (jpRun && Number(jpRun.paid) > 0) jackpotPaid = { pool: Number(jpRun.pool_before), paid: Number(jpRun.paid), after: Number(jpRun.pool_after), winners: Number(jpRun.winners), grade: Number(jpRun.grade), pct: Number(jpRun.pct), shareAmount: Number(jpShare?.share || 0), shares: JSON.parse(jpRun.shares_json || "[]") };
  const result2 = wins ? { main: r.main, lit: r.lit, ...r.extra || {}, ...p.game_slug === "star-tp" || p.game_slug === "star-tpjp" ? { extra: { pokers: r.extra?.pokers || [], hand: r.extra?.hand || 0, slot: p.game_slug === "star-tpjp" ? Number(r.extra?.slot ?? -1) : void 0, slotShow: r.extra?.slotShow || [] } } : {}, ...p.game_slug.startsWith("star-orbit-") || p.game_slug.startsWith("star-royal-") ? { extra: { number: r.main } } : {} } : null;
  return { serverTime: Date.now(), round: { id: r.id, phase: r.phase, msLeft: r.msLeft, endsAt: r.endsAt, revealAt: r.revealAt, settleAt: r.settleAt, roundMs: cfg.roundMs || 3e4 }, result: result2, profile: { userId: p.uid, displayName: p.name }, balance: Number(bal?.balance || 0), myBets, myTotal: myBets.reduce((a, x) => a + x, 0), slotTotals, slotPlayers, slotCaps: Array(cfg.slots).fill(Math.min(Math.floor(Number.MAX_SAFE_INTEGER / 45), currentBalance)), chips: cfg.chips || [1e3, 5e3, 5e4, 15e4], chipValues: cfg.chips || [1e3, 5e3, 5e4, 15e4], online: 1, jackpot: Number(jpState?.pool || 0), jackpotSeed: Number(jpState?.seed || 0), jackpotRule, jackpotPaid, mySettlement: settlement ? { roundId: r.id, stake: Number(settlement.stake), payout: Number(settlement.payout), jackpot: Number(settlement.jackpot || 0), net: Number(settlement.net), balance: Number(settlement.balance_after), settled: true } : null, settlementRecords: [] };
}
__name(roomEngineState, "roomEngineState");
async function roomGamesV1(req, env, url) {
  const path = url.pathname, map = ROOM_GAME_ENGINES, slugs = Object.values(map);
  if (path === "/v1/stream-tickets" && req.method === "POST") {
    const p2 = await roomRoundPlayer(req, env);
    if (!p2 || !slugs.includes(p2.game_slug)) return null;
    const engine2 = Object.keys(map).find((k) => map[k] === p2.game_slug);
    if (!engine2) return null;
    const ticket = T(), exp = Date.now() + 6e4;
    await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), p2.uid, engine2, exp).run();
    return AJ({ ticket, expires_at: new Date(exp).toISOString() });
  }
  if (path === "/v1/dev/launch-codes" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const gameId = String(b.game_id || "");
    const ref = String(req.headers.get("Referer") || "");
    const slug2 = map[gameId] || (ref.includes("/games/lantern/") ? "lantern" : ref.includes("/games/star-tp/") ? "star-tp" : ref.includes("/games/star-tpjp/") ? "star-tpjp" : ref.includes("/games/star-fruit/") ? "star-fruit" : ref.includes("/games/star-lion/") ? "star-lion" : null);
    if (!slug2) return null;
    const uid = crypto.randomUUID(), sid = crypto.randomUUID(), code = T(), expires = new Date(Date.now() + 864e5).toISOString().slice(0, 19).replace("T", " "), name = String(b.nickname || "Game Demo").replace(/[<>]/g, "").trim().slice(0, 24) || "Game Demo";
    await env.DB.batch([env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid, name), env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid), env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?,?,?,'active',?)").bind(sid, uid, slug2, await H(code), expires), env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Free virtual game demo coins')").bind(crypto.randomUUID(), uid, "room-game-demo:" + sid, sid)]);
    return AJ({ launch_code: code, expires_at: expires }, 201);
  }
  if (path === "/v1/sessions" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const gid = String(b.game_id || "");
    if (gid !== "sg" && !slugs.includes(gid) && !Object.keys(map).includes(gid)) return null;
    const hash = await H(String(b.launch_code || ""));
    const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP AND s.game_slug IN ('star-food','star-fruit','star-lion','lantern','star-tp','star-tpjp','star-77')").bind(hash).first();
    if (!row) return null;
    if (gid === "sg" && row.game_slug !== "star-77" && row.game_slug !== "star-food" && row.game_slug !== "star-fruit" && row.game_slug !== "star-lion" && row.game_slug !== "lantern" && row.game_slug !== "star-tp" && row.game_slug !== "star-tpjp") return AJ({ code: "invalid_launch_code" }, 401);
    if (gid !== "sg" && map[gid] !== row.game_slug && gid !== row.game_slug) return AJ({ code: "invalid_launch_code" }, 401);
    return AJ({ session_token: String(b.launch_code), player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" });
  }
  const rp = path.split("/");
  if (req.method === "GET" && rp.length === 6 && rp[1] === "v1" && rp[2] === "games" && ["delicious", "superfruit", "superlion", "teenpatti", "teenpattijp", "lantern"].includes(rp[3]) && rp[4] === "rounds" && Number.isSafeInteger(Number(rp[5])) && String(Number(rp[5])) === rp[5]) {
    const engine2 = rp[3], slug2 = map[engine2], p2 = await roomRoundPlayer(req, env);
    if (!p2 || p2.game_slug !== slug2) return AJ({ code: "invalid_session" }, 401);
    const n = Number(rp[5]), cfg = roomConfig(slug2);
    let row = await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(slug2, n).first();
    if (!row) return AJ({ code: "not_found" }, 404);
    if (slug2 === "star-tpjp" && Date.now() >= (n + 1) * (cfg.roundMs || 3e4)) {
      const rr = await roomRoundResult(env, slug2, n * (cfg.roundMs || 3e4) + (cfg.roundMs || 3e4) - 1);
      await roomSettle(env, p2, rr);
      row = await env.DB.prepare("SELECT result_index,result_extra FROM star_room_demo_rounds WHERE game_id=? AND round_no=?").bind(slug2, n).first();
    }
    let extra = null;
    try {
      extra = row.result_extra ? JSON.parse(row.result_extra) : null;
    } catch {
    }
    const main = Number(row.result_index), lit = roomWinningSlots(main, slug2, extra);
    const betRows = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(slug2, p2.uid, n).all();
    const bets = Array(cfg.slots).fill(0);
    for (const x of betRows.results || []) bets[Number(x.slot_index)] = Number(x.amount);
    const st = await env.DB.prepare("SELECT stake,payout,jackpot,net,balance_after FROM star_room_demo_settlements WHERE game_id=? AND player_id=? AND round_no=?").bind(slug2, p2.uid, n).first();
    const wallet = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p2.uid).first();
    const pc = await env.DB.prepare("SELECT COUNT(DISTINCT player_id) n FROM star_room_demo_wagers WHERE game_id=? AND round_no=?").bind(slug2, n).first();
    const run = slug2 === "star-tpjp" ? await env.DB.prepare("SELECT * FROM star_room_jackpot_runs WHERE game_id=? AND round_no=?").bind(slug2, n).first() : null;
    const shareRow = slug2 === "star-tpjp" ? await env.DB.prepare("SELECT share FROM star_room_jackpot_shares WHERE game_id=? AND player_id=? AND round_no=?").bind(slug2, p2.uid, n).first() : null;
    const stake = Number(st?.stake ?? bets.reduce((a, v) => a + v, 0)), payout = Number(st?.payout ?? 0), myJackpot = Number(shareRow?.share ?? st?.jackpot ?? 0), balance = Number(st?.balance_after ?? wallet?.balance ?? 0);
    const result2 = { main, lit, ...extra || {} };
    if (slug2 === "star-tp" || slug2 === "star-tpjp") result2.extra = { pokers: extra?.pokers || [], hand: extra?.hand || 0, slot: slug2 === "star-tpjp" ? Number(extra?.slot ?? -1) : void 0, slotShow: extra?.slotShow || [] };
    if (run && Number(run.event)) result2.event = "jp";
    const jackpot = run && Number(run.paid) > 0 ? { pool: Number(run.pool_before), paid: Number(run.paid), after: Number(run.pool_after), winners: Number(run.winners), grade: Number(run.grade), pct: Number(run.pct), shareAmount: myJackpot, shares: JSON.parse(run.shares_json || "[]") } : null;
    return AJ({ roundId: n, result: result2, jackpot, me: { participated: stake > 0, bets, stake, payout, jackpot: myJackpot, net: Number(st?.net ?? payout + myJackpot - stake), rank: null, balance }, winners: lit.length, players: Number(pc?.n || 0) });
  }
  if (req.method === "POST" && rp.length === 5 && rp[1] === "v1" && rp[2] === "games" && ["delicious", "superfruit", "superlion", "teenpatti", "teenpattijp", "lantern"].includes(rp[3]) && rp[4] === "rebets") {
    const engine2 = rp[3], slug2 = map[engine2], p2 = await roomRoundPlayer(req, env);
    if (!p2 || p2.game_slug !== slug2) return AJ({ code: "invalid_session" }, 401);
    const r = await roomRoundResult(env, slug2);
    if (r.phase !== "bet") return AJ({ code: "round_locked" }, 409);
    const prev = await env.DB.prepare("SELECT round_no FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no<? ORDER BY round_no DESC LIMIT 1").bind(slug2, p2.uid, r.n).first();
    if (!prev) return AJ({ code: "no_previous_bet" }, 409);
    const old = await env.DB.prepare("SELECT slot_index,SUM(amount) amount FROM star_room_demo_wagers WHERE game_id=? AND player_id=? AND round_no=? GROUP BY slot_index").bind(slug2, p2.uid, prev.round_no).all();
    if (!old.results?.length) return AJ({ code: "no_previous_bet" }, 409);
    const command = String(req.headers.get("Idempotency-Key") || crypto.randomUUID()).slice(0, 80), fake = new Request(new URL("/api/room-round/bets", req.url), { method: "POST", headers: { Authorization: "Bearer " + String(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""), "Content-Type": "application/json" }, body: JSON.stringify({ command_id: command, round_id: r.id, bets: old.results.map((x) => ({ slot: Number(x.slot_index), amount: Number(x.amount) })) }) });
    const placed = await roomRoundAPI(fake, env, "/api/room-round/bets"), data = await placed.json();
    if (!placed.ok) return AJ({ code: data.code === 1030 ? "round_locked" : data.code === 1031 ? "stake_limit" : "insufficient_funds", detail: data.error || "Rebet rejected" }, placed.status);
    const state2 = await roomEngineState(env, p2);
    return AJ({ ...data, roundId: String(data.roundId || r.id), balance: state2.balance, myBets: state2.myBets });
  }
  const m = path.match(/^\/v1\/games\/(delicious|superfruit|superlion|teenpatti|teenpattijp|lantern)\/(bootstrap|state|bets|history|records|settings|stream-tickets|stream|leaderboard\/daily)(?:\/(batch))?$/);
  if (!m) return null;
  const engine = m[1], slug = map[engine], action = m[2], token2 = String(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (action === "bootstrap" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const code = String(b.launch_code || ""), row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code), slug).first();
    if (!row) return AJ({ code: "invalid_launch_code" }, 401);
    const p2 = { uid: row.player_id, name: row.display_name, game_slug: slug }, state2 = await roomEngineState(env, p2), ticket = T(), exp = Date.now() + 6e4;
    await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), p2.uid, engine, exp).run();
    return AJ({ session: { session_token: code, player: { id: p2.uid, name: p2.name }, balance: Number(row.balance), currency: "VCOIN" }, state: state2, stream_ticket: { ticket, expires_at: new Date(exp).toISOString() } });
  }
  if (action === "stream" && req.method === "GET") {
    const ticket = String(url.searchParams.get("ticket") || ""), th = await H(ticket), t = await env.DB.prepare("SELECT player_id FROM room_game_stream_tickets WHERE ticket_hash=? AND game_id=? AND used_at IS NULL AND expires_at>?").bind(th, engine, Date.now()).first();
    if (!t) return new Response("invalid stream ticket", { status: 401, headers: AC });
    await env.DB.prepare("UPDATE room_game_stream_tickets SET used_at=? WHERE ticket_hash=? AND used_at IS NULL").bind(Date.now(), th).run();
    let closed = false;
    const stream2 = new ReadableStream({ start(controller) {
      const enc = new TextEncoder();
      let lastRound = "", lastPhase = "", lastResult = "", lastSettle = "";
      const emit = /* @__PURE__ */ __name((name, data) => controller.enqueue(enc.encode("event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n")), "emit");
      const pump = /* @__PURE__ */ __name(async () => {
        if (closed) return;
        try {
          const row = await env.DB.prepare("SELECT p.id uid,p.display_name name,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id WHERE s.player_id=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP ORDER BY s.created_at DESC LIMIT 1").bind(t.player_id, slug).first();
          if (!row) {
            closed = true;
            controller.close();
            return;
          }
          const state2 = await roomEngineState(env, row), rid = String(state2.round.id);
          if (rid !== lastRound || state2.round.phase !== lastPhase) {
            emit("phase", state2.round);
            lastRound = rid;
            lastPhase = state2.round.phase;
          } else emit("tick", { serverTime: state2.serverTime, round: state2.round, jackpot: state2.jackpot });
          if (state2.result && lastResult !== rid) {
            emit("result", state2.result);
            lastResult = rid;
          }
          if (state2.mySettlement && lastSettle !== rid) {
            emit("settle", { roundId: rid, jackpot: Number(state2.jackpot || 0), jackpotPaid: state2.jackpotPaid || null, me: { participated: true, bets: state2.myBets, stake: state2.mySettlement.stake, payout: state2.mySettlement.payout, jackpot: Number(state2.mySettlement.jackpot || 0), net: state2.mySettlement.net, balance: state2.mySettlement.balance }, balance: state2.balance });
            lastSettle = rid;
          }
          if (!closed) setTimeout(pump, 1e3);
        } catch (e) {
          closed = true;
          try {
            controller.close();
          } catch {
          }
        }
      }, "pump");
      emit("resync", {});
      pump();
    }, cancel() {
      closed = true;
    } });
    return new Response(stream2, { headers: { ...AC, "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });
  }
  const p = await roomRoundPlayer(req, env);
  if (!p || p.game_slug !== slug) return AJ({ code: "invalid_session" }, 401);
  if (action === "state" && req.method === "GET") return AJ(await roomEngineState(env, p));
  if (action === "bets" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const command = String(req.headers.get("Idempotency-Key") || crypto.randomUUID()), bets = m[3] ? b.bets : [{ slot: b.slot, amount: b.amount }];
    if (!Array.isArray(bets)) return AJ({ code: "malformed_request" }, 400);
    const payload = { command_id: command, round_id: String(b.round_id || ""), bets: bets.map((x) => ({ slot: Number(x.slot), amount: Number(x.amount) })) }, fake = new Request(new URL("/api/room-round/bets", req.url), { method: "POST", headers: { Authorization: "Bearer " + token2, "Content-Type": "application/json" }, body: JSON.stringify(payload) }), placed = await roomRoundAPI(fake, env, "/api/room-round/bets"), data = await placed.json();
    if (!placed.ok) {
      const code = data.code === 1030 ? "round_locked" : data.code === 1031 ? "stake_limit" : String(data.error || "").toLowerCase().includes("insufficient") ? "insufficient_funds" : "malformed_request";
      return AJ({ code, detail: data.error || "Bet rejected" }, placed.status);
    }
    const state2 = await roomEngineState(env, p);
    return AJ({ ...data, roundId: String(data.roundId || b.round_id || ""), balance: state2.balance, myBets: state2.myBets, bet: bets.reduce((a, x) => a + Number(x.amount || 0), 0) });
  }
  if (action === "history" && req.method === "GET") {
    const fake = new Request(new URL("/api/room-round/history", req.url), { method: "GET", headers: { Authorization: "Bearer " + token2 } });
    return await roomRoundAPI(fake, env, "/api/room-round/history");
  }
  if (action === "records" && req.method === "GET") {
    const fake = new Request(new URL("/api/room-round/records", req.url), { method: "GET", headers: { Authorization: "Bearer " + token2 } });
    return await roomRoundAPI(fake, env, "/api/room-round/records");
  }
  if (action === "stream-tickets" && req.method === "POST") {
    const ticket = T(), exp = Date.now() + 6e4;
    await env.DB.prepare("INSERT INTO room_game_stream_tickets(ticket_hash,player_id,game_id,expires_at) VALUES(?,?,?,?)").bind(await H(ticket), p.uid, engine, exp).run();
    return AJ({ ticket, expires_at: new Date(exp).toISOString() });
  }
  if (action === "settings" && req.method === "GET") {
    const x = await env.DB.prepare("SELECT settings_json FROM room_game_settings WHERE player_id=? AND game_id=?").bind(p.uid, engine).first();
    let settings = { musicVolume: 0.7, sfxVolume: 0.7, muted: false, vibration: true, lowFx: false };
    try {
      if (x?.settings_json) settings = { ...settings, ...JSON.parse(x.settings_json) };
    } catch {
    }
    return AJ({ settings });
  }
  if (action === "settings" && req.method === "PUT") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const settings = { musicVolume: Math.max(0, Math.min(1, Number(b.musicVolume ?? 0.7))), sfxVolume: Math.max(0, Math.min(1, Number(b.sfxVolume ?? 0.7))), muted: !!b.muted, vibration: b.vibration !== false, lowFx: !!b.lowFx, lang: b.lang ? String(b.lang).slice(0, 12) : void 0 };
    await env.DB.prepare("INSERT INTO room_game_settings(player_id,game_id,settings_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(player_id,game_id) DO UPDATE SET settings_json=excluded.settings_json,updated_at=CURRENT_TIMESTAMP").bind(p.uid, engine, JSON.stringify(settings)).run();
    return AJ({ settings });
  }
  if (action === "leaderboard/daily" && req.method === "GET") return AJ({ rows: [] });
  return AJ({ code: "not_found" }, 404);
}
__name(roomGamesV1, "roomGamesV1");
async function star77V1(req, env, url) {
  const path = url.pathname;
  if (path === "/v1/sessions" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const gid = String(b.game_id || "");
    const allowed = /^(star-(royal|orbit|monkey|football|racing|forest)-[123])$/.test(gid) || ["star-food", "star-fruit", "star-lion", "lantern", "star-77", "star-tp", "star-tpjp"].includes(gid);
    if (allowed) {
      const code = String(b.launch_code || "");
      const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=s.player_id WHERE s.launch_code_hash=? AND s.game_slug=? AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(code), gid).first();
      if (!row) return AJ({ code: "invalid_launch_code" }, 401);
      return AJ({ session_token: code, player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" });
    }
  }
  if (path === "/v1/dev/launch-codes" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    const ref = req.headers.get("Referer") || "";
    if (!(b.game_id === "super77" || b.game_id === "star-77" || ref.includes("/games/star-77/"))) return null;
    const uid = crypto.randomUUID(), sid = crypto.randomUUID(), code = T(), expires = new Date(Date.now() + 864e5).toISOString().slice(0, 19).replace("T", " "), name = String(b.nickname || "Star 77 Demo").replace(/[<>]/g, "").trim().slice(0, 24) || "Star 77 Demo";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO players(id,display_name) VALUES(?,?)").bind(uid, name),
      env.DB.prepare("INSERT INTO wallets(player_id,currency,balance) VALUES(?,'VCOIN',1000000)").bind(uid),
      env.DB.prepare("INSERT INTO game_sessions(id,player_id,game_slug,launch_code_hash,status,expires_at) VALUES(?,?, 'star-77',?,'active',?)").bind(sid, uid, await H(code), expires),
      env.DB.prepare("INSERT INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) VALUES(?,?,?,'credit',1000000,1000000,'demo',?,'Star 77 virtual demo coins')").bind(crypto.randomUUID(), uid, "star77-demo:" + sid, sid)
    ]);
    return AJ({ launch_code: code, expires_at: expires }, 201);
  }
  if (path === "/v1/sessions" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
    }
    if (!b.launch_code || !(b.game_id === "sg" || b.game_id === "super77" || b.game_id === "star-77")) return AJ({ code: "invalid_launch_code", detail: "Invalid launch code or game id" }, 401);
    const row = await env.DB.prepare("SELECT s.player_id,p.display_name,w.balance FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(String(b.launch_code))).first();
    if (!row) return null;
    return AJ({ session_token: String(b.launch_code), player: { id: row.player_id, name: row.display_name }, balance: Number(row.balance), currency: "VCOIN" });
  }
  if (path === "/v1/stream-tickets" && req.method === "POST") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    const ticket = T(), expires = new Date(Date.now() + 6e4).toISOString().slice(0, 19).replace("T", " ");
    await env.DB.prepare("INSERT INTO star77_stream_tickets(ticket_hash,player_id,expires_at) VALUES(?,?,?)").bind(await H(ticket), p.uid, expires).run();
    return AJ({ ticket, expires_at: expires });
  }
  if (path === "/v1/games/super77/state" && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    return AJ(await star77State(env, p));
  }
  if (path === "/v1/games/super77/bets" || path === "/v1/games/super77/bets/batch") {
    if (req.method !== "POST") return AJ({ code: "not_found" }, 404);
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const rid = String(b.round_id || ""), key = String(req.headers.get("Idempotency-Key") || "");
    if (!/^[0-9]+$/.test(rid) || key.length < 8 || key.length > 200) return AJ({ code: "malformed_request" }, 400);
    const old = await env.DB.prepare("SELECT round_no,stake FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?").bind(p.uid, key).first();
    if (old) {
      const st2 = await star77State(env, p, Number(old.round_no));
      return AJ({ roundId: String(old.round_no), balance: st2.balance, myBets: st2.myBets, placed: [{ roundId: String(old.round_no) }], failed: [] });
    }
    const r = await roomRoundResult(env, "star-77");
    if (r.phase !== "bet" || String(r.n) !== rid) return AJ({ code: "round_locked", detail: "Betting is closed" }, 409);
    let bets = path.endsWith("/batch") ? b.bets : [{ slot: b.slot, amount: b.amount }];
    if (!Array.isArray(bets) || !bets.length || bets.length > 24) return AJ({ code: "malformed_request" }, 400);
    bets = bets.map((x) => ({ slot: Number(x.slot), amount: Number(x.amount) }));
    if (!bets.every((x) => Number.isInteger(x.slot) && x.slot >= 0 && x.slot < 3 && Number.isSafeInteger(x.amount) && x.amount > 0 && x.amount <= 2e5)) return AJ({ code: "stake_limit" }, 422);
    const stake = bets.reduce((n, x) => n + x.amount, 0);
    if (stake > 4e5) return AJ({ code: "stake_limit" }, 422);
    await env.DB.batch([
      env.DB.prepare("UPDATE wallets SET balance=balance-?,updated_at=CURRENT_TIMESTAMP WHERE player_id=? AND balance>=?").bind(stake, p.uid, stake),
      env.DB.prepare("INSERT INTO star_room_demo_commands(player_id,game_id,command_id,round_no,stake,bets_json) SELECT ?,'star-77',?,?,?,? WHERE changes()=1").bind(p.uid, key, r.n, stake, JSON.stringify(bets)),
      ...bets.map((x) => env.DB.prepare("INSERT INTO star_room_demo_wagers(id,game_id,player_id,round_no,command_id,slot_index,amount) SELECT ?,'star-77',?,?,?,?,? WHERE EXISTS(SELECT 1 FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?)").bind(crypto.randomUUID(), p.uid, r.n, key, x.slot, x.amount, p.uid, key)),
      env.DB.prepare("INSERT OR IGNORE INTO wallet_ledger(id,player_id,request_id,entry_type,amount,balance_after,reference_type,reference_id,note) SELECT ?,?,?, 'debit',?,balance,'bet',?,'Star 77 virtual demo bet' FROM wallets WHERE player_id=? AND changes()=1").bind(crypto.randomUUID(), p.uid, "star77-bet:" + key, stake, rid, p.uid)
    ]);
    const saved = await env.DB.prepare("SELECT stake FROM star_room_demo_commands WHERE player_id=? AND game_id='star-77' AND command_id=?").bind(p.uid, key).first();
    if (!saved) return AJ({ code: "insufficient_funds", detail: "Insufficient virtual coins" }, 422);
    const st = await star77State(env, p, r.n);
    return AJ({ roundId: rid, balance: st.balance, myBets: st.myBets, placed: bets.map((x) => ({ slot: x.slot, amount: x.amount })), failed: [] });
  }
  if (path === "/v1/games/super77/history" && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit") || 30))), cur = Math.floor(Date.now() / 32e3), start = Math.max(0, cur - limit + 1), results = [];
    for (let n = start; n <= cur; n++) {
      const r = await roomRoundResult(env, "star-77", n * 32e3 + 2e4);
      results.push({ roundId: String(n), main: r.main, lit: [r.main], extra: { slot: -1 } });
    }
    return AJ({ results: results.reverse() });
  }
  if (path === "/v1/games/super77/records" && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    const q = await env.DB.prepare("SELECT CAST(round_no AS TEXT) roundId,stake,payout,0 jackpot,net FROM star_room_demo_settlements WHERE game_id='star-77' AND player_id=? ORDER BY round_no DESC LIMIT 50").bind(p.uid).all();
    return AJ({ records: q.results || [] });
  }
  if (path === "/v1/games/super77/rounds/" && req.method === "GET") return AJ({ code: "not_found" }, 404);
  const rm = path.match(/^\/v1\/games\/super77\/rounds\/(\d+)$/);
  if (rm && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    const n = Number(rm[1]), r = await roomRoundResult(env, "star-77", n * 32e3 + 3e4), st = await roomSettle(env, p, r), bal = await env.DB.prepare("SELECT balance FROM wallets WHERE player_id=?").bind(p.uid).first();
    const q = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) stake FROM star_room_demo_wagers WHERE game_id='star-77' AND player_id=? AND round_no=?").bind(p.uid, n).first();
    return AJ({ settled: true, roundId: String(n), endsAt: n * 32e3 + 32e3, result: { main: r.main, lit: [r.main], extra: { slot: -1 } }, me: { stake: Number(q.stake), payout: Number(st?.payout || 0), net: Number(st?.net || -Number(q.stake)), balance: Number(bal?.balance || 0), jackpot: 0 } });
  }
  if (path === "/v1/games/super77/leaderboard/daily" && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    return AJ({ board: [], me: { rank: 0, payout: 0 } });
  }
  if (path === "/v1/games/super77/settings" && req.method === "GET") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    return AJ({ settings: { muted: false, vibration: true, lowFx: false, musicVolume: 70, sfxVolume: 70, lang: "en" } });
  }
  if (path === "/v1/games/super77/settings" && req.method === "PUT") {
    const p = await roomRoundPlayer(req, env);
    if (!p || p.game_slug !== "star-77") return AJ({ code: "invalid_session" }, 401);
    return AJ({ ok: true });
  }
  if (path === "/v1/games/super77/bootstrap" && req.method === "POST") {
    let b = {};
    try {
      b = await req.json();
    } catch {
      return AJ({ code: "malformed_request" }, 400);
    }
    const launch = String(b.launch_code || "");
    if (!launch || !(b.game_id === "super77" || b.game_id === "star-77" || b.game_id === "sg")) return AJ({ code: "invalid_launch_code", detail: "Invalid launch code or game id" }, 401);
    const p = await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.launch_code_hash=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP").bind(await H(launch)).first();
    if (!p) return AJ({ code: "invalid_launch_code", detail: "Invalid or expired launch code" }, 401);
    const state2 = await star77State(env, p);
    const ticket = T(), expires = new Date(Date.now() + 6e4).toISOString();
    await env.DB.prepare("INSERT INTO star77_stream_tickets(ticket_hash,player_id,expires_at) VALUES(?,?,?)").bind(await H(ticket), p.uid, expires.slice(0, 19).replace("T", " ")).run();
    const session = { session_token: launch, player: { id: p.uid, name: p.name }, balance: Number(p.balance), currency: "VCOIN" };
    return AJ({ session, state: state2, stream_ticket: { ticket, expires_at: expires } });
  }
  if (path === "/v1/games/super77/stream" && req.method === "GET") {
    const token2 = url.searchParams.get("ticket") || "", tk = await env.DB.prepare("SELECT player_id FROM star77_stream_tickets WHERE ticket_hash=? AND used=0 AND expires_at>CURRENT_TIMESTAMP").bind(await H(token2)).first();
    if (!tk) return AJ({ code: "invalid_session" }, 401);
    await env.DB.prepare("UPDATE star77_stream_tickets SET used=1 WHERE ticket_hash=? AND used=0").bind(await H(token2)).run();
    const p = await env.DB.prepare("SELECT s.id sid,s.player_id uid,p.display_name name,w.balance,s.game_slug FROM game_sessions s JOIN players p ON p.id=s.player_id JOIN wallets w ON w.player_id=p.id WHERE s.player_id=? AND s.game_slug='star-77' AND s.status='active' AND s.expires_at>CURRENT_TIMESTAMP LIMIT 1").bind(tk.player_id).first();
    if (!p) return AJ({ code: "invalid_session" }, 401);
    let lastRound = -1, lastPhase = "", lastPing = Date.now(), closed = false;
    const enc = new TextEncoder();
    const stream2 = new ReadableStream({ start(controller) {
      const send = /* @__PURE__ */ __name((event, data) => {
        try {
          controller.enqueue(enc.encode("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"));
        } catch (e) {
          closed = true;
        }
      }, "send");
      const timer = setInterval(async () => {
        if (closed) {
          clearInterval(timer);
          return;
        }
        try {
          const st = await star77State(env, p), r = st.round, roundId = Number(r.id);
          if (roundId !== lastRound) {
            lastRound = roundId;
            lastPhase = "";
            send("phase", { roundId, phase: r.phase, endsAt: r.endsAt });
          }
          if (r.phase !== lastPhase) {
            lastPhase = r.phase;
            send("phase", { roundId, phase: r.phase, endsAt: r.endsAt });
            if (r.phase === "reveal" && st.result) send("result", { roundId, ...st.result, endsAt: r.endsAt, timing: r.timing });
            if (r.phase === "settle") {
              const me = st.mySettlement || { stake: st.myBets.reduce((a, x) => a + x, 0), payout: 0, net: 0, balance: st.balance, jackpot: 0 };
              send("settle", { roundId, endsAt: r.endsAt, result: st.result || { main: 0, lit: [0], extra: { slot: -1 } }, me: { stake: me.stake, payout: me.payout, net: me.net, balance: me.balance, jackpot: 0 } });
            }
          }
          send("tick", { roundId, phase: r.phase, endsAt: r.endsAt, slotTotals: st.slotTotals, slotCaps: st.slotCaps, online: 1, jackpot: 0 });
          if (Date.now() - lastPing > 1e4) {
            send("ping", {});
            lastPing = Date.now();
          }
        } catch (e) {
        }
      }, 1e3);
      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch (e) {
        }
      });
    } });
    return new Response(stream2, { headers: { ...AC, "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });
  }
  return AJ({ code: "not_found", detail: "Star 77 endpoint not found" }, 404);
}
__name(star77V1, "star77V1");
const LEGACY_GAME_ENGINE_ALIASES = Object.freeze({
  'lantern': Object.freeze(['lantern','sg']),
  'star-food': Object.freeze(['delicious','star-food','sg']),
  'star-fruit': Object.freeze(['superfruit','star-fruit','sg']),
  'star-lion': Object.freeze(['superlion','star-lion','sg']),
  'star-tp': Object.freeze(['teenpatti','star-tp','sg']),
  'star-tpjp': Object.freeze(['teenpattijp','star-tpjp','tpjp','sg'])
});
const LEGACY_GAME_DEFAULT_SETTINGS = Object.freeze({musicVolume:70,sfxVolume:80,muted:false,lowFx:false});

const legacyGameTicket=()=>crypto.randomUUID().replace(/-/g,'');

function validLegacyGameSession(session) {
  return !!session && typeof session.authUid==='string' && session.authUid.length>0 &&
    Object.hasOwn(LEGACY_GAME_ENGINE_ALIASES,session.gameSlug);
}

async function callLegacyRoomRound({request,env,session,handleRoomRound,targetPath,method,body}) {
  const target=new URL(request.url);
  target.pathname=targetPath;
  const headers=new Headers(request.headers);
  headers.delete('content-length');
  headers.set('content-type','application/json');
  const inner=new Request(target.toString(),{
    method,
    headers,
    body:method==='GET'?undefined:JSON.stringify(body||{})
  });
  const response=await handleRoomRound({request:inner,env,session});
  const payload=await response.json().catch(()=>({error:'invalid_room_round_response'}));
  return {response,payload};
}

function legacyGameStreamResponse({request,env,session,handleRoomRound}) {
  const encoder=new TextEncoder();
  let stopped=false;
  let timer=null;
  let busy=false;
  let lastPhase='';
  let lastResult='';
  let lastSettlement='';
  let lastJackpot='';
  let pollCount=0;
  const stream=new ReadableStream({
    start(controller) {
      const send=(event,data)=>{
        if(stopped)return;
        try {
          controller.enqueue(encoder.encode('event: '+event+'\ndata: '+JSON.stringify(data||{})+'\n\n'));
        } catch {
          stopped=true;
        }
      };
      const poll=async()=>{
        if(stopped||busy)return;
        busy=true;
        try {
          const {response,payload}=await callLegacyRoomRound({
            request,env,session,handleRoomRound,
            targetPath:'/api/room-round/state',method:'GET'
          });
          if(!response.ok) {
            send('error',{message:payload.error||'state_unavailable'});
          } else {
            const state=payload.state||payload;
            const round=state.round||{};
            const roundId=String(round.id??'');
            const tick={
              roundId,
              phase:String(round.phase||''),
              endsAt:round.endsAt??null,
              serverTime:state.serverTime??Date.now(),
              msLeft:round.msLeft??null,
              slotTotals:state.slotTotals||{},
              slotCaps:state.slotCaps||{},
              jackpot:Number(state.jackpot??0),
              online:Number(state.online??0)
            };
            send('tick',tick);
            const phaseKey=roundId+':'+tick.phase;
            if(phaseKey!==lastPhase) {
              lastPhase=phaseKey;
              send('phase',tick);
            }
            if(state.result) {
              const resultKey=JSON.stringify(state.result);
              if(resultKey!==lastResult) {
                lastResult=resultKey;
                send('result',{...state.result,roundId,endsAt:tick.endsAt,serverTime:tick.serverTime});
              }
            }
            if(state.mySettlement) {
              const settlementKey=JSON.stringify(state.mySettlement);
              if(settlementKey!==lastSettlement) {
                lastSettlement=settlementKey;
                send('settle',{
                  roundId,
                  me:state.mySettlement,
                  result:state.result||null,
                  pool:tick.jackpot,
                  endsAt:tick.endsAt
                });
              }
            }
            const jackpotKey=String(tick.jackpot);
            if(jackpotKey!==lastJackpot) {
              lastJackpot=jackpotKey;
              send('jackpot',{amount:tick.jackpot});
            }
          }
          pollCount++;
          if(pollCount%5===0)send('ping',{serverTime:Date.now()});
        } catch {
          send('error',{message:'state_unavailable'});
        } finally {
          busy=false;
          if(!stopped)timer=setTimeout(poll,1500);
        }
      };
      send('ping',{serverTime:Date.now()});
      poll();
    },
    cancel() {
      stopped=true;
      if(timer)clearTimeout(timer);
    }
  });
  return new Response(stream,{
    status:200,
    headers:{
      ...JSON_HEADERS,
      'content-type':'text/event-stream; charset=utf-8',
      'cache-control':'no-cache, no-transform',
      'connection':'keep-alive',
      'x-accel-buffering':'no'
    }
  });
}

/**
 * Compatibility adapter for the recovered Star Lion / Star TPJP clients.
 * The HttpOnly Sharika app-session cookie remains the authentication boundary;
 * legacy launch codes and client-supplied player identities are never trusted.
 */
async function handleSharikaLegacyRoomRoundRuntime({
  request,env,session,path=new URL(request.url).pathname,
  handleRoomRound=handleSharikaRoomRound
}) {
  if(!validLegacyGameSession(session))return json({error:'sharika_legacy_room_round_session_required'},401);
  const slug=session.gameSlug;
  const aliases=LEGACY_GAME_ENGINE_ALIASES[slug];
  const url=new URL(request.url);

  if((path==='/v1/stream-tickets'||path==='/v1/games/superlion/stream-tickets'||path==='/v1/games/teenpattijp/stream-tickets')&&request.method==='POST') {
    return json({ticket:legacyGameTicket(),expires_at:new Date(Date.now()+60000).toISOString()});
  }

  const profile={
    id:String(session.publicNo||session.authUid),
    public_id:String(session.publicNo||''),
    name:String(session.displayName||'Sharika Player')
  };
  const balance=Math.max(0,Number(session.coins)||0);
  if(path==='/v1/dev/launch-codes'&&request.method==='POST') {
    return json({launch_code:legacyGameTicket(),expires_at:new Date(Date.now()+60000).toISOString()});
  }

  if(path==='/v1/sessions'&&request.method==='POST') {
    const sessionData={session_token:'sharika-cookie-session',player:profile,balance,currency:'SHARIKA_COINS'};
    return json({...sessionData,session:sessionData});
  }

  const match=/^\/v1\/games\/([^/]+)\/(.+)$/.exec(path);
  if(!match)return json({error:'not_found'},404);
  const [,engine,action]=match;
  if(!aliases.includes(engine))return json({error:'wrong_game'},403);
  if(action==='session'&&request.method==='GET') {
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/state',method:'GET'
    });
    const state=payload.state||payload;
    if(!response.ok)return json(payload,response.status);
    return json({session:{session_token:'sharika-cookie-session',player:profile,
      balance:Number(state.balance??balance),currency:'SHARIKA_COINS'},
      balance:Number(state.balance??balance),currency:'SHARIKA_COINS'});
  }

  if(action==='stream-tickets'&&request.method==='POST')return json({ticket:legacyGameTicket(),expires_at:new Date(Date.now()+60000).toISOString()});

  if(action==='stream'&&request.method==='GET') {
    if(!url.searchParams.get('ticket'))return json({error:'stream_ticket_required'},401);
    return legacyGameStreamResponse({request,env,session,handleRoomRound});
  }

  if(action==='bootstrap'&&request.method==='POST') {
    const body=await request.json().catch(()=>({}));
    const supplied=String(body?.game_id||'');
    if(supplied&&supplied!==slug&&!aliases.includes(supplied))
      return json({error:'wrong_game'},403);
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/new-games/bootstrap',
      method:'POST',
      body:{game_id:slug,room_id:session.roomId,table_id:session.tableId}
    });
    if(!response.ok)return json(payload,response.status);
    const player={
      id:String(session.authUid),
      public_id:String(session.publicNo||''),
      name:String(session.displayName||'Sharika Player')
    };
    return json({
      session:{...payload.session,player,profile:player,
        balance:Number(payload.state?.balance??session.coins??0),currency:'SHARIKA_COINS'},
      state:payload.state,
      stream_ticket:{
        ticket:legacyGameTicket(),
        expires_at:new Date(Date.now()+60000).toISOString()
      }
    });
  }

  if(action==='state'&&request.method==='GET') {
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/state',method:'GET'
    });
    return json(payload.state||payload,response.status);
  }

  if((action==='bets'||action==='bets/batch')&&request.method==='POST') {
    const body=await request.json().catch(()=>({}));
    const commandId=request.headers.get('Idempotency-Key')||body.command_id||legacyGameTicket();
    const bets=action==='bets/batch'&&Array.isArray(body.bets)?body.bets:
      (Array.isArray(body.bets)?body.bets:[{slot:body.slot,amount:body.amount}]);
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/bets',
      method:'POST',
      body:{
        command_id:String(commandId),
        round_id:String(body.round_id??''),
        bets
      }
    });
    return json(payload,response.status);
  }

  if(action==='history'&&request.method==='GET') {
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/history',method:'GET'
    });
    return json(payload,response.status);
  }

  if(action==='records'&&request.method==='GET') {
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/records',method:'GET'
    });
    return json(payload,response.status);
  }

  if(action==='settings'&&request.method==='GET')return json({settings:LEGACY_GAME_DEFAULT_SETTINGS});
  if(action==='settings'&&['POST','PUT'].includes(request.method)) {
    const body=await request.json().catch(()=>({}));
    return json({settings:{...LEGACY_GAME_DEFAULT_SETTINGS,...body}});
  }
  if(action==='leaderboard/daily'&&request.method==='GET')return json({rows:[]});
  if(action==='rebets'&&request.method==='POST')return json({error:'rebet_unavailable'},409);

  const roundMatch=/^rounds\/([A-Za-z0-9_-]+)$/.exec(action);
  if(roundMatch&&request.method==='GET') {
    const {response,payload}=await callLegacyRoomRound({
      request,env,session,handleRoomRound,
      targetPath:'/api/room-round/history',method:'GET'
    });
    if(!response.ok)return json(payload,response.status);
    const rows=payload.results||payload.history||[];
    const found=rows.find(row=>String(row.roundId||row.round_id||row.id)===roundMatch[1]);
    return found?json({round:found}):json({error:'round_not_found'},404);
  }

  return json({error:'legacy_room_round_route_not_found'},404);
}

var worker_sharika_staging_default = {
  async fetch(request, env) {
    const requestReceivedAt = Date.now();
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname || "/");
    const cors = { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin", "X-Content-Type-Options": "nosniff" };
    if (path === "/internal/v1/hosted-games/reconciliation/reviews") return await handleWalletReconciliationReview({ request, env });
    if (path === "/internal/monkey-greedy/wallet-transaction") {
      if (request.method !== "POST") return AJ({ error: "method_not_allowed" }, 405);
      let expectedSecret;
      try { expectedSecret = serviceSecret(env); } catch { return AJ({ error: "hosted_game_service_auth_not_configured" }, 503); }
      if (request.headers.get("authorization") !== "Bearer " + expectedSecret)
        return AJ({ error: "service_unauthorized" }, 401);
      const body = await request.json().catch(() => null);
      if (!body || Array.isArray(body) || typeof body !== "object" ||
          Object.keys(body).some(key => !["game_session", "action", "amount", "request_id", "round_id"].includes(key)))
        return AJ({ error: "invalid_hosted_game_wallet_transaction" }, 400);
      try {
        const result = await transactSharikaGameCoins(env, body.game_session, body.action, body.amount, body.request_id, body.round_id);
        return AJ({ ok: true, action: result.action, amount: result.amount, coins: result.coins,
          game_slug: result.gameSlug, round_id: result.roundId, duplicate: result.duplicate });
      } catch (error) {
        const message = String(error?.message || "hosted_game_wallet_transaction_failed").slice(0, 120);
        const status = /insufficient|balance_low/.test(message) ? 422 : /invalid/.test(message) ? 400 : 503;
        return AJ({ error: message }, status);
      }
    }
    if (path === "/api/sharika/session/redeem") return await redeemSharikaAppSession({ request, env });
    if (path === "/api/sharika/session/status") return await handleSharikaAppSessionStatus({ request, env });
    if (path === "/api/sharika/session/revoke") return await handleSharikaAppSessionRevoke({ request, env });
    if (path === "/v1/perf/load" && request.method === "POST") return AJ({ ok: true });
    if (isRecoveredGameEngineApi(path)) {
      if (!isTrustedGameEngineRequest(request, env))
        return AJ({ code: "sharika_game_origin_not_allowed" }, 403);
      if (!(request.headers.get("cookie") || "").includes("__Host-sharika_game_session="))
        return AJ({ code: "sharika_app_session_required" }, 401);
      const appSession = await resolveSharikaAppSession({ request, env });
      if (!appSession.ok) return AJ({ code: appSession.error }, appSession.status);
      const managedGameIds = new Set(["greedy","star-77","star-tp","lantern","star-tpjp","star-food","star-fruit","star-lion","star-monkey-1","star-monkey-2","star-monkey-3","star-football-1","star-football-2","star-football-3","star-racing-1","star-racing-2","star-racing-3","star-forest-1","star-forest-2","star-forest-3","star-royal-1","star-royal-2","star-royal-3","star-orbit-1","star-orbit-2","star-orbit-3","star-777","star-777-pro","star-box","star-rocket","star-ludo-1","star-ludo-2","star-ludo-3","star-domino-1","star-domino-2","star-domino-3","star-jackaroo-1","star-jackaroo-2","star-jackaroo-3"]);
      if (managedGameIds.has(appSession.session.gameSlug)) {
        const isNewGameAction = request.method === "POST" && (
          path === "/api/new-games/monkey-greedy/profile" ||
          path === "/api/new-games/monkey-greedy/open" ||
          path === "/api/new-games/monkey-greedy/bets" ||
          path === "/api/new-games/round" ||
          path === "/api/new-games/bootstrap" ||
          path === "/api/new-games/session-ticket" ||
          path === "/v1/sessions" ||
          path === "/v1/dev/launch-codes" ||
          path === "/api/room-round/bets" ||
          path === "/api/matches" ||
          /^\/api\/matches\/[A-Za-z0-9-]+\/(?:join|start)$/.test(path) ||
          /^\/v1\/games\/[^/]+\/(?:bootstrap|bets|bets\/batch|spin|enter)$/.test(path)
        );
        if (isNewGameAction) {
          if (!env.SHARIKA_ID_DB) return AJ({ code: "game_catalog_unavailable" }, 503);
          let gameFlag;
          try {
            gameFlag = await env.SHARIKA_ID_DB.prepare(
              "SELECT g.enabled,p.published FROM sharika_game_catalog g LEFT JOIN sharika_center_publishing p ON p.id=g.id AND p.kind='game' WHERE g.id=? LIMIT 1"
            ).bind(appSession.session.gameSlug).first();
          } catch (error) {
            console.error("sharika_game_catalog_read_failed", error?.name || "Error");
            return AJ({ code: "game_catalog_unavailable" }, 503);
          }
          if (!gameFlag) return AJ({ code: "game_catalog_entry_missing" }, 503);
          if (Number(gameFlag.enabled) !== 1 || Number(gameFlag.published) !== 1)
            return AJ({ code: "game_disabled" }, 403);
        }
      }
      if (appSession.session.gameSlug === "greedy" &&
          ["/api/new-games/monkey-greedy/profile",
          "/api/new-games/monkey-greedy/open", "/api/new-games/monkey-greedy/bets", "/api/new-games/round"].includes(path)) {
        if (!env.MONKEY_GREEDY_ADAPTER || typeof env.MONKEY_GREEDY_ADAPTER.fetch !== "function")
          return AJ({ code: "monkey_greedy_adapter_unavailable" }, 503);
        const gameSession = appSession.session;
        if (typeof gameSession.authUid !== "string" || !gameSession.authUid ||
            typeof gameSession.gameSessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(gameSession.gameSessionToken) ||
            !["center", "room"].includes(gameSession.gameMode))
          return AJ({ code: "sharika_app_session_invalid" }, 401);
        let walletSecret;
        try { walletSecret = serviceSecret(env); } catch { return AJ({ code: "hosted_game_service_auth_not_configured" }, 503); }
        const headers = new Headers(request.headers);
        headers.set("x-sharika-adapter-session", JSON.stringify({
          gameSlug: "greedy", authUid: gameSession.authUid,
          gameSessionToken: gameSession.gameSessionToken, gameMode: gameSession.gameMode
        }));
        headers.set("x-sharika-wallet-service-secret", walletSecret);
        const adapterRequest = new Request(
          new URL(path + url.search, "https://monkey-greedy-adapter.internal"),
          { method: request.method, headers, body: request.body }
        );
        return await env.MONKEY_GREEDY_ADAPTER.fetch(adapterRequest);
      }
      if (appSession.session.gameSlug === "star-77" && (path === "/v1/sessions" || path.startsWith("/v1/games/super77/")))
        return await handleSharikaStar77({ request, env, session: appSession.session });
      if (path.startsWith("/api/new-games/") && ["star-777", "star-777-pro", "star-box"].includes(appSession.session.gameSlug))
        return await handleSharikaSlot({ request, env, session: appSession.session });
      
      if (Object.hasOwn(LEGACY_GAME_ENGINE_ALIASES, appSession.session.gameSlug) &&
          (path.startsWith("/v1/games/") || path === "/v1/sessions" || path === "/v1/stream-tickets" || path === "/v1/dev/launch-codes"))
        return await handleSharikaLegacyRoomRoundRuntime({ request, env, session: appSession.session });
if (path.startsWith("/api/new-games/") && appSession.session.gameSlug === "star-rocket")
        return await handleSharikaRocket({ request, env, session: appSession.session });
      if (path === "/api/room-round" || path.startsWith("/api/room-round/") || path === "/api/new-games" || path.startsWith("/api/new-games/"))
        return await handleSharikaRoomRound({ request, env, session: appSession.session, receivedAt: requestReceivedAt });
      if (path.startsWith("/v1/games/slot777/") || path.startsWith("/v1/games/slot777pro/") || path.startsWith("/v1/games/starbox/") || ["star-777", "star-777-pro", "star-box"].includes(appSession.session.gameSlug) && ["/v1/sessions", "/v1/dev/launch-codes"].includes(path))
        return await handleSharikaSlot({ request, env, session: appSession.session });
      if (path.startsWith("/v1/games/crash/") || appSession.session.gameSlug === "star-rocket" && ["/v1/stream-tickets", "/v1/sessions", "/v1/dev/launch-codes"].includes(path))
        return await handleSharikaRocket({ request, env, session: appSession.session });
      if (path === "/api/matches" || path.startsWith("/api/matches/")) {
        if (/^\/api\/matches\/[A-Za-z0-9-]+(?:\/(?:start|commands))?$/.test(path))
          return await handleSharikaBoardMatchGameplay({ request, env, session: appSession.session });
        return await handleSharikaBoardMatchLobby({ request, env, session: appSession.session });
      }
      return AJ({ code: "sharika_game_engine_adapter_not_ready" }, 503);
    }
    if (request.method === "OPTIONS") return new Response(null, { headers: { ...cors, "Access-Control-Allow-Methods": "GET,HEAD,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization,Idempotency-Key,X-Crash-Lifecycle", "Access-Control-Max-Age": "600" } });
    if (path.startsWith("/v1/")) {
      const rg = await roomGamesV1(request.clone(), env, url);
      if (rg) return rg;
      const cr = await crashGameV1(request.clone(), env, url);
      if (cr) return cr;
      const sg = await slotGameV1(request.clone(), env, url);
      if (sg) return sg;
      const sw = await star77V1(request.clone(), env, url);
      if (sw) return sw;
      return AJ({ code: "not_found" }, 404);
    }
    if (path.startsWith("/api/matches")) {
      const bp = await BP(request, env);
      if (!bp) return AJ({ error: "Invalid or expired board demo ticket" }, 401);
      return await boardAPI(request, env, url, bp);
    }
    if (path.startsWith("/api/"))
      return AJ({ code: "sharika_game_engine_adapter_not_ready" }, 503);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: cors });
    if (path === "/health") return Response.json({ ok: true, worker: "star-games-wallet-production", storage: "cloudflare-r2", wallet: "sharika-coins", public_game_access: false, supportedWalletGames: ["star-food", "lantern", "star-fruit", "star-tp", "star-tpjp", "star-lion", "star-777-pro"], recoveredGamePages: 42, backendGameIds: 38 }, { headers: cors });
    if (path === "/" || path === "/index.html" || path === "/catalog.json")
      return new Response("Launch games from the authenticated Sharika app.", { status: 403, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    const clean = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
    if (clean.includes("..")) return new Response("Bad path", { status: 400, headers: cors });
    if (/^\/games\/star-ludo-[123]\/index\.html$/.test(path) && env.LUDO_ASSETS) {
      const key = path.replace(/^\//, "");
      const object2 = await env.LUDO_ASSETS.get(key);
      if (!object2) return new Response("Ludo asset not found", { status: 404, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      const headers2 = new Headers(cors);
      object2.writeHttpMetadata(headers2);
      headers2.set("Content-Type", "text/html; charset=utf-8");
      headers2.set("Cache-Control", "no-store");
      headers2.set("X-Content-Type-Options", "nosniff");
      const parentOrigin = new URL(env.PRIVATE_CENTER_ORIGIN || "https://sharika-private-center-production.soverixnet.workers.dev").origin;
      headers2.set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; media-src 'self'; frame-ancestors 'self' " + parentOrigin + "; base-uri 'none'; form-action 'none'");
      return new Response(request.method === "HEAD" ? null : object2.body, { headers: headers2 });
    }
    if (/^\/games\/star-box\/index\.html$/.test(path) && env.ASSETS) {
      const key = path.replace(/^\//, "");
      const boxPage = await env.ASSETS.get(key);
      if (!boxPage) return new Response("Star Box asset not found", { status: 404, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      const boxHeaders = new Headers(cors);
      boxPage.writeHttpMetadata(boxHeaders);
      boxHeaders.set("Content-Type", "text/html; charset=utf-8");
      boxHeaders.set("Cache-Control", "no-store");
      boxHeaders.set("X-Content-Type-Options", "nosniff");
      const boxParent = new URL(env.PRIVATE_CENTER_ORIGIN || "https://sharika-private-center-production.soverixnet.workers.dev").origin;
      boxHeaders.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; media-src 'self'; frame-ancestors 'self' " + boxParent + "; base-uri 'none'; form-action 'none'");
      return new Response(request.method === "HEAD" ? null : boxPage.body, { headers: boxHeaders });
    }
    const candidates = [
      (clean.endsWith("/games/shared/esm/chunk-7OU3S56Z.js") || ["/games/star-77/index.bundle.js", "/games/star-box/index.bundle.js", "/games/star-food/index.bundle.js", "/games/star-fruit/index.bundle.js", "/games/star-lion/index.bundle.js", "/games/lantern/index.bundle.js", "/games/star-football-1/index.html", "/games/star-football-1/main.bundle.js", "/games/star-football-2/index.html", "/games/star-football-2/main.bundle.js", "/games/star-football-3/index.html", "/games/star-football-3/main.bundle.js", "/games/star-forest-1/index.html", "/games/star-forest-1/main.bundle.js", "/games/star-forest-2/index.html", "/games/star-forest-2/main.bundle.js", "/games/star-forest-3/index.html", "/games/star-forest-3/main.bundle.js", "/games/star-777/index.html", "/games/star-777/index.bundle.js", "/games/star-777-pro/index.html", "/games/star-777-pro/index.bundle.js"].some((p) => clean.endsWith(p))) ? "staging/recovered/source/demo.sentosatower.com" + clean : null,
      "recovered/source/demo.sentosatower.com" + clean,
      "recovered/source/www.sentosatower.com" + clean,
      clean.replace(/^\//, ""),
      clean.startsWith("/web/") ? "recovered/source/demo.sentosatower.com/" + clean.slice(5) : null,
      clean.startsWith("/games/greedy/") ? "greedy/" + clean.slice(14) : null,
      clean.startsWith("/games/") ? "games/" + clean.slice(7) : null
    ].filter(Boolean);
    const assetBucket = clean.startsWith("/games/greedy/") && env.ASSETS_STAGING ? env.ASSETS_STAGING : env.ASSETS;
    let object = null, selected = null;
    for (const key of candidates) {
      object = await assetBucket.get(key);
      if (object) {
        selected = key;
        break;
      }
    }
    if (!object) return new Response("Recovered asset not found", { status: 404, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
    const hasWalletCookie = /(?:^|;\s*)__Host-sharika_game_session=[A-Za-z0-9_-]{43}(?:;|$)/.test(request.headers.get("cookie") || "");
    if (selected.endsWith("/games/shared/esm/chunk-SOJCJAM4.js")) {
      let js = await object.text();
      const before = 'var PUBLIC_DEMO_HOSTS = ["demo.sentosatower.com"];';
      // GAME_ORIGIN is the authenticated Sharika app host, not a public demo host.
      const after = before;
      if (!js.includes(before)) return new Response("Public demo host patch target not found", { status: 500, headers: cors });
      js = js.replace(before, after);
      if (hasWalletCookie) js = js.replace(/Demo\s+coins/gi, "Sharika Coins").replace(/\bVCOIN\b/g, "COIN");
      return new Response(request.method === "HEAD" ? null : js, { headers: { ...cors, "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Recovered-Host-Patch": "authenticated-host-only", ...hasWalletCookie ? { "X-Sharika-Wallet-Mode": "sharika-coins" } : {} } });
    }
    const headers = new Headers(cors);
    object.writeHttpMetadata(headers);
    headers.set("Cache-Control", "public, max-age=3600");
    headers.set("X-Recovered-Object", selected);
    if (selected.endsWith("/games/sw.js")) headers.set("Service-Worker-Allowed", "/");
    if (hasWalletCookie && /\.(?:html|js)$/.test(clean)) {
      const source = await object.text();
      const branded = source.replace(/Demo\s+coins/gi, "Sharika Coins").replace(/Virtual\s+coins/gi, "Sharika Coins").replace(/\bVCOIN\b/g, "COIN");
      headers.set("Cache-Control", "private, no-store");
      headers.set("X-Sharika-Wallet-Mode", "sharika-coins");
      if (clean.startsWith("/games/")) {
        headers.delete("X-Frame-Options");
        const parents = "'self' https://sharika-private-center-production.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev";
        let policy = headers.get("Content-Security-Policy") || "";
        if (/frame-ancestors\s+[^;]*/i.test(policy)) policy = policy.replace(/frame-ancestors\s+[^;]*/i, "frame-ancestors " + parents);
        else policy += (policy ? "; " : "") + "frame-ancestors " + parents;
        headers.set("Content-Security-Policy", policy);
      }
      return new Response(request.method === "HEAD" ? null : branded, { headers });
    }
    if (clean.startsWith("/games/")) {
      headers.delete("X-Frame-Options");
      const parents = "'self' https://sharika-private-center-production.soverixnet.workers.dev https://sharika-private-center-production.soverixnet.workers.dev";
      let policy = headers.get("Content-Security-Policy") || "";
      if (/frame-ancestors\s+[^;]*/i.test(policy))
        policy = policy.replace(/frame-ancestors\s+[^;]*/i, "frame-ancestors " + parents);
      else policy += (policy ? "; " : "") + "frame-ancestors " + parents;
      headers.set("Content-Security-Policy", policy);
    }
    return new Response(request.method === "HEAD" ? null : object.body, { headers });
  },
  async scheduled(controller, env, ctx) {
    if (!env.DB) throw new Error("hosted_game_reconciliation_db_unavailable");
    const work = scanStaleHostedGameWalletIntents(env.DB, { olderThanMinutes: 5, limit: 100 });
    if (ctx?.waitUntil) ctx.waitUntil(work);
    else await work;
  }
};
export {
  worker_sharika_staging_default as default
};
//# sourceMappingURL=worker.sharika-production.js.map
