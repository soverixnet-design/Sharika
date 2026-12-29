import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');

test('Game Center cards are populated from the server catalog, not an Android card list',()=>{
 assert.ok(app.includes("fetch('/api/catalog'"));
 assert.ok(app.includes('games=Array.isArray(data.games)?data.games:[]'));
 assert.ok(app.includes('displayCards(games,visible)'));
});

test('new free web games use the generic launch ticket path without a per-game Android route',()=>{
 assert.ok(app.includes("game.wallet_mode==='none'"));
 assert.ok(app.includes("game.launch_mode==='web-free'"));
 assert.ok(app.includes("call('POST','/api/v1/center/game-launch-session'"));
 assert.ok(app.includes('launch.settlement_enabled!==false'));
 assert.ok(app.includes('new URL(launch.launch_path,location.origin)'));
});

test('failed launch remains visible and can be retried with a fresh launch request',()=>{
 assert.ok(app.includes('function showGameError(game,message)'));
 assert.ok(app.includes('notify(message,()=>openGame(game))'));
 assert.ok(app.includes("retry.textContent='Retry'"));
 assert.ok(html.includes('<div id="error" role="alert" hidden></div>'));
 assert.ok(css.includes('.game-retry'));
});

test('game runtime stays tenant-authenticated and does not add a wallet balance to the client',()=>{
 assert.ok(app.includes('bridge&&isPrivateCenter'));
 assert.ok(app.includes('launch.launch_allowed!==true'));
 assert.ok(app.includes('launch.settlement_enabled!==false'));
 assert.ok(!app.includes("localStorage.setItem('sharika_demo_coins"));
});

test('generic free games receive the same verified Sharika identity contract without wallet authority',()=>{
 assert.ok(app.includes('function gameProfilePayload(game,launch,gameMode)'));
 assert.ok(app.includes("schema:'sharika.game.init',schema_version:1"));
 assert.ok(app.includes('identity:{public_id:verifiedProfile.publicId,display_id:verifiedProfile.id'));
 assert.ok(app.includes('wallet:{mode:\'none\',read_only:true,settlement_enabled:false}'));
 assert.ok(app.includes("type:'SHARIKA_GAME_INIT'"));
 assert.ok(app.includes("postMessage({type:'SHARIKA_GAME_INIT',...payload},url.origin)"));
});

test('private app keeps unpublished catalog games visible but locked instead of filtering them out',()=>{
 assert.ok(app.includes('games=games.map(x=>({...x,catalog_only:x.catalog_only===true||!visible.has(x.id)}))'));
 assert.ok(app.includes('button.disabled=!usable'));
 assert.ok(app.includes('Locked · Launch integration not enabled'));
});
