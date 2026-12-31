// npm run doctor: checks a local setup step by step and says what to fix.
// Safe to run any time: it only reads. Never prints passwords.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

let problems = 0;
const ok = (m: string) => console.log(`  OK    ${m}`);
const bad = (m: string, fix: string) => {
  problems++;
  console.log(`  FIX   ${m}\n        → ${fix}`);
};

async function main() {
  console.log("Kashi Locals setup check\n");

  const [major, minor] = process.versions.node.split(".").map(Number);
  // Next.js needs 20.9+; a few lint tools ask for 22.18+ but the site runs without them.
  if (major > 20 || (major === 20 && minor >= 9)) ok(`Node.js ${process.versions.node}`);
  else bad(`Node.js ${process.versions.node} is too old`, "Install the current LTS (22 or newer) from nodejs.org");

  const hasTsx = existsSync(resolve("node_modules/.bin/tsx.cmd")) || existsSync(resolve("node_modules/.bin/tsx"));
  if (existsSync(resolve("node_modules/next")) && hasTsx) ok("Packages installed");
  else bad("Packages are not installed", "Run: npm install   (in the folder that has package.json)");

  const envFile = resolve(".env.local");
  if (!existsSync(envFile)) {
    if (existsSync(resolve(".env.local.txt"))) bad(".env.local is saved as .env.local.txt", "Rename it to .env.local (Notepad added .txt)");
    else bad("No .env.local file", "Copy .env.example to .env.local and fill in the passwords");
    return;
  }
  process.loadEnvFile(envFile);
  ok(".env.local found");

  const url = process.env.DATABASE_URL;
  if (!url) return bad("DATABASE_URL is missing in .env.local", "Add it as in .env.example");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return bad("DATABASE_URL is not a valid address", "Check it; if the password has @ : / # in it, choose a simpler password");
  }
  if (/CHOOSE_A_PASSWORD|YOUR_POSTGRES_PASSWORD/.test(url + (process.env.DATABASE_ADMIN_URL ?? ""))) {
    bad(".env.local still has the example passwords", "Replace CHOOSE_A_PASSWORD and YOUR_POSTGRES_PASSWORD");
  }

  const c = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    ok(`Connected to database "${parsed.pathname.slice(1)}" as ${decodeURIComponent(parsed.username)} on ${parsed.host}`);
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === "ECONNREFUSED") bad("PostgreSQL is not running", "Start it (Windows: Services → postgresql-x64-… → Start), or on this laptop: npm run db:start");
    else if (e.code === "28P01") bad("The password in DATABASE_URL is wrong", "Run npm run db:setup again: it sets kashi_app's password from .env.local");
    else if (e.code === "3D000") bad("The kashi_local database does not exist", "Run: npm run db:setup");
    else bad(`Could not connect: ${e.message}`, "Check DATABASE_URL in .env.local");
    return;
  }
  try {
    const v = (await c.query("show server_version")).rows[0].server_version as string;
    if (parseInt(v, 10) >= 14) ok(`PostgreSQL ${v}`);
    else bad(`PostgreSQL ${v} is old`, "Install PostgreSQL 16 or newer");

    const mig = await c.query("select name from schema_migrations order by name").catch(() => null);
    if (!mig) return bad("No tables yet", "Run: npm run db:migrate");
    ok(`Migrations applied: ${mig.rows.map((r) => r.name).join(", ")}`);

    const n = (await c.query(`select (select count(*) from areas where is_active)::int areas,
      (select count(*) from vehicle_models where is_active)::int models, (select count(*) from vehicles)::int vehicles,
      (select count(*) from app_users where role = 'admin' and is_active)::int admins`)).rows[0];
    if (n.areas && n.models) ok(`${n.areas} areas, ${n.models} vehicle models, ${n.vehicles} vehicles`);
    else bad("No areas or vehicle models in the database (this is why area names don't show)", "Run: npm run db:seed");
    if (n.admins) ok(`${n.admins} admin login(s)`);
    else bad("No admin login", "Run npm run db:seed (sample data) or npm run admin:create");
  } finally {
    await c.end();
  }

  // Informational SMTP status (never prints passwords).
  const smtpUser = (process.env.SMTP_USER ?? "").trim();
  const smtpPass = (process.env.SMTP_PASS ?? "").trim();
  if (smtpUser && smtpPass && !/YOUR_GMAIL_ADDRESS|YOUR_16_CHAR_APP_PASSWORD/.test(smtpUser + smtpPass)) {
    ok(`SMTP configured for ${smtpUser} (${process.env.SMTP_HOST || "smtp.gmail.com"}:${process.env.SMTP_PORT || "587"})`);
  } else {
    console.log("  INFO  SMTP not configured yet (email OTP falls back to console in dev; run npm run mail:test once set)");
  }

  const waToken = (process.env.WHATSAPP_TOKEN ?? "").trim();
  const waPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
  if (waToken && waPhoneId) {
    ok(`WhatsApp Cloud API configured (phone ID ${waPhoneId})`);
  } else {
    console.log("  INFO  WhatsApp Cloud API not configured yet (manual wa.me links work; set WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID for automated sends)");
  }
}

main()
  .catch((e) => bad(`Unexpected error: ${(e as Error).message}`, "Send this message to the Kashi Locals team"))
  .finally(() => {
    console.log(problems ? `\n${problems} thing(s) to fix.` : "\nAll good. Start the site with: npm run dev");
    process.exit(problems ? 1 : 0);
  });
