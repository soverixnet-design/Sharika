var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// engine/hosted-wallet-adapter.mjs
var REQUEST = /^[A-Za-z0-9:_-]{12,80}$/;
var ROUND = /^[A-Za-z0-9:_-]{1,100}$/;
var SESSION = /^[A-Za-z0-9_-]{43}$/;
function createHostedWalletAdapter({ fetcher, apiOrigin, serviceSecret, expectedGameSlug }) {
  if (typeof fetcher !== "function") throw new TypeError("service_fetch_required");
  let origin;
  try {
    origin = new URL(apiOrigin);
  } catch {
    throw new TypeError("invalid_sharika_api_origin");
  }
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new TypeError("invalid_sharika_api_origin");
  }
  if (typeof serviceSecret !== "string" || !/^[\x21-\x7E]{32,256}$/.test(serviceSecret)) {
    throw new TypeError("hosted_game_service_secret_required");
  }
  async function transact({ game_session, action, amount, request_id, round_id }) {
    if (!SESSION.test(game_session || "") || !["debit", "credit"].includes(action) || !Number.isSafeInteger(amount) || amount < 1 || amount > 25e13 || !REQUEST.test(request_id || "") || !ROUND.test(round_id || "")) {
      throw new TypeError("invalid_hosted_game_wallet_transaction");
    }
    const response = await fetcher(new Request(
      new URL("/internal/monkey-greedy/wallet-transaction", origin).toString(),
      {
        method: "POST",
        headers: {
          authorization: "Bearer " + serviceSecret,
          "content-type": "application/json",
          "cache-control": "no-store"
        },
        body: JSON.stringify({ game_session, action, amount, request_id, round_id }),
        redirect: "error"
      }
    ));
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.ok !== true || data.action !== action || expectedGameSlug && data.game_slug !== expectedGameSlug || data.amount !== amount || !Number.isSafeInteger(data.coins) || data.coins < 0 || typeof data.game_slug !== "string" || data.round_id !== round_id || typeof data.duplicate !== "boolean") {
      const code = typeof data?.error === "string" ? data.error : "wallet_transaction_unconfirmed";
      const error = new Error(code);
      error.status = response.status;
      throw error;
    }
    return Object.freeze({ ok: true, coins: data.coins, game_slug: data.game_slug, duplicate: data.duplicate });
  }
  __name(transact, "transact");
  return Object.freeze({
    debit(args) {
      return transact({ ...args, action: "debit" });
    },
    credit(args) {
      return transact({ ...args, action: "credit" });
    }
  });
}
__name(createHostedWalletAdapter, "createHostedWalletAdapter");

