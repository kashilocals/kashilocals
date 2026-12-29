import { listBookings, type BookingRow } from "./bookings";
import { todayIST } from "./catalog";
import { pool, q } from "./db";
import { autoOffer, rankPartners } from "./offers";
import { getSettings } from "./settings";

export type Todo = {
  kind: "offer" | "confirm" | "payout" | "overdue" | "papers" | "stock" | "waitlist";
  text: string;
  bookingId?: number;
  partnerId?: number;
  settlementId?: number;
  suggestion?: { partnerId: number; name: string } | null;
  amount?: number;
};

// Everything the admin dashboard shows, in one read.
export async function adminOverview() {
  await pool.query("select release_expired_holds()");
  await autoOffer();
  const settings = await getSettings();
  const bookings = await listBookings();
  const partners = await q("select * from partner_scorecard order by code");

  const count = (s: string) => bookings.filter((b) => b.status === s).length;
  const settlementsDue = await q<{ id: number; booking_id: number; partner_id: number; partner_share: number; code: string; business_name: string }>(
    `select s.id, s.booking_id, s.partner_id, s.partner_share, k.code, p.business_name
       from partner_settlements s join bookings k on k.id = s.booking_id join partners p on p.id = s.partner_id
      where s.status = 'due' order by s.created_at`,
  );
  const stages = [
    { key: "requested", label: "Need a partner", count: count("requested") + count("waitlisted"), needsYou: true },
    { key: "offered", label: "Waiting for a partner", count: count("offered"), needsYou: false },
    { key: "accepted", label: "Ready to confirm", count: count("accepted"), needsYou: true },
    { key: "confirmed", label: "Confirmed", count: count("confirmed"), needsYou: false },
    { key: "handed_over", label: "On ride", count: count("handed_over"), needsYou: bookings.some((b) => b.overdue) },
    { key: "returned", label: "Payout due", count: settlementsDue.length, needsYou: settlementsDue.length > 0 },
  ];

  const todos: Todo[] = [];
  for (const b of bookings.filter((x) => x.status === "requested")) {
    const { candidates } = await rankPartners(b.id, settings.rank_rule);
    const best = candidates.find((c) => c.ok);
    todos.push({
      kind: "offer",
      bookingId: b.id,
      text: best
        ? `${b.code} needs a partner. Best match: ${best.business_name}`
        : `${b.code} needs a partner, but nobody has a ${b.model_name} free. Waitlist it and tell the visitor.`,
      suggestion: best ? { partnerId: best.partner_id, name: best.business_name } : null,
    });
  }
  for (const b of bookings.filter((x) => x.status === "waitlisted")) {
    todos.push({ kind: "waitlist", bookingId: b.id, text: `${b.code} is waitlisted: tell ${b.customer_name} on WhatsApp, or try again` });
  }
  for (const b of bookings.filter((x) => x.status === "accepted")) {
    let text = `${b.partner_name} accepted ${b.code}. Send the confirmation`;
    if (b.documents_required && b.documents_verified < 2) {
      text = b.documents_rejected
        ? `${b.partner_name} accepted ${b.code}. Waiting for the visitor to upload a document again`
        : `${b.partner_name} accepted ${b.code}. Check the visitor's Aadhaar and driving licence, then confirm`;
    }
    todos.push({ kind: "confirm", bookingId: b.id, text });
  }
  for (const b of bookings.filter((x) => x.overdue)) {
    todos.push({ kind: "overdue", bookingId: b.id, text: `${b.code} was due back on ${b.return_date} and isn't returned yet` });
  }
  for (const s of settlementsDue) {
    todos.push({
      kind: "payout",
      settlementId: s.id,
      bookingId: s.booking_id,
      partnerId: s.partner_id,
      amount: s.partner_share,
      text: `Pay ${s.business_name} ₹${s.partner_share.toLocaleString("en-IN")} for ${s.code}`,
    });
  }
  const today = todayIST();
  const soon = new Date(Date.parse(today) + 30 * 86_400_000).toISOString().slice(0, 10);
  for (const p of partners as { partner_id: number; business_name: string; status: string; next_paper_expiry: string | null }[]) {
    if (p.status === "live" && p.next_paper_expiry && p.next_paper_expiry <= soon) {
      const days = Math.round((Date.parse(p.next_paper_expiry) - Date.parse(today)) / 86_400_000);
      todos.push({ kind: "papers", partnerId: p.partner_id, text: `${p.business_name}: a paper expires in ${days} day${days === 1 ? "" : "s"}` });
    }
  }

  // Free scooters and motorcycles on each of the next 7 days, across live partners.
  const week = await q<{ day: string; scooters: number; motorcycles: number }>(
    `select d::date::text as day,
            coalesce(sum(a.free_count) filter (where a.type = 'scooter'), 0)::int    as scooters,
            coalesce(sum(a.free_count) filter (where a.type = 'motorcycle'), 0)::int as motorcycles
       from generate_series(current_date, current_date + 6, interval '1 day') d
       cross join lateral model_availability(d::date, d::date, null, 'pickup') a
      group by d order by d`,
  );
  for (const d of week) {
    if (d.scooters === 0 || d.motorcycles === 0) {
      const none = [d.scooters === 0 ? "scooters" : "", d.motorcycles === 0 ? "motorcycles" : ""].filter(Boolean).join(" or ");
      todos.push({ kind: "stock", text: `No ${none} free on ${d.day}` });
    }
  }

  const searches = await q<{ today: number; week: number; empty_week: number }>(
    `select count(*) filter (where searched_at::date = current_date)::int as today,
            count(*) filter (where searched_at > now() - interval '7 days')::int as week,
            count(*) filter (where searched_at > now() - interval '7 days' and models_free = 0)::int as empty_week
       from availability_searches`,
  );

  return { today, settings, stages, todos, bookings, partners, week, searches: searches[0] };
}

export type Overview = Awaited<ReturnType<typeof adminOverview>>;
export type { BookingRow };
