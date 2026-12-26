import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const privateWorker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const ids=[
 'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
 'geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77',
 'luckywheel','mrmar','oceanhunter','roulette','teenpatti','zeustreasures'
];

test('all 17 recovered Original games are exposed only as wallet-pending catalogue cards',()=>{
 const block=privateWorker.match(/const ORIGINAL_GAME_CATALOG_PENDING=\[([\s\S]*?)\n\];/);
 assert.ok(block,'pending Original Game catalogue exists');
 for(const id of ids){
  assert.match(block[1],new RegExp("id:'"+id+"'"));
  assert.match(block[1],new RegExp("original_integration_pending:true"));
 }
 assert.equal((block[1].match(/original_integration_pending:true/g)||[]).length,17);
 assert.match(privateWorker,/\.\.\.ORIGINAL_GAME_CATALOG_PENDING\.filter\(x=>!shown\.has\(x\.id\)\)/);
 assert.doesNotMatch(block[1],/id:'greedy'/,'Monkey Greedy must not be duplicated');
});

test('wallet-pending Original games remain visible but cannot launch from cards or room deep links',()=>{
 assert.match(app,/games=games\.filter\(x=>visible\.has\(x\.id\)\|\|x\.id==='star-box'\|\|x\.original_integration_pending===true\)/);
 assert.match(app,/const usable=!bridge\|\|enabled\.has\(g\.id\)/);
 assert.match(app,/if\(game\.original_integration_pending===true\)\{notify\(/);
 assert.match(app,/Original game · Sharika Wallet integration pending/);
});