// engine/game-rules.mjs
var secureRandom = /* @__PURE__ */ __name(() => {
  const bytes = new Uint32Array(1);
  globalThis.crypto.getRandomValues(bytes);
  return bytes[0] / 4294967296;
}, "secureRandom");
var integer = /* @__PURE__ */ __name((value, name, min = 1, max = 1e6) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(name + "_out_of_range");
  }
  return value;
}, "integer");
var pick = /* @__PURE__ */ __name((rng, maxExclusive) => {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError("rng_out_of_range");
  return Math.floor(value * maxExclusive);
}, "pick");
function crashRound({ stake, autoCashoutX = 2, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isFinite(autoCashoutX) || autoCashoutX < 1.01 || autoCashoutX > 100) {
    throw new RangeError("auto_cashout_out_of_range");
  }
  const u = Math.max(Number.EPSILON, rng());
  const crashX = Math.max(1, Math.floor(0.99 / u * 100 + 1e-10) / 100);
  const won = crashX >= autoCashoutX;
  return {
    game: "crash",
    stake,
    crashX,
    autoCashoutX,
    won,
    payout: won ? Math.floor(stake * autoCashoutX) : 0
  };
}
__name(crashRound, "crashRound");
function rouletteRound({ stake, pocket, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isInteger(pocket) || pocket < 0 || pocket > 36) throw new RangeError("pocket_out_of_range");
  const result = pick(rng, 37);
  const won = result === pocket;
  return { game: "roulette", stake, pocket, result, won, payout: won ? stake * 36 : 0 };
}
__name(rouletteRound, "rouletteRound");
var MONKEY_FOODS = Object.freeze([
  { id: "steak", symbol: "\u{1F969}", multiplier: 50 },
  { id: "drumstick", symbol: "\u{1F357}", multiplier: 24 },
  { id: "pizza", symbol: "\u{1F355}", multiplier: 14 },
  { id: "shrimp", symbol: "\u{1F990}", multiplier: 10 },
  { id: "tomato", symbol: "\u{1F345}", multiplier: 9 },
  { id: "lime", symbol: "\u{1F34B}", multiplier: 7 },
  { id: "lettuce", symbol: "\u{1F96C}", multiplier: 5 },
  { id: "mangosteen", symbol: "\u{1F348}", multiplier: 3 }
]);
var MONKEY_GROUPS = { veg: { multiplier: 1.27, linked: "lime" }, meat: { multiplier: 4.3, linked: "shrimp" } };
var MONKEY_CHIPS = /* @__PURE__ */ new Set([1e3, 5e3, 1e4, 2e4]);
function monkeyGreedyRound({ bets, rng = secureRandom }) {
  if (!Array.isArray(bets) || bets.length < 1 || bets.length > 50) throw new TypeError("invalid_bets");
  const counts = /* @__PURE__ */ new Map();
  const clean = bets.map((b) => {
    if (!b || typeof b !== "object" || Array.isArray(b) || !["steak", "drumstick", "pizza", "shrimp", "tomato", "lime", "lettuce", "mangosteen", "veg", "meat"].includes(b.target)) throw new TypeError("invalid_bet_target");
    integer(b.amount, "bet_amount");
    if (!MONKEY_CHIPS.has(b.amount)) throw new RangeError("invalid_chip_value");
    const count = (counts.get(b.target) || 0) + 1;
    if (count > 9) throw new RangeError("basket_chip_limit");
    counts.set(b.target, count);
    return { target: b.target, amount: b.amount };
  });
  const stake = clean.reduce((s, b) => s + b.amount, 0);
  integer(stake, "stake", 1, 1e6);
  const result = MONKEY_FOODS[pick(rng, MONKEY_FOODS.length)];
  let payout = 0;
  const wins = [];
  for (const bet of clean) {
    const food = MONKEY_FOODS.find((x) => x.id === bet.target), group = MONKEY_GROUPS[bet.target];
    const mult = food ? food.id === result.id ? food.multiplier : 0 : group.linked === result.id ? group.multiplier : 0;
    const amount = Math.floor(bet.amount * mult);
    if (amount > 0) {
      payout += amount;
      wins.push({ target: bet.target, amount: bet.amount, multiplier: mult, payout: amount });
    }
  }
  return { game: "monkey-greedy", stake, result: result.id, symbol: result.symbol, multiplier: result.multiplier, won: payout > 0, bets: clean, wins, payout };
}
__name(monkeyGreedyRound, "monkeyGreedyRound");
var FRUITS = Object.freeze(["\u{1F352}", "\u{1F34B}", "\u{1F34A}", "\u{1F347}", "\u{1F349}", "\u2B50"]);
function greedyBabyRound({ stake, choice, rng = secureRandom }) {
  integer(stake, "stake");
  if (!Number.isInteger(choice) || choice < 0 || choice >= FRUITS.length) throw new RangeError("choice_out_of_range");
  const result = pick(rng, FRUITS.length);
  const won = result === choice;
  return {
    game: "greedy-baby",
    stake,
    choice: FRUITS[choice],
    result: FRUITS[result],
    won,
    payout: won ? stake * 5 : 0
  };
}
__name(greedyBabyRound, "greedyBabyRound");
function fruitMachineRound({ stake, lineBet = 1, rng = secureRandom }) {
  integer(stake, "stake");
  integer(lineBet, "line_bet", 1, 5);
  const reels = Array.from({ length: 3 }, () => FRUITS[pick(rng, FRUITS.length)]);
  const [a, b, c] = reels;
  const multiplier = a === b && b === c ? a === "\u2B50" ? 20 : 8 : a === b || b === c || a === c ? 2 : 0;
  return {
    game: "fruit-machine",
    stake,
    lineBet,
    reels,
    multiplier,
    won: multiplier > 0,
    payout: stake * lineBet * multiplier
  };
}
__name(fruitMachineRound, "fruitMachineRound");
var GAME_RULES = Object.freeze({
  crash: crashRound,
  roulette: rouletteRound,
  "greedy-baby": greedyBabyRound,
  "fruit-machine": fruitMachineRound,
  "monkey-greedy": monkeyGreedyRound
});

