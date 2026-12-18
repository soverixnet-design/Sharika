// Short-lived, merchant/game/player-scoped launch tokens.
// Keep the signing secret in a Cloudflare Worker secret; never expose it to clients.
const enc = new TextEncoder();
const DEC = new TextDecoder("utf-8", { fatal: true });
const TOKEN_TTL_SECONDS = 300;
const MAX_TTL_SECONDS = 300;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const GAME_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;

function fail(code) { const error = new Error(code); error.code = code; return error; }
function b64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decodeB64url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw fail("game_token_malformed");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  try { return Uint8Array.from(atob(base64), c => c.charCodeAt(0)); }
  catch { throw fail("game_token_malformed"); }
}
async function signingKey(env) {
  const secret = env?.COMMERCIAL_GAME_TOKEN_SIGNING_SECRET;
  if (typeof secret !== "string" || secret.length < 32) throw fail("game_token_signing_unavailable");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function issueCommercialGameToken({ merchantId, playerRef, gameId, env, now = Math.floor(Date.now() / 1000) }) {
  if (!ID_RE.test(merchantId || "") || !ID_RE.test(playerRef || "") || !GAME_RE.test(gameId || "")) {
    throw fail("game_token_claim_invalid");
  }
  const header = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "SOVG" })));
  const payload = b64url(enc.encode(JSON.stringify({
    iss: "soverix-commercial-games", aud: "soverix-game-runtime",
    merchant_id: merchantId, player_ref: playerRef, game_id: gameId,
    iat: now, nbf: now - 5, exp: now + TOKEN_TTL_SECONDS,
    jti: crypto.randomUUID()
  })));
  const input = header + "." + payload;
  const key = await signingKey(env);
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(input));
  return Object.freeze({ token: input + "." + b64url(signature), token_type: "Bearer", expires_in: TOKEN_TTL_SECONDS });
}

export async function verifyCommercialGameToken({ token, env, expectedMerchantId, expectedGameId, now = Math.floor(Date.now() / 1000) }) {
  if (typeof token !== "string" || token.length > 4096) throw fail("game_token_malformed");
  const parts = token.split(".");
  if (parts.length !== 3) throw fail("game_token_malformed");
  let header, claims;
  try {
    header = JSON.parse(DEC.decode(decodeB64url(parts[0])));
    claims = JSON.parse(DEC.decode(decodeB64url(parts[1])));
  } catch { throw fail("game_token_malformed"); }
  if (header?.alg !== "HS256" || header?.typ !== "SOVG") throw fail("game_token_algorithm_invalid");
  const key = await signingKey(env);
  let valid = false;
  try { valid = await crypto.subtle.verify("HMAC", key, decodeB64url(parts[2]), enc.encode(parts[0] + "." + parts[1])); }
  catch { valid = false; }
  if (!valid) throw fail("game_token_signature_invalid");
  if (claims?.iss !== "soverix-commercial-games" || claims?.aud !== "soverix-game-runtime" ||
      !ID_RE.test(claims?.merchant_id || "") || !ID_RE.test(claims?.player_ref || "") ||
      !GAME_RE.test(claims?.game_id || "") || !Number.isInteger(claims?.iat) ||
      !Number.isInteger(claims?.nbf) || !Number.isInteger(claims?.exp) ||
      claims.exp <= now || claims.nbf > now + 5 || claims.iat > now + 5 ||
      claims.exp - claims.iat > MAX_TTL_SECONDS || claims.iat < now - MAX_TTL_SECONDS - 5 ||
      typeof claims.jti !== "string" || claims.jti.length < 16) {
    throw fail("game_token_claims_invalid");
  }
  if (expectedMerchantId && claims.merchant_id !== expectedMerchantId) throw fail("game_token_merchant_mismatch");
  if (expectedGameId && claims.game_id !== expectedGameId) throw fail("game_token_game_mismatch");
  return Object.freeze({
    merchantId: claims.merchant_id, playerRef: claims.player_ref,
    gameId: claims.game_id, issuedAt: claims.iat, expiresAt: claims.exp, tokenId: claims.jti
  });
}
