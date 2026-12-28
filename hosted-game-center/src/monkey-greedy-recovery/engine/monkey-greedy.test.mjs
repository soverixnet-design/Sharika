import test from "node:test";
import assert from "node:assert/strict";
import {monkeyGreedyRound} from "./game-rules.mjs";
test("food multiplier",()=>{const r=monkeyGreedyRound({bets:[{target:"steak",amount:1000}],rng:()=>0});assert.equal(r.result,"steak");assert.equal(r.payout,50000)});
test("linked group",()=>{const r=monkeyGreedyRound({bets:[{target:"veg",amount:1000}],rng:()=>0.625});assert.equal(r.result,"lime");assert.equal(r.payout,1270)});
test("invalid bet target rejected",()=>assert.throws(()=>monkeyGreedyRound({bets:[{target:"nope",amount:1}]})));
test("aggregate bets",()=>{const r=monkeyGreedyRound({bets:[{target:"shrimp",amount:1000},{target:"meat",amount:1000}],rng:()=>0.375});assert.equal(r.result,"shrimp");assert.equal(r.payout,14300)});

test("rejects non-configured chip values and more than nine chips per basket",()=>{
 assert.throws(()=>monkeyGreedyRound({bets:[{target:"steak",amount:1500}]}),/invalid_chip_value/);
 assert.throws(()=>monkeyGreedyRound({bets:Array.from({length:10},()=>({target:"steak",amount:1000}))}),/basket_chip_limit/);
});
test("allows the exact hosted wallet stake ceiling",()=>{
 const targets=["steak","drumstick","pizza","shrimp","tomato","lime","lettuce","mangosteen"];
 const bets=targets.flatMap((target,i)=>Array.from({length:i<2?7:6},()=>({target,amount:20000})));
 const r=monkeyGreedyRound({bets,rng:()=>0});
 assert.equal(bets.length,50);assert.equal(r.stake,1_000_000);
});