// engine/settlement-service.mjs
var assertAmount = /* @__PURE__ */ __name((amount) => {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1e6) throw new RangeError("amount_out_of_range");
}, "assertAmount");
async function settleHostedRound({ store, wallet, gameSession, gameSlug, userId, roundId, stake, requestHash, play }) {
  assertAmount(stake);
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(gameSlug)) throw new TypeError("invalid_game_slug");
  if (!/^[A-Za-z0-9:_-]{1,60}$/.test(roundId)) throw new TypeError("invalid_round_id");
  if (typeof play !== "function") throw new TypeError("play_required");
  const debitRequestId = "round:" + roundId + ":debit";
  const creditRequestId = "round:" + roundId + ":credit";
  const round = await store.createOrGet({ gameSlug, userId, roundId, stake, requestHash, debitRequestId, creditRequestId });
  if (round.game_slug !== gameSlug || round.user_id !== userId || round.stake !== stake) throw new Error("round_identity_conflict");
  if (round.status === "settled") return { ...round.outcome, settled: true, duplicate: true };
  if (round.status === "refunded" || round.status === "cancelled") throw new Error("round_not_playable");
  if (round.status === "reserved") {
    const debit = await wallet.debit({ game_session: gameSession, amount: stake, request_id: debitRequestId, round_id: roundId });
    if (!debit?.ok) throw new Error("wallet_debit_unconfirmed");
    await store.markDebited(roundId, debitRequestId);
  }
  let current = await store.get(roundId);
  if (!current.outcome) {
    const outcome = await play();
    if (!outcome || !Number.isSafeInteger(outcome.payout) || outcome.payout < 0 || outcome.payout > 1e8) throw new Error("invalid_server_outcome");
    await store.saveOutcome(roundId, outcome);
    current = await store.get(roundId);
  }
  if (current.outcome.payout > 0) {
    const credit = await wallet.credit({
      game_session: gameSession,
      amount: current.outcome.payout,
      request_id: creditRequestId,
      round_id: roundId
    });
    if (!credit?.ok) throw new Error("wallet_credit_unconfirmed");
  }
  await store.markSettled(roundId, creditRequestId);
  return { ...current.outcome, settled: true, duplicate: false };
}
__name(settleHostedRound, "settleHostedRound");

