// Staging-only request gate for the recovered game's future Sharika app API.
// This module intentionally authorizes identity/context only. It does not
// debit, credit, settle, or read a wallet. Do not route demo wallet handlers
// through this module until a tested Sharika-ledger settlement adapter exists.
import {validateSharikaGameSession} from './sharika-session-client.mjs';

const ROOM_FAMILIES = [
  {name:'board-match',slugs:/^star-(?:domino|jackaroo|ludo)-[123]$/,paths:[/^\/api\/matches(?:\/[^/]+)?$/]},
  {name:'slot-777',slugs:/^star-777$/,paths:[/^\/v1\/games\/slot777\/(?:bootstrap|state|spin|stop|history|records)$/]},
  {name:'slot-777-pro',slugs:/^star-777-pro$/,paths:[/^\/v1\/games\/slot777pro\/(?:bootstrap|state|spin|stop|history|records)$/]},
  {name:'star-rocket',slugs:/^star-rocket$/,paths:[/^\/v1\/games\/crash\/(?:bootstrap|state|bets|cashouts|history|records)$/]},
  {name:'star-77',slugs:/^star-77$/,paths:[/^\/v1\/sessions$/, /^\/v1\/games\/super77\/(?:bootstrap|state|bets(?:\/batch)?|history|records|settings|rounds\/[0-9]+|leaderboard\/daily|stream-tickets|stream)$/]}
];
const COMMON = /^star-(?:royal|orbit|monkey|football|racing|forest)-[123]$|^(?:star-food|star-fruit|star-lion|lantern|star-tp|star-tpjp)$/;

function familyFor(slug) {
  if (COMMON.test(slug)) return {name:'room-round',paths:[/^\/api\/room-round\/(?:state|bets|history|records|leaderboard|settings)$/]};
  return ROOM_FAMILIES.find(f=>f.slugs.test(slug)) || null;
}

/**
 * Expected input: server-side Request with Authorization: Bearer <game_session>.
 * Never call with a launch_ticket or a browser-supplied UID/room/wallet field.
 */
export async function authorizeSharikaAppGameRequest({request,env,gameSlug}) {
  const url=new URL(request.url);
  const family=familyFor(gameSlug);
  if(!family || !family.paths.some(pattern=>pattern.test(url.pathname))) {
    return {ok:false,status:404,error:'sharika_game_route_not_supported'};
  }
  if(!['GET','POST','PUT'].includes(request.method)) {
    return {ok:false,status:405,error:'method_not_allowed'};
  }
  const auth=request.headers.get('authorization')||'';
  const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth);
  if(!match) return {ok:false,status:401,error:'sharika_game_session_required'};
  let session;
  try {
    session=await validateSharikaGameSession(env,match[1],gameSlug);
  } catch(error) {
    return {ok:false,status:401,error:String(error?.message||'sharika_game_session_invalid').slice(0,100)};
  }
  return {
    ok:true,
    family:family.name,
    identity:Object.freeze({
      authUid:session.authUid,
      roomId:session.roomId,
      tableId:session.tableId,
      gameSlug:session.gameSlug,
      gameMode:session.gameMode
    })
  };
}
