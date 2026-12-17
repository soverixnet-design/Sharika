import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSlotSpin,evaluateSlotSpin} from './sharika-slot.mjs';
test('slot games accept only bounded bets and safe idempotency keys',()=>{
 assert.equal(validateSlotSpin('star-777',100,'command-123').amount,100);
 assert.throws(()=>validateSlotSpin('star-777',100001,'command-123'),/slot_stake_limit/);
 assert.throws(()=>validateSlotSpin('star-tpjp',100,'command-123'),/unsupported_slot_game/);
 assert.throws(()=>validateSlotSpin('star-777',100,'bad key'),/invalid_slot_idempotency_key/);
});
test('Star 777 preserves original row and bonus reel payout rules',()=>{
 const r=evaluateSlotSpin('star-777',100,[0,0,0,1,1,1,2,2,2,20,20,20]);
 assert.deepEqual(r.detail.grid,[0,0,0,1,1,1,2,2,2]);
 assert.equal(r.odds,4);
 assert.equal(r.win,400);
 assert.deepEqual(r.detail.lit,[3,4,5]);
});
test('Star 777 Pro evaluates all five original paylines and rounds payout',()=>{
 const r=evaluateSlotSpin('star-777-pro',100,[1,1,1,2,3,4,5,6,2]);
 assert.equal(r.odds,3);
 assert.equal(r.win,300);
 assert.deepEqual(r.detail.lineDetails.map(x=>x.lineIndex),[0]);
});
test('zero-win spins retain their original result and do not invent a payout',()=>{
 const r=evaluateSlotSpin('star-777-pro',100,[0,1,2,3,4,5,6,0,1]);
 assert.equal(r.win,0);
 assert.equal(r.odds,0);
});
test('result evaluator rejects insufficient or unsafe random input',()=>{
 assert.throws(()=>evaluateSlotSpin('star-777',100,[1,2,3]),/invalid_slot_random_source/);
 assert.throws(()=>evaluateSlotSpin('star-777-pro',100,Array(9).fill(-1)),/invalid_slot_random_source/);
});
