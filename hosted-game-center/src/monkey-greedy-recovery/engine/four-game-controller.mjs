import { GAME_RULES } from "./game-rules.mjs";
import { settleHostedRound } from "./settlement-service.mjs";
import { createHostedRoundStore } from "./d1-hosted-round-store.mjs";

const GAME_SLUGS = new Set(["crash", "roulette", "greedy-baby", "fruit-machine", "monkey-greedy"]);
const ROUND_ID = /^[A-Za-z0-9:_-]{12,60}$/;

async function fingerprint(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}

function validateSession(session, gameSlug) {
  if (!session || session.gameSlug !== gameSlug || !GAME_SLUGS.has(gameSlug) ||
      typeof session.authUid !== "string" || !session.authUid ||
      typeof session.gameSessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(session.gameSessionToken) ||
      !["center", "room"].includes(session.gameMode)) {
    throw new Error("hosted_game_session_invalid");
  }
}

export async function playFourGameRound({ db, wallet, session, gameSlug, roundId, input }) {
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
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new TypeError("unexpected_game_input");
  const canonical = { gameSlug, roundId, input };
  const requestHash = await fingerprint(canonical);
  const sessionDigest = await fingerprint({ token: session.gameSessionToken });
  const sessionId = sessionDigest;
  const store = createHostedRoundStore(db, { gameSlug, userId: session.authUid, sessionId });

  // Validate bet structure before debit; select the actual outcome only after the wallet debit succeeds.
  const stake = gameSlug === "monkey-greedy"
    ? GAME_RULES[gameSlug]({ ...input, rng: () => 0 }).stake
    : input.stake;
  const play = () => GAME_RULES[gameSlug]({ ...input });
  return settleHostedRound({
    store, wallet, gameSession: session.gameSessionToken,
    gameSlug, userId: session.authUid, roundId, stake, requestHash, play
  });
}
