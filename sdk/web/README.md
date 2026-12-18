# Soverix Games Web SDK

The Web SDK is a thin launch/presentation layer. It does not contain game-wallet credentials, wallet balance logic, bet settlement, or payout logic. Wallet operations remain server-to-server between the Soverix game service and the licensed merchant wallet.

## Install

Copy `sdk/web/index.mjs` into your web application or publish it through your approved package registry.

## Launch

```js
import { createSoverixGames } from "./soverix-games/index.mjs";

const games = createSoverixGames({ baseUrl: "https://games.soverix.example" });
const session = games.launch({
  gameId: "star-fruit",
  playerToken: shortLivedTokenFromYourBackend,
  container: document.querySelector("#game-root"),
  onReady: () => console.log("Game frame initialized"),
  onError: error => console.error(error.code)
});

// When leaving the game screen:
session.destroy();
```

The player token is sent to the game frame with a strict-origin `postMessage` only after the frame announces readiness. It is not placed in the iframe URL. The SDK rejects non-HTTPS base URLs and validates message origin and source.

## Required runtime contract

The Worker now provides a minimal `/embed/{gameId}` bootstrap and same-origin session verifier. The bootstrap implements the initial handshake:

1. Load the embedded game shell from the configured HTTPS origin.
2. Send `{ type: "SOVERIX_GAME_READY", gameId }` to its exact parent origin.
3. Accept `SOVERIX_GAME_INIT` only from that exact parent origin and source; the runtime posts the short-lived token to the Worker session verifier, which validates signature, game scope, expiry, merchant status and active game licence.
4. The SDK calls `onReady` only after `SOVERIX_GAME_SESSION_READY`; failures return `SOVERIX_GAME_ERROR` without returning secrets.

The `fruit-royale` embed currently mounts a playable browser UI after validating the short-lived token and active merchant/game licence. The UI reads the partner wallet balance, submits bets, and polls the scoped bet-status endpoint; the browser never stores the token or balance persistently and never generates outcomes. Other game IDs remain fail-closed until their own playable bundles and wallet lifecycles are implemented. Partner sandbox E2E, public package publishing, native Android/iOS SDKs, and full game-route wallet integration remain required before partner production use.

## Token requirements

Tokens must be signed server-side, expire within five minutes, and be scoped to exactly one merchant, one player reference, and one licensed game. Never put merchant wallet secrets in a browser or mobile application. Never trust a client-supplied win result or balance.
