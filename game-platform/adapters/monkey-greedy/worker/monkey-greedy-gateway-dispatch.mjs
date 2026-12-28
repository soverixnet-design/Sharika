import { handleFourGameApi } from "./four-game-api.mjs";

const MONKEY_GREEDY_API_PREFIX = "/api/new-games/";
const SESSION_TO_ENGINE_SLUG = new Map([
  // Sharika's catalogue, launch ticket and wallet session already use "greedy".
  // Keep that canonical identity while using the recovered internal engine slug.
  ["greedy", "monkey-greedy"],
  ["monkey-greedy", "monkey-greedy"]
]);

export async function dispatchMonkeyGreedyApi({ request, env, session }) {
  const engineSlug = SESSION_TO_ENGINE_SLUG.get(session?.gameSlug);
  if (!engineSlug) return null;

  const path = new URL(request.url).pathname;
  if (!path.startsWith(MONKEY_GREEDY_API_PREFIX)) return null;

  // Caller must complete same-origin, session and catalogue/publication checks.
  // Engine storage uses its internal slug; wallet authorization keeps the
  // original signed session slug ("greedy").
  const engineSession = session.gameSlug === engineSlug
    ? session
    : { ...session, gameSlug: engineSlug };
  return handleFourGameApi({
    request, env, session: engineSession, walletGameSlug: session.gameSlug
  });
}
