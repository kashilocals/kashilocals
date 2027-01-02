// Database setup, migrations and seeding.
//   npm run db:setup    create the kashi_app login and the kashi_local database (needs the superuser)
//   npm run db:migrate  apply any new files in db/migrations, in order
//   npm run db:seed     empty every table and load db/seed/*.json (keeps the dashboard's contact details)
//   npm run db:reset    drop the database and do all three again (also keeps the contact details)
import "./env";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Client } from "pg";
import { hashPin } from "../src/lib/password";
import { migrate as runMigrations } from "./migrate.mjs";

const ROOT = resolve(__dirname, "..");
const SEED = join(ROOT, "db", "seed");

const appUrl = new URL(required("DATABASE_URL"));
const adminUrl = new URL(required("DATABASE_ADMIN_URL"));
const APP_DB = appUrl.pathname.slice(1);
const APP_ROLE = decodeURIComponent(appUrl.username);
const APP_PW = decodeURIComponent(appUrl.password);

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set in .env.local`);
  return v;
}

const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;
const literal = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function connect(url: URL | string, database?: string) {
  const u = new URL(url.toString());
  if (database) u.pathname = `/${database}`;
  const c = new Client({ connectionString: u.toString(), options: "-c TimeZone=Asia/Kolkata" });
  await c.connect();
  return c;
}

// ---------------------------------------------------------------- setup

async function setup() {
  const admin = await connect(adminUrl);
  try {
    const role = await admin.query("select 1 from pg_roles where rolname = $1", [APP_ROLE]);
    if (role.rowCount) {
      await admin.query(`alter role ${ident(APP_ROLE)} with login password ${literal(APP_PW)}`);
      console.log(`Role ${APP_ROLE} exists; password refreshed from .env.local`);
    } else {
      await admin.query(`create role ${ident(APP_ROLE)} with login password ${literal(APP_PW)}`);
      console.log(`Created role ${APP_ROLE}`);
    }
    const db = await admin.query("select 1 from pg_database where datname = $1", [APP_DB]);
    if (!db.rowCount) {
      await admin.query(`create database ${ident(APP_DB)} owner ${ident(APP_ROLE)} encoding 'UTF8' template template0`);
      console.log(`Created database ${APP_DB}`);
    } else {
      console.log(`Database ${APP_DB} exists`);
    }
  } finally {
    await admin.end();
  }
  // Extensions need the superuser the first time.
  const adminInDb = await connect(adminUrl, APP_DB);
  try {
    await adminInDb.query("create extension if not exists btree_gist");
    await adminInDb.query("create extension if not exists citext");
    console.log("Extensions btree_gist and citext ready");
  } finally {
    await adminInDb.end();
  }
}

// ---------------------------------------------------------------- migrate

// Shared with deployments, which run the plain-JavaScript version directly: node scripts/migrate.mjs
async function migrate() {
  await runMigrations(appUrl.toString());
}

// ---------------------------------------------------------------- seed

type Json = Record<string, unknown>;
const load = <T = Json>(name: string): T => JSON.parse(readFileSync(join(SEED, name), "utf8"));

// "+12d" / "-3d" mean days from today in Varanasi; anything else passes through.
function istToday(): Date {
  const now = new Date(Date.now() + 5.5 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
function day(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v);
  const m = /^([+-]\d+)d$/.exec(s);
  if (!m) return s;
  const d = istToday();
  d.setUTCDate(d.getUTCDate() + Number(m[1]));
  return d.toISOString().slice(0, 10);
}
function at(v: unknown, hour = 10): string | null {
  const d = day(v);
  return d ? `${d} ${String(hour).padStart(2, "0")}:00:00+05:30` : null;
}

const STAGES = ["requested", "offered", "accepted", "confirmed", "handed_over", "returned", "settled"];
const reached = (status: string, stage: string) =>
  STAGES.indexOf(status) >= STAGES.indexOf(stage) && STAGES.indexOf(stage) >= 0;

// The brand's contact details (WhatsApp, Instagram, Facebook, email) are typed in on the dashboard,
// not kept in db/seed, so re-seeding or resetting keeps whatever is already saved.
async function savedContact(c: Client): Promise<unknown> {
  try {
    const r = await c.query("select value from settings where key = 'contact'");
    return r.rows[0]?.value ?? null;
  } catch {
    return null; // no database or no settings table yet
  }
}

async function seed(kept?: unknown) {
  const c = await connect(appUrl);
  try {
    const contact = kept !== undefined ? kept : await savedContact(c);
    await c.query("begin");
    await c.query(`truncate events, availability_searches, payments, partner_settlements, vehicle_blocks,
      offers, bookings, customer_sessions, login_codes, customers, sessions, app_users, vehicles, partner_delivery_areas, partners,
      vehicle_models, areas, settings restart identity cascade`);
    await c.query("alter sequence booking_code_seq restart with 1001");

    const { areas } = load<{ areas: Json[] }>("areas.json");
    for (const a of areas) {
      await c.query("insert into areas (id, name, delivery_fee, sort_order) values ($1, $2, $3, $4)",
        [a.id, a.name, a.delivery_fee, a.sort_order]);
    }

    const { models } = load<{ models: Json[] }>("vehicle_models.json");
    for (const m of models) {
      await c.query(
        `insert into vehicle_models (id, type, name, engine_cc, transmission, spec, model_year, condition,
           price_per_day, deposit, image, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [m.id, m.type, m.name, m.engine_cc, m.transmission, m.spec, m.model_year, m.condition,
          m.price_per_day, m.deposit, m.image, m.sort_order]);
    }

    const partnerId = new Map<string, number>();
    const { partners } = load<{ partners: Json[] }>("partners.json");
    for (const p of partners) {
      const r = await c.query(
        `insert into partners (code, business_name, owner_name, phone, whatsapp, base_area_id, address, status,
           pause_reason, rental_licence_no, rental_licence_expiry, upi_id, joined_on)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
        [p.code, p.business_name, p.owner_name, p.phone, p.whatsapp, p.base_area, p.address, p.status,
          p.pause_reason ?? null, p.rental_licence_no, day(p.rental_licence_expiry), p.upi_id, day("-30d")]);
      partnerId.set(String(p.code), r.rows[0].id);
      for (const area of (p.delivery_areas as string[]) ?? []) {
        await c.query("insert into partner_delivery_areas (partner_id, area_id) values ($1, $2)", [r.rows[0].id, area]);
      }
    }
    const pid = (code: unknown) => {
      const id = partnerId.get(String(code));
      if (!id) throw new Error(`Unknown partner code "${code}"`);
      return id;
    };

    const vehicleId = new Map<string, { id: number; model: string; partner: number; net: number }>();
    const { vehicles } = load<{ vehicles: Json[] }>("vehicles.json");
    for (const v of vehicles) {
      const r = await c.query(
        `insert into vehicles (partner_id, model_id, registration_no, year, colour, condition, net_rate_per_day,
           status, insurance_expiry, puc_expiry, permit_expiry, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
        [pid(v.partner), v.model, v.registration_no, v.year, v.colour, v.condition, v.net_rate_per_day,
          v.status ?? "available", day(v.insurance_expiry), day(v.puc_expiry), day(v.permit_expiry), v.notes ?? null]);
      vehicleId.set(String(v.registration_no), {
        id: r.rows[0].id, model: String(v.model), partner: pid(v.partner), net: Number(v.net_rate_per_day),
      });
    }

    const { users } = load<{ users: Json[] }>("users.json");
    for (const u of users) {
      await c.query(
        "insert into app_users (role, name, phone, partner_id, pin_hash) values ($1, $2, $3, $4, $5)",
        [u.role, u.name, u.phone, u.partner ? pid(u.partner) : null, await hashPin(String(u.pin))]);
    }

    const { settings } = load<{ settings: Json }>("settings.json");
    for (const [key, value] of Object.entries(settings)) {
      await c.query("insert into settings (key, value) values ($1, $2)", [key, JSON.stringify(value)]);
    }
    if (contact) {
      await c.query("update settings set value = $1 where key = 'contact'", [JSON.stringify(contact)]);
      console.log("Kept the contact details already saved on the dashboard");
    }

    const { bookings } = load<{ bookings: Json[] }>("bookings.json");
    const modelById = new Map(models.map((m) => [String(m.id), m]));
    const areaById = new Map(areas.map((a) => [String(a.id), a]));
    for (const b of bookings) {
      const status = String(b.status);
      const cust = b.customer as Json;
      // One sample customer per number (several bookings share one).
      const known = await c.query("select id from customers where whatsapp = $1 limit 1", [cust.whatsapp]);
      const customer = known.rows.length
        ? await c.query("update customers set name = $2 where id = $1 returning id", [known.rows[0].id, cust.name])
        : await c.query("insert into customers (name, whatsapp) values ($1, $2) returning id", [cust.name, cust.whatsapp]);
      const model = modelById.get(String(b.model));
      if (!model) throw new Error(`Unknown model "${b.model}"`);
      const area = areaById.get(String(b.area));
      if (!area) throw new Error(`Unknown area "${b.area}"`);
      const qty = Number(b.quantity ?? 1);
      const partner = b.partner ? pid(b.partner) : null;
      const accepted = reached(status, "accepted");
      // Past rides were requested the evening before pick-up; upcoming ones half an hour ago.
      const pickupOffset = Number(String(b.pickup).slice(0, -1));
      const created = pickupOffset < 0
        ? at(`${pickupOffset - 1}d`, 18)
        : new Date(Date.now() - 30 * 60_000).toISOString();

      const row = await c.query(
        `insert into bookings (customer_id, model_id, quantity, pickup_date, return_date, delivery, area_id, address,
           notes, status, partner_id, price_per_day, delivery_fee, deposit_amount, cancel_reason, created_at,
           confirmed_at, handed_over_at, returned_at, cancelled_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         returning id, code, rental_amount`,
        [customer.rows[0].id, model.id, qty, day(b.pickup), day(b.return), b.delivery, area.id, b.address ?? null,
          b.notes ?? null, status, accepted ? partner : null, model.price_per_day,
          b.delivery === "delivery" ? Number(area.delivery_fee) * 2 * qty : 0, Number(model.deposit) * qty, b.cancel_reason ?? null,
          created,
          reached(status, "confirmed") ? created : null,
          reached(status, "handed_over") ? at(b.pickup, 10) : null,
          reached(status, "returned") ? at(b.return, 10) : null,
          status === "cancelled" ? created : null]);
      const booking = row.rows[0];
      const log = (action: string, actor = "system", detail: Json = {}) =>
        c.query("insert into events (at, actor, entity, entity_id, action, detail) values ($1, $2, 'booking', $3, $4, $5)",
          [created, actor, String(booking.id), action, JSON.stringify(detail)]);
      await log("requested", "visitor", { source: "website" });

      const regs = (b.vehicles as string[]) ?? [];
      const vs = regs.map((reg) => {
        const v = vehicleId.get(reg);
        if (!v) throw new Error(`Unknown vehicle "${reg}"`);
        if (v.model !== model.id || v.partner !== partner) throw new Error(`${reg} is not a ${model.id} of partner ${b.partner}`);
        return v;
      });

      if (reached(status, "offered") && partner) {
        const pending = status === "offered";
        const minutes = Number(b.offer_minutes_left ?? 14);
        const offer = await c.query(
          `insert into offers (booking_id, partner_id, status, rank_rule, sent_at, expires_at, answered_at)
           values ($1, $2, $3, 'margin', $4, $5, $6) returning id`,
          [booking.id, partner, pending ? "pending" : "accepted",
            pending ? new Date(Date.now() - 60_000) : created,
            pending ? new Date(Date.now() + minutes * 60_000) : created,
            pending ? null : created]);
        await log("offered", "admin", { partner: b.partner });
        if (!pending) await log("accepted", "partner", { partner: b.partner });
        for (const v of vs) {
          await c.query(
            `insert into vehicle_blocks (vehicle_id, kind, during, booking_id, offer_id, expires_at)
             values ($1, $2, daterange($3::date, $4::date, '[]'), $5, $6, $7)`,
            [v.id, pending ? "hold" : "booking", day(b.pickup), day(b.return), booking.id, offer.rows[0].id,
              pending ? new Date(Date.now() + minutes * 60_000) : null]);
        }
      }
      if (reached(status, "confirmed")) await log("confirmed", "admin");
      if (reached(status, "handed_over")) await log("handed_over", "partner");
      if (reached(status, "handed_over")) {
        await c.query(
          "insert into payments (booking_id, kind, amount, method, reference, received_at) values ($1, 'rental', $2, 'upi', $3, $4)",
          [booking.id, booking.rental_amount, `SAMPLE-UPI-${booking.code}`, at(b.pickup, 10)]);
      }
      if (reached(status, "returned")) {
        await log("returned", "partner");
        const st = (b.settlement as Json) ?? {};
        const days = Math.max(1, (Date.parse(day(b.return)!) - Date.parse(day(b.pickup)!)) / 86_400_000);
        const share = vs.reduce((s, v) => s + v.net * days, 0);
        await c.query(
          `insert into partner_settlements (booking_id, partner_id, rental_amount, partner_share, status, paid_on, reference)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [booking.id, partner, booking.rental_amount, share, st.status ?? "due", day(st.paid_on), st.reference ?? null]);
      }
      if (status === "settled") await log("settled", "admin");
      if (status === "cancelled") await log("cancelled", "visitor", { reason: b.cancel_reason ?? null });
    }

    await c.query("commit");
    const counts = await c.query(`select
      (select count(*) from areas) areas, (select count(*) from vehicle_models) models,
      (select count(*) from partners) partners, (select count(*) from vehicles) vehicles,
      (select count(*) from app_users) users, (select count(*) from bookings) bookings,
      (select count(*) from offers) offers, (select count(*) from vehicle_blocks) blocks,
      (select count(*) from partner_settlements) settlements`);
    console.log("Seeded from db/seed:", counts.rows[0]);
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

// ---------------------------------------------------------------- reset

async function reset() {
  let contact: unknown = null;
  try {
    const c = await connect(appUrl);
    try {
      contact = await savedContact(c);
    } finally {
      await c.end();
    }
  } catch {
    // the database doesn't exist yet
  }
  const admin = await connect(adminUrl);
  try {
    await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()", [APP_DB]);
    await admin.query(`drop database if exists ${ident(APP_DB)}`);
    console.log(`Dropped database ${APP_DB}`);
  } finally {
    await admin.end();
  }
  await setup();
  await migrate();
  await seed(contact);
}

const commands: Record<string, () => Promise<void>> = { setup, migrate, seed, reset };
const cmd = process.argv[2];
if (!cmd || !commands[cmd]) {
  console.error("Use: tsx scripts/db.ts setup | migrate | seed | reset");
  process.exit(1);
}

// seed and reset wipe every table and load the sample logins (whose PINs are in the README), so
// they only run against a database on this computer. ALLOW_SEED=1 overrides, for a throwaway
// test database elsewhere. Never point this at the live database.
if ((cmd === "seed" || cmd === "reset") && process.env.ALLOW_SEED !== "1") {
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(appUrl.hostname);
  if (!local || process.env.NODE_ENV === "production") {
    console.error(
      `Refusing to ${cmd}: DATABASE_URL points at ${appUrl.hostname}, not a database on this computer.\n` +
        "This would wipe it and add the sample logins. For a throwaway test database, set ALLOW_SEED=1.",
    );
    process.exit(1);
  }
}
commands[cmd]().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
