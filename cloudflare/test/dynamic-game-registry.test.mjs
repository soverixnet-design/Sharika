import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGameAssetPath,resolvePublishedDynamicGame,appendPublishedDynamicGames}
 from '../../cloudflare/src/dynamic-game-registry.mjs';

test('dynamic asset paths are constrained to the registered game directory',()=>{
 assert.equal(normalizeGameAssetPath('/games/new-game/index.html','new-game'),'/games/new-game/index.html');
 for(const path of [
  'https://evil.example/game.html','//evil.example/game.html',
  '/games/new-game/../other/index.html','/games/new-game/%2e%2e/secret',
  '/games/other/index.html','/games/new-game/index.html?x=1',
  '/games/new-game//index.html','/games/new-game/./index.html'
 ])assert.equal(normalizeGameAssetPath(path,'new-game'),null,path);
});

test('dynamic game is returned only when integration, enabled and published gates pass',async()=>{
 let query='';
 const db={prepare(sql){query=sql;return {bind(slug){assert.equal(slug,'new-game');return this;},
  async first(){return {id:'new-game',name:'New Game',launch_path:'/games/new-game/index.html',
   multiplayer:0,wallet_mode:'sharika-coins',enabled:1,published:1};}}}};
 const game=await resolvePublishedDynamicGame(db,'new-game');
 assert.equal(game.id,'new-game');
 assert.match(query,/i\.enabled=1 AND c\.enabled=1 AND p\.published=1/);
});

test('unpublished and unsafe dynamic records are excluded',async()=>{
 const db={prepare(){return {bind(){return this;},async first(){return {
  id:'bad-game',name:'Bad',launch_path:'https://evil.example/x',multiplayer:0,
  wallet_mode:'sharika-coins',enabled:1,published:1
 };}}}};
 assert.equal(await resolvePublishedDynamicGame(db,'bad-game'),null);
 assert.equal(await resolvePublishedDynamicGame(db,'../bad'),null);
});

test('dynamic append preserves every existing game and never duplicates IDs',async()=>{
 const db={prepare(){return {async all(){return {results:[{game_slug:'existing'},{game_slug:'new-game'}]};},
  bind(){return this;},async first(){return {id:'new-game',name:'New',launch_path:'/games/new-game/index.html',
   multiplayer:0,wallet_mode:'sharika-coins',enabled:1,published:1};}}}};
 const existing=[{id:'existing',name:'Existing'}];
 const games=await appendPublishedDynamicGames(db,existing);
 assert.equal(games.length,2);
 assert.equal(games[0],existing[0]);
 assert.equal(games[1].id,'new-game');
});
