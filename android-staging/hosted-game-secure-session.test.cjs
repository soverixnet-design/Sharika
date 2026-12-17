'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const dialog = read('app/src/main/java/com/soverixnet/sharika/SharikaRoomGameDialog.java');
const center = read('../hosted-game-center/web/app.js');
const session = read('../cloudflare/hosted-games-recovered/sharika-app-session.mjs');
const worker = read('../cloudflare/hosted-games-recovered/worker.sharika-staging.js');

const PRIVATE_ORIGIN = 'https://sharika-private-center-staging.soverixnet.workers.dev';
const GAME_ORIGIN = 'https://games.sharika.app';

// The Android bridge is intentionally exposed only to the trusted Private
// Center main frame. The recovered game iframe does not receive native APIs.
assert.ok(dialog.includes('Collections.singleton(SITE_ORIGIN)'));
assert.match(dialog, /!isMainFrame\s*\|\|/);
assert.match(dialog, /!SITE_ORIGIN\.equals\(sourceOrigin\.toString\(\)\)/);
assert.match(dialog, /if\(!req\.isForMainFrame\(\)&&GAME_ASSET_ORIGIN\.equals\(origin\)\)return false/);
assert.ok(dialog.includes('private static final String SITE_ORIGIN =\n        "' + PRIVATE_ORIGIN + '";'));
assert.ok(dialog.includes('private static final String GAME_ASSET_ORIGIN =\n        "' + GAME_ORIGIN + '";'));

// Native code obtains the center cookie and then redeems the one-use game
// ticket without exposing either credential in a URL or JS response.
assert.ok(dialog.includes('"/api/v1/center/launch-ticket"'));
assert.ok(dialog.includes('SITE_ORIGIN+"/session/redeem"'));
assert.ok(dialog.includes('center.setRequestProperty("Origin",SITE_ORIGIN)'));
assert.ok(dialog.includes('cookie.startsWith("__Host-sh_center=")'));
assert.ok(dialog.includes('cookie.contains("HttpOnly")'));
assert.ok(dialog.includes('cookie.contains("Secure")'));
assert.ok(dialog.includes('cookie.contains("SameSite=Lax")'));
assert.ok(dialog.includes('"/api/v1/center/game-launch-session"'));
assert.ok(dialog.includes('GAME_ASSET_ORIGIN+\n                "/api/sharika/session/redeem"'));
assert.ok(dialog.includes('connection.setRequestProperty("Origin",GAME_ASSET_ORIGIN)'));
assert.ok(dialog.includes('cookie.startsWith("__Host-sharika_game_session=")'));
assert.ok(dialog.includes('cookie.contains("HttpOnly")'));
assert.ok(dialog.includes('cookie.contains("Secure")'));
assert.ok(dialog.includes('cookie.contains("SameSite=None")'));
assert.ok(dialog.includes('CookieManager.getInstance()'));
assert.ok(dialog.includes('manager.setCookie(GAME_ASSET_ORIGIN,cookie,accepted->'));
assert.ok(dialog.includes('data.remove("ticket")'));
assert.ok(dialog.includes('data.put("session_ready",true)'));
assert.ok(dialog.includes('gameSessionToken') === false);

// Private Center requests a ticket for the server-resolved room/game context,
// then only opens the iframe after native redemption has stored the cookie.
assert.ok(center.includes("call('POST','/api/v1/center/game-launch-session'"));
assert.ok(center.includes("game_slug:game.id,...(inRoom?{room_id:roomId,table_id:tableId,game_mode:'room'}:{game_mode:'center'})"));
assert.ok(center.includes("result?.game_slug!==game.id||result?.settlement_enabled!==false"));
assert.ok(center.includes("result?.launch_allowed===true&&result?.play_mode==='preview'"));
assert.match(center, /e\.origin!==GAME_ASSET_ORIGIN/);
assert.match(center, /e\.source!==frame\.contentWindow/);
assert.ok(center.includes("const asset=isPrivateCenter?GAME_ASSET_ORIGIN+gameAsset:gameAsset"));

// The iframe uses its own same-origin HttpOnly cookie. Server validation
// returns only non-secret context and never serializes the session token.
assert.ok(session.includes("const COOKIE='__Host-sharika_game_session'"));
assert.ok(session.includes("; HttpOnly; Secure; SameSite=None"));
assert.ok(session.includes('gameSessionToken:token'));
assert.match(session, /return json\(\{ok:true,game_slug:result\.session\.gameSlug/);
assert.ok(!session.slice(session.indexOf('export async function handleSharikaAppSessionStatus'), session.indexOf('export async function handleSharikaAppSessionRevoke')).includes('gameSessionToken'));

// Engine APIs require the exact game origin, same-origin Fetch Metadata and
// the HttpOnly session cookie before adapter dispatch; no demo fallback.
assert.ok(worker.includes('if(!isTrustedGameEngineRequest(request))'));
assert.ok(worker.includes('if(!(request.headers.get("cookie")||"").includes("__Host-sharika_game_session="))'));
assert.ok(worker.includes('const appSession=await resolveSharikaAppSession({request,env})'));
assert.ok(worker.includes('return await handleSharikaRoomRound({request,env,session:appSession.session})'));
assert.ok(worker.includes('return await handleSharikaSlot({request,env,session:appSession.session})'));
assert.ok(worker.includes('return await handleSharikaRocket({request,env,session:appSession.session})'));

console.log('Hosted game Android secure-session and HttpOnly iframe handoff checks passed.');
