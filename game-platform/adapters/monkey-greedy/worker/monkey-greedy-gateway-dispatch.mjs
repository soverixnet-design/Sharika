import { handleFourGameApi } from "./four-game-api.mjs";

const MONKEY_GREEDY_API_PREFIX = "/api/new-games/";

export async function dispatchMonkeyGreedyApi({ request, env, session }) {
  if (session?.gameSlug !== "monkey-greedy") return null;

  const path = new URL(request.url).pathname;
  if (!path.startsWith(MONKEY_GREEDY_API_PREFIX)) return null;

  // The caller must run the existing same-origin check, resolveSharikaAppSession(),
  // and catalogue enabled/published check before reaching this dispatch.
  // Never route this game through handleSharikaRoomRound's legacy demo-ticket API.
  return handleFourGameApi({ request, env, session });
}
