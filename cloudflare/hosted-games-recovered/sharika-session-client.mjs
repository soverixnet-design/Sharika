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
    // All hosted-game wallet and session calls must use the private service
    // binding in Cloudflare. Public fetch remains only for local unit tests.
    if (env?.SHARIKA_API && typeof env.SHARIKA_API.fetch === 'function')
      response = await env.SHARIKA_API.fetch(new Request(origin + path, init));
    else
      response = await fetch(origin + path, init);
  } catch {
    throw new Error('sharika_session_service_unavailable');
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('sharika_session_bad_response'); }
  if (!response.ok) {
    const code = typeof data?.error === 'string' ? data.error : 'sharika_session_rejected';
    throw new Error(code);
  }
  return data;
}

/**
 * Redeem a short-lived one-use Sharika launch ticket.
 * The returned opaque game_session must remain server-side and must never be
 * forwarded to an untrusted browser, iframe, URL, log, or analytics event.
 */
export async function redeemSharikaLaunchTicket(env, launchTicket, gameSlug) {
  if (typeof launchTicket !== 'string' || !TICKET_RE.test(launchTicket) ||
      typeof gameSlug !== 'string' || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(gameSlug)) {
    throw new Error('invalid_sharika_launch_ticket');
  }
  const result = await postPrivate(env, '/internal/v1/hosted-games/redeem', {
    launch_ticket: launchTicket,
    game_slug: gameSlug
  });
  if (result?.game_slug !== gameSlug ||
      typeof result.game_session !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(result.game_session) ||
      !Number.isInteger(result.expires_in_seconds) ||
      result.expires_in_seconds < 1 || result.expires_in_seconds > SESSION_TTL_MAX ||
      typeof result.room_id !== 'string' || typeof result.table_id !== 'string' ||
      !['room','center'].includes(result.game_mode)) {
    throw new Error('sharika_session_response_invalid');
  }
  return Object.freeze({
    gameSession: result.game_session,
    gameSlug: result.game_slug,
    roomId: result.room_id,
    tableId: result.table_id,
    gameMode: result.game_mode,
    expiresInSeconds: result.expires_in_seconds
  });
}

/** Revalidate an opaque app session before each protected server operation. */
export async function validateSharikaGameSession(env, gameSession, expectedSlug) {
  if (typeof gameSession !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(gameSession) ||
      typeof expectedSlug !== 'string' || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(expectedSlug)) {
    throw new Error('invalid_sharika_game_session');
  }
  const result = await postPrivate(env, '/internal/v1/hosted-games/session/validate', {
    game_session: gameSession
  });
  if (result?.valid !== true || result.game_slug !== expectedSlug ||
      typeof result.auth_uid !== 'string' || typeof result.room_id !== 'string' ||
      typeof result.table_id !== 'string' || !['room','center'].includes(result.game_mode) ||
      !Number.isInteger(result.expires_in_seconds) ||
      result.expires_in_seconds < 1 || result.expires_in_seconds > SESSION_TTL_MAX) {
    throw new Error('sharika_game_session_invalid');
  }
  return Object.freeze({
    gameSlug: result.game_slug,
    authUid: result.auth_uid,
    roomId: result.room_id,
    tableId: result.table_id,
    gameMode: result.game_mode,
    expiresInSeconds: result.expires_in_seconds
  });
}


/**
 * Perform an idempotent wallet operation from the trusted game Worker only.
 * Never forward this request or gameSession to browser code.
 */
export async function transactSharikaGameCoins(env, gameSession, action, amount, requestId, roundId) {
  if (typeof gameSession !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(gameSession) ||
      !['debit', 'credit'].includes(action) ||
      !Number.isSafeInteger(amount) || amount < 1 || amount > 250000000000000 ||
      typeof requestId !== 'string' || !/^[A-Za-z0-9:_-]{12,80}$/.test(requestId) ||
      typeof roundId !== 'string' || !/^[A-Za-z0-9:_-]{1,100}$/.test(roundId)) {
    throw new Error('invalid_hosted_game_wallet_transaction');
  }
  const result = await postPrivate(env, '/internal/v1/hosted-games/wallet/transaction', {
    game_session: gameSession,
    action,
    amount,
    request_id: requestId,
    round_id: roundId
  });
  if (result?.ok !== true || result.action !== action || result.amount !== amount ||
      typeof result.coins !== 'number' || !Number.isSafeInteger(result.coins) ||
      result.coins < 0 || typeof result.game_slug !== 'string' ||
      result.round_id !== roundId || typeof result.duplicate !== 'boolean') {
    throw new Error('sharika_wallet_transaction_response_invalid');
  }
  return Object.freeze({
    action,
    amount,
    coins: result.coins,
    gameSlug: result.game_slug,
    roundId,
    duplicate: result.duplicate
  });
}


/** Perform a distinct refund tied to the exact original debit request. */
export async function refundSharikaGameCoins(env,gameSession,amount,requestId,roundId,originalDebitRequestId) {
  if(typeof gameSession!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(gameSession)||
     !Number.isSafeInteger(amount)||amount<1||amount>250000000000000||
     typeof requestId!=='string'||!/^[A-Za-z0-9:_-]{12,80}$/.test(requestId)||
     typeof roundId!=='string'||!/^[A-Za-z0-9:_-]{1,100}$/.test(roundId)||
     typeof originalDebitRequestId!=='string'||!/^[A-Za-z0-9:_-]{12,80}$/.test(originalDebitRequestId))
    throw new Error('invalid_hosted_game_refund');
  const result=await postPrivate(env,'/internal/v1/hosted-games/wallet/refund',{
    game_session:gameSession,amount,request_id:requestId,round_id:roundId,
    original_debit_request_id:originalDebitRequestId
  });
  if(result?.ok!==true||result.action!=='refund'||result.amount!==amount||
     typeof result.coins!=='number'||!Number.isSafeInteger(result.coins)||result.coins<0||
     typeof result.game_slug!=='string'||result.round_id!==roundId||
     result.original_debit_request_id!==originalDebitRequestId||typeof result.duplicate!=='boolean')
    throw new Error('sharika_wallet_refund_response_invalid');
  return Object.freeze({action:'refund',amount,coins:result.coins,gameSlug:result.game_slug,
    roundId,originalDebitRequestId,duplicate:result.duplicate});
}
