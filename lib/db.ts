import { readFileSync } from "node:fs";
import { join } from "node:path";

export type Row = Record<string, unknown>;
export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
type Root = Db & { tx<T>(fn: (db: Db) => Promise<T>): Promise<T> };

// A hosted Postgres when configured. Otherwise an embedded one, so the project runs with no setup.
// We deliberately ignore a plain DATABASE_URL, which may belong to another project on the same machine.
export const databaseUrl = () => process.env.TARNFIELD_DATABASE_URL || process.env.TARNFIELD_POSTGRES_URL;

async function open(): Promise<Root> {
  const url = databaseUrl();
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000 });
    return {
      query: async <T,>(sql: string, params?: unknown[]) => ({ rows: (await pool.query(sql, params)).rows as T[] }),
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("begin");
          const out = await fn({ query: async <T,>(s: string, p?: unknown[]) => ({ rows: (await c.query(s, p)).rows as T[] }) });
          await c.query("commit");
          return out;
        } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
      },
    };
  }
  if (process.env.VERCEL) throw new Error("TARNFIELD_DATABASE_URL is not set");
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = await PGlite.create(process.env.TARNFIELD_LOCAL_DB ?? join(process.cwd(), ".data"));
  await lite.exec(schema());
  return {
    query: async <T,>(sql: string, params?: unknown[]) => ({ rows: (await lite.query(sql, params)).rows as T[] }),
    tx: (fn) => lite.transaction((t) => fn({ query: async <T,>(s: string, p?: unknown[]) => ({ rows: (await t.query(s, p)).rows as T[] }) })) as Promise<never>,
  };
}

export const schema = () => readFileSync(join(process.cwd(), "lib/schema.sql"), "utf8");

const store = globalThis as unknown as { __tarnfield?: Promise<Root> };
const root = () => (store.__tarnfield ??= open().catch((e) => { store.__tarnfield = undefined; throw e; }));

export async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await (await root()).query<T>(sql, params)).rows;
}
/** The shared connection pool, for code that can run inside or outside a transaction. */
export const pool: Db = { query: async (sql, params) => (await root()).query(sql, params) };
export async function one<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(sql, params))[0];
}
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return (await root()).tx(fn);
}
export const json = (v: unknown) => JSON.stringify(v ?? null);
