import { neonConfig } from "@neondatabase/serverless";

/**
 * When NEON_FETCH_ENDPOINT is set, route the Neon HTTP driver at our
 * self-hosted SQL-over-HTTP proxy (e.g. http://bilingualboost_neon_proxy:4444/sql).
 * When unset, the driver keeps its Neon Cloud default.
 */
export function register() {
  const endpoint = process.env.NEON_FETCH_ENDPOINT?.trim();
  if (endpoint) {
    neonConfig.fetchEndpoint = endpoint;
  }
}
