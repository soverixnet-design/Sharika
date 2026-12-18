import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRocketBet,rocketMultiplier,rocketCashout,rocketAutoCashout,validateRocketRoundTotal,rocketCrashPoint} from './sharika-rocket.mjs';
const roundId='rocket-12345678';
test('Rocket bet validates round, slot, amount, phase and idempotency key',()=>{
 assert.equal(validateRocketBet({roundId,slot:1,amount:100,idempotencyKey:'bet-key-123',phase:'bet'}).amount,100);
 assert.throws(()=>validateRocketBet({roundId,slot:2,amount:100,idempotencyKey:'bet-key-123',phase:'bet'}),/invalid_rocket_slot/);
 assert.throws(()=>validateRocketBet({roundId,slot:0,amount:100001,idempotencyKey:'bet-key-123',phase:'bet'}),/rocket_stake_limit/);
 assert.throws(()=>validateRocketBet({roundId,slot:0,amount:100,idempotencyKey:'bad key',phase:'bet'}),/invalid_rocket_idempotency_key/);
 assert.throws(()=>validateRocketBet({roundId,slot:0,amount:100,idempotencyKey:'bet-key-123',phase:'run'}),/rocket_round_locked/);
});
test('multiplier uses recovered exponential growth and floors to cents',()=>{
 assert.equal(rocketMultiplier(0.06,0),1);
 assert.equal(rocketMultiplier(0.06,1000),1.06);
 assert.equal(rocketMultiplier(0.06,2000),1.12);
});
test('manual cashout pays the exact recovered floor(amount * multiplier)',()=>{
 assert.deepEqual(rocketCashout({amount:100,rate:0.06,elapsedMs:1000,crashPoint:2,phase:'run'}),{point:1.06,reward:106});
 assert.throws(()=>rocketCashout({amount:100,rate:0.06,elapsedMs:1000,crashPoint:1.05,phase:'run'}),/rocket_already_crashed/);
 assert.throws(()=>rocketCashout({amount:100,rate:0.06,elapsedMs:1000,crashPoint:2,phase:'bet'}),/rocket_round_locked/);
});
test('auto cashout triggers only when target reached before crash',()=>{
 assert.deepEqual(rocketAutoCashout({amount:100,target:1.1,rate:0.06,elapsedMs:1000,crashPoint:2,phase:'run'}),{triggered:false,reason:'target_not_reached'});
 assert.deepEqual(rocketAutoCashout({amount:100,target:1.06,rate:0.06,elapsedMs:1000,crashPoint:2,phase:'run'}),{triggered:true,point:1.06,reward:106});
 assert.deepEqual(rocketAutoCashout({amount:100,target:1.01,rate:0.06,elapsedMs:1000,crashPoint:1.01,phase:'crashed'}),{triggered:false,reason:'target_at_or_above_crash'});
 assert.deepEqual(rocketAutoCashout({amount:100,target:1.5,rate:0.06,elapsedMs:7000,crashPoint:2,phase:'crashed'}),{triggered:true,point:1.5,reward:150});
});
test('per-round total limit rejects aggregate stake overflow',()=>{
 assert.equal(validateRocketRoundTotal(100000,100000),200000);
 assert.throws(()=>validateRocketRoundTotal(150000,100000),/rocket_round_stake_limit/);
});

test('recovered crash-point generator preserves bounded distribution endpoints',()=>{
 assert.equal(rocketCrashPoint(0),1.01);
 assert.equal(rocketCrashPoint(0xffffffff),1000);
 assert.throws(()=>rocketCrashPoint(-1),/invalid_rocket_random_word/);
 assert.throws(()=>rocketCrashPoint(0x100000000),/invalid_rocket_random_word/);
});
