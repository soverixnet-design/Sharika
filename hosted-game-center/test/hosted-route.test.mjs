import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
  assert.match(app,/games=games\.filter\(x=>visible\.has\(x\.id\)\|\|x\.id==='star-box'\)/);
  assert.doesNotMatch(app,/Coming soon · Game adapter not ready/);
  assert.doesNotMatch(app,/\/cards\/food-wheel\.png/);
  assert.match(app,/art-placeholder/);
  assert.match(app,/subtitle\.textContent=bridge/);
  assert.match(app,/const STAR_WALLET_GAME_IDS=new Set\(\[/);
  assert.match(app,/const STAR_FREE_GAME_IDS=new Set\(\[/);
  assert.match(app,/function gameArtworkFor\(id\)/);
  assert.ok(app.includes("'https://games.sharika.app/games/'+id+'/icon-128.webp'"));
  const nativeGameCenter=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java');
  assert.match(nativeGameCenter,/STAR_GAME_ASSET_ORIGIN/);
  assert.match(nativeGameCenter,/STAR_GAME_ASSET_ORIGIN\.equals\(origin\)/);
  const privateIndex=read('hosted-game-center/src/private-index.mjs');
  assert.match(privateIndex,/https:\/\/games\.sharika\.app/);
  assert.match(privateIndex,/img-src 'self' data: https:\/\/games\.sharika\.app/);
  assert.match(app,/STAR_GAME_ASSET_ORIGIN\+'\/games\/star-box\/assets\/art\/chest-1\.webp'/);
  assert.match(app,/const gameArtwork=gameArtworkFor\(g\.id\)/);
  assert.ok(app.includes("closeGame();"));
  assert.ok(app.includes("status.textContent='Game unavailable: '+reason"));
  assert.ok(app.includes("status.hidden=false"));
  assert.doesNotMatch(app,/notify\('Connecting to '\+game\.name\+['"]…['"]\)\s*;/,
    'opening a game must not show a Connecting notice');
  const launchStart=app.indexOf("const launch=await call('POST','/api/v1/center/game-launch-session'");
  const redeemStart=app.indexOf("const redeemed=await call('POST','/native/redeem-hosted-game'");
  const frameStart=app.indexOf("frame.src=url.href",launchStart);
  assert.ok(launchStart>0&&redeemStart>launchStart&&frameStart>redeemStart,
    'direct game entry must retain secure ticket validation and redeem before loading the game');

  assert.ok(app.includes("if(m.type==='sharika:hosted-game-loaded'){notify('');return;}"));
  assert.ok(app.includes("frame.onload=()=>{"));
  assert.ok(app.includes("if(active===game&&gameVersion===launchVersion)notify('')"));
  assert.ok(app.includes("frame.onerror=()=>{"));
  assert.ok(app.includes("status.setAttribute('role','status')"));
  assert.ok(app.includes("status.setAttribute('aria-live','polite')"));
  assert.ok(app.includes("status.removeAttribute('aria-atomic')"));
  assert.ok(app.includes("Game page failed to load."));
  assert.ok(app.includes("status.setAttribute('role','alert')"));
  assert.ok(app.includes("status.setAttribute('aria-live','assertive')"));
  assert.ok(app.includes("status.setAttribute('aria-atomic','true')"));
});



test('private Star games use the dedicated authenticated staging host, not the public demo host',()=>{
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const privateIndex=read('hosted-game-center/src/private-index.mjs');
  const activity=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaGameCenterActivity.java');
  const bridge=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java');
  const origin='https://games-private-staging.sharika.app';
  assert.ok(app.includes("STAR_GAME_ASSET_ORIGIN=IS_PROD_HOST?GAME_ASSET_ORIGIN:'"+origin+"'"));
  assert.ok(privateIndex.includes(origin),'Private Center CSP must permit the authenticated game origin');
  assert.ok(activity.includes(origin),'Android WebView must allow the authenticated game origin');
  assert.ok(bridge.includes('static final String ORIGIN = "'+origin+'";'),'Native ticket redemption and cookie scope must use the same origin');
  assert.ok(!app.includes("const STAR_GAME_ASSET_ORIGIN=IS_PROD_HOST?GAME_ASSET_ORIGIN:'https://star-games-wallet-staging.soverixnet.workers.dev'"),'Private Center must not use the public demo hostname');
});

test('Star game launch passes the numeric mode required by the shared LumenBridge config',()=>{
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const bridge=read('android-staging/app/src/main/java/com/soverixnet/sharika/SharikaHostedGameBridge.java');
  assert.match(app,/url\.searchParams\.set\('gameMode',gameMode==='room'\?'2':'3'\)/);
  assert.match(bridge,/var requestedMode=q\.get\('gameMode'\);var mode=\(requestedMode==='room'\|\|requestedMode==='2'\)\?'2':'3';/);
  assert.doesNotMatch(app,/url\.searchParams\.set\('gameMode',gameMode\)/);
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
test('game cards render once: featured duplicates are disabled and catalog IDs are deduplicated',()=>{
  const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  assert.match(app,/function renderFeatured\(\)[\s\S]*?hot\.hidden=true;/);
  assert.match(app,/const catalogIds=new Set\(\);[\s\S]*?catalogIds\.has\(game\.id\)/);
  assert.match(app,/games=\(Array\.isArray\(data\.games\)\?data\.games:\[\]\)\.filter\(game=>/);
  assert.match(app,/renderFeatured\(\);/);
});
