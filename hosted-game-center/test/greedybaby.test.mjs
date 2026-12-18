import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import site,{greedyBabyState} from '../src/index.mjs';

test('players share a timer and see the same result only after reveal',async()=>{
 const start=1000*36000;
 const before=await greedyBabyState(start+32999);
 assert.equal(before.betClosesAt,start+30000);
 assert.equal(before.endsAt,start+36000);
 assert.equal(before.results[0].round,999);
 const [first,second]=await Promise.all([
  greedyBabyState(start+33000),greedyBabyState(start+33400)
 ]);
 assert.equal(first.results[0].round,1000);
 assert.deepEqual(first.results,second.results);
 assert.deepEqual((await greedyBabyState(start+36000)).results,first.results);
});

test('catalog exposes the exact name and the game uses the shared round endpoint',async()=>{
 const url='https://example.test';
 const catalog=await site.fetch(new Request(url+'/api/catalog'),{});
 const game=(await catalog.json()).games.find(item=>item.id==='greedybaby');
 assert.equal(game.name,'GreedyBaby');
 const route=await site.fetch(new Request(url+'/api/greedybaby/round'),{});
 assert.equal(route.headers.get('cache-control'),'no-store');
 assert.equal((await route.json()).results.length,8);
 const page=readFileSync(new URL('../web/greedybaby.html',import.meta.url),'utf8');
 new vm.Script(page.match(/<script>([\s\S]*?)<\/script>/)[1]);
 assert.match(page,/fetch\('\/api\/greedybaby\/round'/);
 assert.doesNotMatch(page,/WIN_RATE|function pick\(|TOP3/);
});

test('private Sharika build selects the real wallet while the public page stays practice-only',()=>{
 const practice=readFileSync(new URL('../web/greedybaby.html',import.meta.url),'utf8');
 const privateGame=readFileSync(new URL('../dist/games/original-games/greedybaby.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
 assert.match(practice,/const WALLET_MODE=false;/);
 assert.match(privateGame,/const WALLET_MODE=true;/);
 assert.match(privateGame,/type:'sharika:original-request'/);
 assert.match(privateGame,/if\(WALLET_MODE\)return placeWalletBet/);
 assert.match(app,/gameAsset=game\.id==='greedybaby'\?'\/games\/original-games\/greedybaby\.html'/);
});
