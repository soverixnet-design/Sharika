// Soverix Games Web SDK. This is a launch/presentation client only.
// It never receives wallet credentials and never calculates or stores wallet balances.
const DEFAULT_TIMEOUT_MS = 15000;

export class SoverixGamesError extends Error {
  constructor(code, message = code) { super(message); this.name = "SoverixGamesError"; this.code = code; }
}

export function createSoverixGames({ baseUrl, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  let origin;
  try { origin = new URL(baseUrl).origin; }
  catch { throw new SoverixGamesError("sdk_base_url_invalid"); }
  if (!/^https:$/.test(new URL(baseUrl).protocol)) throw new SoverixGamesError("sdk_https_required");

  return Object.freeze({
    launch({ gameId, playerToken, container, onReady, onError } = {}) {
      if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(gameId || "")) throw new SoverixGamesError("sdk_game_id_invalid");
      if (typeof playerToken !== "string" || playerToken.length < 32 || playerToken.length > 4096) throw new SoverixGamesError("sdk_player_token_invalid");
      if (!container || typeof container.appendChild !== "function") throw new SoverixGamesError("sdk_container_required");
      const frame = document.createElement("iframe");
      frame.title = "Soverix game " + gameId;
      frame.allow = "fullscreen";
      frame.referrerPolicy = "no-referrer";
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-pointer-lock");
      frame.style.width = "100%";
      frame.style.height = "100%";
      frame.style.minHeight = "480px";
      frame.style.border = "0";
      const target = origin + "/embed/" + encodeURIComponent(gameId);
      let frameReady = false;
      let sessionReady = false;
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener("message", receive);
      };
      const receive = event => {
        if (event.origin !== origin || event.source !== frame.contentWindow || !event.data || typeof event.data !== "object") return;
        if (event.data.type === "SOVERIX_GAME_READY" && event.data.gameId === gameId && !frameReady) {
          frameReady = true;
          frame.contentWindow.postMessage({ type: "SOVERIX_GAME_INIT", gameId, playerToken }, origin);
        } else if (event.data.type === "SOVERIX_GAME_SESSION_READY" && event.data.gameId === gameId && frameReady && !sessionReady) {
          sessionReady = true;
          cleanup();
          if (typeof onReady === "function") onReady({ gameId });
        } else if (event.data.type === "SOVERIX_GAME_ERROR") {
          cleanup();
          if (typeof onError === "function") onError(new SoverixGamesError("game_runtime_error", String(event.data.code || "game_runtime_error")));
        }
      };
      window.addEventListener("message", receive);
      timer = setTimeout(() => {
        if (!sessionReady) {
          cleanup();
          if (typeof onError === "function") onError(new SoverixGamesError("game_launch_timeout"));
        }
      }, Math.max(1000, Math.min(Number(timeoutMs) || DEFAULT_TIMEOUT_MS, 60000)));
      frame.src = target;
      container.appendChild(frame);
      return Object.freeze({
        element: frame,
        destroy() { cleanup(); frame.remove(); }
      });
    }
  });
}
