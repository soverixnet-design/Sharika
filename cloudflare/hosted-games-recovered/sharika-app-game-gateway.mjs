// Compatibility entry point for the authenticated recovered-game gateway.
// Keep the session implementation in one module so the Worker and CI syntax
// checks exercise the same cookie, redemption, and validation functions.
export {
  isRecoveredGameEngineApi,
  isTrustedGameEngineRequest,
  redeemSharikaAppSession,
  resolveSharikaAppSession,
  handleSharikaAppSessionStatus,
  handleSharikaAppSessionRevoke
} from './sharika-app-session.mjs';
