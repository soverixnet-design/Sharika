import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeUniqueGames,withCatalogVisibility,LOCKED_GAME_IDS} from '../src/private-index.mjs';

const recovered38=[
 'star-ludo-1','star-ludo-2','star-ludo-3',
 'star-domino-1','star-domino-2','star-domino-3',
 'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3',
 'star-royal-1','star-royal-2','star-royal-3',
 'star-orbit-1','star-orbit-2','star-orbit-3',
 'star-football-1','star-football-2','star-football-3',
 'star-racing-1','star-racing-2','star-racing-3',
 'star-monkey-1','star-monkey-2','star-monkey-3',
 'star-forest-1','star-forest-2','star-forest-3',
 'lantern','star-food','star-fruit','star-box','star-lion',
 'star-77','star-tp','star-tpjp','star-777','star-777-pro','star-rocket'
];
const legacy13=[
 'royal-slots','sovera-food','greedybaby','food-deluxe','sovera-gaddy',
 'night-food','jackpot-fruit','fruit-royale','greedy-wheel','greedy-classic',
 'cleopatra','royal-ace','food-wheel'
];
const original18=[
 'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
 'geyzargreedy','greedy','kawayasngar','kurdishwolf','kurdistanbridge',
 'lucky77','luckywheel','mrmar','oceanhunter','roulette','teenpatti','zeustreasures'
];

test('one Game Center catalog contains all 69 distinct historical and recovered games',()=>{
 const groups=[recovered38,legacy13,original18].map((ids,index)=>
  ids.map(id=>({id,name:id,source:index})));
 const merged=mergeUniqueGames(...groups,groups[0]);
 assert.equal(recovered38.length,38);
 assert.equal(legacy13.length,13);
 assert.equal(original18.length,18);
 assert.equal(merged.length,69);
 assert.equal(new Set(merged.map(game=>game.id)).size,69);
 for(const id of [...recovered38,...legacy13,...original18])
  assert.ok(merged.some(game=>game.id===id),id+' is present');
});

test('duplicate source records keep one canonical entry and prefer a verified ready route over a pending placeholder',()=>{
 const merged=mergeUniqueGames(
  [{id:'star-ludo-1',asset:'/games/star-ludo-1/index.html'},
   {id:'arabnations',asset:'/games/original-pending/arabnations.html',original_integration_pending:true}],
  [{id:'star-ludo-1',asset:'/games/star-ludo-1/index.html?duplicate=1'},
   {id:'arabnations',asset:'/games/arabnations/index.html'}]
 );
 assert.equal(merged.length,2);
 assert.equal(merged.find(game=>game.id==='star-ludo-1').asset,'/games/star-ludo-1/index.html');
 assert.equal(merged.find(game=>game.id==='arabnations').asset,'/games/arabnations/index.html');
});

test('the unrecovered legacy Food Wheel is catalogued as locked, not assigned a fabricated playable bundle',()=>{
 const entry={id:'food-wheel',name:'Food Wheel (legacy)',original_integration_pending:true};
 const [game]=mergeUniqueGames([entry,entry]);
 assert.equal(game.id,'food-wheel');
 assert.equal(game.original_integration_pending,true);
});

test('unpublished historical games stay visible but are marked catalog-only and cannot be launched',()=>{
 const games=withCatalogVisibility([
  {id:'star-royal-1',name:'Star Royal 1'},
  {id:'star-box',name:'Star Box'}
 ],new Set(['star-royal-1']));
 assert.equal(games.length,2);
 assert.equal(games[0].catalog_only,undefined);
 assert.equal(games[1].catalog_only,true);
});

test('unreleased wallet-adapter games are excluded from the playable manifest',()=>{
 for(const id of [
  'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
  'geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77',
  'luckywheel','mrmar','oceanhunter','roulette','teenpatti','zeustreasures',
  'sovera-food','night-food','jackpot-fruit','food-wheel'
 ])assert.equal(LOCKED_GAME_IDS.has(id),true,id+' must remain locked');
 assert.equal(LOCKED_GAME_IDS.has('greedy'),false);
 assert.equal(LOCKED_GAME_IDS.has('star-royal-1'),false);
});
