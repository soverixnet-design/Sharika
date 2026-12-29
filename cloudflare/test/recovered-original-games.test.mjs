import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recoveredOriginalOutcome,
  recoveredOriginalPayout,
  normalizeRecoveredOriginalRequestId
} from '../src/recovered-original-games.mjs';
import {GAME_DEFINITIONS,gameAcceptsBets} from '../src/game-catalog.mjs';

const seed='0123456789abcdef'.repeat(4);
const commit='fedcba9876543210'.repeat(4);

test('all five recovered games produce deterministic server outcomes',async()=>{
  const cases=[
    ['arabnations',['ma','qa','iq','sa','sy','om','ps','bh','ae','jo']],
    ['luckywheel',['tiger','fox','elephant','rabbit','hippo','frog']],
    ['lucky77',['melon','plum','77']],
    ['roulette',Array.from({length:37},(_,i)=>String(i))],
    ['teenpatti',['house','money','marriage']],
    ['geyzargreedy',['hotdog','kebab','ham','steak','tomato','corn','bokchoy','carrot']],
    ['kurdishwolf',['wolf','horse','eagle','lion','ibex','hawk','leopard','bear']]
  ];
  for(const [game,allowed] of cases){
    const row={game_slug:game,seed_hex:seed,commit_sha256:commit};
    const first=await recoveredOriginalOutcome(row);
    const second=await recoveredOriginalOutcome(row);
    assert.equal(first.result,second.result,game+' must be deterministic');
    assert.ok(allowed.includes(first.result),game+' must return a valid result');
    assert.equal(first.seed_hex,seed);
    assert.equal(first.commit_sha256,commit);
  }
});

test('Arab Nations and Lucky Wheel pay only the server-selected target',()=>{
  assert.equal(recoveredOriginalPayout('arabnations','ps',1000,'ps'),100000);
  assert.equal(recoveredOriginalPayout('arabnations','ma',1000,'ps'),0);
  assert.equal(recoveredOriginalPayout('luckywheel','frog',500,'frog'),1490);
  assert.equal(recoveredOriginalPayout('luckywheel','hippo',500,'frog'),0);
});

test('Lucky 77 uses its configured 2x and 8x multipliers',()=>{
  assert.equal(recoveredOriginalPayout('lucky77','77',1000,'77'),8000);
  assert.equal(recoveredOriginalPayout('lucky77','melon',1000,'77'),0);
});

test('roulette settles number and derived outside bets correctly',()=>{
  assert.equal(recoveredOriginalPayout('roulette','zero',50,'0'),1800);
  assert.equal(recoveredOriginalPayout('roulette','d1',50,'12'),150);
  assert.equal(recoveredOriginalPayout('roulette','d2',50,'13'),150);
  assert.equal(recoveredOriginalPayout('roulette','d3',50,'25'),150);
  assert.equal(recoveredOriginalPayout('roulette','red',50,'3'),100);
  assert.equal(recoveredOriginalPayout('roulette','black',50,'2'),100);
  assert.equal(recoveredOriginalPayout('roulette','even',50,'2'),100);
  assert.equal(recoveredOriginalPayout('roulette','odd',50,'3'),100);
  assert.equal(recoveredOriginalPayout('roulette','red',50,'0'),0);
});

test('Teen Patti pays 2.9x and unknown targets never pay',()=>{
  assert.equal(recoveredOriginalPayout('teenpatti','house',100,'house'),290);
  assert.equal(recoveredOriginalPayout('teenpatti','house',100,'money'),0);
  assert.equal(recoveredOriginalPayout('teenpatti','not-a-target',100,'not-a-target'),0);
});

test('Geyzar Greedy and Kurdish Wolf linked baskets pay only on their linked result',()=>{
  assert.equal(recoveredOriginalPayout('geyzargreedy','hotdog',1000,'hotdog'),45000);
  assert.equal(recoveredOriginalPayout('geyzargreedy','salad',1000,'corn'),1270);
  assert.equal(recoveredOriginalPayout('geyzargreedy','pizza',1000,'steak'),4300);
  assert.equal(recoveredOriginalPayout('geyzargreedy','salad',1000,'carrot'),0);
  assert.equal(recoveredOriginalPayout('kurdishwolf','boar',1000,'hawk'),1270);
  assert.equal(recoveredOriginalPayout('kurdishwolf','deer',1000,'lion'),4300);
  assert.equal(recoveredOriginalPayout('kurdishwolf','deer',1000,'wolf'),0);
});


test('legacy 10-character browser request IDs are normalized to D1-safe idempotency keys',()=>{
  assert.equal(normalizeRecoveredOriginalRequestId('a1b2c3d4e5'),'rg:a1b2c3d4e5');
  assert.equal(normalizeRecoveredOriginalRequestId('a1b2c3d4e5f6'),'a1b2c3d4e5f6');
  assert.equal(normalizeRecoveredOriginalRequestId('short'),null);
  assert.equal(normalizeRecoveredOriginalRequestId('x'.repeat(81)),null);
});


test('seven recovered wheel games are admin-managed and fail closed until enabled',async()=>{
  const ids=['arabnations','geyzargreedy','kurdishwolf','lucky77','luckywheel','roulette','teenpatti'];
  for(const id of ids){
    assert.ok(GAME_DEFINITIONS.some(game=>game.id===id),id+' must be visible to Games Admin');
    let enabled=0,found=true;
    const db={prepare:()=>({bind:()=>({first:async()=>found?{enabled}:null})})};
    assert.equal(await gameAcceptsBets(db,id),false,id+' must reject bets while disabled');
    enabled=1;
    assert.equal(await gameAcceptsBets(db,id),true,id+' must accept bets after explicit admin enable');
    found=false;
    assert.equal(await gameAcceptsBets(db,id),false,id+' must fail closed when catalog row is missing');
  }
});
