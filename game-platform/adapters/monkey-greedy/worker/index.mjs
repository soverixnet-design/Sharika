import { dispatchMonkeyGreedyApi } from "./monkey-greedy-gateway-dispatch.mjs";

const SESSION_HEADER = "x-sharika-adapter-session";
const WALLET_SECRET_HEADER = "x-sharika-wallet-service-secret";
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SECRET = /^[\x21-\x7E]{32,256}$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  }
});

function readSession(request) {
  const raw = request.headers.get(SESSION_HEADER) || "";
  if (raw.length > 2048) return null;
  let session;
  try { session = JSON.parse(raw); } catch { return null; }
  if (!session || Array.isArray(session) || typeof session !== "object" ||
      session.gameSlug !== "greedy" ||
      typeof session.authUid !== "string" || !session.authUid ||
      typeof session.gameSessionToken !== "string" || !SESSION_TOKEN.test(session.gameSessionToken) ||
      !["center", "room"].includes(session.gameMode)) return null;
  return {
    gameSlug: "greedy",
    authUid: session.authUid,
    gameSessionToken: session.gameSessionToken,
    gameMode: session.gameMode
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health")
      return json({ ok: true, adapter: "monkey-greedy", staging: true });

    if (request.method !== "POST" || !url.pathname.startsWith("/api/new-games/"))
      return json({ error: "not_found" }, 404);
    if (!env?.SHARIKA_ID_DB || !env?.STAR_WALLET ||
        typeof env.STAR_WALLET.fetch !== "function")
      return json({ error: "hosted_game_services_unavailable" }, 503);

    const session = readSession(request);
    const walletSecret = request.headers.get(WALLET_SECRET_HEADER) || "";
    if (!session || !SECRET.test(walletSecret))
      return json({ error: "hosted_game_internal_auth_required" }, 401);

    const headers = new Headers(request.headers);
    headers.delete(SESSION_HEADER);
    headers.delete(WALLET_SECRET_HEADER);
    const forwarded = new Request(
      new URL(url.pathname + url.search, "https://monkey-greedy-adapter.internal"),
      { method: request.method, headers, body: request.body }
    );

    // Reuse the already-deployed Star Wallet worker's authenticated wallet
    // transaction service. The parent Worker supplies its secret over a
    // service binding only; no wallet secret is exposed to the browser.
    const adapterEnv = {
      SHARIKA_ID_DB: env.SHARIKA_ID_DB,
      SHARIKA_API: env.STAR_WALLET,
      SHARIKA_API_ORIGIN: "https://star-games-wallet-staging.soverixnet.workers.dev",
      HOSTED_GAME_REDEEM_SECRET: walletSecret
    };
    return dispatchMonkeyGreedyApi({ request: forwarded, env: adapterEnv, session });
  }
};
