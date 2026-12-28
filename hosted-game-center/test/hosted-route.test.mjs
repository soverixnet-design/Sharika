import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gameCspForPath,mrmarAssetUrl,stripMrMarDemoMarkup} from '../src/index.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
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


test('published Star game catalog includes every enabled wallet game and preserves legacy games',()=>{
  const catalog=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const wallet=[
    'star-royal-1','star-royal-2','star-royal-3',
    'star-orbit-1','star-orbit-2','star-orbit-3',
    'star-football-1','star-football-2','star-football-3',
    'star-racing-1','star-racing-2','star-racing-3',
    'star-monkey-1','star-monkey-2','star-monkey-3',
    'star-forest-1','star-forest-2','star-forest-3',
    'star-77','star-777','star-777-pro','star-rocket',
    'star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'
  ];
  const freeBoard=[
    'star-ludo-1','star-ludo-2','star-ludo-3',
    'star-domino-1','star-domino-2','star-domino-3',
    'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3'
  ];
  const legacy=[
    'royal-slots','royal-ace','cleopatra','greedybaby','greedy-classic',
    'food-deluxe','sovera-gaddy','sovera-food','night-food','greedy-wheel',
    'fruit-royale','jackpot-fruit'
  ];
  for(const id of [...wallet,...freeBoard,...legacy]){
    assert.ok(catalog.includes("id:'"+id+"'"),'missing catalog entry '+id);
    assert.ok(catalog.includes("asset:'/games/"+id+"/index.html'") ||
      legacy.includes(id),'missing Star engine route '+id);
  }
  assert.equal(wallet.length,28);
  assert.equal(freeBoard.length,9);
  assert.ok(catalog.includes("id:'star-box'"),'Star Box must remain visible');
  assert.match(app,/games=games\.filter\(x=>visible\.has\(x\.id\)\|\|x\.id==='star-box'\|\|x\.original_integration_pending===true\)/);
  assert.match(app,/Coming soon · Game adapter not ready/);
  assert.match(app,/const STAR_WALLET_GAME_IDS=new Set\(\[/);
  assert.match(app,/const STAR_FREE_GAME_IDS=new Set\(\[/);
});


test('all legacy game cards still have packaged HTML assets and server settlement routes',()=>{
  const source=read('cloudflare/src/index.mjs');
  const original=read('cloudflare/src/original-games.mjs');
  const food=read('cloudflare/src/food-wheel-deluxe.mjs');
  const greedy=read('cloudflare/src/greedy-classic.mjs');
  const fruit=read('cloudflare/src/fruit-royale.mjs');
  const expected=[
    'royal-slots','royal-ace','cleopatra','greedybaby','greedy-classic',
    'food-deluxe','sovera-gaddy','sovera-food','night-food','greedy-wheel',
    'fruit-royale','jackpot-fruit'
  ];
  const assetPaths={
    'royal-slots':'hosted-game-center/web/royal-slots.html',
    'royal-ace':'android-staging/app/src/main/assets/original-games/royal-ace-deluxe.html',
    'cleopatra':'android-staging/app/src/main/assets/original-games/cleopatra-slot.html',
    'greedybaby':'hosted-game-center/web/greedybaby.html',
    'greedy-classic':'android-staging/app/src/main/assets/original-games/greedy-classic.html',
    'food-deluxe':'android-staging/app/src/main/assets/original-games/food-wheel-deluxe.html',
    'sovera-gaddy':'android-staging/app/src/main/assets/original-games/sovera-gaddy-game.html',
    'sovera-food':'android-staging/app/src/main/assets/original-games/sovera-food-wheel.html',
    'night-food':'android-staging/app/src/main/assets/original-games/night-food-wheel.html',
    'greedy-wheel':'android-staging/app/src/main/assets/greedy-wheel/index.html',
    'fruit-royale':'android-staging/app/src/main/assets/fruit-royale/index.html',
    'jackpot-fruit':'android-staging/app/src/main/assets/original-games/jackpot-fruit.html'
  };
  for(const id of expected){
    assert.ok(read(assetPaths[id]).length>0,'missing original game asset '+id);
  }
  for(const handler of ['handleFoodDeluxe','handleGreedyBaby','handleSoveraGaddy',
    'handleCleopatra','handleRoyalAce','handleRoyalSlots','handleFruitRoyaleRequest',
    'handleGreedyRequest','handleGreedyClassicRequest','handleOriginalGameRequest']){
    assert.ok(source.includes(handler),'missing legacy server route '+handler);
  }
  for(const id of ['sovera-food','night-food','jackpot-fruit'])
    assert.ok(original.includes("'"+id+"'"),'missing original-game settlement '+id);
  assert.ok(food.includes("game:'food-deluxe'")||food.includes("game = 'food-deluxe'")||source.includes("parts[3]==='food-deluxe'"));
  assert.ok(greedy.includes('handleGreedyClassicRequest')||source.includes("parts[3]==='greedy-classic'"));
  assert.ok(fruit.includes('fruit-royale'));
});

test('native hosted-game redeem consumes the game launch ticket and stores the game-worker session cookie',()=>{
  const worker=read('cloudflare/star-games-wallet/runtime-snapshot/sharika-app-session.mjs');
  const bridge=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java');
  const activity=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java');
  assert.match(worker,/const COOKIE='__Host-sharika_game_session'/);
  assert.match(worker,/async function redeemSharikaAppSession/);
  assert.match(worker,/function isTrustedGameEngineRequest/);
  assert.match(bridge,/https:\/\/sharika-private-center-staging\.soverixnet\.workers\.dev/);
  assert.match(bridge,/__Host-sharika_game_session=/);
  assert.doesNotMatch(bridge,/__Host-sh_center=/,'private-center browser cookie must not be mistaken for the hosted-game cookie');
  assert.match(bridge,/GAME_ASSET_ORIGIN = "https:\/\/games-private-staging\.sharika\.app"/);
  assert.match(bridge,/setRequestProperty\("Sec-Fetch-Site", "same-origin"\)/);
  assert.match(activity,/GAME_ASSET_ORIGIN =\s*\n\s*"https:\/\/games-private-staging\.sharika\.app"/);
  assert.match(activity,/GAME_ASSET_ORIGIN\.equals\(origin\)/);
});

test('Monkey Greedy launches only through the isolated authenticated wallet asset host',()=>{
  const worker=read('hosted-game-center/src/private-index.mjs');
  const app=read('hosted-game-center/web/app.js');
  assert.match(worker, /\['\/games\/greedy','greedy'\]/);
  assert.ok(worker.includes("id:'greedy',name:'Monkey Greedy',category:'Original Game',asset:'/games/greedy/index.html'"));
  assert.match(worker, /'\/games\/greedy\/index\.html':'greedy'/);
  assert.match(worker, /greedy_asset_origin_required/, 'do not serve the wallet game from the private-center origin');
  assert.match(app, /const STAR_WALLET_GAME_IDS=new Set\(\[([^\]]*'greedy'[^\]]*)\]\)/);
  assert.match(app, /if\(bridge&&isPrivateCenter&&STAR_GAME_IDS\.has\(game\.id\)\)/);
  assert.match(app, /STAR_GAME_ASSET_ORIGIN\+launch\.launch_path/);
  assert.match(app, /if\(id==='greedy'\)continue/, 'keep the recovered original artwork');
});


test('Mr Mar alone receives the authenticated Sharika API WebSocket CSP permission',()=>{
  const mrmar=gameCspForPath('/games/mrmar/index.html');
  assert.match(mrmar,/connect-src 'self' https:\/\/sharika-api-staging\.soverixnet\.workers\.dev wss:\/\/sharika-api-staging\.soverixnet\.workers\.dev/);
  const other=gameCspForPath('/games/kurdistanbridge/index.html');
  assert.match(other,/connect-src 'none'/);
  assert.doesNotMatch(other,/wss:\/\/sharika-api-staging/);
});


test('Mr Mar asset proxy is scoped to its own R2 prefix and rejects traversal',()=>{
  assert.equal(mrmarAssetUrl('/games/mrmar/index.html').pathname,'/play/mrmar/index.html');
  assert.equal(mrmarAssetUrl('/games/mrmar/js/game.js','?v=2').search,'?v=2');
  assert.equal(mrmarAssetUrl('/games/kurdistanbridge/index.html'),null);
  assert.equal(mrmarAssetUrl('/games/mrmar/../kurdistanbridge/index.html'),null);
  assert.equal(mrmarAssetUrl('/games/mrmar/%2e%2e/kurdistanbridge/index.html'),null);
});


test('Mr Mar game host strips tester login and demo script before serving HTML',()=>{
  const html='<section id="login" class="overlay"><p>Tester sign-in: a username is enough</p><p>Test coins only</p></section><script src="js/demo.js"></script><div id="demoTag">DEMO MODE</div>';
  const safe=stripMrMarDemoMarkup(html);
  assert.doesNotMatch(safe,/Tester sign-in|Test coins only|js\/demo\.js/);
  assert.match(safe,/id="login"/);
  assert.match(safe,/display:none/);
});
