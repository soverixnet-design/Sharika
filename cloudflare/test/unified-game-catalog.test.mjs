import test from 'node:test';
import assert from 'node:assert/strict';
import {GAME_DEFINITIONS,readGameCatalog,gameAcceptsBets} from '../src/game-catalog.mjs';

test('Super Admin catalog contains all 69 unique games across all generations',()=>{
 assert.equal(GAME_DEFINITIONS.length,69);
 assert.equal(new Set(GAME_DEFINITIONS.map(game=>game.id)).size,69);
 const ids=new Set(GAME_DEFINITIONS.map(game=>game.id));
 for(const id of [
  'star-ludo-1','star-domino-3','star-jackaroo-3','star-royal-1','star-orbit-3',
  'star-football-2','star-racing-1','star-monkey-3','star-forest-2','star-box',
  'royal-slots','sovera-food','greedybaby','food-deluxe','sovera-gaddy','night-food',
  'jackpot-fruit','fruit-royale','greedy-wheel','greedy-classic','cleopatra',
  'royal-ace','food-wheel','arabnations','b45','blackbeard','crashrocket',
  'egyptianqueen','gateszagros','geyzargreedy','greedy','kawayasngar',
  'kurdishwolf','kurdistanbridge','lucky77','luckywheel','mrmar','oceanhunter',
  'roulette','teenpatti','zeustreasures'
 ])assert.ok(ids.has(id),id+' is in the unified catalog');
});

test('unimplemented multiplayer adapters cannot be enabled even if a D1 row says enabled',async()=>{
 const db={prepare:()=>({all:async()=>({results:GAME_DEFINITIONS.map(game=>({id:game.id,enabled:1}))})})};
 const catalog=await readGameCatalog(db);
 for(const id of ['arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros','geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77','luckywheel','mrmar','oceanhunter','roulette','teenpatti','zeustreasures','sovera-food','night-food','jackpot-fruit','food-wheel'])
  assert.equal(catalog.find(game=>game.id===id).enabled,false);
 assert.equal(await gameAcceptsBets(db,'kurdistanbridge'),false);
 assert.equal(await gameAcceptsBets(db,'mrmar'),false);
});

test('new recovered games remain locked when their staging catalog rows are not yet applied',async()=>{
 const db={prepare:()=>({all:async()=>({results:[]}),bind:()=>({first:async()=>null})})};
 const catalog=await readGameCatalog(db);
 for(const id of [
  'arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette',
  'teenpatti','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
  'kawayasngar','oceanhunter','zeustreasures','food-wheel'
 ])assert.equal(catalog.find(game=>game.id===id).enabled,false,id+' remains locked');
 assert.equal(await gameAcceptsBets(db,'b45'),false);
});
