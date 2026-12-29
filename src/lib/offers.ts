import type { PoolClient } from "pg";
import { one, pool, q, tx } from "./db";
import { logEvent, SYSTEM, type Actor } from "./events";
import { ApiError, conflict, notFound } from "./http";
import { getSettings, type RankRule } from "./settings";

export type Candidate = {
  partner_id: number;
  code: string;
  business_name: string;
  partner_status: "onboarding" | "live" | "paused" | "left";
  base_area_id: string;
  free_count: number;
  delivers: boolean;
  best_margin_per_day: number | null;
  acceptance_rate: number | null;
  same_area: boolean;
  tried: boolean;
  ok: boolean;
  why: string;
};

export const RULE_LABEL: Record<RankRule, string> = {
  margin: "Best margin first, then reliability, then distance",
  reliable: "Partners who accept most often first, then margin",
  near: "Partners based in the visitor's area first, then margin",
};

const ORDER: Record<RankRule, ("margin" | "reliable" | "near")[]> = {
  margin: ["margin", "reliable", "near"],
  reliable: ["reliable", "margin", "near"],
  near: ["near", "margin", "reliable"],
};

type BookingForOffer = {
  id: number;
  code: string;
  status: string;
  model_id: string;
  quantity: number;
  pickup_date: string;
  return_date: string;
  delivery: "delivery" | "pickup";
  area_id: string;
  area_name: string;
};

// Every partner, with whether they can take this booking and why not. Sorted by the rule.
export async function rankPartners(bookingId: number, rule: RankRule, db: PoolClient | typeof pool = pool) {
  const b = await one<BookingForOffer>(
    `select k.id, k.code, k.status, k.model_id, k.quantity, k.pickup_date, k.return_date, k.delivery, k.area_id, a.name as area_name
       from bookings k join areas a on a.id = k.area_id where k.id = $1`,
    [bookingId],
    db,
  );
  if (!b) throw notFound("Booking not found");
  const rows = await q<Omit<Candidate, "ok" | "why">>("select * from partner_candidates($1)", [bookingId], db);
  const short = b.area_name.split(" (")[0].split(" /")[0];
  const list: Candidate[] = rows.map((c) => {
    let why = "";
    if (c.partner_status !== "live") why = c.partner_status === "paused" ? "Paused" : "Not live yet";
    else if (c.tried) why = "Declined or didn't answer";
    else if (c.free_count < b.quantity) why = c.free_count ? `Only ${c.free_count} free for these dates` : "None free for these dates";
    else if (!c.delivers) why = `Doesn't deliver to ${short}`;
    return { ...c, ok: !why, why };
  });
  const cmp = {
    margin: (x: Candidate, y: Candidate) => (y.best_margin_per_day ?? -1) - (x.best_margin_per_day ?? -1),
    reliable: (x: Candidate, y: Candidate) => (y.acceptance_rate ?? 0.5) - (x.acceptance_rate ?? 0.5),
    near: (x: Candidate, y: Candidate) => Number(y.same_area) - Number(x.same_area),
  };
  list.sort((x, y) => Number(y.ok) - Number(x.ok) || ORDER[rule].reduce((v, k) => v || cmp[k](x, y), 0));
  return { booking: b, candidates: list };
}

// Offer a booking to a partner (the best one if none is named) and hold their vehicles
// for the offer window, so no one else is promised them meanwhile.
export async function offerBooking(bookingId: number, actor: Actor, partnerId?: number) {
  return tx(async (c) => {
    await c.query("select release_expired_holds()");
    const locked = await one<{ status: string }>("select status from bookings where id = $1 for update", [bookingId], c);
    if (!locked) throw notFound("Booking not found");
    if (!["requested", "waitlisted"].includes(locked.status)) {
      throw conflict(`This booking is ${locked.status.replace("_", " ")}, so it can't be offered.`);
    }
    const settings = await getSettings(c);
    const { booking, candidates } = await rankPartners(bookingId, settings.rank_rule, c);
    const pick = partnerId ? candidates.find((x) => x.partner_id === partnerId) : candidates.find((x) => x.ok);
    if (!pick) throw conflict("No partner has this model free for these dates. Waitlist it and tell the visitor.");
    if (pick.partner_status !== "live") throw conflict(`${pick.business_name} is paused.`);
    if (pick.free_count < booking.quantity) throw conflict(`${pick.business_name}: ${pick.why || "not enough free"}.`);

    const vehicles = await q<{ vehicle_id: number }>(
      `select vehicle_id from free_vehicles($1, $2, $3) where partner_id = $4 order by net_rate_per_day, vehicle_id limit $5`,
      [booking.model_id, booking.pickup_date, booking.return_date, pick.partner_id, booking.quantity],
      c,
    );
    const offer = await one<{ id: number; expires_at: string }>(
      `insert into offers (booking_id, partner_id, rank_rule, expires_at, sent_by)
       values ($1, $2, $3, now() + make_interval(mins => $4), $5) returning id, expires_at`,
      [bookingId, pick.partner_id, partnerId ? "manual" : settings.rank_rule, settings.offer_window_minutes, actor.userId ?? null],
      c,
    );
    for (const v of vehicles) {
      await c.query(
        `insert into vehicle_blocks (vehicle_id, kind, during, booking_id, offer_id, expires_at, created_by)
         values ($1, 'hold', daterange($2::date, $3::date, '[]'), $4, $5, $6, $7)`,
        [v.vehicle_id, booking.pickup_date, booking.return_date, bookingId, offer!.id, offer!.expires_at, actor.userId ?? null],
      );
    }
    await c.query("update bookings set status = 'offered' where id = $1", [bookingId]);
    await logEvent(c, actor, "booking", bookingId, "offered", {
      partner: pick.business_name,
      rule: partnerId ? "manual" : settings.rank_rule,
      minutes: settings.offer_window_minutes,
    });
    return { offerId: offer!.id, partner: pick.business_name, expiresAt: offer!.expires_at };
  });
}

