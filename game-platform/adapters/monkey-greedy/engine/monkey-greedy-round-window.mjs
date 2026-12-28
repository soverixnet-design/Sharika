import { monkeyGreedyRound } from "./game-rules.mjs";

const WINDOW_MS = 20_000;
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
async function sessionId(token) {
  const bytes = new TextEncoder().encode(JSON.stringify({ token }));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function assertSession(session) {
  if (!session || session.gameSlug !== "monkey-greedy" ||
      typeof session.authUid !== "string" || !session.authUid ||
      typeof session.gameSessionToken !== "string" || !SESSION_TOKEN.test(session.gameSessionToken) ||
      !["center", "room"].includes(session.gameMode)) {
    throw new Error("hosted_game_session_invalid");
  }
}
function decodeBets(value) {
  try {
    const bets = JSON.parse(value || "[]");
    if (!Array.isArray(bets)) throw new Error();
    return bets;
  } catch {
    throw new Error("monkey_round_bets_corrupt");
  }
}
function decodeWindow(row) {
  return {
    round_id: row.round_id,
    opened_at: Number(row.opened_at),
    betting_ends_at: Number(row.betting_ends_at),
    status: row.status,
    version: Number(row.version || 0),
    stake: Number(row.stake || 0),
    bets: decodeBets(row.bets_json)
  };
}
export async function openMonkeyGreedyRound({ db, session, now = Date.now() }) {
  assertSession(session);
  if (!db || typeof db.prepare !== "function") throw new Error("hosted_game_services_unavailable");
  const sid = await sessionId(session.gameSessionToken);
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='expired',updated_at=? WHERE user_id=? AND session_id=? AND status='open' AND betting_ends_at<=? AND bet_count=0")
    .bind(now, session.authUid, sid, now).run();
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='locked',updated_at=? WHERE user_id=? AND session_id=? AND status='open' AND betting_ends_at<=? AND bet_count>0")
    .bind(now, session.authUid, sid, now).run();
  const pending = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE user_id=? AND session_id=? AND status='locked' AND bet_count>0 ORDER BY opened_at DESC LIMIT 1")
    .bind(session.authUid, sid).first();
  if (pending) return { ...decodeWindow(pending), pending: true };
  const roundId = crypto.randomUUID();
  await db.prepare("INSERT OR IGNORE INTO sharika_monkey_greedy_round_windows(round_id,user_id,session_id,opened_at,betting_ends_at,status,created_at,updated_at) VALUES(?,?,?,?,?,'open',?,?)")
    .bind(roundId, session.authUid, sid, now, now + WINDOW_MS, now, now).run();
  const row = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE user_id=? AND session_id=? AND status='open' ORDER BY opened_at DESC LIMIT 1")
    .bind(session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_open_failed");
  return decodeWindow(row);
}
export async function saveMonkeyGreedyBets({ db, session, roundId, bets, version, now = Date.now() }) {
  assertSession(session);
  if (!Array.isArray(bets) || bets.length > 50) throw new TypeError("invalid_bets");
  if (!Number.isSafeInteger(version) || version < 0) throw new RangeError("monkey_bet_version_invalid");
  const sid = await sessionId(session.gameSessionToken);
  const clean = bets.length ? monkeyGreedyRound({ bets, rng: () => 0 }).bets : [];
  const stake = clean.reduce((sum, bet) => sum + bet.amount, 0);
  const player = await db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=? AND status='active' AND minor=0 LIMIT 1").bind(session.authUid).first();
  if (!player) throw new Error("hosted_game_player_unavailable");
  if (stake > Number(player.coins || 0)) throw new Error("hosted_game_insufficient_coins");
  const row = await db.prepare("SELECT round_id,betting_ends_at,status,version FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
    .bind(roundId, session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_not_found");
  if (row.status !== "open" || now >= Number(row.betting_ends_at)) throw new Error("monkey_bet_window_closed");
  const serialized = JSON.stringify(clean);
  if (Number(row.version || 0) !== version) {
    if (row.bets_json === serialized) {
      const current = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
        .bind(roundId, session.authUid, sid).first();
      return decodeWindow(current);
    }
    throw new Error("monkey_bet_version_conflict");
  }
  const result = await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET bets_json=?,stake=?,bet_count=?,version=version+1,updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open' AND betting_ends_at>? AND version=?")
    .bind(serialized, stake, clean.length, now, roundId, session.authUid, sid, now, version).run();
  if (result?.meta?.changes === 0) throw new Error("monkey_bet_window_closed");
  const updated = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
    .bind(roundId, session.authUid, sid).first();
  if (!updated || Number(updated.version) !== version + 1 || updated.bets_json !== serialized) {
    throw new Error("monkey_bet_save_conflict");
  }
  return decodeWindow(updated);
}
export async function lockMonkeyGreedyRound({ db, session, roundId, now = Date.now() }) {
  assertSession(session);
  const sid = await sessionId(session.gameSessionToken);
  const row = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
    .bind(roundId, session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_not_found");
  if (row.status === "settled" || row.status === "locked") return decodeWindow(row);
  if (row.status !== "open") throw new Error("monkey_round_not_open");
  if (now < Number(row.betting_ends_at)) throw new Error("monkey_round_not_locked");
  if (now > Number(row.betting_ends_at) + 60_000) {
    await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='expired',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open'")
      .bind(now, roundId, session.authUid, sid).run();
    throw new Error("monkey_round_expired");
  }
  if (!decodeBets(row.bets_json).length) throw new Error("monkey_round_no_bets");
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='locked',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open' AND betting_ends_at<=?")
    .bind(now, roundId, session.authUid, sid, now).run();
  const updated = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
    .bind(roundId, session.authUid, sid).first();
  if (!updated || !["locked", "settled"].includes(updated.status)) throw new Error("monkey_round_lock_failed");
  return decodeWindow(updated);
}
export async function markMonkeyGreedyRoundSettled({ db, session, roundId, now = Date.now() }) {
  assertSession(session);
  const sid = await sessionId(session.gameSessionToken);
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='settled',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status IN ('locked','settled')")
    .bind(now, roundId, session.authUid, sid).run();
  const row = await db.prepare("SELECT status FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1")
    .bind(roundId, session.authUid, sid).first();
  if (!row || row.status !== "settled") throw new Error("monkey_round_settlement_marker_failed");
}
