import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateSlotSpin} from './sharika-slot.mjs';
import {STAR_BOX_MULTIPLIERS,STAR_BOX_CHIPS,evaluateStarBox} from './sharika-star-box.mjs';

test('Star Box uses the eight server-owned prize outcomes and 87.5 percent expected return',()=>{
 assert.deepEqual(STAR_BOX_MULTIPLIERS,[0,0,0,0,0,1,2,4]);
 assert.deepEqual(STAR_BOX_CHIPS,[50,500,5000,50000]);
 assert.equal(STAR_BOX_MULTIPLIERS.reduce((a,b)=>a+b,0)/8,0.875);
});

test('Star Box outcome is generated server-side and returns the selected chest plus saved prize',()=>{
 const result=evaluateStarBox(500,[5],3);
 assert.equal(result.bet,500);
 assert.equal(result.win,500);
 assert.equal(result.odds,1);
 assert.deepEqual(result.detail,{selectedChest:3,prizeIndex:5,multiplier:1,prize:500,won:true,outcome:'treasure'});
});

test('Star Box payout is bounded and does not trust a client-supplied prize index',()=>{
 assert.equal(evaluateStarBox(100000,[7],0).win,400000);
 assert.throws(()=>evaluateStarBox(100001,[7],0),/stake_limit/);
 assert.throws(()=>evaluateStarBox(500,[7],8),/invalid_chest/);
 assert.throws(()=>evaluateSlotSpin('star-box',49,[7],{pick:0}),/stake_limit/);
 assert.throws(()=>evaluateStarBox(500,[],0),/random_source_invalid/);
});

test('shared slot engine routes Star Box to its own server-owned outcome rules',()=>{
 const result=evaluateSlotSpin('star-box',50,[6],{pick:7});
 assert.equal(result.gameSlug,'star-box');
 assert.equal(result.win,100);
 assert.equal(result.detail.selectedChest,7);
 assert.equal(result.detail.prizeIndex,6);
});
