// Loads .env.local for the command-line scripts (Next.js loads it on its own for the app).
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const file = resolve(process.cwd(), ".env.local");
if (existsSync(file)) process.loadEnvFile(file);
