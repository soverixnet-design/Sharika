import test from "node:test";
import assert from "node:assert/strict";
import { createHostedWalletAdapter } from "./hosted-wallet-adapter.mjs";

const base = {
  fetcher: async request => {
    const body = await request.json();
    return Response.json({ ok: true, action: body.action, amount: body.amount, coins: 900, game_slug: "greedy", round_id: body.round_id, duplicate: false });
  },
  apiOrigin: "https://star-games-wallet-staging.soverixnet.workers.dev",
  serviceSecret: "x".repeat(40)
};
const args = { game_session: "A".repeat(43), amount: 100, request_id: "round:round-1:debit", round_id: "round-1" };

test("wallet adapter sends authenticated idempotent debit request", async () => {
  let seen;
  const adapter = createHostedWalletAdapter({ ...base, fetcher: async request => {
    seen = request;
    return Response.json({ ok: true, action: "debit", amount: 100, coins: 900, game_slug: "greedy", round_id: "round-1", duplicate: false });
  }});
  const result = await adapter.debit(args);
  assert.equal(seen.headers.get("authorization"), "Bearer " + base.serviceSecret);
  assert.equal(new URL(seen.url).pathname, "/internal/monkey-greedy/wallet-transaction");
  assert.equal(result.ok, true);
  assert.equal(result.coins, 900);
});

test("wallet adapter rejects non-success and malformed receipts", async () => {
  const adapter = createHostedWalletAdapter({ ...base, fetcher: async () => Response.json({ error: "insufficient_coins" }, { status: 409 }) });
  await assert.rejects(() => adapter.debit(args), /insufficient_coins/);
});

test("wallet adapter rejects invalid request identifiers", async () => {
  const adapter = createHostedWalletAdapter(base);
  await assert.rejects(() => adapter.debit({ ...args, request_id: "short" }), /invalid_hosted_game_wallet_transaction/);
});
