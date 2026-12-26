/**
 * Server-side replay validation primitives for Kurdistan Bridge.
 *
 * This module deliberately does not settle a wallet. Callers must persist a
 * server-issued run seed, authenticate the owner, enforce one-time settlement,
 * and only credit the replayed result after the game has ended.
 */
export const KURDISTAN_BRIDGE_MAX_FRAMES = 36_000; // 10 minutes at 60 Hz
export const KURDISTAN_BRIDGE_FRAME_SECONDS = 1 / 60;

export function validateKurdistanBridgeTrace(trace) {
  if (!Array.isArray(trace) || trace.length < 1 ||
      trace.length > KURDISTAN_BRIDGE_MAX_FRAMES) {
    throw new TypeError('invalid_run_trace');
  }
  for (let frame = 0; frame < trace.length; frame++) {
    const input = trace[frame];
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        !Number.isFinite(input.u) || input.u < -1 || input.u > 1 ||
        typeof input.jump !== 'boolean') {
      throw new TypeError('invalid_run_input');
    }
  }
  return true;
}

/**
 * Replays normalized per-frame controls against the recovered deterministic
 * engine. The returned score is recomputed; client-supplied totals are ignored.
 */
export function replayKurdistanBridgeRun({ seed, trace, engine }) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new TypeError('invalid_run_seed');
  }
  if (!engine || typeof engine.create !== 'function') {
    throw new TypeError('engine_unavailable');
  }
  validateKurdistanBridgeTrace(trace);
  const course = engine.course.create(seed);
  const game = engine.create(course);
  for (const input of trace) {
    if (game.done) break;
    game.update(KURDISTAN_BRIDGE_FRAME_SECONDS, {
      u: input.u,
      jump: input.jump
    });
  }
  return Object.freeze({
    ended: Boolean(game.done),
    frames: trace.length,
    distance: game.dist(),
    gems: game.gems,
    score: game.score(),
    elapsed_ms: Math.round(game.time * 1000)
  });
}
