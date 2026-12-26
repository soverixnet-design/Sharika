import test from 'node:test';
import assert from 'node:assert/strict';
import {GDCourse,GDEngine} from '../src/kurdistan-bridge-engine.mjs';
import {replayKurdistanBridgeRun,KURDISTAN_BRIDGE_REPLAY_LIMITS} from '../src/kurdistan-bridge-settlement.mjs';

function completedTrace(seed,{variableFrameDeltas=false}={}){
 const course=GDCourse.create(seed);
 const game=GDEngine.create(course);
 const trace=[];
 const deltas=variableFrameDeltas?[1/120,1/60,1/30,0.05,1/60]:[1/60];
 let frame=0;
 while(frame<60*180&&!game.done){
  // A neutral run reliably collides with the seeded course; autopilot is
  // intentionally not used because some valid seeds can run indefinitely.
  const dt=deltas[frame%deltas.length];
  const sample={dt,u2:0,jump:false};
  trace.push(sample);
  game.update(dt,{u:0,u2:sample.u2,jump:sample.jump});
  frame++;
 }
 assert.equal(game.done,true,'test autopilot must reach a terminal game state');
 return trace;
}

test('Kurdistan Bridge replay matches recovered RAF delta and lateral-control contract',()=>{
 for(const variableFrameDeltas of [false,true]){
  const seed=variableFrameDeltas?654321:123456,inputs=completedTrace(seed,{variableFrameDeltas});
  const a=replayKurdistanBridgeRun({seed,inputs});
  const b=replayKurdistanBridgeRun({seed,inputs});
  assert.deepEqual(a,b);
  assert.equal(a.ended,true);
  assert.equal(a.frames,inputs.length);
  assert.ok(Number.isInteger(a.distance)&&a.distance>=0);
  assert.ok(Number.isInteger(a.gems)&&a.gems>=0);
  assert.ok(Number.isInteger(a.score)&&a.score>=a.distance);
  assert.equal(a.duration_ms,Math.round(inputs.reduce((s,x)=>s+x.dt,0)*1000));
 }
});

test('Kurdistan Bridge replay rejects incomplete, trailing and malformed controls',()=>{
 const seed=7,inputs=completedTrace(seed);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:inputs.slice(0,30)}),/run_not_finished/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs,{dt:1/60,u2:0,jump:false}]}),/input_after_terminal_state/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[]}),/invalid_run_trace_length/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{dt:1/60,u2:9,jump:false}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{dt:1/60,u2:0,jump:1}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),[]]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:Array.from({length:KURDISTAN_BRIDGE_REPLAY_LIMITS.maxFrames+1},()=>({dt:1/60,u2:0,jump:false}))}),/invalid_run_trace_length/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{dt:0.051,u2:0,jump:false}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{dt:0,u2:0,jump:false}]}),/invalid_run_input/);
});

test('Kurdistan Bridge replay rejects invalid seeds and ignores client summary fields',()=>{
 const seed=777,inputs=completedTrace(seed);
 assert.throws(()=>replayKurdistanBridgeRun({seed:0,inputs}),/invalid_run_seed/);
 const result=replayKurdistanBridgeRun({seed,inputs,distance:999999,gems:999999,score:999999});
 assert.notEqual(result.distance,999999);
 assert.notEqual(result.gems,999999);
 assert.notEqual(result.score,999999);
});