// engine/d1-hosted-round-store.mjs
var ID = /^[A-Za-z0-9:_-]{1,100}$/;
var SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
var REQUEST2 = /^[A-Za-z0-9:_-]{12,80}$/;
function assertScope({ gameSlug, userId, sessionId: sessionId2 }) {
  if (!SLUG.test(gameSlug || "")) throw new TypeError("invalid_game_slug");
  if (typeof userId !== "string" || !userId || userId.length > 128) throw new TypeError("invalid_user_id");
  if (typeof sessionId2 !== "string" || !sessionId2 || sessionId2.length > 128) throw new TypeError("invalid_session_id");
}
__name(assertScope, "assertScope");
function decode(row) {
  if (!row) return null;
  let outcome = null;
  if (row.outcome_json) {
    try {
      outcome = JSON.parse(row.outcome_json);
    } catch {
      throw new Error("hosted_round_outcome_corrupt");
    }
  }
  return {
    game_slug: row.game_slug,
    user_id: row.user_id,
    session_id: row.session_id,
    round_id: row.round_id,
    stake: Number(row.stake),
    request_hash: row.request_hash,
    debit_request_id: row.debit_request_id,
    credit_request_id: row.credit_request_id,
    status: row.status,
    outcome,
    payout: row.payout === null ? null : Number(row.payout)
  };
}
__name(decode, "decode");
function createHostedRoundStore(db, scope) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("d1_database_required");
  assertScope(scope);
  const { gameSlug, userId, sessionId: sessionId2 } = scope;
  const select = /* @__PURE__ */ __name(() => db.prepare(
    "SELECT game_slug,user_id,session_id,round_id,stake,request_hash,debit_request_id,credit_request_id,status,outcome_json,payout FROM sharika_hosted_game_rounds WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? LIMIT 1"
  ), "select");
  async function get(roundId) {
    if (typeof roundId !== "string" || !ID.test(roundId)) throw new TypeError("invalid_round_id");
    return decode(await select().bind(gameSlug, userId, sessionId2, roundId).first());
  }
  __name(get, "get");
  return {
    async createOrGet(input) {
      const { roundId, stake, requestHash, debitRequestId, creditRequestId } = input || {};
      if (input.gameSlug !== gameSlug || input.userId !== userId) throw new Error("round_scope_mismatch");
      if (typeof roundId !== "string" || !ID.test(roundId)) throw new TypeError("invalid_round_id");
      if (!Number.isSafeInteger(stake) || stake < 1 || stake > 1e6) throw new RangeError("stake_out_of_range");
      if (!/^[a-f0-9]{64}$/.test(requestHash || "")) throw new TypeError("invalid_round_request_hash");
      if (!REQUEST2.test(debitRequestId || "") || !REQUEST2.test(creditRequestId || "")) throw new TypeError("invalid_wallet_request_id");
      await db.prepare(
        "INSERT INTO sharika_hosted_game_rounds(id,game_slug,user_id,session_id,round_id,stake,request_hash,debit_request_id,credit_request_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?, 'reserved', ?, ?) ON CONFLICT(game_slug,user_id,round_id) DO NOTHING"
      ).bind(crypto.randomUUID(), gameSlug, userId, sessionId2, roundId, stake, requestHash, debitRequestId, creditRequestId, Date.now(), Date.now()).run();
      const row = await get(roundId);
      if (!row || row.stake !== stake || row.request_hash !== requestHash || row.debit_request_id !== debitRequestId || row.credit_request_id !== creditRequestId || row.session_id !== sessionId2) {
        throw new Error("round_identity_conflict");
      }
      return row;
    },
    async get(roundId) {
      return get(roundId);
    },
    async markDebited(roundId, requestId) {
      const row = await get(roundId);
      if (!row || row.debit_request_id !== requestId) throw new Error("round_debit_identity_conflict");
      if (["debited", "outcome_saved", "settled"].includes(row.status)) return row;
      if (row.status !== "reserved") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='debited',debited_at=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='reserved' AND debit_request_id=?"
      ).bind(Date.now(), Date.now(), gameSlug, userId, sessionId2, roundId, requestId).run();
      const updated = await get(roundId);
      if (!updated || !["debited", "outcome_saved", "settled"].includes(updated.status)) throw new Error("round_debit_transition_failed");
      return updated;
    },
    async saveOutcome(roundId, outcome) {
      if (!outcome || !Number.isSafeInteger(outcome.payout) || outcome.payout < 0 || outcome.payout > 1e8) {
        throw new TypeError("invalid_round_outcome");
      }
      const serialized = JSON.stringify(outcome);
      const row = await get(roundId);
      if (!row) throw new Error("round_not_found");
      if (row.outcome) {
        if (JSON.stringify(row.outcome) !== serialized) throw new Error("round_outcome_conflict");
        return row;
      }
      if (row.status !== "debited") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='outcome_saved',outcome_json=?,payout=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='debited' AND outcome_json IS NULL"
      ).bind(serialized, outcome.payout, Date.now(), gameSlug, userId, sessionId2, roundId).run();
      const updated = await get(roundId);
      if (!updated?.outcome || JSON.stringify(updated.outcome) !== serialized) throw new Error("round_outcome_transition_failed");
      return updated;
    },
    async markSettled(roundId, requestId) {
      const row = await get(roundId);
      if (!row || row.credit_request_id !== requestId) throw new Error("round_credit_identity_conflict");
      if (row.status === "settled") return row;
      if (row.status !== "outcome_saved") throw new Error("round_invalid_state");
      await db.prepare(
        "UPDATE sharika_hosted_game_rounds SET status='settled',settled_at=?,updated_at=? WHERE game_slug=? AND user_id=? AND session_id=? AND round_id=? AND status='outcome_saved' AND credit_request_id=?"
      ).bind(Date.now(), Date.now(), gameSlug, userId, sessionId2, roundId, requestId).run();
      const updated = await get(roundId);
      if (updated?.status !== "settled") throw new Error("round_settlement_transition_failed");
      return updated;
    }
  };
}
__name(createHostedRoundStore, "createHostedRoundStore");

