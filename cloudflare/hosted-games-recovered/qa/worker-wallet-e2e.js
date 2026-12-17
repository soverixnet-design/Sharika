const GAME_ORIGIN = "https://star-games-wallet-staging.soverixnet.workers.dev";
const AUTH_UID = "qa_hosted_e2e_20261218_01";
const PUBLIC_NO = 88990002;
const START_COINS = 10000;
const FOOD_MULTIPLIERS = [10,15,25,45,5,5,5,5];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const sha = async value => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const json = (body, status = 200) => new Response(JSON.stringify(body, null, 2), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
async function gameFetch(path, cookie, options = {}) {
  const headers = {
    origin: GAME_ORIGIN,
    "sec-fetch-site": "same-origin",
    ...(cookie ? { cookie } : {}),
    ...(options.body ? { "content-type": "application/json" } : {})
  };
  const response = await fetch(GAME_ORIGIN + path, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: "error"
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = { raw: raw.slice(0, 500) }; }
  return { status: response.status, headers: response.headers, body };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/run" || url.searchParams.get("key") !== env.TEST_PATH_TOKEN)
      return json({ error: "not_found" }, 404);
    if (!env.SHARIKA_DB || !env.GAME_DB || !env.TEST_PATH_TOKEN) return json({ error: "qa_bindings_missing" }, 503);
    const startedAt = Math.floor(Date.now() / 1000);
    let launchId = null, appSessionHash = null, sessionId = null, cookie = "";
    const evidence = { environment: "staging", game_slug: "star-food", auth_uid: AUTH_UID, public_no: PUBLIC_NO };
    try {
      const existing = await env.SHARIKA_DB.prepare(
        "SELECT auth_uid,public_no FROM sharika_users WHERE auth_uid=? OR public_no=?"
      ).bind(AUTH_UID, PUBLIC_NO).first();
      if (existing && (existing.auth_uid !== AUTH_UID || Number(existing.public_no) !== PUBLIC_NO))
        throw new Error("qa_identity_collision");
      if (!existing) {
        await env.SHARIKA_DB.prepare(
          "INSERT INTO sharika_users(public_no,auth_uid,name,birthdate,minor,coins,country) VALUES(?,?,?,'1990-01-01',0,?,'QA')"
        ).bind(PUBLIC_NO, AUTH_UID, "Hosted Wallet E2E QA", START_COINS).run();
      }
      const userBefore = await env.SHARIKA_DB.prepare(
        "SELECT coins,status,minor FROM sharika_users WHERE auth_uid=?"
      ).bind(AUTH_UID).first();
      if (!userBefore || userBefore.status !== "active" || Number(userBefore.minor) !== 0 || Number(userBefore.coins) < 1000)
        throw new Error("qa_user_not_eligible");
      evidence.balance_before = Number(userBefore.coins);

      const ticket = b64url(crypto.getRandomValues(new Uint8Array(32)));
      const ticketHash = await sha(ticket);
      launchId = "qa-launch-" + crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      await env.SHARIKA_DB.prepare(
        "INSERT INTO sharika_game_launch_sessions(id,ticket_hash,game_slug,auth_uid,room_id,match_id,expires_at,table_id,game_mode) VALUES(?,?,'star-food',?,NULL,NULL,?,'main','center')"
      ).bind(launchId, ticketHash, AUTH_UID, now + 90).run();
      const redeemed = await gameFetch("/api/sharika/session/redeem", null, {
        method: "POST", body: { launch_ticket: ticket, game_slug: "star-food" }
      });
      evidence.redemption_status = redeemed.status;
      if (redeemed.status !== 201) throw new Error("worker_redemption_failed:" + JSON.stringify(redeemed.body));
      const setCookie = redeemed.headers.get("set-cookie") || "";
      cookie = setCookie.split(";")[0];
      if (!cookie.startsWith("__Host-sharika_game_session=")) throw new Error("http_only_session_cookie_missing");
      appSessionHash = await sha(decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1)));
      const appSession = await env.GAME_DB.prepare(
        "SELECT id,game_slug,auth_uid,room_id,table_id,game_mode,expires_at FROM sharika_app_game_sessions WHERE token_hash=?"
      ).bind(appSessionHash).first();
      if (!appSession || appSession.game_slug !== "star-food" || appSession.auth_uid !== AUTH_UID || appSession.room_id !== "center")
        throw new Error("provider_session_not_persisted");
      sessionId = appSession.id;
      evidence.provider_session_id = sessionId;

      let state = null, betRound = null;
      const betDeadline = Date.now() + 50000;
      while (Date.now() < betDeadline) {
        const response = await gameFetch("/api/room-round/state", cookie);
        if (response.status !== 200) throw new Error("game_state_failed:" + JSON.stringify(response.body));
        state = response.body.state;
        if (state?.round?.phase === "bet" && Number(state.round.msLeft) >= 5000) { betRound = state.round; break; }
        await sleep(300);
      }
      if (!betRound) throw new Error("no_bet_window_available");
      const roundNo = Number(betRound.id);
      const result = await env.GAME_DB.prepare(
        "SELECT result_index,result_hash FROM hosted_game_rounds WHERE game_slug='star-food' AND round_no=?"
      ).bind(roundNo).first();
      if (!result || !Number.isInteger(Number(result.result_index))) throw new Error("round_result_not_persisted");
      const winningSlot = Number(result.result_index);
      const amount = 100;
      const expectedPayout = amount * FOOD_MULTIPLIERS[winningSlot];
      const command = {
        command_id: "qa-e2e-" + crypto.randomUUID(),
        round_id: String(roundNo),
        bets: [{ slot: winningSlot, amount }]
      };
      const debit = await gameFetch("/api/room-round/bets", cookie, { method: "POST", body: command });
      evidence.bet_status = debit.status;
      evidence.bet_response = debit.body;
      if (debit.status !== 200 || Number(debit.body.total) !== amount || Number(debit.body.balance) !== Number(userBefore.coins) - amount)
        throw new Error("wallet_debit_not_confirmed:" + JSON.stringify(debit.body));

      const replay = await gameFetch("/api/room-round/bets", cookie, { method: "POST", body: command });
      evidence.duplicate_replay_status = replay.status;
      evidence.duplicate_replay = replay.body;
      if (replay.status !== 200 || replay.body.replayed !== true)
        throw new Error("duplicate_bet_replay_failed:" + JSON.stringify(replay.body));

      const nextRoundDeadline = Date.now() + 50000;
      let nextRoundSeen = false;
      while (Date.now() < nextRoundDeadline) {
        const response = await gameFetch("/api/room-round/state", cookie);
        if (response.status !== 200) throw new Error("settlement_poll_failed:" + JSON.stringify(response.body));
        if (Number(response.body.state?.round?.id) !== roundNo) { nextRoundSeen = true; break; }
        await sleep(500);
      }
      if (!nextRoundSeen) throw new Error("next_round_not_reached");
      const records = await gameFetch("/api/room-round/records", cookie);
      if (records.status !== 200) throw new Error("settlement_records_failed");
      const settlement = (records.body.records || []).find(x => Number(x.roundId) === roundNo);
      if (!settlement || Number(settlement.stake) !== amount || Number(settlement.payout) !== expectedPayout)
        throw new Error("game_settlement_not_confirmed:" + JSON.stringify(settlement));

      const walletTransactions = await env.SHARIKA_DB.prepare(
        "SELECT id,game_slug,round_id,action,amount,balance_after,request_id,created_at FROM sharika_hosted_game_transactions WHERE auth_uid=? AND game_slug='star-food' AND round_id=? ORDER BY created_at,id"
      ).bind(AUTH_UID, String(roundNo)).all();
      const ledger = await env.SHARIKA_DB.prepare(
        "SELECT id,delta,balance_after,reason,request_id,created_at FROM sharika_wallet_ledger WHERE auth_uid=? AND currency='coins' AND request_id LIKE 'hosted-game:%:star-food:%' AND created_at>=datetime('now','-10 minutes') ORDER BY id"
      ).bind(AUTH_UID).all();
      const intents = await env.GAME_DB.prepare(
        "SELECT id,action,amount,request_id,round_id,status,receipt_coins FROM hosted_game_wallet_intents WHERE auth_uid=? AND game_slug='star-food' AND round_id=? ORDER BY created_at,id"
      ).bind(AUTH_UID, String(roundNo)).all();
      const userAfter = await env.SHARIKA_DB.prepare("SELECT coins FROM sharika_users WHERE auth_uid=?").bind(AUTH_UID).first();
      const tx = walletTransactions.results || [], led = ledger.results || [], intentRows = intents.results || [];
      evidence.round_id = String(roundNo);
      evidence.result_index = winningSlot;
      evidence.bet_amount = amount;
      evidence.expected_payout = expectedPayout;
      evidence.settlement = settlement;
      evidence.wallet_transactions = tx;
      evidence.wallet_ledger = led;
      evidence.provider_intents = intentRows;
      evidence.balance_after = Number(userAfter?.coins);
      evidence.expected_balance_after = Number(userBefore.coins) - amount + expectedPayout;
      evidence.checks = {
        debit_and_credit_transactions: tx.length === 2 && tx.some(x => x.action === "debit" && Number(x.amount) === amount) && tx.some(x => x.action === "credit" && Number(x.amount) === expectedPayout),
        ledger_debit_and_win: led.length === 2 && led.some(x => x.reason === "game_bet" && Number(x.delta) === -amount) && led.some(x => x.reason === "game_win" && Number(x.delta) === expectedPayout),
        both_intents_complete: intentRows.length === 2 && intentRows.every(x => x.status === "complete"),
        balance_reconciles: Number(userAfter?.coins) === evidence.expected_balance_after,
        game_settlement_matches_wallet: Number(settlement.payout) === expectedPayout
      };
      if (Object.values(evidence.checks).some(v => !v)) throw new Error("database_reconciliation_failed");
      evidence.result = "PASS";
      return json(evidence);
    } catch (error) {
      evidence.result = "FAIL";
      evidence.error = String(error?.message || error);
      return json(evidence, 500);
    } finally {
      if (launchId) {
        const now = Math.floor(Date.now() / 1000);
        await env.SHARIKA_DB.prepare("UPDATE sharika_hosted_game_sessions SET revoked_at=? WHERE launch_session_id=? AND revoked_at IS NULL")
          .bind(now, launchId).run().catch(() => {});
        await env.SHARIKA_DB.prepare("UPDATE sharika_game_launch_sessions SET consumed_at=? WHERE id=? AND consumed_at IS NULL")
          .bind(Date.now(), launchId).run().catch(() => {});
      }
      if (sessionId) {
        await env.GAME_DB.prepare("UPDATE sharika_app_game_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
          .bind(Math.floor(Date.now() / 1000), sessionId).run().catch(() => {});
      }
    }
  }
};
