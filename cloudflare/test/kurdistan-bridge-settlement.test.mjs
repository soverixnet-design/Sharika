import test from 'node:test';
import assert from 'node:assert/strict';
import {GDCourse,GDEngine} from '../src/kurdistan-bridge-engine.mjs';
import {replayKurdistanBridgeRun} from '../src/kurdistan-bridge-settlement.mjs';

function completedTrace(seed){
 const course=GDCourse.create(seed);
 const game=GDEngine.create(course);
 const trace=[];
 const scale=GDEngine.HALF-0.3;
 for(let frame=0;frame<60*180&&!game.done;frame++){
  const control=GDEngine.autopilot(game);
  const sample={u:Math.max(-1,Math.min(1,control.u2/scale)),jump:Boolean(control.jump)};
  trace.push(sample);
  game.update(1/60,sample);
 }
 assert.equal(game.done,true,'test autopilot must reach a terminal game state');
 return trace;
}

test('Kurdistan Bridge server replay returns deterministic terminal results',()=>{
 const seed=123456,inputs=completedTrace(seed);
 const a=replayKurdistanBridgeRun({seed,inputs});
 const b=replayKurdistanBridgeRun({seed,inputs});
 assert.deepEqual(a,b);
 assert.equal(a.ended,true);
 assert.equal(a.frames,inputs.length);
 assert.ok(Number.isInteger(a.distance)&&a.distance>=0);
 assert.ok(Number.isInteger(a.gems)&&a.gems>=0);
 assert.ok(Number.isInteger(a.score)&&a.score>=a.distance);
 assert.equal(a.duration_ms,Math.round(a.frames*1000/60));
});

test('Kurdistan Bridge replay rejects unfinished runs and malformed controls',()=>{
 const seed=7,inputs=completedTrace(seed);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:inputs.slice(0,30)}),/run_not_finished/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs,{u:0,jump:false}]}),/input_after_terminal_state/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[]}),/invalid_run_trace_length/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{u:9,jump:false}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),{u:0,jump:1}]}),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:[...inputs.slice(0,-1),[]}]),/invalid_run_input/);
 assert.throws(()=>replayKurdistanBridgeRun({seed,inputs:Array.from({length:60*180+1},()=>({u:0,jump:false}))}),/invalid_run_trace_length/);
});

test('Kurdistan Bridge replay rejects invalid seeds and ignores client summary fields',()=>{
 const seed=777,inputs=completedTrace(seed);
 assert.throws(()=>replayKurdistanBridgeRun({seed:0,inputs}),/invalid_run_seed/);
 const result=replayKurdistanBridgeRun({seed,inputs,distance:999999,gems:999999,score:999999});
 assert.notEqual(result.distance,999999);
 assert.notEqual(result.gems,999999);
 assert.notEqual(result.score,999999);
});
