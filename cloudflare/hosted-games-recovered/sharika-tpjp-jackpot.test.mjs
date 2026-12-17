import test from 'node:test';
import assert from 'node:assert/strict';
import {tpjpContribution,calculateTpjpJackpot,TPJP_DEFAULT_GRADES,TPJP_DEFAULT_PCTS} from './sharika-tpjp-jackpot.mjs';

test('uses the original per-command one-percent contribution floor',()=>{
 assert.equal(tpjpContribution(10001),100);
 assert.equal(tpjpContribution(199),1);
 assert.equal(tpjpContribution(99),0);
 assert.throws(()=>tpjpContribution(0),/invalid_tpjp_stake/);
});
test('preserves the original 10, 30 and 50 percent three-of-a-kind tiers',()=>{
 assert.deepEqual(TPJP_DEFAULT_GRADES,[10001,100000,1000000]);
 assert.deepEqual(TPJP_DEFAULT_PCTS,[0.1,0.3,0.5]);
 const low=calculateTpjpJackpot({poolBefore:100000,hand:6,mainSlot:0,bets:[{authUid:'a',slot:0,amount:10001}]});
 const mid=calculateTpjpJackpot({poolBefore:100000,hand:6,mainSlot:0,bets:[{authUid:'a',slot:0,amount:100000}]});
 const high=calculateTpjpJackpot({poolBefore:100000,hand:6,mainSlot:0,bets:[{authUid:'a',slot:0,amount:400000},{authUid:'b',slot:0,amount:400000},{authUid:'c',slot:0,amount:200000}]});
 assert.equal(low.grade,10001);assert.equal(low.paid,10000);
 assert.equal(mid.grade,100000);assert.equal(mid.paid,30000);
 assert.equal(high.grade,1000000);assert.equal(high.paid,50000);
});
test('aggregates winning main-slot stakes per player and floors each proportional share',()=>{
 const x=calculateTpjpJackpot({poolBefore:1000,hand:6,mainSlot:1,bets:[
  {authUid:'a',slot:1,amount:5001},{authUid:'a',slot:1,amount:5000},
  {authUid:'b',slot:1,amount:10000},{authUid:'c',slot:2,amount:400000}
 ]});
 assert.equal(x.mainTotal,20001);
 assert.deepEqual(x.shares,[{authUid:'a',mainStake:10001,share:50},{authUid:'b',mainStake:10000,share:49}]);
 assert.equal(x.paid,99);assert.equal(x.poolAfter,901);
});
test('no three-of-a-kind or no winning main-slot stake leaves pool untouched',()=>{
 const noHand=calculateTpjpJackpot({poolBefore:12345,hand:5,mainSlot:0,bets:[{authUid:'a',slot:0,amount:100000}]});
 const noWinner=calculateTpjpJackpot({poolBefore:12345,hand:6,mainSlot:0,bets:[{authUid:'a',slot:1,amount:100000}]});
 assert.equal(noHand.event,false);assert.equal(noHand.poolAfter,12345);assert.equal(noHand.paid,0);
 assert.equal(noWinner.event,false);assert.equal(noWinner.poolAfter,12345);assert.equal(noWinner.paid,0);
});
test('uses exact integer arithmetic for large pool proportional shares',()=>{
 const x=calculateTpjpJackpot({poolBefore:9007199254740000,hand:6,mainSlot:0,bets:[
  {authUid:'a',slot:0,amount:10001},{authUid:'b',slot:0,amount:10000}
 ]});
 const distributable=Math.floor(x.poolBefore*0.1);
 assert.equal(x.distributable,distributable);
 assert.deepEqual(x.shares.map(s=>s.share),[
  Number((BigInt(distributable)*10001n)/20001n),
  Number((BigInt(distributable)*10000n)/20001n)
 ]);
 assert.equal(x.poolAfter,x.poolBefore-x.paid);
 assert.equal(x.shares.reduce((n,s)=>n+s.share,0),x.paid);
});
test('does not distribute more than pool and retains floor-rounding remainder',()=>{
 const x=calculateTpjpJackpot({poolBefore:7,hand:6,mainSlot:0,bets:[{authUid:'a',slot:0,amount:5001},{authUid:'b',slot:0,amount:5000}]});
 assert.equal(x.distributable,0);assert.equal(x.paid,0);assert.equal(x.poolAfter,7);
});
test('rejects malformed pool, card rank, bets and grade configuration',()=>{
 assert.throws(()=>calculateTpjpJackpot({poolBefore:-1,hand:6,mainSlot:0,bets:[]}),/invalid_tpjp_pool/);
 assert.throws(()=>calculateTpjpJackpot({poolBefore:1,hand:7,mainSlot:0,bets:[]}),/invalid_tpjp_hand/);
 assert.throws(()=>calculateTpjpJackpot({poolBefore:1,hand:6,mainSlot:3,bets:[]}),/invalid_tpjp_main_slot/);
 assert.throws(()=>calculateTpjpJackpot({poolBefore:1,hand:6,mainSlot:0,bets:[{authUid:'a',slot:0,amount:1.5}]}),/invalid_tpjp_bet/);
 assert.throws(()=>calculateTpjpJackpot({poolBefore:1,hand:6,mainSlot:0,bets:[],grades:[1,1,2]}),/invalid_tpjp_grade_config/);
});

test('zero pool never creates a payable jackpot share, even for a qualifying hand',()=>{
 const x=calculateTpjpJackpot({poolBefore:0,hand:6,mainSlot:0,bets:[
  {authUid:'a',slot:0,amount:10001},{authUid:'b',slot:0,amount:10000}
 ]});
 assert.equal(x.event,true);
 assert.equal(x.distributable,0);
 assert.equal(x.paid,0);
 assert.deepEqual(x.shares,[]);
 assert.equal(x.poolAfter,0);
});
test('a non-qualifying hand and an empty winning slot never create claims',()=>{
 const noHand=calculateTpjpJackpot({poolBefore:5000,hand:5,mainSlot:0,bets:[{authUid:'a',slot:0,amount:10001}]});
 const noWinner=calculateTpjpJackpot({poolBefore:5000,hand:6,mainSlot:0,bets:[{authUid:'a',slot:1,amount:10001}]});
 assert.equal(noHand.winners,0);assert.equal(noHand.shares.length,0);
 assert.equal(noWinner.winners,0);assert.equal(noWinner.shares.length,0);
});
