import test from 'node:test';
import assert from 'node:assert/strict';
import {MarSim} from '../src/mrmar-sim.mjs';

function rng(seed){
 let state=seed>>>0;
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
function makeWorld(seed){
 return new MarSim.World({cfg:{fruitTarget:0},rng:rng(seed)});
}

test('Mr. Mar recovered simulation preserves original server economy and movement constants',()=>{
 assert.equal(MarSim.CFG.world,6000);
 assert.equal(MarSim.CFG.tickHz,20);
 assert.equal(MarSim.CFG.entryFee,100);
 assert.equal(MarSim.CFG.houseRate,.1);
 assert.equal(MarSim.CFG.cashoutMs,3000);
 assert.equal(MarSim.CFG.coinUnit,5);
 assert.equal(MarSim.CFG.boostCost,9);
 const world=makeWorld(123);
 assert.equal(world.payEntry(100),10);
 assert.equal(world.pool,90);
 assert.equal(world.entries,100);
});

test('Mr. Mar authoritative world produces deterministic player and snapshot state',()=>{
 const a=makeWorld(42),b=makeWorld(42);
 const pa=a.addSnake({uid:'firebase:player-a',name:'Player A',skin:3});
 const pb=b.addSnake({uid:'firebase:player-a',name:'Player A',skin:3});
 assert.deepEqual([pa.x,pa.y,pa.ang,pa.mass],[pb.x,pb.y,pb.ang,pb.mass]);
 const va=new MarSim.Viewer(a,pa.id),vb=new MarSim.Viewer(b,pb.id);
 va.setView(1800,1000);vb.setView(1800,1000);
 a.input(pa.id,.4,false);b.input(pb.id,.4,false);
 for(let i=0;i<20;i++){a.tick();b.tick();}
 assert.equal(a.tickN,20);
 assert.ok(Math.abs(a.time-1)<1e-9);
 assert.deepEqual(va.snapshot(a.events),vb.snapshot(b.events));
});

test('Mr. Mar cashout event is generated only after the original three-second countdown',()=>{
 const world=makeWorld(7);
 const player=world.addSnake({uid:'firebase:cashout-user',name:'Cashout User'});
 world.tick();
 player.carried=25;
 world.startCash(player.id);
 for(let i=0;i<59;i++)world.tick();
 assert.equal(world.snakes.has(player.id),true);
 assert.equal(world.paidOut,0);
 for(let i=0;i<3;i++)world.tick();
 assert.equal(world.snakes.has(player.id),false);
 assert.equal(world.paidOut,25);
 const event=world.events.find(x=>x.e==='cashed'&&x.uid==='firebase:cashout-user');
 assert.ok(event);
 assert.equal(event.amount,25);
 assert.equal(event.lifeId,0);
});

test('Mr. Mar boost input is server-side simulation state and consumes mass',()=>{
 const world=makeWorld(8);
 const player=world.addSnake({uid:'firebase:boost-user',name:'Boost User'});
 player.mass=24;player.r=MarSim.radius(player.mass);player.len=MarSim.length(player.mass);
 const before=player.mass;
 world.input(player.id,player.ang,true);
 let boosted=false;
 for(let i=0;i<20;i++){world.tick();boosted=boosted||player.boosting;}
 assert.ok(player.mass<before);
 assert.equal(boosted,true);
});
