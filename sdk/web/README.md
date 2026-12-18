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

The game host must serve `/embed/{gameId}` and implement the following handshake:

1. Load the embedded game shell from the configured HTTPS origin.
2. Send `{ type: "SOVERIX_GAME_READY", gameId }` to its exact parent origin.
3. Accept `SOVERIX_GAME_INIT` only from that exact parent origin and source; validate the short-lived token server-side before loading player/game data.
4. Send `SOVERIX_GAME_ERROR` for a failed initialization, without returning secrets.

The SDK does not make the game host or token endpoint exist. The Worker token issuer, partner-authenticated token endpoint, embed runtime, public package publishing, native Android/iOS SDKs, and full game-route wallet integration remain required before partner production use.

## Token requirements

Tokens must be signed server-side, expire within five minutes, and be scoped to exactly one merchant, one player reference, and one licensed game. Never put merchant wallet secrets in a browser or mobile application. Never trust a client-supplied win result or balance.
