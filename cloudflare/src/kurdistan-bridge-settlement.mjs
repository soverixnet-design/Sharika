import {GDCourse,GDEngine} from './kurdistan-bridge-engine.mjs';

export const KURDISTAN_BRIDGE_REPLAY_LIMITS=Object.freeze({
  maxFrames:60*180,
  minFrames:30,
  maxSeed:0x7fffffff,
  minSeed:1,
  maxLateralInput:1
});

/**
 * Replays a bounded, frame-sampled input trace using the recovered server
 * physics. Client-supplied distance, gems and score are never accepted.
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
      typeof sample.u!=='number'||!Number.isFinite(sample.u)||
      Math.abs(sample.u)>limits.maxLateralInput||
      typeof sample.jump!=='boolean')
      throw new TypeError('invalid_run_input');
    if(game.done)throw new Error('input_after_terminal_state');
    game.update(1/60,{u:sample.u,jump:sample.jump});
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
