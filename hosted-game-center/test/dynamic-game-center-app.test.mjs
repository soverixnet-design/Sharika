import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');

test('Game Center cards are populated from the server catalog, not an Android card list',()=>{
 assert.match(app,/fetch\\('\/api\/catalog'/);
 assert.match(app,/games=Array\\.isArray\\(data\\.games\\)\\?data\\.games:\\[\\]/);
 assert.match(app,/displayCards\\(games,visible\\)/);
});

test('new free web games use the generic launch ticket path without a per-game Android route',()=>{
 assert.match(app,/game\\.wallet_mode==='none'/);
 assert.match(app,/game\\.launch_mode==='web-free'/);
 assert.match(app,/call\\('POST','\\/api\\/v1\\/center\\/game-launch-session'/);
 assert.match(app,/launch\\.settlement_enabled!==false/);
 assert.match(app,/new URL\\(launch\\.launch_path,location\\.origin\\)/);
});

test('failed launch remains visible and can be retried with a fresh launch request',()=>{
 assert.match(app,/function showGameError\\(game,message\\)/);
 assert.match(app,/notify\\(message,\\(\\)=>openGame\\(game\\)\\)/);
 assert.match(app,/retry\\.textContent='Retry'/);
 assert.match(html,/<div id="error" role="alert" hidden><\\/div>/);
 assert.match(css,/\\.game-retry/);
});

test('game runtime stays tenant-authenticated and does not add a wallet balance to the client',()=>{
 assert.match(app,/bridge&&isPrivateCenter/);
 assert.match(app,/launch\\.launch_allowed!==true/);
 assert.match(app,/launch\\.settlement_enabled!==false/);
 assert.doesNotMatch(app,/localStorage\\.setItem\\(['"]sharika_demo_coins/);
});

test('generic free games receive the same verified Sharika identity contract without wallet authority',()=>{
 assert.match(app,/function gameProfilePayload\\(game,launch,gameMode\\)/);
 assert.match(app,/schema:'sharika\\.game\\.init',schema_version:1/);
 assert.match(app,/identity:\\{public_id:verifiedProfile\\.publicId,display_id:verifiedProfile\\.id/);
 assert.match(app,/wallet:\\{mode:'none',read_only:true,settlement_enabled:false\\}/);
 assert.match(app,/type:'SHARIKA_GAME_INIT'/);
 assert.match(app,/postMessage\\(\\{type:'SHARIKA_GAME_INIT',\\.\\.\\.payload\\},url\\.origin\\)/);
});


test('private app keeps unpublished catalog games visible but locked instead of filtering them out',()=>{
 assert.match(app,/games=games\\.map\\(x=>\\(\\{\\.\\.\\.x,catalog_only:x\\.catalog_only===true\\|\\|!visible\\.has\\(x\\.id\\)\\}\\)\\)/);
 assert.match(app,/button\\.disabled=!usable/);
 assert.match(app,/Locked · Launch integration not enabled/);
});
