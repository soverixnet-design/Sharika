import {GDCourse,GDEngine} from './kurdistan-bridge-engine.mjs';

export const KURDISTAN_BRIDGE_REPLAY_LIMITS=Object.freeze({
  maxFrames:60*180,
  minFrames:30,
  maxSeed:0x7fffffff,
  minSeed:1,
  // The recovered client passes the absolute lateral target as u2. The
  // game clamps that target to HALF + 0.4 before feeding the physics engine.
  maxLateralTarget:GDEngine.HALF+0.4
});

/**
 * Replays 60 Hz client samples through the recovered 120 Hz fixed-step
 * engine. Each sample mirrors game.js: {u:0,u2:y.target,jump:L}.
 * Client summary values are never accepted as settlement inputs.
 */
export function replayKurdistanBridgeRun({seed,inputs}={}){
  const limits=KURDISTAN_BRIDGE_REPLAY_LIMITS;
  if(!Number.isSafeInteger(seed)||seed<limits.minSeed||seed>limits.maxSeed)
    throw new TypeError('invalid_run_seed');
  if(!Array.isArray(inputs)||inputs.length<limits.minFrames||inputs.length>limits.maxFrames)
    throw new TypeError('invalid_run_trace_length');

  const course=GDCourse.create(seed);
  const game=GDEngine.create(course);
  let frames=0;
  for(const sample of inputs){
    if(!sample||typeof sample!=='object'||Array.isArray(sample)||
      typeof sample.u2!=='number'||!Number.isFinite(sample.u2)||
      Math.abs(sample.u2)>limits.maxLateralTarget||
      typeof sample.jump!=='boolean')
      throw new TypeError('invalid_run_input');
    if(game.done)throw new Error('input_after_terminal_state');
    game.update(1/60,{u:0,u2:sample.u2,jump:sample.jump});
    frames++;
  }
  if(!game.done)
    throw new Error('run_not_finished');
  return Object.freeze({
    seed,frames,ended:game.done,
    distance:game.dist(),gems:game.gems,score:game.score(),
    duration_ms:Math.round(frames*1000/60),
    terminal_state:game.state
  });
}
