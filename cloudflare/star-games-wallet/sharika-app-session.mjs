// Same-origin HttpOnly session bridge for the recovered games Worker.
// The raw Sharika game-session token is only ever held in an HttpOnly cookie;
// it is never returned to browser JavaScript, URL parameters, or response JSON.
const COOKIE='__Host-sharika_game_session';
function gameOrigin(env) {
  const value=env?.GAME_ORIGIN||'https://games.sharika.app';
  let parsed;try{parsed=new URL(value)}catch{throw new Error('game_origin_invalid')}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)
    throw new Error('game_origin_invalid');
  return parsed.origin;
}
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const TICKET=/^[A-Za-z0-9_-]{43}$/;
const SLUG=/^[a-z0-9][a-z0-9-]{1,63}$/;

export function isRecoveredGameEngineApi(path) {
  return typeof path==='string'&&(
    path==='/api/matches'||path.startsWith('/api/matches/')||
    path==='/api/room-round'||path.startsWith('/api/room-round/')||
    path==='/api/new-games'||path.startsWith('/api/new-games/')||
    path.startsWith('/v1/')
  );
}

export function isTrustedGameEngineRequest(request,env) {
  if(!request||request.headers.get('sec-fetch-site')!=='same-origin')return false;
  let expected;try{expected=gameOrigin(env)}catch{return false}
  const origin=request.headers.get('origin');
  if(origin&&origin!==expected)return false;
  if(!['GET','HEAD'].includes(reque --- TRUNCATED --- 9,956 chars