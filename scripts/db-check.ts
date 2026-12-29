// Checks the database rules against the seed data. Run after db:seed:  npm run db:check
// Everything that changes data runs inside a transaction that is rolled back.
import "./env";
import { Client } from "pg";

let failed = 0;
function check(ok: boolean, label: string, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra !== undefined ? `  ${JSON.stringify(extra)}` : ""}`);
  if (!ok) failed++;
}

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL, options: "-c TimeZone=Asia/Kolkata" });
  await c.connect();
  const rows = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows;

  // 1. Public availability: models and counts, never a partner.
  const avail = await rows("select * from model_availability(current_date + 1, current_date + 3, 'godowlia', 'delivery')");
  const by = Object.fromEntries(avail.map((r) => [r.model_id, r]));
  check(avail.length === 6, "model_availability lists all 6 models");
  check(!Object.keys(avail[0]).some((k) => k.includes("partner_id")), "model_availability has no partner column");
  // jupiter: A's 1001 (A delivers to godowlia) is free; B's 2001 is booked today..+3, B's 2002 free. C/D don't count.
  check(by.jupiter.free_count === 2 && by.jupiter.max_from_one_partner === 1, "jupiter near Godowlia +1..+3: 2 free, 1 from one partner", by.jupiter);
  // dio: A's 1002 on a ride until +2; C's 3001 doesn't deliver. So 0 for delivery...
  check(by.dio.free_count === 0, "dio by delivery to Godowlia: none (A's is out, C doesn't deliver)", by.dio.free_count);
  const pickupDio = await rows("select free_count from model_availability(current_date + 1, current_date + 3, 'godowlia', 'pickup') where model_id = 'dio'");
  check(pickupDio[0].free_count === 1, "dio for collection: C's counts", pickupDio[0]);
  // pulsar: A's 1006 is held by a pending offer +1..+4, C's 3003 free but C doesn't deliver.
  check(by.pulsar.free_count === 0, "pulsar: the held one is not counted");

  // 2. What each vehicle is doing today.
  const now = Object.fromEntries((await rows("select registration_no, status_now from vehicle_status_now")).map((r) => [r.registration_no, r.status_now]));
  check(now["UP65 SA 1002"] === "on_ride", "1002 is on a ride", now["UP65 SA 1002"]);
  check(now["UP65 SA 2001"] === "booked", "2001 is booked from today", now["UP65 SA 2001"]);
  check(now["UP65 SA 3004"] === "busy", "3004 switched off by its partner is busy", now["UP65 SA 3004"]);
  check(now["UP65 SA 4001"] === "partner_paused", "Partner D's vehicles are paused", now["UP65 SA 4001"]);
  check(now["UP65 SA 1001"] === "free", "1001 is free", now["UP65 SA 1001"]);

  // 3. Partner ranking for the waiting request (Sophie: 2 jupiters, delivery to Godowlia, +5..+7).
  const sophie = (await rows("select id from bookings where status = 'requested' limit 1"))[0].id;
  const cand = Object.fromEntries((await rows("select * from partner_candidates($1)", [sophie])).map((r) => [r.code, r]));
  check(cand.B.free_count === 2 && cand.B.delivers, "Partner B can supply 2 jupiters and delivers to Godowlia", cand.B);
  check(cand.A.free_count === 1, "Partner A has only 1 jupiter free", cand.A.free_count);
  check(cand.D.partner_status === "paused" && cand.D.free_count === 0, "Partner D is paused and counts nothing");
  check(cand.B.best_margin_per_day === 399 - 350, "B's margin per day is price minus net rate (49)", cand.B.best_margin_per_day);

  // 4. Dashboard views.
  const score = Object.fromEntries((await rows("select * from partner_scorecard")).map((r) => [r.code, r]));
  check(score.B.payout_due === 1050, "Partner B is owed Rs 1,050 for Kavya's 2 days at 525", score.B.payout_due);
  check(score.A.payout_due === 0, "Partner A's settlement is already paid");
  const ov = await rows("select code, status, offered_partner_name, vehicles from booking_overview order by id");
  check(ov.length === 8 && ov[4].offered_partner_name === "Partner A Rentals", "booking_overview shows the pending offer", ov[4]);

  // 5. Rules that must never break (rolled back).
  await c.query("begin");
  try {
    await c.query("savepoint s1");
    let clash = "";
    try {
      const v = (await rows("select id from vehicles where registration_no = 'UP65 SA 1002'"))[0].id;
      await c.query("insert into vehicle_blocks (vehicle_id, kind, during) values ($1, 'repair', daterange(current_date, current_date + 1, '[]'))", [v]);
    } catch (e) {
      clash = (e as { code?: string }).code ?? "";
    }
    check(clash === "23P01", "a repair block over a live ride is refused (no double booking)", clash);
    await c.query("rollback to savepoint s1");

    // An offer whose 15 minutes ran out frees its vehicle and puts the booking back in the queue.
    await c.query("update offers set expires_at = now() - interval '1 minute' where status = 'pending'");
    await c.query("update vehicle_blocks set expires_at = now() - interval '1 minute' where kind = 'hold' and released_at is null");
    const n = (await rows("select release_expired_holds() as n"))[0].n;
    const riya = (await rows("select k.status, (select count(*) from vehicle_blocks b where b.booking_id = k.id and b.released_at is null)::int as live_blocks from bookings k join customers c on c.id = k.customer_id where c.name = 'Riya S.'"))[0];
    check(n === 1 && riya.status === "requested" && riya.live_blocks === 0, "expired offer: booking back to requested, hold released", { n, riya });
    const pulsar = (await rows("select free_count from model_availability(current_date + 1, current_date + 3, 'bhu', 'delivery') where model_id = 'pulsar'"))[0];
    check(pulsar.free_count === 1, "the released pulsar counts again", pulsar);

    // Prices must end in 99.
    await c.query("savepoint s2");
    let priceErr = "";
    try { await c.query("update vehicle_models set price_per_day = 650 where id = 'dio'"); } catch (e) { priceErr = (e as { code?: string }).code ?? ""; }
    check(priceErr === "23514", "a price not ending in 99 is refused", priceErr);
    await c.query("rollback to savepoint s2");

    // Delivery needs an address.
    await c.query("savepoint s3");
    let addrErr = "";
    try {
      await c.query(`insert into bookings (customer_id, model_id, quantity, pickup_date, return_date, delivery, area_id, price_per_day)
        values (1, 'dio', 1, current_date, current_date + 1, 'delivery', 'assi', 499)`);
    } catch (e) { addrErr = (e as { code?: string }).code ?? ""; }
    check(addrErr === "23514", "a delivery booking without an address is refused", addrErr);
    await c.query("rollback to savepoint s3");
  } finally {
    await c.query("rollback");
  }

  await c.end();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll database checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
