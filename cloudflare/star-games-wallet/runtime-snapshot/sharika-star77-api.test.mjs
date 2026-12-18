import test from 'node:test';
import assert from 'node:assert/strict';
import {toStar77State,validStar77Session} from './sharika-star77-api.mjs';

test('maps the Sharika room-round response to the original Star 77 state contract',()=>{
 const state=toStar77State({
  serverTime:123456,
  round:{id:'42',phase:'reveal',endsAt:135000,roundMs:32000,revealAt:119000,settleAt:129000},
  balance:9876,myBets:[100,0,50],slotTotals:[500,300,100],slotCaps:[200000,200000,200000],
  chips:[50,500,5000,50000],settlementRecords:[{roundId:'41',stake:100,payout:200,net:100,balance:9876}],
  result:{main:0,lit:[0]},mySettlement:{roundId:'42',stake:150,payout:300,net:150,balance:9876,settled:true}
 });
 assert.equal(state.serverTime,123456);
 assert.deepEqual(state.round,{id:42,phase:'reveal',endsAt:135000,roundMs:32000,revealAt:119000,settleAt:129000,
  timing:{startedAt:103000,betMs:16000,revealAt:16000,settleAt:26000,roundMs:32000}});
 assert.equal(state.balance,9876);
 assert.deepEqual(state.myBets,[100,0,50]);
 assert.deepEqual(state.slotTotals,[500,300,100]);
 assert.deepEqual(state.result,{main:0,lit:[0],extra:{slot:-1}});
 assert.equal(state.jackpot,0);
 assert.equal(state.mySettlement.balance,9876);
});

test('uses safe defaults for absent state fields without inventing a balance',()=>{
 const state=toStar77State({});
 assert.equal(state.balance,0);
 assert.deepEqual(state.myBets,[0,0,0]);
 assert.deepEqual(state.slotTotals,[0,0,0]);
 assert.equal(state.result,null);
 assert.equal(state.jackpot,0);
});

test('Star 77 accepts a valid center session without a room membership',()=>{
 const session={gameSlug:'star-77',gameMode:'center',authUid:'firebase:center-user',
  roomId:'center',tableId:'main',gameSessionToken:'C'.repeat(43)};
 assert.equal(validStar77Session(session),true);
});

test('Star 77 continues to accept room sessions and rejects unknown modes',()=>{
 const base={gameSlug:'star-77',authUid:'firebase:room-user',roomId:'room12345',
  tableId:'main',gameSessionToken:'R'.repeat(43)};
 assert.equal(validStar77Session({...base,gameMode:'room'}),true);
 assert.equal(validStar77Session({...base,gameMode:'outside'}),false);
});
