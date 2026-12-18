import test from "node:test";
import assert from "node:assert/strict";
import { issueCommercialGameToken, verifyCommercialGameToken } from "../src/commercial-game-tokens.mjs";

const env = { COMMERCIAL_GAME_TOKEN_SIGNING_SECRET: "test-only-signing-secret-that-is-long-enough-123456" };
const claims = { merchantId: "merchant-partner-01", playerRef: "partner-user-42", gameId: "star-fruit", env, now: 1_800_000_000 };

test("issues a five-minute token scoped to one merchant, player and game", async () => {
  const issued = await issueCommercialGameToken(claims);
  assert.equal(issued.token_type, "Bearer");
  assert.equal(issued.expires_in, 300);
  const verified = await verifyCommercialGameToken({ token: issued.token, env, expectedMerchantId: claims.merchantId, expectedGameId: claims.gameId, now: claims.now });
  assert.equal(verified.playerRef, claims.playerRef);
  assert.equal(verified.expiresAt - verified.issuedAt, 300);
});

test("rejects tampered signatures and expired tokens", async () => {
  const issued = await issueCommercialGameToken(claims);
  const parts = issued.token.split(".");
  const tampered = parts[0] + "." + parts[1] + "." + (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  await assert.rejects(() => verifyCommercialGameToken({ token: tampered, env, now: claims.now }), e => e.code === "game_token_signature_invalid");
  await assert.rejects(() => verifyCommercialGameToken({ token: issued.token, env, now: claims.now + 301 }), e => e.code === "game_token_claims_invalid");
});

test("rejects cross-merchant and cross-game token reuse", async () => {
  const issued = await issueCommercialGameToken(claims);
  await assert.rejects(() => verifyCommercialGameToken({ token: issued.token, env, expectedMerchantId: "merchant-other-02", now: claims.now }), e => e.code === "game_token_merchant_mismatch");
  await assert.rejects(() => verifyCommercialGameToken({ token: issued.token, env, expectedGameId: "star-box", now: claims.now }), e => e.code === "game_token_game_mismatch");
});

test("fails closed without a strong configured signing secret", async () => {
  await assert.rejects(() => issueCommercialGameToken({ ...claims, env: {} }), e => e.code === "game_token_signing_unavailable");
});

test("rejects invalid claim identifiers", async () => {
  await assert.rejects(() => issueCommercialGameToken({ ...claims, playerRef: "../other" }), e => e.code === "game_token_claim_invalid");
});
