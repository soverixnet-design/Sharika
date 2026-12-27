const REQUEST = /^[A-Za-z0-9:_-]{12,80}$/;
const ROUND = /^[A-Za-z0-9:_-]{1,100}$/;
const SESSION = /^[A-Za-z0-9_-]{43}$/;

export function createHostedWalletAdapter({ fetcher, apiOrigin, serviceSecret, expectedGameSlug }) {
  if (typeof fetcher !== "function") throw new TypeError("service_fetch_required");
  let origin;
  try { origin = new URL(apiOrigin); } catch { throw new TypeError("invalid_sharika_api_origin"); }
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new TypeError("invalid_sharika_api_origin");
  }
  if (typeof serviceSecret !== "string" || !/^[\x21-\x7E]{32,256}$/.test(serviceSecret)) {
    throw new TypeError("hosted_game_service_secret_required");
  }

  async function transact({ game_session, action, amount, request_id, round_id }) {
    if (!SESSION.test(game_session || "") || !["debit", "credit"].includes(action) ||
        !Number.isSafeInteger(amount) || amount < 1 || amount > 250_000_000_000_000 ||
        !REQUEST.test(request_id || "") || !ROUND.test(round_id || "")) {
      throw new TypeError("invalid_hosted_game_wallet_transaction");
    }
    const response = await fetcher(new Request(
      new URL("/internal/v1/hosted-games/wallet/transaction", origin).toString(),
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
    if (!response.ok || data?.ok !== true || data.action !== action ||
        expectedGameSlug && data.game_slug !== expectedGameSlug ||
        data.amount !== amount || !Number.isSafeInteger(data.coins) ||
        data.coins < 0 || typeof data.game_slug !== "string" ||
        data.round_id !== round_id || typeof data.duplicate !== "boolean") {
      const code = typeof data?.error === "string" ? data.error : "wallet_transaction_unconfirmed";
      const error = new Error(code);
      error.status = response.status;
      throw error;
    }
    return Object.freeze({ ok: true, coins: data.coins, game_slug: data.game_slug, duplicate: data.duplicate });
  }

  return Object.freeze({
    debit(args) { return transact({ ...args, action: "debit" }); },
    credit(args) { return transact({ ...args, action: "credit" }); }
  });
}
