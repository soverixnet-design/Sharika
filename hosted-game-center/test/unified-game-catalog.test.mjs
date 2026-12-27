import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GAME_DEFINITIONS} from '../../cloudflare/src/game-catalog.mjs';
import {mergeUniqueGames,withCatalogVisibility} from '../src/catalog-merge.mjs';

test('the central game registry contains all 69 distinct games across generations',()=>{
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
 ])assert.ok(ids.has(id),id+' is registered');
});

test('unpublished games remain visible as locked entries, not silently removed',()=>{
 const shown=new Set(['greedy']);
 const entries=withCatalogVisibility([
  {id:'greedy',asset:'/games/greedy/index.html'},
  {id:'arabnations',asset:'/games/arabnations/index.html'}
 ],shown);
 assert.equal(entries[0].catalog_only,undefined);
 assert.equal(entries[1].catalog_only,true);
});

test('duplicate game sources produce one card and prefer a verified adapter over a pending placeholder',()=>{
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

test('the private Game Center source exposes all 38 Star titles, 12 legacy titles and all 18 Original titles',()=>{
 const source=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
 const star=source.match(/const STAR_GAME_CATALOG=\[([\s\S]*?)\n\];/);
 assert.ok(star,'Star Game Center list exists');
 assert.equal((star[1].match(/\{id:'/g)||[]).length,38);
 assert.match(star[1],/id:'star-box'/);
 const originalReady=source.match(/const ORIGINAL_GAME_CATALOG_READY=\[([\s\S]*?)\n\];/);
 const originalPending=source.match(/const ORIGINAL_GAME_CATALOG_PENDING=\[([\s\S]*?)\n\];/);
 assert.ok(originalReady&&originalPending,'Original game lists exist');
 assert.equal((originalReady[1].match(/\{id:'/g)||[]).length,16);
 assert.equal((originalPending[1].match(/\{id:'/g)||[]).length,15);
 assert.match(source,/id:'greedy',name:'Monkey Greedy'/);
 const oldIndex=readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8');
 const legacy=oldIndex.match(/const games=Object\.freeze\(\[([\s\S]*?)\n\/\/ Star-engine games/);
 assert.ok(legacy,'historical legacy game list exists');
 assert.equal((legacy[1].match(/\{id:'/g)||[]).length,12);
 assert.match(source,/id:'food-wheel',name:'Food Wheel \(legacy\)'/);
 const extract=block=>[...block.matchAll(/\{id:'([^']+)'/g)].map(match=>match[1]);
 const ids=new Set(GAME_DEFINITIONS.map(game=>game.id));
 const allPrivateIds=new Set([
  ...extract(star[1]),...extract(legacy[1]),...extract(originalReady[1]),
  ...extract(originalPending[1]),'greedy','food-wheel'
 ]);
 assert.equal(allPrivateIds.size,69);
 assert.deepEqual([...allPrivateIds].sort(),[...ids].sort());
});
