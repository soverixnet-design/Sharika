import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const main=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');

test('room and home game buttons always prefer hosted native Cloudflare Game Center',()=>{
  assert.match(source,/function showGameCard\(doc,insideRoom,showToast,gameId\)/);
  assert.match(source,/native\('openHostedGameCenter',launch\)\.catch/);
  const route=source.slice(source.indexOf('  function showGameCard('),source.indexOf('  function showPlayLegacyGames('));
  assert.ok(route.includes("native('openHostedGameCenter'"));
  assert.ok(!route.includes('const portal=insideRoom?ensureRoomGamePortal'),
    'no stale HTML menu in staging route');
  assert.match(route,/reason==='hosted_game_center_unavailable'/);
  assert.match(route,/playStoreMode===true/);
  assert.match(main,/case "openHostedGameCenter":/);
  assert.match(main,/roomGameDialog=SharikaRoomGameDialog\.show\(this,gameId,roomId,tableId\)/);
  assert.match(main,/new Intent\(this,SharikaGameCenterActivity\.class\)/);
});

test('legacy two-column menu remains strictly for explicitly rejected Play build',()=>{
  const start=source.indexOf('  function showPlayLegacyGames(');
  const end=source.indexOf('  const gamesShortcut=',start);
  assert.ok(start>0&&end>start,'Play-only legacy fallback still present');
  const fallback=source.slice(start,end);
  assert.match(fallback,/if\(playStoreMode!==true\)return/);
  assert.match(fallback,/Sharika Royal Games/);
  assert.match(source,/if\(gamesShortcut\)gamesShortcut\.onclick=\(\)=>showGameCard\(document,false,toast\)/);
  assert.match(source,/if\(games\)games\.onclick=\(\)=>showGameCard\(document,true,toast\)/);
});


test('37 recovered games use game-bound Sharika sessions and never expose the redeemed session token',()=>{
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const catalog=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
  const dialog=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaRoomGameDialog.java',import.meta.url),'utf8');
  const native=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java',import.meta.url),'utf8');
  const privateCenter=readFileSync(new URL('../../cloudflare/src/private-center.mjs',import.meta.url),'utf8');
  const migration=readFileSync(new URL('../../cloudflare/manual-staging-migrations/20261217_register_37_recovered_games.sql',import.meta.url),'utf8');
  const recoveredWorker=readFileSync(new URL('../../cloudflare/hosted-games-recovered/worker.sharika-staging.js',import.meta.url),'utf8');
  const sessionModule=readFileSync(new URL('../../cloudflare/hosted-games-recovered/sharika-app-session.mjs',import.meta.url),'utf8');
  const slugs=['lantern','star-77','star-777','star-777-pro','star-domino-1','star-domino-2','star-domino-3',
    'star-food','star-football-1','star-football-2','star-football-3','star-forest-1','star-forest-2','star-forest-3',
    'star-fruit','star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','star-lion','star-ludo-1','star-ludo-2','star-ludo-3',
    'star-monkey-1','star-monkey-2','star-monkey-3','star-orbit-1','star-orbit-2','star-orbit-3','star-racing-1','star-racing-2',
    'star-racing-3','star-rocket','star-royal-1','star-royal-2','star-royal-3','star-tp','star-tpjp'];
  assert.equal(slugs.length,37);
  for(const slug of slugs){
    assert.ok(catalog.includes("id:'"+slug+"'"),'catalog missing '+slug);
    assert.ok(app.includes("'"+slug+"'"),'native launch allowlist missing '+slug);
    assert.ok(privateCenter.includes("'"+slug+"'"),'private center publication allowlist missing '+slug);
    assert.ok(migration.includes("('"+slug+"','game'"),'staging catalog migration missing '+slug);
  }
  assert.match(app,/\/api\/v1\/center\/game-launch-session/);
  assert.match(app,/room_id:roomId,table_id:tableId,game_mode:'room'/);
  assert.match(app,/game_mode:'center'/,'signed-in Game Center must launch without requiring a room');
  assert.match(app,/games=games\.filter\(game=>game\.requiresSharikaCoins!==true\)/,'37 private games must not leak into public demo catalog');
  assert.match(app,/games=games\.filter\(x=>visible\.has\(x\.id\)\)/,'private app catalog must use the authenticated published manifest');
  assert.match(app,/special_id:verifiedProfile\.specialId\|\|null/,'game profile must retain the Admin Special ID');
  assert.match(app,/identityParams\.set\('special_id'/,'server-verified Special ID must be forwarded to hosted game assets');
  assert.match(dialog,/redeemGameLaunchTicket\(ticket,slug\)/);
  assert.match(dialog,/redeemPrivateCenterTicketAndStoreCookie\(firebaseToken\)/);
  assert.match(recoveredWorker,/headers\.delete\("X-Frame-Options"\)/);
  assert.match(recoveredWorker,/frame-ancestors/);
  assert.match(dialog,/manager\.setCookie\(GAME_ASSET_ORIGIN,cookie/);
  assert.match(dialog,/SameSite=None/);
  assert.match(dialog,/data\.remove\("ticket"\)/);
  assert.match(native,/\/api\/v1\/center\/game-launch-session/);
  assert.doesNotMatch(dialog,/\/session\?ticket=/,'launch tickets must not be put into page URLs');
  assert.match(recoveredWorker,/isRecoveredGameEngineApi\(path\)/);
  assert.match(recoveredWorker,/sharika_app_session_required/);
  assert.match(recoveredWorker,/isTrustedGameEngineRequest\(request\)/);
  assert.match(recoveredWorker,/sharika_game_origin_not_allowed/);
  assert.match(recoveredWorker,/sharika_game_engine_adapter_not_ready/);
  assert.match(sessionModule,/SameSite=None/);
  assert.match(sessionModule,/token_hash/);
});
test('private center falls back to the existing first-party game host when ASSETS is not bound',()=>{
  const worker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
  assert.match(worker,/async function fetchGameSite\(req,env\)/);
  assert.match(worker,/new URL\(source\.pathname\+source\.search,'https:\/\/games\.sharika\.app'\)/);
  assert.match(worker,/\['accept','accept-language','range','if-none-match','if-modified-since'\]/);
  assert.doesNotMatch(worker,/center_assets_not_configured/);
  assert.match(worker,/fetchGameSite\(req,env\)/);
});

test('room game dialog attaches its Android window after show and Google sign-in starts with account chooser',()=>{
  const dialog=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaRoomGameDialog.java',import.meta.url),'utf8');
  const show=dialog.indexOf('dialog.show();');
  const window=dialog.indexOf('Window window=dialog.getWindow();',show);
  assert.ok(show>=0&&window>show,'room dialog must size its attached window after show');
  assert.match(main,/final boolean useAccountChooser = !googleTryAccountChooserNext;/);
  assert.match(main,/if \(useAccountChooser && \(providerUnavailable \|\| providerClosed\)\)/);
});
