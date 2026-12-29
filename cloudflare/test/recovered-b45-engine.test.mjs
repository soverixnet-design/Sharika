import test from 'node:test';
import assert from 'node:assert/strict';
import {createB45Round,settleB45Bets,B45_RULES} from '../src/recovered-b45-engine.mjs';

const seed='0123456789abcdef'.repeat(4);

test('B45 server outcome is deterministic and reveals a verifiable commitment',async()=>{
 const a=await createB45Round(seed),b=await createB45Round(seed);
 assert.deepEqual(a.outcome,b.outcome);
 assert.equal(a.seed_hex,seed);
 assert.equal(a.commit_sha256,b.commit_sha256);
 assert.ok(B45_RULES.spots.includes(a.outcome.spot));
 assert.ok(a.outcome.segment>=0&&a.outcome.segment<B45_RULES.segments);
});

test('B45 server settlement pays only the winning target and uses recovered bonus pick',()=>{
 const outcome={spot:'chest',top:{spot:'chest',mult:3},bonus:{kind:'chest',chests:[5,7,10]}};
 const rows=settleB45Bets([
  {requestId:'bet-0000000001',target:'chest',amount:100,pickIndex:2},
  {requestId:'bet-0000000002',target:'coin',amount:100,pickIndex:0}
 ],outcome);
 assert.deepEqual(rows.map(x=>x.payout),[3100,0]);
 assert.deepEqual(rows.map(x=>x.won),[true,false]);
});

test('B45 bonus outcomes cover all four original bonus families with bounded values',async()=>{
 const found={};
 for(let i=0;i<2000&&Object.keys(found).length<4;i++){
  const round=await createB45Round(i.toString(16).padStart(64,'0'));
  if(round.outcome.bonus)found[round.outcome.bonus.kind]=round.outcome.bonus;
 }
 assert.deepEqual(Object.keys(found).sort(),['aurora','chest','coin','ocean']);
 assert.equal(found.chest.chests.length,36);
 assert.ok(found.chest.chests.every(v=>[5,7,10,15,20,25,50,75,100,200].includes(v)));
 assert.ok(['red','blue'].includes(found.coin.side));
 assert.equal(found.coin.value,found.coin[found.coin.side]);
 assert.equal(found.ocean.slots.length,16);
 assert.ok(found.ocean.drops.length>=1&&found.ocean.drops.length<=4);
 assert.equal(found.ocean.drops.at(-1).double,false);
 assert.equal(found.ocean.factor,2**found.ocean.drops.filter(x=>x.double).length);
 assert.equal(found.aurora.segs.length,32);
 assert.equal(found.aurora.flags.length,3);
 assert.ok(found.aurora.spins.length>=1&&found.aurora.spins.length<=4);
});

test('B45 Coin Flip rerolls equal sides and Ocean Drop never pays an x2 marker as a value',async()=>{
 let coin=null,ocean=null;
 for(let i=0;i<500&&(!coin||!ocean);i++){
  const seed=i.toString(16).padStart(64,'0');
  const round=await createB45Round(seed);
  if(round.outcome.bonus?.kind==='coin')coin=round.outcome.bonus;
  if(round.outcome.bonus?.kind==='ocean')ocean=round.outcome.bonus;
 }
 assert.ok(coin,'deterministic seed sample should include Coin Flip');
 assert.equal(coin.value,coin[coin.side]);
 assert.ok(ocean,'deterministic seed sample should include Ocean Drop');
 assert.ok(ocean.drops.length>=1&&ocean.drops.length<=4);
 assert.equal(ocean.drops.at(-1).double,false);
 assert.equal(ocean.factor,2**ocean.drops.filter(x=>x.double).length);
 const final=ocean.drops.at(-1);
 assert.equal(final.double,false);
 assert.notEqual(ocean.slots[final.slot],'x2');
});

test('B45 rejects client-controlled invalid targets and amounts',()=>{
 assert.throws(()=>settleB45Bets([{target:'not-a-spot',amount:100}],{spot:'1',top:{spot:'1',mult:2},bonus:null}),/invalid_b45_bet/);
 assert.throws(()=>settleB45Bets([{target:'1',amount:1.5}],{spot:'1',top:{spot:'1',mult:2},bonus:null}),/invalid_b45_bet/);
});
