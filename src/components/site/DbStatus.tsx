import { connection } from "next/server";
import { one } from "@/lib/db";

// Development only: a banner across the website when the database can't be read or has no data,
// instead of quietly empty area lists and "nothing free". Never shown in production.
export async function DbStatus() {
  if (process.env.NODE_ENV === "production") return null;
  await connection();
  let problem = "";
  try {
    const r = await one<{ areas: number; models: number; vehicles: number }>(
      `select (select count(*) from areas where is_active) areas,
              (select count(*) from vehicle_models where is_active) models,
              (select count(*) from vehicles) vehicles`,
    );
    if (!r || r.areas === 0 || r.models === 0) problem = "The database has no areas or vehicle models yet. Run: npm run db:seed";
    else if (r.vehicles === 0) problem = "The database has no vehicles, so nothing will show as free. Run: npm run db:seed";
  } catch (err) {
    const msg = (err as Error).message;
    problem = `The website can't read the database (${msg}). Run: npm run doctor`;
  }
  if (!problem) return null;
  return (
    <div role="alert" style={{ position: "sticky", top: 0, zIndex: 1000, background: "#fff4d6", color: "#5a3a00", borderBottom: "1px solid #e8c770", padding: "10px 16px", font: "600 14px/1.4 system-ui, sans-serif" }}>
      Local setup problem (only shown while testing): {problem}
    </div>
  );
}
