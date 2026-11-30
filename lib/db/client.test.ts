import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  buildParameterizedQuery,
  createSqlClient,
  getDatabaseUrl,
  getPgPool,
  getSql,
  hasDatabaseUrl,
  PG_POOL_CONFIG,
  resetPgPoolForTests,
  toIso,
} from "./client.ts";

describe("pg.Pool db adapter", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalNeonDatabaseUrl = process.env.NEON_DATABASE_URL;

  beforeEach(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.NEON_DATABASE_URL;
    await resetPgPoolForTests();
  });

  afterEach(async () => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }

    if (originalNeonDatabaseUrl === undefined) {
      delete process.env.NEON_DATABASE_URL;
    } else {
      process.env.NEON_DATABASE_URL = originalNeonDatabaseUrl;
    }

    await resetPgPoolForTests();
  });

  it("prioritizes DATABASE_URL over NEON_DATABASE_URL and falls back to NEON_DATABASE_URL", () => {
    assert.equal(hasDatabaseUrl(), false);
    assert.throws(() => getDatabaseUrl(), { message: "DATABASE_URL is not configured" });
    assert.throws(() => getSql(), { message: "DATABASE_URL is not configured" });

    process.env.NEON_DATABASE_URL = "postgresql://user:pass@localhost:5432/neon_fallback";
    assert.equal(hasDatabaseUrl(), true);
    assert.equal(
      getDatabaseUrl(),
      "postgresql://user:pass@localhost:5432/neon_fallback",
    );

    process.env.DATABASE_URL = "postgresql://user:pass@postgres:5432/coolify_db";
    assert.equal(hasDatabaseUrl(), true);
    assert.equal(
      getDatabaseUrl(),
      "postgresql://user:pass@postgres:5432/coolify_db",
    );
  });

  it("treats whitespace-only env values as missing", () => {
    process.env.DATABASE_URL = "   ";
    process.env.NEON_DATABASE_URL = "";

    assert.equal(hasDatabaseUrl(), false);
    assert.throws(() => getDatabaseUrl(), { message: "DATABASE_URL is not configured" });
  });

  it("converts tagged-template parameters to $1..$n, coerces undefined to null, and returns rows", async () => {
    const queryMock = mock.fn(async (text: string, params?: unknown[]) => ({
      rows: [{ id: "1", text, params }],
    }));
    const sql = createSqlClient({ query: queryMock } as unknown as Parameters<
      typeof createSqlClient
    >[0]);

    const email = "test@example.com";
    const missingNotes: string | undefined = undefined;
    const active = true;

    const rows = await sql`
      SELECT id, email
      FROM users
      WHERE email = ${email}
        AND notes IS NOT DISTINCT FROM ${missingNotes}
        AND active = ${active}
    `;

    assert.equal(queryMock.mock.callCount(), 1);
    const callArgs = queryMock.mock.calls[0].arguments;
    assert.match(callArgs[0], /WHERE email = \$1/);
    assert.match(callArgs[0], /notes IS NOT DISTINCT FROM \$2/);
    assert.match(callArgs[0], /active = \$3/);
    assert.deepEqual(callArgs[1], ["test@example.com", null, true]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, "1");

    const directRows = await sql.query("SELECT $1::text AS a, $2::text AS b", [
      "hello",
      undefined,
    ]);
    assert.equal(queryMock.mock.callCount(), 2);
    assert.deepEqual(queryMock.mock.calls[1].arguments[1], ["hello", null]);
    assert.equal(directRows.length, 1);
  });

  it("builds parameterized queries for zero and multiple placeholders", () => {
    const empty = buildParameterizedQuery(
      Object.assign(["SELECT 1"], { raw: ["SELECT 1"] }),
      [],
    );
    assert.deepEqual(empty, { text: "SELECT 1", params: [] });

    const multi = buildParameterizedQuery(
      Object.assign(["INSERT INTO t (a, b) VALUES (", ", ", ")"], {
        raw: ["INSERT INTO t (a, b) VALUES (", ", ", ")"],
      }),
      [undefined, 42],
    );
    assert.deepEqual(multi, {
      text: "INSERT INTO t (a, b) VALUES ($1, $2)",
      params: [null, 42],
    });
  });

  it("reuses a single globalThis pg.Pool instance with expected configuration and error listener", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/boostschool";

    const pool1 = getPgPool();
    const pool2 = getPgPool();

    assert.strictEqual(pool1, pool2);
    assert.strictEqual(
      (globalThis as typeof globalThis & { __pgPool?: unknown }).__pgPool,
      pool1,
    );
    assert.equal(PG_POOL_CONFIG.max, 10);
    assert.equal(PG_POOL_CONFIG.idleTimeoutMillis, 30_000);
    assert.equal(PG_POOL_CONFIG.connectionTimeoutMillis, 5_000);
    assert.equal(pool1.options.max, 10);
    assert.equal(pool1.options.idleTimeoutMillis, 30_000);
    assert.equal(pool1.options.connectionTimeoutMillis, 5_000);
    assert.equal(pool1.listenerCount("error"), 1);

    const sql1 = getSql();
    const sql2 = getSql();
    assert.equal(typeof sql1, "function");
    assert.equal(typeof sql2, "function");
    assert.strictEqual(getPgPool(), pool1);
  });

  it("normalizes Date and string timestamps via toIso", () => {
    const date = new Date("2026-11-30T10:00:00.000Z");
    assert.equal(toIso(date), "2026-11-30T10:00:00.000Z");
    assert.equal(toIso("2026-11-30T10:00:00.000Z"), "2026-11-30T10:00:00.000Z");
    assert.equal(toIso(null), null);
    assert.equal(toIso(undefined), null);
  });
});
