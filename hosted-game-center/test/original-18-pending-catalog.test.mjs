import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const apiWorker=readFileSync(new URL('../../cloudflare/src/index.mjs',import.meta.url),'utf8');
const privateCenter=readFileSync(new URL('../../cloudflare/src/private-center.mjs',import.meta.url),'utf8');
const privateWorker=readFileSync(new URL('../src/private-index.mjs',import.meta.url),'utf8');
const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const config=readFileSync(new URL('../wrangler.private.jsonc',import.meta.url),'utf8');
const ids=[
 'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
 'geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77',
 'luckywheel','mrmar','oceanhunter','roulette','teenpatti','zeustreasures'
];

test('all 17 recovered Original games remain represented; B45 is adapter-ready but still D1-gated',()=>{
 const block=privateWorker.match(/const ORIGINAL_GAME_CATALOG_PENDING=\[([\s\S]*?)\n\];/);
 assert.ok(block,'pending Original Game catalogue exists');
 for(const id of ids.filter(id=>id!=='b45'&&id!=='mrmar')){
  assert.match(block[1],new RegExp("id:'"+id+"'"));
  assert.match(block[1],new RegExp("original_integration_pending:true"));
 }
 assert.doesNotMatch(block[1],/id:'b45'/,'B45 is in the adapter-ready catalogue');
 assert.equal((block[1].match(/original_integration_pending:true/g)||[]).length,15);
 assert.match(privateWorker,/\.\.\.ORIGINAL_GAME_CATALOG_PENDING/);
 const ready=privateWorker.match(/const ORIGINAL_GAME_CATALOG_READY=\[([\s\S]*?)\n\];/);
 assert.ok(ready,'adapter-ready catalogue exists');
 for(const id of ['arabnations','b45','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti','mrmar'])
  assert.match(ready[1],new RegExp("id:'"+id+"'"));
 assert.ok(ready[1].includes("id:'mrmar',name:'Mr Mar',category:'Original Games',asset:'/games/mrmar/index.html'"),'Mr Mar has the isolated game-host asset path');
 assert.doesNotMatch(ready[1],/id:'mrmar'[^}]*original_integration_pending:true/,'Mr Mar is ready for staging QA');
 assert.equal((ready[1].match(/id:'/g)||[]).length,16);
 assert.match(privateWorker,/\.filter\(game=>shown\.has\(game\.id\)\|\|game\.original_integration_pending===true\)/,'published games and explicitly pending catalog entries remain visible');
 assert.doesNotMatch(block[1],/id:'greedy'/,'Monkey Greedy must not be duplicated');
});

test('authenticated manifest whitelists every recovered Original game with a completed wallet adapter',()=>{
 const block=privateCenter.match(/const HOSTED_GAME_IDS=new Set\(\[([\s\S]*?)\]\);/);
 assert.ok(block,'authenticated manifest game allowlist exists');
 for(const id of ['arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
  'geyzargreedy','kawayasngar','kurdishwolf','lucky77','luckywheel','oceanhunter',
  'roulette','teenpatti','zeustreasures','mrmar','greedy'])
  assert.match(block[1],new RegExp("'"+id+"'"));
 assert.doesNotMatch(block[1],/'kurdistanbridge'/,'Kurdistan Bridge stays out of the launch manifest until replay rewards are complete');
});

test('the app renders only games authorized by the authenticated Sharika manifest',()=>{
 assert.match(app,/games=games\.filter\(x=>visible\.has\(x\.id\)\|\|x\.id==='star-box'\|\|x\.original_integration_pending===true\)/);
 assert.match(app,/const usable=g\.catalog_only!==true&&g\.original_integration_pending!==true&&\(isPrivateCenter&&!bridge\?false:\(!bridge\|\|enabled\.has\(g\.id\)\)\)/);
 assert.match(app,/if\(game\.catalog_only===true\)\{notify\(/);
 assert.match(app,/if\(game\.original_integration_pending===true\)\{notify\(/);
 assert.match(app,/Original game · Sharika Wallet integration pending/);
});

test('all unpublished legacy and recovered titles are hidden and direct launches remain blocked',()=>{
 assert.match(privateWorker,/export const LOCKED_GAME_IDS=new Set\(\[/);
 for(const id of [
  'arabnations','b45','blackbeard','crashrocket','egyptianqueen','gateszagros',
  'geyzargreedy','kawayasngar','kurdishwolf','kurdistanbridge','lucky77',
  'luckywheel','oceanhunter','roulette','teenpatti','zeustreasures',
  'sovera-food','night-food','jackpot-fruit','food-wheel'
 ])assert.ok(privateWorker.includes("'"+id+"'"),id+' must have a private launch gate');
 assert.match(privateWorker,/\.filter\(game=>shown\.has\(game\.id\)\|\|game\.original_integration_pending===true\)/,'only published games or explicitly pending entries are returned');
 assert.match(privateWorker,/if\(LOCKED_GAME_IDS\.has\(entry\)\)return json\(\{error:'game_adapter_pending'\},423\)/);
});

test('recovered Original game artwork is served from the private authenticated origin',()=>{
 assert.match(privateWorker,/const originalArtParts=path\.split\('\/'\)/);
 assert.match(privateWorker,/ORIGINAL_GAME_ASSETS\.fetch/);
 assert.match(privateWorker,/original_art_storage_unavailable/);
 assert.match(config,/"binding": "ORIGINAL_GAME_ASSETS", "service": "sharika-games-demo-18"/);
 for(const id of ids){
  assert.match(privateWorker,new RegExp("image:'/original-game-art/"+id+"/icon\\.webp'"));
 }
 assert.match(app,/g\.image\.startsWith\('\/original-game-art\/'\)/);
 assert.match(app,/ORIGINAL GAME · LOCKED/);
 assert.match(privateWorker,/slug!=='greedy'&&!\[\.\.\.ORIGINAL_GAME_CATALOG_PENDING/);
 assert.match(privateWorker,/id:'greedy',name:'Monkey Greedy',[^}]*image:'\/original-game-art\/greedy\/icon\.webp'/);
 assert.match(app,/'greedy':'\/original-game-art\/greedy\/icon\.webp'/);
});
test('private catalogue remains visible without native bridge but all cards stay locked',()=>{
 assert.match(app,/if\(isPrivateCenter\)\{[\s\S]*?displayCards\(games,new Set\(\)\)/);
 assert.match(app,/status\.textContent='Games are visible\. Open inside the signed-in Sharika Android app to play\.'/);
 assert.match(app,/if\(isPrivateCenter&&!bridge\)\{notify\('Open this game inside the signed-in Sharika Android app\.'/);
 assert.match(app,/const usable=.*isPrivateCenter&&!bridge\?false:/);
});


test('private center frontend code and original artwork bypass stale WebView caches',()=>{
 assert.match(privateWorker,/headers\.set\('cache-control','private, no-store'\)/,'Original artwork must not reuse stale cached covers');
 assert.match(privateWorker,/const frontendDocumentOrCode=path==='\/'\|\|path==='\/index\.html'\|\|\/\\\.\(\?:js\|css\|html\)\$\//,'Shell, JS and CSS must be identified as freshness-critical');
 assert.match(privateWorker,/frontendDocumentOrCode\?'private,no-store'/,'Frontend shell and code must be served without stale caching');
});

test('Kurdistan Bridge remains pending while Mr. Mar has an isolated staging QA asset route',()=>{
 const block=apiWorker.match(/const candidates=\[([^\]]+)\]/);
 assert.ok(block,'authenticated original-games API catalog exists');
 for(const id of ['kurdistanbridge','mrmar'])assert.match(block[1],new RegExp("'"+id+"'"));
 const migration=readFileSync(new URL('../../cloudflare/migrations/0145_recovered_original_catalog.sql',import.meta.url),'utf8');
 for(const id of ['kurdistanbridge','mrmar']){
  assert.match(migration,new RegExp("\\('"+id+"',0\\)"));
  assert.match(migration,new RegExp("\\('"+id+"','game'.*?,0,"));
 }
 assert.doesNotMatch(privateWorker,/LOCKED_GAME_IDS=new Set\(\[[^\]]*'mrmar'/);
 assert.match(privateWorker,/mrmar_asset_origin_required/);
});


test('verified ready Original entries cannot be overwritten by pending placeholders',async()=>{
 const {mergeUniqueGames}=await import('../src/catalog-merge.mjs');
 const ready={id:'arabnations',name:'Arab Nations',asset:'/games/arabnations/index.html'};
 const pending={id:'arabnations',name:'Arab Nations',asset:'/games/original-pending/arabnations.html',original_integration_pending:true};
 const merged=mergeUniqueGames([ready],[pending]);
 assert.equal(merged.length,1);
 assert.equal(merged[0].asset,'/games/arabnations/index.html');
 assert.equal(merged[0].original_integration_pending,undefined);
});

test('all 18 recovered titles are returned to the app; 17 adapter-ready titles are launchable',()=>{
 const ready=privateWorker.match(/const ORIGINAL_GAME_CATALOG_READY=\[([\s\S]*?)\n\];/);
 const pending=privateWorker.match(/const ORIGINAL_GAME_CATALOG_PENDING=\[([\s\S]*?)\n\];/);
 assert.ok(ready&&pending);
 const ids=new Set([
  ...[...ready[1].matchAll(/\{id:'([^']+)'/g)].map(x=>x[1]),
  ...[...pending[1].matchAll(/\{id:'([^']+)'/g)].map(x=>x[1]),
  'greedy'
 ]);
 assert.equal(ids.size,18);
 assert.match(privateWorker,/original_integration_pending:true/);
 assert.match(privateWorker,/LOCKED_GAME_IDS=new Set\(\[\s*'kurdistanbridge'/);
 assert.doesNotMatch(privateWorker,/id:'greedy'[^}]*original_integration_pending:true/);
 assert.match(privateWorker,/greedy_asset_origin_required/);
 assert.match(privateWorker,/\.filter\(game=>shown\.has\(game\.id\)\|\|game\.original_integration_pending===true\)/);
});
