import test from 'node:test';
import assert from 'node:assert/strict';
import {ROOM_ROUND_GAME_SLUGS,roomRoundConfig,roomRoundPhase,createRoomRoundResult,roomRoundWinningSlots,validateRoomRoundBets,calculateRoomRoundPayout,evaluateTeenPattiHand} from './sharika-room-round.mjs';

test('registers all 25 room-round games, including the TPJP jackpot game',()=>{
 assert.equal(ROOM_ROUND_GAME_SLUGS.length,25);
 assert.ok(ROOM_ROUND_GAME_SLUGS.includes('star-77'));
 assert.ok(ROOM_ROUND_GAME_SLUGS.includes('star-tp'));
 assert.ok(ROOM_ROUND_GAME_SLUGS.includes('star-tpjp'));
 assert.equal(roomRoundConfig('star-tpjp').kind,'teenpatti');
 for(const slug of ROOM_ROUND_GAME_SLUGS)assert.ok(roomRoundConfig(slug).slots>0);
});
test('rejects unknown game families outside the room-round adapter',()=>{
 assert.throws(()=>roomRoundConfig('star-777'),/unsupported/);
});
test('Star TPJP preserves Teen Patti deal, winning slots and wager payout rules',()=>{
 const result=createRoomRoundResult('star-tpjp',123456,789);
 assert.equal(result.extra.pokers.length,3);
 assert.ok(result.lit.length>=1);
 assert.equal(result.extra.hand>=0,true);
 const bets=[{slot:result.main,amount:100},{slot:(result.main+1)%3,amount:50}];
 assert.deepEqual(validateRoomRoundBets('star-tpjp',bets),{bets,total:150});
 const payout=calculateRoomRoundPayout('star-tpjp',bets,result);
 const expected=bets.reduce((sum,bet)=>sum+(result.lit.includes(bet.slot)?bet.amount*3:0),0);
 assert.equal(payout.stake,150);
 assert.equal(payout.payout,expected);
});
test('uses the original round durations and phase boundaries',()=>{
 assert.deepEqual(roomRoundPhase('star-77',0),{roundNo:0,roundId:'0',phase:'bet',msLeft:16000,endsAt:16000,revealAt:16000,settleAt:26000});
 assert.equal(roomRoundPhase('star-food',21000).phase,'reveal');
 assert.equal(roomRoundPhase('star-fruit',39000).phase,'settle');
});
test('preserves separate wager rows on duplicate slots for original per-row payout rounding',()=>{
 const b=validateRoomRoundBets('star-monkey-1',[{slot:9,amount:2},{slot:9,amount:2}]);
 assert.deepEqual(b,{bets:[{slot:9,amount:2},{slot:9,amount:2}],total:4});
 const split=calculateRoomRoundPayout('star-monkey-1',b.bets,{main:4,extra:null});
 const merged=calculateRoomRoundPayout('star-monkey-1',[{slot:9,amount:4}],{main:4,extra:null});
 assert.equal(split.payout,4);assert.equal(merged.payout,5);
});
test('rejects invalid slots, fractional amounts and round ceiling overflow',()=>{
 assert.throws(()=>validateRoomRoundBets('star-77',[{slot:3,amount:10}]),/invalid_bet/);
 assert.throws(()=>validateRoomRoundBets('star-77',[{slot:1,amount:1.5}]),/invalid_bet/);
 assert.throws(()=>validateRoomRoundBets('star-77',[{slot:0,amount:150000},{slot:1,amount:150000},{slot:2,amount:150001}]),/round_bet_limit/);
});
test('preserves Monkey game combo winning slots and payout multipliers',()=>{
 const result={main:2,extra:null};
 const payout=calculateRoomRoundPayout('star-monkey-1',[{slot:2,amount:100},{slot:8,amount:100},{slot:9,amount:100}],result);
 assert.deepEqual(payout,{stake:300,payout:1830,net:1530,winningSlots:[2,8]});
});
test('preserves roulette red/black/dozen/even-odd winning slots',()=>{
 assert.deepEqual(roomRoundWinningSlots('star-royal-1',1),[1,4,7]);
 assert.deepEqual(roomRoundWinningSlots('star-orbit-2',2),[1,5,6]);
 assert.deepEqual(roomRoundWinningSlots('star-royal-3',0),[0]);
});
test('Teen Patti ranks A-2-3 above K-Q-A and compares straight flushes correctly',()=>{
 const a23=evaluateTeenPattiHand([{rank:12,suit:0},{rank:0,suit:1},{rank:1,suit:2}]);
 const kqa=evaluateTeenPattiHand([{rank:10,suit:0},{rank:11,suit:1},{rank:12,suit:2}]);
 assert.equal(a23.category,3);assert.deepEqual(a23.tie,[13]);
 assert.equal(kqa.category,3);assert.deepEqual(kqa.tie,[12]);
 assert.ok(a23.tie[0]>kqa.tie[0]);
 const pureA23=evaluateTeenPattiHand([{rank:12,suit:2},{rank:0,suit:2},{rank:1,suit:2}]);
 const pureKQA=evaluateTeenPattiHand([{rank:10,suit:1},{rank:11,suit:1},{rank:12,suit:1}]);
 assert.equal(pureA23.category,5);assert.ok(pureA23.tie[0]>pureKQA.tie[0]);
});
test('Teen Patti compares pair rank before kicker and rejects malformed hands',()=>{
 const pairA=evaluateTeenPattiHand([{rank:12,suit:0},{rank:12,suit:1},{rank:0,suit:2}]);
 const pairK=evaluateTeenPattiHand([{rank:11,suit:0},{rank:11,suit:1},{rank:12,suit:2}]);
 assert.equal(pairA.category,2);assert.ok(pairA.tie[0]>pairK.tie[0]);
 assert.throws(()=>evaluateTeenPattiHand([{rank:13,suit:0}]),/invalid_teen_patti_hand/);
});
test('Teen Patti result is deterministic for a persisted seed and carries exact cards',()=>{
 const a=createRoomRoundResult('star-tp',123456,789),b=createRoomRoundResult('star-tp',123456,789);
 assert.deepEqual(a,b);assert.equal(a.extra.pokers.length,3);assert.ok(a.lit.length>=1);
});
test('Forest bonus and Lion special presentation are preserved',()=>{
 const forest=createRoomRoundResult('star-forest-1',7,10);
 assert.equal(forest.lit.length,2);
 assert.deepEqual(createRoomRoundResult('star-lion',4,5).extra,{slot:-1});
});
test('payout is integer, nonnegative and uses original multipliers',()=>{
 const r=calculateRoomRoundPayout('lantern',[{slot:7,amount:1000},{slot:0,amount:500}],{main:7,extra:null});
 assert.equal(r.stake,1500);assert.equal(r.payout,45000);assert.equal(r.net,43500);
});