type LockedOffer = {
  id: number;
  booking_id: number;
  partner_id: number;
  status: string;
  expires_at: string;
  quantity: number;
  model_id: string;
  pickup_date: string;
  return_date: string;
};

async function lockOffer(c: PoolClient, offerId: number, partnerId: number) {
  await c.query("select release_expired_holds()");
  const o = await one<LockedOffer>(
    `select o.id, o.booking_id, o.partner_id, o.status, o.expires_at, k.quantity, k.model_id, k.pickup_date, k.return_date
       from offers o join bookings k on k.id = o.booking_id
      where o.id = $1 for update of o, k`,
    [offerId],
    c,
  );
  if (!o || o.partner_id !== partnerId) throw notFound("Request not found");
  if (o.status === "expired") throw conflict("Time ran out on this request, so it went to another partner.");
  if (o.status !== "pending") throw conflict(`This request was already ${o.status}.`);
  return o;
}

// The partner accepts: holds become bookings on the vehicles they choose (the held ones by default).
export async function acceptOffer(offerId: number, actor: Actor & { partnerId: number }, vehicleIds?: number[]) {
  return tx(async (c) => {
    const o = await lockOffer(c, offerId, actor.partnerId);
    const held = await q<{ vehicle_id: number }>(
      "select vehicle_id from vehicle_blocks where offer_id = $1 and kind = 'hold' and released_at is null",
      [offerId],
      c,
    );
    const chosen = vehicleIds?.length ? vehicleIds : held.map((h) => h.vehicle_id);
    if (new Set(chosen).size !== o.quantity) throw new ApiError(400, `Choose ${o.quantity} vehicle${o.quantity > 1 ? "s" : ""}.`);
    const own = await q<{ id: number; registration_no: string }>(
      "select id, registration_no from vehicles where id = any($1::int[]) and partner_id = $2 and model_id = $3",
      [chosen, actor.partnerId, o.model_id],
      c,
    );
    if (own.length !== chosen.length) throw new ApiError(400, "Choose your own vehicles of the requested model.");

    await c.query("update vehicle_blocks set released_at = now() where offer_id = $1 and kind = 'hold' and released_at is null", [offerId]);
    for (const v of own) {
      await c.query(
        `insert into vehicle_blocks (vehicle_id, kind, during, booking_id, offer_id, created_by)
         values ($1, 'booking', daterange($2::date, $3::date, '[]'), $4, $5, $6)`,
        [v.id, o.pickup_date, o.return_date, o.booking_id, offerId, actor.userId ?? null],
      );
    }
    await c.query("update offers set status = 'accepted', answered_at = now() where id = $1", [offerId]);
    await c.query("update bookings set status = 'accepted', partner_id = $2 where id = $1", [o.booking_id, actor.partnerId]);
    await logEvent(c, actor, "booking", o.booking_id, "accepted", { vehicles: own.map((v) => v.registration_no) });
    return { bookingId: o.booking_id };
  });
}

export async function declineOffer(offerId: number, actor: Actor & { partnerId: number }, reason?: string) {
  const bookingId = await tx(async (c) => {
    const o = await lockOffer(c, offerId, actor.partnerId);
    await c.query("update offers set status = 'declined', answered_at = now(), decline_reason = $2 where id = $1", [offerId, reason ?? null]);
    await c.query("update vehicle_blocks set released_at = now() where offer_id = $1 and kind = 'hold' and released_at is null", [offerId]);
    await c.query("update bookings set status = 'requested' where id = $1 and status = 'offered'", [o.booking_id]);
    await logEvent(c, actor, "booking", o.booking_id, "declined", { reason: reason ?? null });
    return o.booking_id;
  });
  await autoOffer([bookingId]);
  return { bookingId };
}

// Pull back a pending offer (the partner was paused, or the booking was cancelled).
export async function withdrawOffers(c: PoolClient, where: { bookingId?: number; partnerId?: number }, actor: Actor, why: string) {
  const rows = await q<{ id: number; booking_id: number }>(
    `update offers set status = 'withdrawn', answered_at = now()
      where status = 'pending' and ($1::int is null or booking_id = $1) and ($2::int is null or partner_id = $2)
      returning id, booking_id`,
    [where.bookingId ?? null, where.partnerId ?? null],
    c,
  );
  for (const r of rows) {
    await c.query("update vehicle_blocks set released_at = now() where offer_id = $1 and released_at is null", [r.id]);
    await c.query("update bookings set status = 'requested' where id = $1 and status = 'offered'", [r.booking_id]);
    await logEvent(c, actor, "booking", r.booking_id, "offer_withdrawn", { why });
  }
  return rows.map((r) => r.booking_id);
}

// With auto-offer on, every waiting request goes to the best partner that can take it.
// Requests nobody can take stay in the queue for the team.
export async function autoOffer(bookingIds?: number[]) {
  await pool.query("select release_expired_holds()");
  const settings = await getSettings();
  if (!settings.auto_offer) return 0;
  const waiting = await q<{ id: number }>(
    `select id from bookings where status = 'requested' and ($1::int[] is null or id = any($1::int[])) order by created_at`,
    [bookingIds ?? null],
  );
  let sent = 0;
  for (const w of waiting) {
    try {
      await offerBooking(w.id, SYSTEM);
      sent++;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
    }
  }
  return sent;
}
