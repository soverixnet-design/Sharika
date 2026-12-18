// Server-only client for Sharika hosted-game session redemption.
// Do not import this module from browser bundles or expose returned session tokens.
// This helper intentionally does not adapt any legacy demo wallet/game API.
const SESSION_TTL_MAX = 1800;
const TICKET_RE = /^[A-Za-z0-9_-]{43}$/;
const SECRET_RE = /^[\x21-\x7E]{32,256}$/;

function apiBase(env) {
  const raw = env?.SHARIKA_API_ORIGIN;
  if (typeof raw !== 'string' || raw.length > 300) throw new Error('sharika_api_not_configured');
  let url;
  try { url = new URL(raw); } catch { throw new Error('sharika_api_not_configured'); }
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('sharika_api_origin_invalid');
  }
  return url.origin;
}

function serviceSecret(env) {
  const value = env?.HOSTED_GAME_REDEEM_SECRET;
  if (typeof value !== 'string' || !SECRET_RE.test(value)) {
    throw new Error('hosted_game_service_auth_not_configured');
  }
  return value;
}

async function postPrivate(env, path, payload) {
  const origin = apiBase(env);
  const secret = serviceSecret(env);
  let response;
  const init = {
    method: 'POST',
    headers: {
      'authorization': 'Bearer ' + secret,
      'content-type': 'application/json',
      'cache-control': 'no-store'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000)
  };
  try {
    // All hosted-game wallet and session calls m --- TRUNCATED --- 7,581 chars