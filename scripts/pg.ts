// Start, stop or check the local PostgreSQL server.
//   npm run db:start | db:stop | db:status
import "./env";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const bin = process.env.PG_BIN;
const data = process.env.PG_DATA;
const log = process.env.PG_LOG;
if (!bin || !data || !log) {
  console.error("PG_BIN, PG_DATA and PG_LOG must be set in .env.local");
  process.exit(1);
}

const cmd = process.argv[2] ?? "status";
const pgCtl = join(bin, "pg_ctl.exe");
const args: Record<string, string[]> = {
  start: ["-D", data, "-l", log, "-w", "-t", "60", "start"],
  stop: ["-D", data, "-m", "fast", "-w", "stop"],
  status: ["-D", data, "status"],
};
if (!args[cmd]) {
  console.error(`Unknown command "${cmd}". Use start, stop or status.`);
  process.exit(1);
}

// On start, no pipes at all: on Windows the server inherits them and the command would never return.
// The server writes its own messages to PG_LOG.
const res = spawnSync(pgCtl, args[cmd], {
  stdio: cmd === "start" ? "ignore" : ["ignore", "pipe", "pipe"],
  encoding: "utf8",
  windowsHide: true,
});
const out = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
if (cmd === "start") {
  console.log(res.status === 0 ? "PostgreSQL started on localhost:5432." : `PostgreSQL did not start (code ${res.status}). See ${log}`);
} else if (cmd === "status") {
  console.log(res.status === 0 ? `PostgreSQL is running. ${out.split("\n")[0]}` : "PostgreSQL is not running.");
} else {
  console.log(out || `pg_ctl ${cmd} finished with code ${res.status}`);
}
process.exit(cmd === "status" ? 0 : (res.status ?? 1));
