import test from 'node:test';
import assert from 'node:assert/strict';
import {GDCourse,GDEngine} from '../src/kurdistan-bridge-engine.mjs';
import {
  replayKurdistanBridgeRun,validateKurdistanBridgeTrace,
  KURDISTAN_BRIDGE_MAX_FRAMES
} from '../src/kurdistan-bridge-validation.mjs';

const engine={course:GDCourse,create:GDEngine.create};
const sample=Array.from({length:600},(_,i)=>({u:Math.sin(i/43)*.55,jump:i%97===0}));

test('Kurdistan Bridge replay recomputes identical results from server seed and inputs',()=>{
  const a=replayKurdistanBridgeRun({seed:123456,trace:sample,engine});
  const b=replayKurdistanBridgeRun({seed:123456,trace:sample,engine});
  assert.deepEqual(a,b);
  assert.equal(a.frames,600);
  assert.ok(a.distance>=0);
  assert.ok(a.gems>=0);
  assert.equal(a.score,a.distance+a.gems*5);
});

test('Kurdistan Bridge replay rejects malformed or oversized client traces',()=>{
  assert.throws(()=>validateKurdistanBridgeTrace([]),/invalid_run_trace/);
  assert.throws(()=>validateKurdistanBridgeTrace([{u:2,jump:false}]),/invalid_run_input/);
  assert.throws(()=>validateKurdistanBridgeTrace([{u:0,jump:1}]),/invalid_run_input/);
  assert.throws(()=>validateKurdistanBridgeTrace(
    Array.from({length:KURDISTAN_BRIDGE_MAX_FRAMES+1},()=>({u:0,jump:false}))
  ),/invalid_run_trace/);
});

test('Kurdistan Bridge replay rejects invalid seeds and unavailable engines',()=>{
  assert.throws(()=>replayKurdistanBridgeRun({seed:-1,trace:sample,engine}),/invalid_run_seed/);
  assert.throws(()=>replayKurdistanBridgeRun({seed:1,trace:sample,engine:{}}),/engine_unavailable/);
});
