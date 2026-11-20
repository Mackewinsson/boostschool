import { neon, neonConfig } from "@neondatabase/serverless";

export function getDb() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  const endpoint = process.env.NEON_FETCH_ENDPOINT?.trim();
  if (endpoint) {
    neonConfig.fetchEndpoint = endpoint;
  }
  return neon(databaseUrl);
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}
