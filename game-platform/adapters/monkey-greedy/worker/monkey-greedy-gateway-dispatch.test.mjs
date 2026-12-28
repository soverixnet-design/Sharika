import test from "node:test";
import assert from "node:assert/strict";
import { dispatchMonkeyGreedyApi } from "./monkey-greedy-gateway-dispatch.mjs";

const session = {
  gameSlug: "monkey-greedy",
  authUid: "test-user",
  gameSessionToken: "A".repeat(43),
  gameMode: "center"
};

test("does not intercept other hosted games", async () => {
  const result = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/api/new-games/round", { method: "POST" }),
    env: {},
    session: { ...session, gameSlug: "greedy-baby" }
  });
  assert.equal(result, null);
});

test("routes Monkey Greedy API requests to the authenticated four-game handler", async () => {
  const response = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/api/new-games/round", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ round_id: "round-1234567890" })
    }),
    env: {},
    session
  });
  assert.ok(response instanceof Response);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "hosted_game_services_unavailable");
});

test("maps the existing greedy launch session to the Monkey Greedy engine", async () => {
  const response = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/api/new-games/monkey-greedy/open", { method: "POST" }),
    env: {},
    session: { ...session, gameSlug: "greedy" }
  });
  assert.ok(response instanceof Response);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "hosted_game_services_unavailable");
});

test("does not intercept non-game paths", async () => {
  const result = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/health", { method: "GET" }),
    env: {},
    session
  });
  assert.equal(result, null);
});


test("routes Monkey Greedy profile requests through the authenticated adapter", async () => {
  const response = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/api/new-games/monkey-greedy/profile", { method: "POST" }),
    env: {},
    session: { ...session, gameSlug: "greedy" }
  });
  assert.ok(response instanceof Response);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "hosted_game_services_unavailable");
});


test("canonical greedy session returns the authenticated Sharika player profile through the dispatcher", async () => {
  const canonicalSession = { ...session, gameSlug: "greedy", authUid: "staging-qa-user" };
  const db = {
    prepare(sql) {
      assert.match(sql, /SELECT name,public_no,coins FROM sharika_users/);
      return {
        bind(uid) { assert.equal(uid, canonicalSession.authUid); return this; },
        async first() { return { name: "Staging QA", public_no: 10000002, coins: 250000 }; }
      };
    }
  };
  const response = await dispatchMonkeyGreedyApi({
    request: new Request("https://games.example/api/new-games/monkey-greedy/profile", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    }),
    env: { SHARIKA_ID_DB: db },
    session: canonicalSession
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    profile: { display_name: "Staging QA", public_no: 10000002, coins: 250000 }
  });
});
