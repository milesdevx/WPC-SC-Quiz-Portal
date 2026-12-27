/**
 * Same-origin CSRF verification for cookie-authenticated state-changing requests.
 * Rejects requests whose Origin (or Referer fallback) does not match the request host
 * or configured APP_URL.
 */
export function verifyCsrfOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const sourceHeader = origin ?? referer;

  // Allow non-browser same-host API requests that omit both Origin and Referer
  // (e.g. direct server-to-server health checks or integration tests).
  // Browsers always attach Origin on cross-site state-changing requests.
  if (!sourceHeader) {
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return false;
    }
    return true;
  }

  let sourceHost: string;
  try {
    sourceHost = new URL(sourceHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (hostHeader) {
    allowedHosts.add(hostHeader.split(",")[0]?.trim().toLowerCase() ?? "");
  }
  try {
    allowedHosts.add(new URL(request.url).host.toLowerCase());
  } catch {
    // ignore malformed URL
  }
  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
    } catch {
      // ignore malformed APP_URL
    }
  }

  return allowedHosts.has(sourceHost);
}
