import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../android-staging/staging-connection.js',import.meta.url),'utf8');
const main=readFileSync(new URL('../../android-staging/app/src/main/java/com/soverixnet/sharika/SharikaActivity.java',import.meta.url),'utf8');
const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const style=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');
const privateIndex=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');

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
  assert.match(main,/SharikaRoomGameDialog\.show\(this,gameId,roomId,\s*matchId,tableId,sourceType\)/);
  assert.match(main,/new Intent\(this,SharikaGameCenterActivity\.class\)/);
  assert.match(main,/gameCenter\.putExtra\("match_id",data\.optString\("matchId",""\)\)/);
  assert.match(main,/gameCenter\.putExtra\("table_id",data\.optString\("tableId",""\)\)/);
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

test('private Star game pages launch from the authenticated wallet engine with a server-settled coin label',()=>{
  assert.ok(privateIndex.includes("h.set('cache-control',/\\.(?:png|jpe?g|webp|svg|gif|mp3|woff2?)$/"),'private app shell must not stay stale after deploy');
  assert.ok(app.includes("/^[a-z0-9-]+$/"),'numeric game IDs must be accepted by the card renderer');
  assert.ok(app.includes("const GAME_ENGINE_ORIGIN='https://star-games-wallet-staging.soverixnet.workers.dev';"));
  assert.ok(app.includes("launch.play_mode!=='sharika-coins'||launch.wallet_mode!=='sharika-coins'"));
  assert.ok(app.includes("target.searchParams.set('mode','production')"));
  assert.ok(app.includes("const isStarEngineGame=game.id==='lantern'||game.id.startsWith('star-');"));
  assert.ok(app.includes("const asset=isStarEngineGame?(useWalletEngine?GAME_ENGINE_ORIGIN:LEGACY_GAME_ENGINE_ORIGIN)+gameAsset:isPrivateCenter?GAME_ASSET_ORIGIN+gameAsset:gameAsset;"));
  assert.ok(app.includes('Sharika Wallet · Server-settled Coins'));
  assert.ok(app.includes("launch.wallet_mode!=='sharika-coins'"));
  assert.ok(app.includes("GAME_ENGINE_ORIGIN+'/cards-hd/'+g.id+'.webp'"),'new Star cards should use recovered HD cover art');
  assert.ok(privateIndex.includes("for(const d of ['frame-src','child-src','img-src'])"),'private CSP must allow Star cover images');
  assert.ok(privateIndex.includes("const gameEngineOrigin='https://star-games-wallet-staging.soverixnet.workers.dev';"));
  assert.ok(privateIndex.includes("for(const d of ['frame-src','child-src','img-src'])"));
  assert.ok(privateIndex.includes("d+' $1 '+gameEngineOrigin"));
});


test('game iframe scopes sessionStorage permission to the authenticated cross-origin shell',()=>{
  assert.match(html,/sandbox="allow-scripts allow-modals"/,
    'public practice stays opaque-origin sandboxed by default');
  assert.match(app,/if\(isPrivateCenter&&bridge\)\s*frame\.setAttribute\('sandbox','allow-scripts allow-modals allow-same-origin'\)/,
    'only the authenticated private shell may enable same-origin storage for its cross-origin game host');
  assert.match(app,/e\.origin!=='null'&&e\.origin!==expectedOrigin/,
    'postMessage accepts only the expected game host or opaque browser-practice origin');
  assert.match(style,/aspect-ratio:1\.28\/1;overflow:hidden;padding:7px;box-sizing:border-box;/,
    'game cover frame must reserve enough room for the full artwork');
  assert.match(style,/max-width:100%;max-height:100%;object-fit:contain;object-position:center;/,
    'game cover art must remain fully visible without cropping');
});
