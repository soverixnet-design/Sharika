import {GDCourse,GDEngine} from './kurdistan-bridge-engine.mjs';

export const KURDISTAN_BRIDGE_REPLAY_LIMITS=Object.freeze({
  maxFrames:60*180,
  minFrames:30,
  maxDurationMs:180000,
  minSeed:1,
  maxSeed:0x7fffffff,
  maxFrameDelta:0.05,
  maxLateralTarget:GDEngine.HALF+0.4
});

/**
 * Replays the exact requestAnimationFrame samples recorded by game.js.
 * The recovered engine accumulates variable frame deltas and advances at
 * 1/120 s; therefore dt must be replayed, not normalized to a fixed 60 Hz.
 */
export function replayKurdistanBridgeRun({seed,inputs}={}){
  const limits=KURDISTAN_BRIDGE_REPLAY_LIMITS;
  if(!Number.isSafeInteger(seed)||seed<limits.minSeed||seed>limits.maxSeed)
    throw new TypeError('invalid_run_seed');
  if(!Array.isArray(inputs)||inputs.length<limits.minFrames||inputs.length>limits.maxFrames)
    throw new TypeError('invalid_run_trace_length');

  const course=GDCourse.create(seed);
  const game=GDEngine.create(course);
  let frames=0,duration=0;
  for(const sample of inputs){
    if(!sample||typeof sample!=='object'||Array.isArray(sample)||
      typeof sample.dt!=='number'||!Number.isFinite(sample.dt)||
      sample.dt<=0||sample.dt>limits.maxFrameDelta||
      typeof sample.u2!=='number'||!Number.isFinite(sample.u2)||
      Math.abs(sample.u2)>limits.maxLateralTarget||
      typeof sample.jump!=='boolean')
      throw new TypeError('invalid_run_input');
    if(game.done)throw new Error('input_after_terminal_state');
    duration+=sample.dt;
    if(duration*1000>limits.maxDurationMs)throw new TypeError('invalid_run_duration');
    game.update(sample.dt,{u:0,u2:sample.u2,jump:sample.jump});
    frames++;
  }
  if(!game.done)throw new Error('run_not_finished');
  return Object.freeze({
    seed,frames,ended:game.done,
    distance:game.dist(),gems:game.gems,score:game.score(),
    duration_ms:Math.round(duration*1000),
    terminal_state:game.state
  });
}
