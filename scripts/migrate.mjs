// Applies new files in db/migrations, in order, once each. Plain JavaScript so it also runs on a
// server that has only Node (no dev tools): node scripts/migrate.mjs
// Reads DATABASE_URL from the environment, or from .env.local when that file exists.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = join(ROOT, "db", "migrations");

export async function migrate(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const c = new pg.Client({ connectionString: url, options: "-c TimeZone=Asia/Kolkata", connectionTimeoutMillis: 15_000 });
  await c.connect();
  try {
    // Two servers starting together wait for each other instead of applying the same file twice.
    // Released when the connection closes.
    await c.query("select pg_advisory_lock(727001)");
    await c.query(`create table if not exists schema_migrations (
      name text primary key, applied_at timestamptz not null default now())`);
    const done = new Set((await c.query("select name from schema_migrations")).rows.map((r) => r.name));
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    let applied = 0;
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = readFileSync(join(MIGRATIONS, f), "utf8");
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("insert into schema_migrations (name) values ($1)", [f]);
        await c.query("commit");
        console.log(`Applied ${f}`);
        applied++;
      } catch (err) {
        await c.query("rollback");
        throw new Error(`Migration ${f} failed: ${err.message}`);
      }
    }
    if (!applied) console.log("Schema is up to date");
  } finally {
    await c.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envFile = join(process.cwd(), ".env.local");
  if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
  migrate().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
