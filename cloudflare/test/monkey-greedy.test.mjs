import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monkeyGreedyOutcome,monkeyGreedyPayout,monkeyGreedyClock,
  normalizeMonkeyGreedyRequestId
} from '../src/monkey-greedy.mjs';

const seed='0123456789abcdef'.repeat(4);

test('Monkey Greedy outcome is deterministic and limited to the eight original foods',async()=>{
  const allowed=['steak','drumstick','pizza','shrimp','tomato','lime','lettuce','mangosteen'];
  const first=await monkeyGreedyOutcome(seed);
  const second=await monkeyGreedyOutcome(seed);
  assert.equal(first,second);
  assert.ok(allowed.includes(first));
});

test('Monkey Greedy paytable matches the original recovered configuration',()=>{
  assert.equal(monkeyGreedyPayout('steak',1000,'steak'),50000);
  assert.equal(monkeyGreedyPayout('drumstick',1000,'drumstick'),24000);
  assert.equal(monkeyGreedyPayout('pizza',1000,'pizza'),14000);
  assert.equal(monkeyGreedyPayout('shrimp',1000,'shrimp'),10000);
  assert.equal(monkeyGreedyPayout('tomato',1000,'tomato'),9000);
  assert.equal(monkeyGreedyPayout('lime',1000,'lime'),7000);
  assert.equal(monkeyGreedyPayout('lettuce',1000,'lettuce'),5000);
  assert.equal(monkeyGreedyPayout('mangosteen',1000,'mangosteen'),3000);
  assert.equal(monkeyGreedyPayout('veg',1000,'lime'),1270);
  assert.equal(monkeyGreedyPayout('meat',1000,'shrimp'),4300);
  assert.equal(monkeyGreedyPayout('veg',1000,'steak'),0);
  assert.equal(monkeyGreedyPayout('meat',1000,'tomato'),0);
  assert.equal(monkeyGreedyPayout('unknown',1000,'unknown'),0);
});

test('Monkey Greedy server round timing matches the original 20/6/5/1.5 second cycle',()=>{
  const round=monkeyGreedyClock(10);
  assert.equal(round.starts_ms,10*32500);
  assert.equal(round.bet_closes_ms-round.starts_ms,20000);
  assert.equal(round.draw_ends_ms-round.bet_closes_ms,6000);
  assert.equal(round.result_ends_ms-round.draw_ends_ms,5000);
  assert.equal(round.ends_ms-round.result_ends_ms,1500);
});

test('legacy bridge request IDs become D1-safe and remain stable',()=>{
  assert.equal(normalizeMonkeyGreedyRequestId('rabc1234561'),'mg:rabc1234561');
  assert.equal(normalizeMonkeyGreedyRequestId('rabc123456789'),'rabc123456789');
  assert.equal(normalizeMonkeyGreedyRequestId('short'),null);
  assert.equal(normalizeMonkeyGreedyRequestId('x'.repeat(81)),null);
});
