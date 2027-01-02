// Runs after `next build` (npm "postbuild"): puts the photos and browser files next to the
// self-contained server in .next/standalone, so `node .next/standalone/server.js` serves everything.
// Also removes any .env file Next.js copied there, so passwords never end up in a release.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const out = join(".next", "standalone");
if (!existsSync(out)) {
  console.log("No .next/standalone folder (output: 'standalone' is off); nothing to do.");
  process.exit(0);
}
cpSync("public", join(out, "public"), { recursive: true });
cpSync(join(".next", "static"), join(out, ".next", "static"), { recursive: true });
cpSync(join("db", "migrations"), join(out, "db", "migrations"), { recursive: true });
// Only what `npm run db:base` reads; the sample logins in users.json stay out of a release.
for (const f of ["areas.json", "vehicle_models.json", "settings.json"]) cpSync(join("db", "seed", f), join(out, "db", "seed", f));
for (const f of ["migrate.mjs", "prod-setup.mjs"]) cpSync(join("scripts", f), join(out, "scripts", f));
for (const f of readdirSync(out)) if (f.startsWith(".env")) rmSync(join(out, f));
console.log("Standalone server ready in .next/standalone (start it with: node server.js)");
