import test from "node:test";
import assert from "node:assert/strict";
import { callMerchantWallet } from "../src/commercial-wallet-adapter.mjs";

const secret = "SoverixNet-Merchant-Wallet-Test-Secret-2026";
const wallet = {
  merchantId: "merchant-abc-001",
  origin: "https://wallet.partner.example",
  verifiedHost: "wallet.partner.example",
  verified: true,
  status: "active",
  secret
};
const fixedNow = () => 1800000000000;
const input = {
  action: "debit",
  playerRef: "customer-user-1001",
  gameId: "star-fruit",
  roundId: "round-2026-001",
  amount: 250,
  currency: "COIN",
  idempotencyKey: "bet-star-fruit-round-001-user-1001"
};

async function sign(value) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function signedResponse(body, status = 200) {
  const raw = JSON.stringify(body);
  const timestamp = String(Math.floor(fixedNow() / 1000));
  const signature = await sign(timestamp + "." + raw);
  return new Response(raw, {
    status,
    headers: {
      "content-type": "application/json",
      "x-wallet-timestamp": timestamp,
      "x-wallet-signature": "v1=" + signature
    }
  });
}

test("sends a signed debit to the verified company wallet and returns its receipt", async () => {
  let requestUrl = "";
  let requestInit;
  const result = await callMerchantWallet({
    wallet, input, now: fixedNow,
    fetchImpl: async (url, init) => {
      requestUrl = url;
      requestInit = init;
      return signedResponse({
        ok: true, merchant_id: wallet.merchantId,
        idempotency_key: input.idempotencyKey,
        transaction_id: "txn-company-0001", balance: 9750,
        currency: "COIN", duplicate: false
      });
    }
  });
  assert.equal(requestUrl, "https://wallet.partner.example/v1/wallet/debit");
  assert.equal(requestInit.method, "POST");
  assert.equal(requestInit.redirect, "manual");
  assert.equal(requestInit.headers["idempotency-key"], input.idempotencyKey);
  const sent = JSON.parse(requestInit.body);
  assert.equal(sent.amount, 250);
  assert.equal(sent.player_ref, input.playerRef);
  assert.match(requestInit.headers["x-soverix-signature"], /^v1=[a-f0-9]{64}$/);
  assert.equal(result.balance, 9750);
  assert.equal(result.transactionId, "txn-company-0001");
  assert.equal(result.duplicate, false);
});

test("supports balance lookup without a debit amount", async () => {
  const result = await callMerchantWallet({
    wallet,
    input: { ...input, action: "balance", amount: undefined },
    now: fixedNow,
    fetchImpl: async () => signedResponse({
      ok: true, merchant_id: wallet.merchantId,
      idempotency_key: input.idempotencyKey,
      balance: 12000, currency: "COIN"
    })
  });
  assert.equal(result.action, "balance");
  assert.equal(result.amount, 0);
  assert.equal(result.balance, 12000);
  assert.equal(result.transactionId, null);
});

test("rejects unverified wallet domains and local/IP origins before network access", async () => {
  let called = false;
  await assert.rejects(() => callMerchantWallet({
    wallet: { ...wallet, verified: false }, input, now: fixedNow,
    fetchImpl: async () => { called = true; }
  }), /merchant_wallet_not_verified/);
  await assert.rejects(() => callMerchantWallet({
    wallet: { ...wallet, origin: "https://127.0.0.1", verifiedHost: "127.0.0.1" },
    input, now: fixedNow, fetchImpl: async () => { called = true; }
  }), /merchant_wallet_origin_not_allowlisted/);
  assert.equal(called, false);
});

test("rejects a response with an invalid HMAC signature", async () => {
  await assert.rejects(() => callMerchantWallet({
    wallet, input, now: fixedNow,
    fetchImpl: async () => new Response(JSON.stringify({
      ok: true, merchant_id: wallet.merchantId,
      idempotency_key: input.idempotencyKey,
      transaction_id: "txn-company-0002", balance: 9750, currency: "COIN"
    }), {
      status: 200,
      headers: { "x-wallet-timestamp": "1800000000", "x-wallet-signature": "v1=" + "0".repeat(64) }
    })
  }), /merchant_wallet_response_signature_invalid/);
});

test("maps signed insufficient-funds response to a safe conflict", async () => {
  await assert.rejects(() => callMerchantWallet({
    wallet, input, now: fixedNow,
    fetchImpl: async () => signedResponse({
      ok: false, code: "insufficient_funds",
      merchant_id: wallet.merchantId, idempotency_key: input.idempotencyKey
    }, 409)
  }), error => error.code === "merchant_wallet_insufficient_funds" && error.status === 409);
});

test("rejects redirects instead of following a merchant-controlled target", async () => {
  await assert.rejects(() => callMerchantWallet({
    wallet, input, now: fixedNow,
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: "https://attacker.example/" } })
  }), /merchant_wallet_redirect_rejected/);
});

test("preserves the same idempotency key when the caller retries after an ambiguous timeout", async () => {
  const keys = [];
  let call = 0;
  const fetchImpl = async (_url, init) => {
    keys.push(init.headers["idempotency-key"]);
    call++;
    if (call === 1) throw new Error("response lost after wallet commit");
    return signedResponse({
      ok: true, merchant_id: wallet.merchantId,
      idempotency_key: input.idempotencyKey,
      transaction_id: "txn-company-replayed", balance: 9750,
      currency: "COIN", duplicate: true
    });
  };
  await assert.rejects(() => callMerchantWallet({ wallet, input, now: fixedNow, fetchImpl }),
    /merchant_wallet_unavailable_retry_same_idempotency_key/);
  const replay = await callMerchantWallet({ wallet, input, now: fixedNow, fetchImpl });
  assert.deepEqual(keys, [input.idempotencyKey, input.idempotencyKey]);
  assert.equal(replay.duplicate, true);
});


test("refunds must reference the original debit key", async () => {
  await assert.rejects(() => callMerchantWallet({
    wallet,
    input: { ...input, action: "refund" },
    now: fixedNow,
    fetchImpl: async () => { throw new Error("must not call without original debit"); }
  }), /merchant_wallet_original_debit_key_invalid/);
  let request;
  const result = await callMerchantWallet({
    wallet,
    input: { ...input, action: "refund", idempotencyKey: "refund-star-fruit-round-001-user-1001",
      originalDebitKey: input.idempotencyKey },
    now: fixedNow,
    fetchImpl: async (_url, init) => {
      request = JSON.parse(init.body);
      return signedResponse({
        ok: true, merchant_id: wallet.merchantId,
        idempotency_key: "refund-star-fruit-round-001-user-1001",
        transaction_id: "txn-company-refund-0001", balance: 10000,
        currency: "COIN", duplicate: false
      });
    }
  });
  assert.equal(request.original_debit_key, input.idempotencyKey);
  assert.equal(result.action, "refund");
  assert.equal(result.balance, 10000);
});
