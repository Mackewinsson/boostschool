import { Pool, type PoolConfig } from "pg";

const globalForDb = globalThis as typeof globalThis & {
  __pgPool?: Pool;
  __pgPoolUrl?: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SqlRow = Record<string, any>;

export type SqlClient = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<SqlRow[]>;
  query: (text: string, params?: unknown[]) => Promise<SqlRow[]>;
};

export const PG_POOL_CONFIG: Omit<PoolConfig, "connectionString"> = {
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
};

export function getDatabaseUrl(): string {
  const databaseUrl =
    process.env.DATABASE_URL?.trim() || process.env.NEON_DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  return databaseUrl;
}

export function hasDatabaseUrl(): boolean {
  return Boolean(
    process.env.DATABASE_URL?.trim() || process.env.NEON_DATABASE_URL?.trim(),
  );
}

export function getPgPool(): Pool {
  const connectionString = getDatabaseUrl();
  if (globalForDb.__pgPool && globalForDb.__pgPoolUrl === connectionString) {
    return globalForDb.__pgPool;
  }

  if (globalForDb.__pgPool && globalForDb.__pgPoolUrl !== connectionString) {
    void globalForDb.__pgPool.end().catch(() => {});
  }

  const pool = new Pool({
    connectionString,
    ...PG_POOL_CONFIG,
  });
  pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error);
  });

  globalForDb.__pgPool = pool;
  globalForDb.__pgPoolUrl = connectionString;
  return pool;
}

export function buildParameterizedQuery(
  strings: TemplateStringsArray,
  values: unknown[],
): { text: string; params: unknown[] } {
  let text = strings[0] ?? "";
  const params: unknown[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    params.push(value === undefined ? null : value);
    text += `$${i + 1}${strings[i + 1] ?? ""}`;
  }

  return { text, params };
}

export function createSqlClient(pool: Pick<Pool, "query">): SqlClient {
  const sql = async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<SqlRow[]> => {
    const { text, params } = buildParameterizedQuery(strings, values);
    const result = await pool.query(text, params);
    return result.rows;
  };

  sql.query = async (
    text: string,
    params: unknown[] = [],
  ): Promise<SqlRow[]> => {
    const normalized = params.map((value) => (value === undefined ? null : value));
    const result = await pool.query(text, normalized);
    return result.rows;
  };

  return sql;
}

export function getSql(): SqlClient {
  return createSqlClient(getPgPool());
}

export function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

export function resetPgPoolForTests(): Promise<void> {
  const pool = globalForDb.__pgPool;
  globalForDb.__pgPool = undefined;
  globalForDb.__pgPoolUrl = undefined;
  return pool ? pool.end() : Promise.resolve();
}