// engine/four-game-controller.mjs
var GAME_SLUGS = /* @__PURE__ */ new Set(["crash", "roulette", "greedy-baby", "fruit-machine", "monkey-greedy"]);
var ROUND_ID = /^[A-Za-z0-9:_-]{12,60}$/;
async function fingerprint(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(fingerprint, "fingerprint");
function validateSession(session, gameSlug) {
  if (!session || session.gameSlug !== gameSlug || !GAME_SLUGS.has(gameSlug) || typeof session.authUid !== "string" || !session.authUid || typeof session.gameSessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(session.gameSessionToken) || !["center", "room"].includes(session.gameMode)) {
    throw new Error("hosted_game_session_invalid");
  }
}
__name(validateSession, "validateSession");
async function playFourGameRound({ db, wallet, session, gameSlug, roundId, input }) {
  validateSession(session, gameSlug);
  if (!ROUND_ID.test(roundId || "")) throw new TypeError("invalid_round_id");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("invalid_game_input");
  const allowed = {
    crash: ["stake", "autoCashoutX"],
    roulette: ["stake", "pocket"],
    "greedy-baby": ["stake", "choice"],
    "fruit-machine": ["stake", "lineBet"],
    "monkey-greedy": ["bets"]
  }[gameSlug];
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("unexpected_game_input");
  const canonical = { gameSlug, roundId, input };
  const requestHash = await fingerprint(canonical);
  const sessionDigest = await fingerprint({ token: session.gameSessionToken });
  const sessionId2 = sessionDigest;
  const store = createHostedRoundStore(db, { gameSlug, userId: session.authUid, sessionId: sessionId2 });
  const stake = gameSlug === "monkey-greedy" ? GAME_RULES[gameSlug]({ ...input, rng: /* @__PURE__ */ __name(() => 0, "rng") }).stake : input.stake;
  const play = /* @__PURE__ */ __name(() => GAME_RULES[gameSlug]({ ...input }), "play");
  return settleHostedRound({
    store,
    wallet,
    gameSession: session.gameSessionToken,
    gameSlug,
    userId: session.authUid,
    roundId,
    stake,
    requestHash,
    play
  });
}
__name(playFourGameRound, "playFourGameRound");

// engine/monkey-greedy-round-window.mjs
var WINDOW_MS = 2e4;
var SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
async function sessionId(token) {
  const bytes = new TextEncoder().encode(JSON.stringify({ token }));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(sessionId, "sessionId");
function assertSession(session) {
  if (!session || session.gameSlug !== "monkey-greedy" || typeof session.authUid !== "string" || !session.authUid || typeof session.gameSessionToken !== "string" || !SESSION_TOKEN.test(session.gameSessionToken) || !["center", "room"].includes(session.gameMode)) {
    throw new Error("hosted_game_session_invalid");
  }
}
__name(assertSession, "assertSession");
function decodeBets(value) {
  try {
    const bets = JSON.parse(value || "[]");
    if (!Array.isArray(bets)) throw new Error();
    return bets;
  } catch {
    throw new Error("monkey_round_bets_corrupt");
  }
}
__name(decodeBets, "decodeBets");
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
__name(decodeWindow, "decodeWindow");
async function openMonkeyGreedyRound({ db, session, now = Date.now() }) {
  assertSession(session);
  if (!db || typeof db.prepare !== "function") throw new Error("hosted_game_services_unavailable");
  const sid = await sessionId(session.gameSessionToken);
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='expired',updated_at=? WHERE user_id=? AND session_id=? AND status='open' AND betting_ends_at<=? AND bet_count=0").bind(now, session.authUid, sid, now).run();
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='locked',updated_at=? WHERE user_id=? AND session_id=? AND status='open' AND betting_ends_at<=? AND bet_count>0").bind(now, session.authUid, sid, now).run();
  const pending = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE user_id=? AND session_id=? AND status='locked' AND bet_count>0 ORDER BY opened_at DESC LIMIT 1").bind(session.authUid, sid).first();
  if (pending) return { ...decodeWindow(pending), pending: true };
  const roundId = crypto.randomUUID();
  await db.prepare("INSERT OR IGNORE INTO sharika_monkey_greedy_round_windows(round_id,user_id,session_id,opened_at,betting_ends_at,status,created_at,updated_at) VALUES(?,?,?,?,?,'open',?,?)").bind(roundId, session.authUid, sid, now, now + WINDOW_MS, now, now).run();
  const row = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE user_id=? AND session_id=? AND status='open' ORDER BY opened_at DESC LIMIT 1").bind(session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_open_failed");
  return decodeWindow(row);
}
__name(openMonkeyGreedyRound, "openMonkeyGreedyRound");
async function saveMonkeyGreedyBets({ db, session, roundId, bets, version, now = Date.now() }) {
  assertSession(session);
  if (!Array.isArray(bets) || bets.length > 50) throw new TypeError("invalid_bets");
  if (!Number.isSafeInteger(version) || version < 0) throw new RangeError("monkey_bet_version_invalid");
  const sid = await sessionId(session.gameSessionToken);
  const clean = bets.length ? monkeyGreedyRound({ bets, rng: /* @__PURE__ */ __name(() => 0, "rng") }).bets : [];
  const stake = clean.reduce((sum, bet) => sum + bet.amount, 0);
  const player = await db.prepare("SELECT coins FROM sharika_users WHERE auth_uid=? AND status='active' AND minor=0 LIMIT 1").bind(session.authUid).first();
  if (!player) throw new Error("hosted_game_player_unavailable");
  if (stake > Number(player.coins || 0)) throw new Error("hosted_game_insufficient_coins");
  const row = await db.prepare("SELECT round_id,betting_ends_at,status,version FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_not_found");
  if (row.status !== "open" || now >= Number(row.betting_ends_at)) throw new Error("monkey_bet_window_closed");
  const serialized = JSON.stringify(clean);
  if (Number(row.version || 0) !== version) {
    if (row.bets_json === serialized) {
      const current = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
      return decodeWindow(current);
    }
    throw new Error("monkey_bet_version_conflict");
  }
  const result = await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET bets_json=?,stake=?,bet_count=?,version=version+1,updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open' AND betting_ends_at>? AND version=?").bind(serialized, stake, clean.length, now, roundId, session.authUid, sid, now, version).run();
  if (result?.meta?.changes === 0) throw new Error("monkey_bet_window_closed");
  const updated = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
  if (!updated || Number(updated.version) !== version + 1 || updated.bets_json !== serialized) {
    throw new Error("monkey_bet_save_conflict");
  }
  return decodeWindow(updated);
}
__name(saveMonkeyGreedyBets, "saveMonkeyGreedyBets");
async function lockMonkeyGreedyRound({ db, session, roundId, now = Date.now() }) {
  assertSession(session);
  const sid = await sessionId(session.gameSessionToken);
  const row = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
  if (!row) throw new Error("monkey_round_not_found");
  if (row.status === "settled" || row.status === "locked") return decodeWindow(row);
  if (row.status !== "open") throw new Error("monkey_round_not_open");
  if (now < Number(row.betting_ends_at)) throw new Error("monkey_round_not_locked");
  if (now > Number(row.betting_ends_at) + 6e4) {
    await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='expired',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open'").bind(now, roundId, session.authUid, sid).run();
    throw new Error("monkey_round_expired");
  }
  if (!decodeBets(row.bets_json).length) throw new Error("monkey_round_no_bets");
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='locked',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status='open' AND betting_ends_at<=?").bind(now, roundId, session.authUid, sid, now).run();
  const updated = await db.prepare("SELECT round_id,opened_at,betting_ends_at,status,version,stake,bet_count,bets_json FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
  if (!updated || !["locked", "settled"].includes(updated.status)) throw new Error("monkey_round_lock_failed");
  return decodeWindow(updated);
}
__name(lockMonkeyGreedyRound, "lockMonkeyGreedyRound");
async function markMonkeyGreedyRoundSettled({ db, session, roundId, now = Date.now() }) {
  assertSession(session);
  const sid = await sessionId(session.gameSessionToken);
  await db.prepare("UPDATE sharika_monkey_greedy_round_windows SET status='settled',updated_at=? WHERE round_id=? AND user_id=? AND session_id=? AND status IN ('locked','settled')").bind(now, roundId, session.authUid, sid).run();
  const row = await db.prepare("SELECT status FROM sharika_monkey_greedy_round_windows WHERE round_id=? AND user_id=? AND session_id=? LIMIT 1").bind(roundId, session.authUid, sid).first();
  if (!row || row.status !== "settled") throw new Error("monkey_round_settlement_marker_failed");
}
__name(markMonkeyGreedyRoundSettled, "markMonkeyGreedyRoundSettled");

// worker/four-game-api.mjs
var GAME_SLUGS2 = /* @__PURE__ */ new Set(["crash", "roulette", "greedy-baby", "fruit-machine", "monkey-greedy"]);
var HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
var json = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS }), "json");
async function readJson(request) {
  const raw = await request.text();
  if (raw.length > 4096) throw Object.assign(new Error("request_too_large"), { status: 413 });
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
}
__name(readJson, "readJson");
async function readRoundBody(request, gameSlug) {
  const body = await readJson(request);
  const allowed = gameSlug === "monkey-greedy" ? ["round_id"] : ["round_id", "input"];
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((key) => !allowed.includes(key)) || typeof body.round_id !== "string" || gameSlug !== "monkey-greedy" && (!body.input || typeof body.input !== "object" || Array.isArray(body.input))) {
    throw Object.assign(new Error("invalid_game_round_request"), { status: 400 });
  }
  return body;
}
__name(readRoundBody, "readRoundBody");
async function readBetBody(request) {
  const body = await readJson(request);
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some((key) => !["round_id", "bets", "version"].includes(key)) || typeof body.round_id !== "string" || !Array.isArray(body.bets) || !Number.isSafeInteger(body.version) || body.version < 0) {
    throw Object.assign(new Error("invalid_monkey_bets_request"), { status: 400 });
  }
  return body;
}
__name(readBetBody, "readBetBody");
function errorStatus(error) {
  if (error?.status) return error.status;
  const message = String(error?.message || "");
  if (/insufficient|balance_low|coin_limit/i.test(message)) return 422;
  if (/monkey_(round|bet)_|conflict|identity|invalid|out_of_range|not_playable/i.test(message)) return 409;
  return 503;
}
__name(errorStatus, "errorStatus");
async function handleFourGameApi({ request, env, session, walletGameSlug = session?.gameSlug }) {
  if (!session || !GAME_SLUGS2.has(session.gameSlug) || typeof session.authUid !== "string" || !session.authUid || typeof session.gameSessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(session.gameSessionToken) || !["center", "room"].includes(session.gameMode)) {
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
      const window = await lockMonkeyGreedyRound({ db: env.SHARIKA_ID_DB, session, roundId: body.round_id });
      input = { bets: window.bets };
    }
    const wallet = createHostedWalletAdapter({
      fetcher: /* @__PURE__ */ __name((request2) => env.SHARIKA_API.fetch(request2), "fetcher"),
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
__name(handleFourGameApi, "handleFourGameApi");

// worker/monkey-greedy-gateway-dispatch.mjs
var MONKEY_GREEDY_API_PREFIX = "/api/new-games/";
var SESSION_TO_ENGINE_SLUG = /* @__PURE__ */ new Map([
  // Sharika's catalogue, launch ticket and wallet session already use "greedy".
  // Keep that canonical identity while using the recovered internal engine slug.
  ["greedy", "monkey-greedy"],
  ["monkey-greedy", "monkey-greedy"]
]);
async function dispatchMonkeyGreedyApi({ request, env, session }) {
  const engineSlug = SESSION_TO_ENGINE_SLUG.get(session?.gameSlug);
  if (!engineSlug) return null;
  const path = new URL(request.url).pathname;
  if (!path.startsWith(MONKEY_GREEDY_API_PREFIX)) return null;
  const engineSession = session.gameSlug === engineSlug ? session : { ...session, gameSlug: engineSlug };
  return handleFourGameApi({
    request,
    env,
    session: engineSession,
    walletGameSlug: session.gameSlug
  });
}
__name(dispatchMonkeyGreedyApi, "dispatchMonkeyGreedyApi");

// worker/index.mjs
var SESSION_HEADER = "x-sharika-adapter-session";
var WALLET_SECRET_HEADER = "x-sharika-wallet-service-secret";
var SESSION_TOKEN2 = /^[A-Za-z0-9_-]{43}$/;
var SECRET = /^[\x21-\x7E]{32,256}$/;
var json2 = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  }
}), "json");
function readSession(request) {
  const raw = request.headers.get(SESSION_HEADER) || "";
  if (raw.length > 2048) return null;
  let session;
  try {
    session = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!session || Array.isArray(session) || typeof session !== "object" || session.gameSlug !== "greedy" || typeof session.authUid !== "string" || !session.authUid || typeof session.gameSessionToken !== "string" || !SESSION_TOKEN2.test(session.gameSessionToken) || !["center", "room"].includes(session.gameMode)) return null;
  return {
    gameSlug: "greedy",
    authUid: session.authUid,
    gameSessionToken: session.gameSessionToken,
    gameMode: session.gameMode
  };
}
__name(readSession, "readSession");
var index_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health")
      return json2({ ok: true, adapter: "monkey-greedy", environment: "production" });
    if (request.method !== "POST" || !url.pathname.startsWith("/api/new-games/"))
      return json2({ error: "not_found" }, 404);
    if (!env?.SHARIKA_ID_DB || !env?.STAR_WALLET || typeof env.STAR_WALLET.fetch !== "function")
      return json2({ error: "hosted_game_services_unavailable" }, 503);
    const session = readSession(request);
    const walletSecret = request.headers.get(WALLET_SECRET_HEADER) || "";
    if (!session || !SECRET.test(walletSecret))
      return json2({ error: "hosted_game_internal_auth_required" }, 401);
    const headers = new Headers(request.headers);
    headers.delete(SESSION_HEADER);
    headers.delete(WALLET_SECRET_HEADER);
    const forwarded = new Request(
      new URL(url.pathname + url.search, "https://monkey-greedy-adapter.internal"),
      { method: request.method, headers, body: request.body }
    );
    const adapterEnv = {
      SHARIKA_ID_DB: env.SHARIKA_ID_DB,
      SHARIKA_API: env.STAR_WALLET,
      SHARIKA_API_ORIGIN: "https://star-games-wallet-production.soverixnet.workers.dev",
      HOSTED_GAME_REDEEM_SECRET: walletSecret
    };
    return dispatchMonkeyGreedyApi({ request: forwarded, env: adapterEnv, session });
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
