import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MarSim} from '../src/mrmar-sim.mjs';

test('Mr Mar server simulation keeps entry fee and platform share server-owned',()=>{
  const world=new MarSim.World({cfg:{fruitTarget:0},rng:()=>0.5});
  const house=world.payEntry(100);
  assert.equal(house,10);
  assert.equal(world.house,10);
  assert.equal(world.pool,90);
  const snake=world.addSnake({uid:'uid-test',name:'Sharika Player',skin:2,lifeId:1});
  assert.equal(snake.uid,'uid-test');
  assert.equal(snake.name,'Sharika Player');
  assert.equal(snake.demo,false);
  const viewer=new MarSim.Viewer(world,snake.id);
  const snapshot=JSON.parse(viewer.snapshotJSON(world.events));
  assert.equal(snapshot.t,'s');
  assert.equal(snapshot.n,0);
  assert.ok(Array.isArray(snapshot.f)||snapshot.f===undefined);
});

test('Mr Mar cashout is emitted by the authoritative simulation timer',()=>{
  const world=new MarSim.World({cfg:{fruitTarget:0},rng:()=>0.5});
  const snake=world.addSnake({uid:'uid-cash',name:'Cash Player'});
  world.tick();
  world.startCash(snake.id);
  for(let i=0;i<61;i++)world.tick();
  const event=world.events.find(x=>x.e==='cashed'&&x.uid==='uid-cash');
  assert.ok(event);
  assert.equal(event.amount,0);
  assert.equal(world.snakes.has(snake.id),false);
});

test('Mr Mar Durable Object validates launch tickets and settles only server-calculated amounts',async()=>{
  const source=await readFile(new URL('../src/mrmar-room.mjs',import.meta.url),'utf8');
  assert.match(source,/s\.ticket_hash=\?/);
  assert.match(source,/s\.game_slug='mrmar'/);
  assert.match(source,/sharika_hosted_game_transactions/);
  assert.match(source,/event\.amount/);
  assert.match(source,/mrmar-cash-/);
  assert.match(source,/async sendTop/);
  assert.match(source,/async sendHistory/);
  assert.match(source,/public_id/);
  const router=await readFile(new URL('../src/mrmar-router.mjs',import.meta.url),'utf8');
  assert.match(router,/MRMAR_GAME_ORIGIN/);
  assert.match(router,/Upgrade/);
  assert.doesNotMatch(source,/Number\(message\.amount\)/);
  assert.doesNotMatch(source,/message\.coins/);
  const migration=await readFile(new URL('../migrations/0081_mrmar_server_settlement.sql',import.meta.url),'utf8');
  assert.match(migration,/sharika_mrmar_settlements/);
  assert.match(migration,/best_mass/);
  assert.match(migration,/by_name/);
  assert.match(source,/this\.world\.entries=totalEntries;/);
  assert.match(source,/Math\.floor\(\(totalEntries-Number\(this\.world\.entries\|\|0\)\)\/ENTRY_FEE\)/);
});

test('Mr Mar private Game Center sends the host_init event required by the recovered client',async()=>{
  const host=await readFile(new URL('../../hosted-game-center/web/app.js',import.meta.url),'utf8');
  assert.match(host,/postMessage\(\{type:'host_init',server:\{url:socket\.href,token:launch\.ticket\}\}/);
  assert.doesNotMatch(host,/postMessage\(\{type:'init',server:\{url:socket\.href,token:launch\.ticket\}\}/);
  assert.match(host,/launch\.settlement_enabled!==true/);
  const privateIndex=await readFile(new URL('../../hosted-game-center/src/private-index.mjs',import.meta.url),'utf8');
  const walletApi=await readFile(new URL('../src/private-center.mjs',import.meta.url),'utf8');
  const roomSource=await readFile(new URL('../src/mrmar-room.mjs',import.meta.url),'utf8');
  assert.match(walletApi,/HOSTED_WALLET_GAME_IDS=new Set\([\s\S]*?'mrmar'/);
  assert.match(roomSource,/const room=expectedRoom,mode=launch\.game_mode/);
  assert.doesNotMatch(roomSource,/const room='center',mode='center'/);
  assert.doesNotMatch(privateIndex,/LOCKED_GAME_IDS=new Set\(\[[\s\S]*?'mrmar'/);
});
