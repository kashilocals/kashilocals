import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Return dates as 'YYYY-MM-DD' strings (not JS Dates at local midnight), and counts as numbers.
types.setTypeParser(1082, (v) => v); // date
types.setTypeParser(20, (v) => Number(v)); // bigint
types.setTypeParser(1700, (v) => Number(v)); // numeric

const globalForPg = globalThis as unknown as { kashiPool?: Pool };

function makePool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy it into .env.local.");
  const p = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    // Fail fast (instead of hanging) when the database is down or every connection is busy.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    // Varanasi time, so "today" means the same thing on this laptop and on a hosted database.
    // No single query may run longer than 30 seconds.
    options: "-c TimeZone=Asia/Kolkata -c statement_timeout=30000",
  });
  // A database restart drops idle connections; log it instead of crashing the server.
  p.on("error", (err) => console.error("Database connection dropped:", err.message));
  return p;
}

// One pool for the whole app, made on first use (so `next build` can load this file without a
// database) and reused across hot reloads in development.
function getPool(): Pool {
  if (!globalForPg.kashiPool) globalForPg.kashiPool = makePool();
  return globalForPg.kashiPool;
}

export const pool: Pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const real = getPool();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export type Db = Pool | PoolClient;

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  db: Db = pool,
): Promise<T[]> {
  const res = await db.query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  db: Db = pool,
): Promise<T | null> {
  const rows = await q<T>(text, params, db);
  return rows[0] ?? null;
}

// Runs fn inside one transaction: everything commits together or nothing does.
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
