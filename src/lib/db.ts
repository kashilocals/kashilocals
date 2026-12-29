import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Return dates as 'YYYY-MM-DD' strings (not JS Dates at local midnight), and counts as numbers.
types.setTypeParser(1082, (v) => v); // date
types.setTypeParser(20, (v) => Number(v)); // bigint
types.setTypeParser(1700, (v) => Number(v)); // numeric

const globalForPg = globalThis as unknown as { kashiPool?: Pool };

function makePool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy it into .env.local.");
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    // Varanasi time, so "today" means the same thing on this laptop and on a hosted database.
    options: "-c TimeZone=Asia/Kolkata",
  });
}

// One pool for the whole app; reused across hot reloads in development.
export const pool: Pool = globalForPg.kashiPool ?? makePool();
if (process.env.NODE_ENV !== "production") globalForPg.kashiPool = pool;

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
