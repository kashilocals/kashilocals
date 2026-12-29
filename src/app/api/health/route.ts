import { pool } from "@/lib/db";
import { connection } from "next/server";

// GET /api/health: lightweight liveness/readiness check for hosting platforms (Render, Docker, uptime monitors).
export async function GET() {
  await connection();
  try {
    await pool.query("select 1");
    return Response.json({ ok: true, db: "ok" }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, db: "error" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

