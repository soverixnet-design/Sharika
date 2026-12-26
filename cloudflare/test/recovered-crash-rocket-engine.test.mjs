import test from 'node:test';
import assert from 'node:assert/strict';
import {createCrashRocketRound,crashRocketMultiplier,settleCrashRocketCashout,allocateCrashRocketJackpot,crashRocketJackpotEligible,CRASH_ROCKET_RULES} from '../src/recovered-crash-rocket-engine.mjs';
const seed='abcdef0123456789'.repeat(4);

test('Crash Rocket crash point is deterministic and committed',async()=>{
 const a=await createCrashRocketRound(seed),b=await createCrashRocketRound(seed);
 assert.deepEqual(a,b);
 assert.ok(a.crash_cents>=100&&a.crash_cents<=10000);
 assert.equal(a.crash_multiplier,a.crash_cents/100);
 assert.equal(a.commit_sha256.length,64);
});

test('Crash Rocket multiplier follows recovered exponential curve',()=>{
 assert.equal(crashRocketMultiplier(0),100);
 assert.equal(crashRocketMultiplier(1000),110);
 assert.equal(crashRocketMultiplier(10000),271);
 assert.equal(crashRocketMultiplier(100000),10000);
});

test('Crash Rocket jackpot triggers only above 10.00x',()=>{
 assert.equal(crashRocketJackpotEligible(1000),false);
 assert.equal(crashRocketJackpotEligible(1001),true);
 assert.equal(crashRocketJackpotEligible(10000),true);
 assert.equal(crashRocketJackpotEligible(10001),false);
});

test('Cashout is paid only before the server crash point',()=>{
 assert.deepEqual(settleCrashRocketCashout({amount:1000,elapsedMs:1000,crashCents:200}),{ok:true,multiplier:1.1,payout:1100});
 assert.equal(settleCrashRocketCashout({amount:1000,elapsedMs:10000,crashCents:200}).error,'crashed');
 assert.throws(()=>settleCrashRocketCashout({amount:101,elapsedMs:1000,crashCents:200}),/invalid_bet/);
});

test('Jackpot share is distributed proportionally only to uncashed bets',()=>{
 const x=allocateCrashRocketJackpot([{slot:0,amount:1000,cashed:false},{slot:1,amount:3000,cashed:false},{slot:2,amount:9000,cashed:true}],10000);
 assert.equal(x.paid,1000);
 assert.equal(x.remaining,9000);
 assert.deepEqual(x.winners,[{slot:0,amount:250},{slot:1,amount:750}]);
});

test('Crash Rocket jackpot preserves original per-winner floor rounding',()=>{
 const result=allocateCrashRocketJackpot([
  {slot:0,amount:100,cashed:false},
  {slot:1,amount:100,cashed:false},
  {slot:2,amount:100,cashed:false}
 ],1001);
 assert.equal(result.paid,99);
 assert.deepEqual(result.winners.map(x=>x.amount),[33,33,33]);
 assert.equal(result.remaining,902);
});

test('Recovered timing, chip values and limits are preserved',()=>{
 assert.equal(CRASH_ROCKET_RULES.bettingMs,12000);
 assert.equal(CRASH_ROCKET_RULES.launchMs,1500);
 assert.deepEqual(CRASH_ROCKET_RULES.chips,[100,400,1000,5000,10000,50000]);
 assert.equal(CRASH_ROCKET_RULES.maxBetPerRound,100000);
});
