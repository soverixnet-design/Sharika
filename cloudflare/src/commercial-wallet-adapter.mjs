// Server-only adapter for third-party company wallets.
// Never import this module into Android, WebView, browser, or game-client bundles.
// The merchant wallet remains the balance authority; this adapter never stores balances.

const API_VERSION = "v1";
const TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 8192;
const SECRET_RE = /^[A-Za-z0-9._~+\/-]{32,256}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const AMOUNT_MAX = 250000000000000;
const PATHS = Object.freeze({
  balance: "/v1/wallet/balance",
  debit: "/v1/wallet/debit",
  credit: "/v1/wallet/credit",
  refund: "/v1/wallet/refund"
});

const encoder = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const safeText = (value, max = 128) => typeof value === "string" ? value.trim().slice(0, max) : "";

function fail(code, status = 400) {
  const error = new Error(code);
  error.code = code;
  error.status = status;
  return error;
}

function validateWallet(wallet) {
  if (!wallet || wallet.status !== "active" || wallet.verified !== true) {
    throw fail("merchant_wallet_not_verified", 403);
  }
  if (!ID_RE.test(wallet.merchantId || "") || !SECRET_RE.test(wallet.secret || "")) {
    throw fail("merchant_wallet_credentials_invalid", 503);
  }
  let url;
  try { url = new URL(wallet.origin); } catch { throw fail("merchant_wallet_origin_invalid", 503); }
  const host = url.hostname.toLowerCase();
  const ipLiteral = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" ||
      url.search || url.hash || ipLiteral || host === "localhost" ||
      !wallet.verifiedHost || host !== String(wallet.verifiedHost).toLowerCase()) {
    throw fail("merchant_wallet_origin_not_allowlisted", 503);
  }
  return { origin: url.origin, merchantId: wallet.merchantId, secret: wallet.secret };
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function randomNonce() {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

function validateOperation(input) {
  if (!input || !["balance", "debit", "credit", "refund"].includes(input.action)) {
    throw fail("merchant_wallet_action_invalid");
  }
  for (const key of ["playerRef", "gameId", "roundId", "idempotencyKey", "currency"]) {
    if (!ID_RE.test(input[key] || "")) throw fail("merchant_wallet_" + key + "_invalid");
  }
  if (input.action === "balance") return 0;
  if (input.action === "refund" && !ID_RE.test(input.originalDebitKey || "")) {
    throw fail("merchant_wallet_original_debit_key_invalid");
  }
  if (!Number.isSafeInteger(input.amount) || input.amount < 1 || input.amount > AMOUNT_MAX) {
    throw fail("merchant_wallet_amount_invalid");
  }
  return input.amount;
}

/**
 * Calls the company's own wallet over a verified HTTPS origin.
 * wallet must come from the server-side merchant registry after domain verification.
 * fetchImpl is injectable only for tests. Never accept it from a client request.
 *
 * The same idempotencyKey MUST be reused for every retry of one logical transaction.
 * This function intentionally does not auto-retry a timeout or ambiguous response.
 */
export async function callMerchantWallet({ wallet, input, fetchImpl = fetch, now = Date.now }) {
  const config = validateWallet(wallet);
  const amount = validateOperation(input);
  const path = PATHS[input.action];
  const timestamp = String(Math.floor(now() / 1000));
  const nonce = randomNonce();
  const body = JSON.stringify({
    api_version: API_VERSION,
    merchant_id: config.merchantId,
    action: input.action,
    player_ref: input.playerRef,
    game_id: input.gameId,
    round_id: input.roundId,
    amount,
    currency: input.currency,
    idempotency_key: input.idempotencyKey,
    original_debit_key: input.action === "refund" ? input.originalDebitKey : null
  });
  const requestSignature = await hmac(config.secret, timestamp + "." + nonce + "." + body);
  let response;
  try {
    response = await fetchImpl(config.origin + path, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        "accept": "application/json",
        "cache-control": "no-store",
        "x-soverix-api-version": API_VERSION,
        "x-soverix-merchant-id": config.merchantId,
        "x-soverix-timestamp": timestamp,
        "x-soverix-nonce": nonce,
        "x-soverix-signature": "v1=" + requestSignature,
        "idempotency-key": input.idempotencyKey
      },
      body
    });
  } catch {
    // Outcome may be ambiguous. The caller must retry with the exact same key.
    throw fail("merchant_wallet_unavailable_retry_same_idempotency_key", 503);
  }
  if (response.status >= 300 && response.status < 400) {
    throw fail("merchant_wallet_redirect_rejected", 502);
  }
  let responseBody;
  let rawResponse;
  try {
    rawResponse = await response.text();
    if (rawResponse.length > MAX_RESPONSE_BYTES) throw new Error("oversized");
    responseBody = JSON.parse(rawResponse);
  } catch {
    throw fail("merchant_wallet_response_invalid", 502);
  }
  const responseTimestamp = safeText(response.headers.get("x-wallet-timestamp"), 20);
  const responseSignature = safeText(response.headers.get("x-wallet-signature"), 80);
  if (!/^\d{10}$/.test(responseTimestamp) ||
      Math.abs(Math.floor(now() / 1000) - Number(responseTimestamp)) > 300 ||
      !/^v1=[a-f0-9]{64}$/.test(responseSignature)) {
    throw fail("merchant_wallet_response_signature_missing", 502);
  }
  const expected = await hmac(config.secret, responseTimestamp + "." + rawResponse);
  if (!constantTimeEqual(responseSignature.slice(3), expected)) {
    throw fail("merchant_wallet_response_signature_invalid", 502);
  }
  if (!responseBody || responseBody.merchant_id !== config.merchantId ||
      responseBody.idempotency_key !== input.idempotencyKey) {
    throw fail("merchant_wallet_response_context_mismatch", 502);
  }
  if (responseBody.ok !== true) {
    const code = safeText(responseBody.code, 64);
    if (code === "insufficient_funds") throw fail("merchant_wallet_insufficient_funds", 409);
    if (code === "duplicate_key_conflict") throw fail("merchant_wallet_idempotency_conflict", 409);
    throw fail("merchant_wallet_rejected", response.status >= 400 ? response.status : 409);
  }
  if (!Number.isSafeInteger(responseBody.balance) || responseBody.balance < 0 ||
      responseBody.currency !== input.currency) {
    throw fail("merchant_wallet_balance_response_invalid", 502);
  }
  if (input.action !== "balance" &&
      (typeof responseBody.transaction_id !== "string" ||
       !ID_RE.test(responseBody.transaction_id))) {
    throw fail("merchant_wallet_transaction_receipt_missing", 502);
  }
  if (!response.ok) throw fail("merchant_wallet_http_error", 502);
  return Object.freeze({
    ok: true,
    action: input.action,
    merchantId: config.merchantId,
    playerRef: input.playerRef,
    gameId: input.gameId,
    roundId: input.roundId,
    amount,
    currency: input.currency,
    balance: responseBody.balance,
    transactionId: input.action === "balance" ? null : responseBody.transaction_id,
    idempotencyKey: input.idempotencyKey,
    duplicate: responseBody.duplicate === true
  });
}

export const MERCHANT_WALLET_API_PATHS = PATHS;
