const PRIVATE_CENTER_PARENTS = [
  "'self'",
  "https://sharika-private-center-staging.soverixnet.workers.dev",
  "https://sharika-private-center-production.soverixnet.workers.dev"
].join(" ");

export function applyMonkeyGreedyCsp(pathname, headers) {
  if (typeof pathname !== "string" || !/^\/games\/monkey-greedy(?:\/|$)/.test(pathname)) return false;

  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'none'",
      "img-src 'self' data: blob:",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "media-src 'self' data: blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors " + PRIVATE_CENTER_PARENTS
    ].join("; ")
  );
  return true;
}
