import test from 'node:test';
import assert from 'node:assert/strict';
import {replayKurdistanBridgeRun} from '../src/kurdistan-bridge-settlement.mjs';

const trace=Array.from({length:600},(_,i)=>({u:Math.sin(i/43)*.55,jump:i%97===0}));

test('Kurdistan Bridge server replay returns deterministic authoritative results',()=>{
 const a=replayKurdistanBridgeRun({seed:123456,inputs:trace});
 const b=replayKurdistanBridgeRun({seed:123456,inputs:trace});
 assert.deepEqual(a,b);
 assert.equal(a.frames,600);
 assert.equal(a.duration_ms,10000);
 assert.ok(Number.isInteger(a.distance)&&a.distance>=0);
 assert.ok(Number.isInteger(a.gems)&&a.gems>=0);
 assert.ok(Number.isInteger(a.score)&&a.score>=a.distance);
});

test('Kurdistan Bridge replay rejects invalid seeds, oversized traces and malformed controls',()=>{
 assert.throws(()=>replayKurdistanBridgeRun({seed:0,inputs:trace}),/invalid_run_seed/);
 assert.throws(()=>replayKurdistanBridgeRun({seed:7,inputs:[]}),/invalid_run_trace_length/);
 assert.throws(()=>replayKurdistanBridgeRun({seed:7,inputs:[...trace.slice(0,599),{u:9,jump:false}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed:7,inputs:[...trace.slice(0,599),{u:0,jump:1}]}),/invalid_run_input/);
});

test('client summary fields are ignored; result is recomputed from seed and inputs',()=>{
 const result=replayKurdistanBridgeRun({seed:777,inputs:trace,distance:999999,gems:999999,score:999999});
 assert.notEqual(result.distance,999999);
 assert.notEqual(result.gems,999999);
 assert.notEqual(result.score,999999);
});
