import { createHostedWalletAdapter } from "../engine/hosted-wallet-adapter.mjs";
import { playFourGameRound } from "../engine/four-game-controller.mjs";
import { openMonkeyGreedyRound, saveMonkeyGreedyBets, lockMonkeyGreedyRound, markMonkeyGreedyRoundSettled } from "../engine/monkey-greedy-round-window.mjs";

const GAME_SLUGS = new Set(["crash", "roulette", "greedy-baby", "fruit-machine", "monkey-greedy"]);
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

async function readJson(request) {
  const raw = await request.text();
  if (raw.length > 4096) throw Object.assign(new Error("request_too_large"), { status: 413 });
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error("invalid_json"), { status: 400 }); }
}
async function readRoundBody(request, gameSlug) {
  const body = await readJson(request);
  const allowed = gameSlug === "monkey-greedy" ? ["round_id"] : ["round_id", "input"];
  if (!body || Array.isArray(body) || typeof body !== "object" ||
      Object.keys(body).some(key => !allowed.includes(key)) ||
      typeof body.round_id !== "string" ||
      (gameSlug !== "monkey-greedy" && (!body.input || typeof body.input !== "object" || Array.isArray(body.input)))) {
    throw Object.assign(new Error("invalid_game_round_request"), { status: 400 });
  }
  return body;
}
async function readBetBody(request) {
  const body = await readJson(request);
  if (!body || Array.isArray(body) || typeof body !== "object" ||
      Object.keys(body).some(key => !["round_id", "bets", "version"].includes(key)) ||
      typeof body.round_id !== "string" || !Array.isArray(body.bets) ||
      !Number.isSafeInteger(body.version) || body.version < 0) {
    throw Object.assign(new Error("invalid_monkey_bets_request"), { status: 400 });
  }
  return body;
}
function errorStatus(error) {
  if (error?.status) return error.status;
  const message = String(error?.message || "");
  if (/insufficient|balance_low|coin_limit/i.test(message)) return 422;
  if (/monkey_(round|bet)_|conflict|identity|invalid|out_of_range|not_playable/i.test(message)) return 409;
  return 503;
}
export async function handleFourGameApi({ request, env, session, walletGameSlug = session?.gameSlug }) {
  if (!session || !GAME_SLUGS.has(session.gameSlug) ||
      typeof session.authUid !== "string" || !session.authUid ||
      typeof session.gameSessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(session.gameSessionToken) ||
      !["center", "room"].includes(session.gameMode)) {
    return json({ error: "hosted_game_session_invalid" }, 401);
  }
  if (request.method !== "POST") return json({ error: "not_found" }, 404);
  const pathname = new URL(request.url).pathname;
  if (!env?.SHARIKA_ID_DB || typeof env.SHARIKA_ID_DB.prepare !== "function") {
    return json({ error: "hosted_game_services_unavailable" }, 503);
  }
  if (session.gameSlug === "monkey-greedy" && pathname === "/api/new-games/monkey-greedy/profile") {
    try {
      const player = await env.SHARIKA_ID_DB.prepare(
        "SELECT name,public_no,coins FROM sharika_users WHERE auth_uid=? AND status='active' AND minor=0 LIMIT 1"
      ).bind(session.authUid).first();
      if (!player) return json({ error: "hosted_game_player_unavailable" }, 401);
      return json({ ok: true, profile: {
        display_name: String(player.name || "Sharika Player").slice(0, 80),
        public_no: Number(player.public_no) || 0,
        coins: Number(player.coins) || 0
      } });
    } catch (error) {
      return json({ error: String(error?.message || "hosted_game_profile_unavailable").slice(0, 120) }, 503);
    }
  }
  if (session.gameSlug === "monkey-greedy" && pathname === "/api/new-games/monkey-greedy/open") {
    try {
      const window = await openMonkeyGreedyRound({ db: env.SHARIKA_ID_DB, session });
      return json({ ok: true, ...window, server_now: Date.now() });
    } catch (error) {
      return json({ error: String(error?.message || "monkey_round_open_failed").slice(0, 120) }, errorStatus(error));
    }
  }
  if (session.gameSlug === "monkey-greedy" && pathname === "/api/new-games/monkey-greedy/bets") {
    try {
      const body = await readBetBody(request);
      const saved = await saveMonkeyGreedyBets({ db: env.SHARIKA_ID_DB, session, roundId: body.round_id, bets: body.bets, version: body.version });
      return json({ ok: true, version: saved.version, stake: saved.stake, bets: saved.bets });
    } catch (error) {
      return json({ error: String(error?.message || "monkey_bets_save_failed").slice(0, 120) }, errorStatus(error));
    }
  }
  if (pathname !== "/api/new-games/round") return json({ error: "not_found" }, 404);
  if (!env?.SHARIKA_API || typeof env.SHARIKA_API.fetch !== "function") {
    return json({ error: "hosted_game_services_unavailable" }, 503);
  }
  try {
    const body = await readRoundBody(request, session.gameSlug);
    let input = body.input;
    if (session.gameSlug === "monkey-greedy") {
      // The client submits only the server-issued round ID. Bets are loaded from
      // the D1 window, which accepted each update only before the server deadline.
      const window = await lockMonkeyGreedyRound({ db: env.SHARIKA_ID_DB, session, roundId: body.round_id });
      input = { bets: window.bets };
    }
    const wallet = createHostedWalletAdapter({
      fetcher: request => env.SHARIKA_API.fetch(request),
      apiOrigin: env.SHARIKA_API_ORIGIN,
      serviceSecret: env.HOSTED_GAME_REDEEM_SECRET,
      expectedGameSlug: walletGameSlug
    });
    const result = await playFourGameRound({
      db: env.SHARIKA_ID_DB,
      wallet,
      session,
      gameSlug: session.gameSlug,
      roundId: body.round_id,
      input
    });
    if (session.gameSlug === "monkey-greedy") {
      await markMonkeyGreedyRoundSettled({ db: env.SHARIKA_ID_DB, session, roundId: body.round_id });
    }
    return json({ ok: true, game: session.gameSlug, result });
  } catch (error) {
    const message = String(error?.message || "hosted_game_round_failed").slice(0, 120);
    return json({ error: message }, errorStatus(error));
  }
}
