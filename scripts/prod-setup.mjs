// First-time setup of a real (hosted) database. Plain JavaScript: runs with only Node.
//   node scripts/prod-setup.mjs base
//       Adds the areas, vehicle models and settings from db/seed/*.json. Rows that already exist are
//       left alone, so it is safe to run again. No test logins, vendors or sample bookings.
//   node scripts/prod-setup.mjs admin <10-digit mobile> "<Name>"
//       Creates a team (admin) login with a random temporary PIN, printed once. The person must
//       choose their own PIN at first login. Run it again for a forgotten PIN: it sets a new one.
// Reads DATABASE_URL from the environment, or from .env.local when that file exists.
import { randomBytes, randomInt, scrypt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const load = (name) => JSON.parse(readFileSync(join(ROOT, "db", "seed", name), "utf8"));

// Same format as src/lib/password.ts: "scrypt$N$r$p$salt$hash".
function hashPin(pin) {
  const salt = randomBytes(16);
  return new Promise((ok, fail) =>
    scrypt(pin, salt, 32, { N: 16384, r: 8, p: 1 }, (err, key) =>
      err ? fail(err) : ok(`scrypt$16384$8$1$${salt.toString("base64")}$${key.toString("base64")}`),
    ),
  );
}

async function base(c) {
  await c.query("begin");
  for (const a of load("areas.json").areas) {
    await c.query(
      "insert into areas (id, name, delivery_fee, sort_order) values ($1, $2, $3, $4) on conflict (id) do nothing",
      [a.id, a.name, a.delivery_fee, a.sort_order],
    );
  }
  for (const m of load("vehicle_models.json").models) {
    await c.query(
      `insert into vehicle_models (id, type, name, engine_cc, transmission, spec, model_year, condition,
         price_per_day, deposit, image, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) on conflict (id) do nothing`,
      [m.id, m.type, m.name, m.engine_cc, m.transmission, m.spec, m.model_year, m.condition, m.price_per_day, m.deposit, m.image, m.sort_order],
    );
  }
  for (const [key, value] of Object.entries(load("settings.json").settings)) {
    await c.query("insert into settings (key, value) values ($1, $2) on conflict (key) do nothing", [key, JSON.stringify(value)]);
  }
  await c.query("commit");
  const n = (await c.query("select (select count(*) from areas)::int a, (select count(*) from vehicle_models)::int m")).rows[0];
  console.log(`Base data ready: ${n.a} areas, ${n.m} vehicle models, settings.`);
}

async function admin(c, phone, name) {
  if (!/^[6-9]\d{9}$/.test(phone ?? "")) throw new Error("Give a 10-digit Indian mobile number");
  if (!name) throw new Error('Give the person\'s name in quotes, e.g. "Aman"');
  const pin = String(randomInt(100000, 1000000));
  const hash = await hashPin(pin);
  const r = await c.query(
    `insert into app_users (role, name, phone, pin_hash, must_change_pin) values ('admin', $1, $2, $3, true)
     on conflict (phone) do update set pin_hash = excluded.pin_hash, must_change_pin = true, is_active = true
     where app_users.role = 'admin'
     returning id`,
    [name, phone, hash],
  );
  if (!r.rowCount) throw new Error("That number already belongs to a vendor login");
  await c.query("delete from sessions where user_id = $1", [r.rows[0].id]);
  console.log(`Team login ready for ${name} (${phone}).`);
  console.log(`Temporary PIN: ${pin}   (shown only now; they choose their own PIN at /admin/login)`);
}

const [cmd, ...args] = process.argv.slice(2);
const envFile = join(process.cwd(), ".env.local");
if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, options: "-c TimeZone=Asia/Kolkata" });
try {
  await c.connect();
  if (cmd === "base") await base(c);
  else if (cmd === "admin") await admin(c, args[0], args.slice(1).join(" "));
  else throw new Error('Use: node scripts/prod-setup.mjs base   or   node scripts/prod-setup.mjs admin 9xxxxxxxxx "Name"');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await c.end();
}
