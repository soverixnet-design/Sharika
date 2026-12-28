import { gameLicenseAllowsLaunch } from "./private-center.mjs";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
const REQUEST_ID = /^[A-Za-z0-9:_-]{12,80}$/;
const ROUND_ID = /^[A-Za-z0-9:_-]{1,100}$/;
const SECRET = /^[\x21-\x7E]{32,256}$/;
const MAX_TRANSACTION = 250_000_000_000_000;
const MAX_BALANCE = Number.MAX_SAFE_INTEGER;
const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const sha256 = async value => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
const sha256Hex = async value => hex(await sha256(value));
const randomHex = (length = 16) => hex(crypto.getRandomValues(new Uint8Array(length)));
const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

async function readBody(request, allowedKeys) {
  const raw = await request.text();
  if (raw.length > 4096) throw Object.assign(new Error("request_too_large"), { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { throw Object.assign(new Error("invalid_json"), { status: 400 }); }
  if (!body || Array.isArray(body) || typeof body !== "object" ||
      Object.keys(body).some(key => !allowedKeys.includes(key)))
    throw Object.assign(new Error("invalid_request"), { status: 400 });
  return body;
}
function serviceAuthorized(request, env) {
  const secret = env?.HOSTED_GAME_REDEEM_SECRET;
  if (typeof secret !== "string" || !SECRET.test(secret)) return "service_auth_not_configured";
  return request.headers.get("authorization") === "Bearer " + secret ? null : "service_unauthorized";
}
async function gateGame(db, gameSlug) {
  const gate = await gameLicenseAllowsLaunch(db, "sharika-primary", gameSlug);
  return gate.allowed ? null : gate.reason || "game_license_required";
}
async function loadHostedSession(db, token, { requireCurrent = true, requireGate = true } = {}) {
  if (!TOKEN.test(token || "")) return { error: "hosted_game_session_invalid", status: 401 };
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    "SELECT s.id,s.game_slug,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,s.revoked_at," +
    "u.public_no,u.name,u.coins,u.status,u.minor,i.enabled AS integration_enabled," +
    "i.wallet_mode AS integration_wallet,c.enabled AS game_enabled,cp.published," +
    "lp.wallet_mode AS product_wallet " +
    "FROM sharika_hosted_game_sessions s " +
    "JOIN sharika_users u ON u.auth_uid=s.auth_uid " +
    "LEFT JOIN sharika_game_integrations i ON i.game_slug=s.game_slug " +
    "LEFT JOIN sharika_game_catalog c ON c.id=s.game_slug " +
    "LEFT JOIN sharika_center_publishing cp ON cp.id=s.game_slug AND cp.kind='game' " +
    "LEFT JOIN sharika_game_license_products lp ON lp.game_id=s.game_slug " +
    "WHERE s.session_hash=? LIMIT 1"
  ).bind(await sha256Hex(token)).first();
  if (!row || row.status !== "active" || Number(row.minor) !== 0)
    return { error: "hosted_game_session_invalid", status: 401 };
  if (requireCurrent && (row.revoked_at !== null || Number(row.expires_at) <= now))
    return { error: "hosted_game_session_expired", status: 401 };
  if (requireCurrent && (Number(row.integration_enabled) !== 1 ||
      Number(row.game_enabled) !== 1 || Number(row.published) !== 1 ||
      row.integration_wallet !== "sharika-coins"))
    return { error: "game_disabled", status: 403 };
  if (requireGate) {
    const denied = await gateGame(db, row.game_slug);
    if (denied) return { error: "game_license_required", reason: denied, status: 403 };
  }
  return { session: row };
}
async function redeemLaunchTicket(db, body) {
  const ticketHash = await sha256Hex(body.launch_ticket);
  const now = Math.floor(Date.now() / 1000);
  const launch = await db.prepare(
    "SELECT s.id,s.auth_uid,s.room_id,s.table_id,s.game_mode,s.expires_at,s.consumed_at," +
    "u.public_no,u.name,u.coins,u.status,u.minor,i.enabled AS integration_enabled," +
    "i.wallet_mode AS integration_wallet,c.enabled AS game_enabled,p.published " +
    "FROM sharika_game_launch_sessions s " +
    "JOIN sharika_users u ON u.auth_uid=s.auth_uid " +
    "JOIN sharika_game_integrations i ON i.game_slug=s.game_slug " +
    "JOIN sharika_game_catalog c ON c.id=s.game_slug " +
    "JOIN sharika_center_publishing p ON p.id=s.game_slug AND p.kind='game' " +
    "WHERE s.ticket_hash=? AND s.game_slug=? AND s.expires_at>? AND s.consumed_at IS NULL LIMIT 1"
  ).bind(ticketHash, body.game_slug, now).first();
  if (!launch || launch.status !== "active" || Number(launch.minor) !== 0 ||
      Number(launch.integration_enabled) !== 1 || Number(launch.game_enabled) !== 1 ||
      Number(launch.published) !== 1 || launch.integration_wallet !== "sharika-coins")
    return json({ error: "launch_ticket_invalid_or_game_unavailable" }, 401);

  const denied = await gateGame(db, body.game_slug);
  if (denied) return json({ error: "game_license_required", reason: denied }, 403);

  const consumed = await db.prepare(
    "UPDATE sharika_game_launch_sessions SET consumed_at=? " +
    "WHERE id=? AND consumed_at IS NULL AND expires_at>? RETURNING id"
  ).bind(now, launch.id, now).first();
  if (!consumed?.id) return json({ error: "launch_ticket_invalid_or_expired" }, 401);

  const token = randomToken();
  const roomId = launch.game_mode === "center" ? "center" : launch.room_id;
  const sessionId = "hgs-" + randomHex(16);
  const expiresAt = now + 1800;
  await db.prepare(
    "INSERT INTO sharika_hosted_game_sessions(" +
    "id,launch_session_id,session_hash,game_slug,auth_uid,room_id,table_id,game_mode,created_at,expires_at" +
    ") VALUES(?,?,?,?,?,?,?,?,?,?)"
  ).bind(sessionId, launch.id, await sha256Hex(token), body.game_slug, launch.auth_uid,
    roomId, launch.table_id, launch.game_mode, now, expiresAt).run();

  return json({
    game_session: token,
    game_slug: body.game_slug,
    auth_uid: launch.auth_uid,
    room_id: roomId,
    table_id: launch.table_id,
    game_mode: launch.game_mode,
    expires_in_seconds: 1800
  }, 201);
}
async function validateSession(db, body) {
  const result = await loadHostedSession(db, body.game_session);
  if (result.error) return json({ valid: false, error: result.error }, result.status);
  const s = result.session;
  return json({
    valid: true,
    game_slug: s.game_slug,
    auth_uid: s.auth_uid,
    room_id: s.room_id,
    table_id: s.table_id,
    game_mode: s.game_mode,
    display_name: String(s.name || "Sharika Player").slice(0, 80),
    public_no: Number(s.public_no),
    coins: Number(s.coins) || 0
  });
}
async function applyWalletDelta(db, session, { action, amount, requestId, roundId, reason }) {
  const delta = action === "debit" ? -amount : amount;
  const prior = await db.prepare(
    "SELECT delta,reason,balance_after FROM sharika_wallet_ledger " +
    "WHERE auth_uid=? AND currency='coins' AND request_id=? LIMIT 1"
  ).bind(session.auth_uid, requestId).first();
  if (prior) {
    if (Number(prior.delta) !== delta || prior.reason !== reason)
      return json({ error: "idempotency_conflict" }, 409);
    const user = await db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=?")
      .bind(session.auth_uid).first();
    return json({
      ok: true, action, amount, coins: Number(user?.coins) || 0,
      game_slug: session.game_slug, round_id: roundId, duplicate: true
    });
  }

  try {
    await db.batch([
      db.prepare(
        "UPDATE sharika_users SET coins=coins+?,updated_at=datetime('now') " +
        "WHERE auth_uid=? AND status='active' AND minor=0 " +
        "AND coins+?>=0 AND coins+?<=? " +
        "AND NOT EXISTS(SELECT 1 FROM sharika_wallet_ledger " +
        "WHERE auth_uid=? AND currency='coins' AND request_id=?)"
      ).bind(delta, session.auth_uid, delta, delta, MAX_BALANCE, session.auth_uid, requestId),
      db.prepare(
        "INSERT INTO sharika_wallet_ledger(auth_uid,currency,delta,balance_after,reason,request_id) " +
        "SELECT ?, 'coins', ?, coins, ?, ? FROM sharika_users " +
        "WHERE auth_uid=? AND changes()=1"
      ).bind(session.auth_uid, delta, reason, requestId, session.auth_uid)
    ]);
  } catch (error) {
    const replay = await db.prepare(
      "SELECT delta,reason FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id=? LIMIT 1"
    ).bind(session.auth_uid, requestId).first().catch(() => null);
    if (!replay || Number(replay.delta) !== delta || replay.reason !== reason) throw error;
  }

  const saved = await db.prepare(
    "SELECT delta,reason FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id=? LIMIT 1"
  ).bind(session.auth_uid, requestId).first();
  const user = await db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=?")
    .bind(session.auth_uid).first();
  if (!saved) {
    const current = Number(user?.coins) || 0;
    return action === "debit"
      ? json({ error: current < amount ? "hosted_game_insufficient_coins" : "wallet_debit_rejected" }, 422)
      : json({ error: "wallet_balance_limit" }, 409);
  }
  if (Number(saved.delta) !== delta || saved.reason !== reason)
    return json({ error: "idempotency_conflict" }, 409);
  return json({
    ok: true, action, amount, coins: Number(user?.coins) || 0,
    game_slug: session.game_slug, round_id: roundId, duplicate: false
  });
}
async function walletTransaction(db, body) {
  // Resolve the signed token first without requiring a live expiry. This lets
  // a retry return its original idempotent result after a delayed network retry.
  const initial = await loadHostedSession(db, body.game_session, { requireCurrent: false, requireGate: false });
  if (initial.error) return json({ error: initial.error }, initial.status);
  let session = initial.session;
  if (session.integration_wallet !== "sharika-coins" || session.product_wallet === "none")
    return json({ error: "game_wallet_not_enabled" }, 403);

  if (body.action === "debit") {
    const prior = await db.prepare(
      "SELECT delta,reason FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id=? LIMIT 1"
    ).bind(session.auth_uid, body.request_id).first();
    if (!prior) {
      const current = await loadHostedSession(db, body.game_session, { requireCurrent: true, requireGate: true });
      if (current.error) return json({ error: current.error }, current.status);
      session = current.session;
    }
  } else {
    // A payout may be retried after expiry/revocation, but only if this same
    // authenticated game session already debited this round.
    const debit = await db.prepare(
      "SELECT delta FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND reason=? LIMIT 1"
    ).bind(session.auth_uid, "hosted_game:" + session.game_slug + ":debit:" + body.round_id).first();
    if (!debit || Number(debit.delta) >= 0)
      return json({ error: "hosted_game_original_debit_missing" }, 409);
  }
  const reason = "hosted_game:" + session.game_slug + ":" + body.action + ":" + body.round_id;
  return applyWalletDelta(db, session, {
    action: body.action, amount: body.amount, requestId: body.request_id,
    roundId: body.round_id, reason
  });
}
async function walletRefund(db, body) {
  const result = await loadHostedSession(db, body.game_session, { requireCurrent: false, requireGate: false });
  if (result.error) return json({ error: result.error }, result.status);
  const session = result.session;
  const original = await db.prepare(
    "SELECT delta,reason FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id=? LIMIT 1"
  ).bind(session.auth_uid, body.original_debit_request_id).first();
  const expectedReason = "hosted_game:" + session.game_slug + ":debit:" + body.round_id;
  if (!original || Number(original.delta) !== -body.amount || original.reason !== expectedReason)
    return json({ error: "hosted_game_original_debit_missing" }, 409);
  const reason = "hosted_game:" + session.game_slug + ":refund:" + body.round_id + ":" + body.original_debit_request_id;
  const result2 = await applyWalletDelta(db, session, {
    action: "refund", amount: body.amount, requestId: body.request_id,
    roundId: body.round_id, reason
  });
  if (result2.status >= 400) return result2;
  const data = await result2.json();
  return json({
    ...data, action: "refund",
    original_debit_request_id: body.original_debit_request_id
  }, result2.status);
}

export async function handleHostedGameInternal({ request, env, path }) {
  if (!env?.DB) return json({ error: "database_unavailable" }, 503);
  const authError = serviceAuthorized(request, env);
  if (authError) return json({ error: authError }, authError === "service_unauthorized" ? 401 : 503);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    if (path === "/internal/v1/hosted-games/redeem") {
      const body = await readBody(request, ["launch_ticket", "game_slug"]);
      if (typeof body.launch_ticket !== "string" || !TOKEN.test(body.launch_ticket) ||
          typeof body.game_slug !== "string" || !SLUG.test(body.game_slug))
        return json({ error: "invalid_redemption" }, 400);
      return await redeemLaunchTicket(env.DB, body);
    }
    if (path === "/internal/v1/hosted-games/session/validate") {
      const body = await readBody(request, ["game_session"]);
      if (typeof body.game_session !== "string" || !TOKEN.test(body.game_session))
        return json({ error: "invalid_game_session" }, 400);
      return await validateSession(env.DB, body);
    }
    if (path === "/internal/v1/hosted-games/wallet/transaction") {
      const body = await readBody(request, ["game_session", "action", "amount", "request_id", "round_id"]);
      if (typeof body.game_session !== "string" || !TOKEN.test(body.game_session) ||
          !["debit", "credit"].includes(body.action) ||
          !Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > MAX_TRANSACTION ||
          typeof body.request_id !== "string" || !REQUEST_ID.test(body.request_id) ||
          typeof body.round_id !== "string" || !ROUND_ID.test(body.round_id))
        return json({ error: "invalid_hosted_game_wallet_transaction" }, 400);
      return await walletTransaction(env.DB, body);
    }
    if (path === "/internal/v1/hosted-games/wallet/refund") {
      const body = await readBody(request, ["game_session", "amount", "request_id", "round_id", "original_debit_request_id"]);
      if (typeof body.game_session !== "string" || !TOKEN.test(body.game_session) ||
          !Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > MAX_TRANSACTION ||
          typeof body.request_id !== "string" || !REQUEST_ID.test(body.request_id) ||
          typeof body.round_id !== "string" || !ROUND_ID.test(body.round_id) ||
          typeof body.original_debit_request_id !== "string" || !REQUEST_ID.test(body.original_debit_request_id))
        return json({ error: "invalid_hosted_game_refund" }, 400);
      return await walletRefund(env.DB, body);
    }
    return json({ error: "not_found" }, 404);
  } catch (error) {
    const message = String(error?.message || "hosted_game_internal_error").slice(0, 120);
    console.error("hosted_game_internal_error", message);
    return json({ error: message }, error?.status || 503);
  }
}
