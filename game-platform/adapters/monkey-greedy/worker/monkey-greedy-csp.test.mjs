import test from "node:test";
import assert from "node:assert/strict";
import { applyMonkeyGreedyCsp } from "./monkey-greedy-csp.mjs";

test("allows same-origin game API and audio only on Monkey Greedy routes", () => {
  const headers = new Headers();
  assert.equal(applyMonkeyGreedyCsp("/games/monkey-greedy/index.html", headers), true);
  const policy = headers.get("Content-Security-Policy");
  assert.match(policy, /connect-src 'self'/);
  assert.match(policy, /media-src 'self' data: blob:/);
  assert.match(policy, /default-src 'none'/);
});

test("does not change CSP for other games or unrelated paths", () => {
  const headers = new Headers({ "Content-Security-Policy": "connect-src 'none'" });
  assert.equal(applyMonkeyGreedyCsp("/games/greedy-baby/index.html", headers), false);
  assert.equal(headers.get("Content-Security-Policy"), "connect-src 'none'");
  assert.equal(applyMonkeyGreedyCsp("/health", headers), false);
});
