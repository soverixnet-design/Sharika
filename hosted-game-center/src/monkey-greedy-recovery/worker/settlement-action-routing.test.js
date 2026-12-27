import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

test("every payout-enabled game Worker queries the exact action types it writes", async () => {
  const directory = new URL(".", import.meta.url);
  const names = (await readdir(directory)).filter(name => name.endsWith("-ledger-test-api.js"));
  const audited = [];
  for (const name of names) {
    const source = await readFile(new URL(name, directory), "utf8");
    if (!source.includes("creditVirtualCredits") || !source.includes("payWinners")) continue;
    const written = [...new Set([...source.matchAll(/actionType:\s*"([^"]+)"/g)].map(match => match[1]))];
    const queried = [...new Set([...source.matchAll(/action_type\s*=\s*'([^']+)'/g)].map(match => match[1]))];
    assert.ok(written.length > 0, name + ": payout worker must declare a bet action type");
    assert.ok(queried.length > 0, name + ": payout worker must filter stored bet action types");
    for (const actionType of written) {
      assert.ok(queried.includes(actionType), name + ": stored action type " + actionType + " is not queried by payout/history SQL");
    }
    const payoutStart = source.indexOf("async function payWinners");
    assert.ok(payoutStart >= 0, name + ": missing payWinners function");
    const nextFunction = source.indexOf("\nasync function ", payoutStart + 20);
    const payoutBody = source.slice(payoutStart, nextFunction > 0 ? nextFunction : undefined);
    const creditAt = payoutBody.indexOf("await creditVirtualCredits");
    const failureGuard = payoutBody.search(/if\s*\(!\w+\.ok\)\s*throw/);
    const markerAt = payoutBody.indexOf("INSERT INTO sp_game_round_payouts");
    assert.ok(creditAt >= 0 && failureGuard > creditAt && markerAt > failureGuard,
      name + ": payout failure must throw before the completion marker is written");
    const retryMatch = source.match(/async function (retryPendingPayouts|retry)\s*\(/);
    assert.ok(retryMatch, name + ": missing pending-payout recovery function");
    const retryStart = source.indexOf("async function " + retryMatch[1]);
    const nextRetryFunction = source.indexOf("\nasync function ", retryStart + 20);
    const retryBody = source.slice(retryStart, nextRetryFunction > 0 ? nextRetryFunction : undefined);
    assert.ok(retryBody.includes("LEFT JOIN sp_game_round_payouts") && retryBody.includes("p.round_id IS NULL"),
      name + ": recovery must select rounds without a payout marker");
    assert.ok(retryBody.includes("r.status='settled'") && retryBody.includes("r.game_id=?"),
      name + ": recovery must be restricted to this game's settled rounds");
    assert.ok(retryBody.includes("ORDER BY r.settled_at ASC") && retryBody.includes("LIMIT 10"),
      name + ": recovery must process oldest pending payouts in bounded batches");
    assert.ok(retryBody.includes("await payWinners(db"),
      name + ": recovery must retry winner credits");
    assert.ok(source.includes("await " + retryMatch[1] + "(db)"),
      name + ": pending-payout recovery must be invoked by the game request path");
    const roundFunction = source.match(/async function (getOrCreateRound|round)\s*\(db\)/);
    assert.ok(roundFunction, name + ": missing round acquisition function");
    const roundStart = source.indexOf("async function " + roundFunction[1]);
    const nextRoundFunction = source.indexOf("\nasync function ", roundStart + 20);
    const roundBody = source.slice(roundStart, nextRoundFunction > 0 ? nextRoundFunction : undefined);
    const recoveryCallAt = roundBody.indexOf("await " + retryMatch[1] + "(db)");
    const roundQueryAt = roundBody.search(/SELECT \* FROM sp_game_rounds WHERE game_id=/);
    assert.ok(recoveryCallAt >= 0 && roundQueryAt > recoveryCallAt,
      name + ": pending payouts must be retried before selecting/opening the next round");
    audited.push(name);
  }
  assert.ok(audited.length >= 10, "expected to audit the payout-enabled game workers");
});
