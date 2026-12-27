import test from "node:test";
import assert from "node:assert/strict";
import { settleHostedRound } from "./settlement-service.mjs";

function fixture({ creditFails = false } = {}) {
  const rounds = new Map(), calls = [];
  const store = {
    async createOrGet(row) {
      if (!rounds.has(row.roundId)) rounds.set(row.roundId, { ...row, game_slug: row.gameSlug, user_id: row.userId, round_id: row.roundId, request_hash: row.requestHash, status: "reserved", outcome: null });
      return rounds.get(row.roundId);
    },
    async get(id) { return rounds.get(id); },
    async markDebited(id) { rounds.get(id).status = "debited"; },
    async saveOutcome(id, outcome) { const row = rounds.get(id); if (!row.outcome) row.outcome = outcome; row.status = "outcome_saved"; },
    async markSettled(id) { rounds.get(id).status = "settled"; }
  };
  const wallet = {
    async debit(args) { calls.push(["debit", args.request_id]); return { ok: true }; },
    async credit(args) { calls.push(["credit", args.request_id]); return creditFails ? { ok: false } : { ok: true }; }
  };
  return { store, wallet, rounds, calls };
}
const args = f => ({ ...f, gameSession: "opaque-session", gameSlug: "crash", userId: "u1", roundId: "round-00000001", stake: 100, requestHash: "a".repeat(64), play: async () => ({ payout: 200, result: "win" }) });

test("debits before outcome and credits with stable request IDs", async () => {
  const f = fixture(), result = await settleHostedRound(args(f));
  assert.equal(result.settled, true);
  assert.deepEqual(f.calls, [["debit", "round:round-00000001:debit"], ["credit", "round:round-00000001:credit"]]);
  assert.equal(f.rounds.get("round-00000001").status, "settled");
});
test("failed credit never marks the round settled", async () => {
  const f = fixture({ creditFails: true });
  await assert.rejects(() => settleHostedRound(args(f)), /wallet_credit_unconfirmed/);
  assert.equal(f.rounds.get("round-00000001").status, "outcome_saved");
});
test("invalid payout is rejected before credit", async () => {
  const f = fixture(), a = args(f); a.play = async () => ({ payout: -1 });
  await assert.rejects(() => settleHostedRound(a), /invalid_server_outcome/);
  assert.equal(f.calls.some(call => call[0] === "credit"), false);
});
test("zero payout settles without calling invalid zero-value wallet credit", async () => {
  const f = fixture(), a = args(f); a.play = async () => ({ payout: 0, result: "loss" });
  const result = await settleHostedRound(a);
  assert.equal(result.settled, true);
  assert.deepEqual(f.calls, [["debit", "round:round-00000001:debit"]]);
});
test("settled duplicate returns stored result without another wallet call", async () => {
  const f = fixture(); await settleHostedRound(args(f)); const count = f.calls.length;
  const duplicate = await settleHostedRound(args(f));
  assert.equal(duplicate.duplicate, true); assert.equal(f.calls.length, count);
});
test("round IDs are bounded so generated wallet request IDs fit the API", async () => {
  const f = fixture(), a = args(f); a.roundId = "r".repeat(61);
  await assert.rejects(() => settleHostedRound(a), /invalid_round_id/);
});
