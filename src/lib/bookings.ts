import type { PoolClient } from "pg";
import { CONDITION_LABEL, checkTripDates } from "./catalog";
import { one, pool, q, tx } from "./db";
import {
  adminNewBookingEmailTemplate,
  bookingConfirmedEmailTemplate,
  bookingReceivedEmailTemplate,
  bookingStatusEmailTemplate,
} from "./email-templates";
import { bookingHistory, logEvent, VISITOR, type Actor } from "./events";
import { ApiError, bad, conflict, notFound } from "./http";
import { adminNotifyEmail, appBaseUrl, sendMailSafe } from "./mail";
import { autoOffer, rankPartners, withdrawOffers } from "./offers";
import { getSettings } from "./settings";
import { sendWhatsAppBookingConfirmationSafe } from "./whatsapp";

export type BookingRow = {
  id: number;
  code: string;
  status: string;
  created_at: string;
  pickup_date: string;
  return_date: string;
  days: number;
  quantity: number;
  delivery: "delivery" | "pickup";
  area_id: string;
  area_name: string;
  address: string | null;
  notes: string | null;
  model_id: string;
  model_name: string;
  vehicle_type: "scooter" | "motorcycle";
  price_per_day: number;
  rental_amount: number;
  delivery_fee: number;
  total_amount: number;
  deposit_amount: number;
  customer_name: string | null;
  customer_whatsapp: string | null;
  customer_email: string | null;
  partner_id: number | null;
  partner_code: string | null;
  partner_name: string | null;
  pending_offer_id: number | null;
  offered_partner_id: number | null;
  offered_partner_name: string | null;
  offer_expires_at: string | null;
  vehicles: string[];
  overdue: boolean;
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const dmy = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

// ---------------------------------------------------------------- new requests from the website

export async function createBooking(input: {
  visitorId?: number;
  model: string;
  quantity: number;
  from: string;
  to: string;
  delivery: "delivery" | "pickup";
  area: string;
  address: string;
  notes: string;
  name: string;
  whatsapp: string;
  email?: string;
}) {
  checkTripDates(input.from, input.to);
  const created = await tx(async (c) => {
    await c.query("select release_expired_holds()");
    const model = await one<{ id: string; name: string; price_per_day: number; deposit: number }>(
      "select id, name, price_per_day, deposit from vehicle_models where id = $1 and is_active",
      [input.model],
      c,
    );
    if (!model) throw bad("Choose a scooter or motorcycle from the list.");
    const area = await one<{ id: string; name: string; delivery_fee: number }>(
      "select id, name, delivery_fee from areas where id = $1 and is_active",
      [input.area],
      c,
    );
    if (!area) throw bad("Choose where you're staying from the list.");

    let customer: { id: number; whatsapp: string | null; email: string | null } | null = null;
    if (input.visitorId) {
      const existing = await one<{ id: number; whatsapp: string | null; email: string | null }>(
        "select id, whatsapp, email::text as email from customers where id = $1 for update",
        [input.visitorId],
        c,
      );
      if (!existing) throw new ApiError(401, "Please log in to send your request.");
      const finalWhatsapp = existing.whatsapp ?? (input.whatsapp || null);
      const finalEmail = existing.email ?? (input.email || null);
      if (!finalWhatsapp) throw bad("Enter your WhatsApp number so we can confirm your ride.");
      try {
        customer = await one<{ id: number; whatsapp: string | null; email: string | null }>(
          `update customers
              set name = $2, whatsapp = $3, email = nullif($4, '')
            where id = $1
            returning id, whatsapp, email::text as email`,
          [existing.id, input.name, finalWhatsapp, finalEmail ?? ""],
          c,
        );
      } catch (err) {
        if ((err as { code?: string }).code === "23505") {
          const detail = (err as { detail?: string }).detail ?? "";
          if (/email/i.test(detail)) {
            throw conflict("That email address is already linked to another account. Log in with that email instead.");
          }
          throw conflict("That WhatsApp number is already linked to another account. Log in with that number instead.");
        }
        throw err;
      }
    } else {
      customer = await one<{ id: number; whatsapp: string | null; email: string | null }>(
        `insert into customers (name, whatsapp, email) values ($1, $2, nullif($3, ''))
         on conflict (whatsapp) do update set name = excluded.name, email = coalesce(excluded.email, customers.email)
         returning id, whatsapp, email::text as email`,
        [input.name, input.whatsapp, input.email ?? ""],
        c,
      );
    }

    // Requests for something nobody has free still come in: the team waitlists them and tells
    // the visitor on WhatsApp, and the request still counts as demand.
    const stock = await one<{ max_from_one_partner: number }>(
      "select max_from_one_partner from model_availability($1, $2, $3, $4) where model_id = $5",
      [input.from, input.to, input.area, input.delivery, input.model],
      c,
    );
    const status: "requested" | "waitlisted" = (stock?.max_from_one_partner ?? 0) >= input.quantity ? "requested" : "waitlisted";
    const deliveryFee = input.delivery === "delivery" ? area.delivery_fee : 0;
    const b = await one<{ id: number; code: string; rental_amount: number; total_amount: number; days: number }>(
      `insert into bookings (customer_id, model_id, quantity, pickup_date, return_date, delivery, area_id, address,
         notes, status, price_per_day, delivery_fee, deposit_amount, source)
       values ($1, $2, $3, $4, $5, $6, $7, nullif($8, ''), nullif($9, ''), $10, $11, $12, $13, 'website')
       returning id, code, rental_amount, total_amount, days`,
      [
        customer!.id,
        model.id,
        input.quantity,
        input.from,
        input.to,
        input.delivery,
        area.id,
        input.delivery === "delivery" ? input.address : "",
        input.notes,
        status,
        model.price_per_day,
        deliveryFee,
        model.deposit * input.quantity,
      ],
      c,
    );
    await logEvent(c, VISITOR, "booking", b!.id, "requested", { source: "website", in_stock: status === "requested" });
    return { ...b!, status, model, area, deliveryFee, customer: customer! };
  });

  if (created.status === "requested") await autoOffer([created.id]);

  // Send booking request email(s) via Gmail SMTP (best-effort so mail issues never break bookings).
  const base = appBaseUrl();
  const emailData = {
    code: created.code,
    customerName: input.name,
    modelName: created.model.name,
    quantity: input.quantity,
    pickupDate: input.from,
    returnDate: input.to,
    days: created.days,
    delivery: input.delivery,
    areaName: created.area.name,
    address: input.delivery === "delivery" ? input.address : null,
    notes: input.notes || null,
    rentalAmount: created.rental_amount,
    deliveryFee: created.deliveryFee,
    totalAmount: created.total_amount,
    depositAmount: created.model.deposit * input.quantity,
    status: created.status,
    accountUrl: `${base}/account`,
  };
  if (created.customer.email) {
    const tpl = bookingReceivedEmailTemplate(emailData);
    await sendMailSafe({ to: created.customer.email, ...tpl });
  }
  const notifyTo = adminNotifyEmail();
  if (notifyTo) {
    const adminTpl = adminNewBookingEmailTemplate({
      ...emailData,
      customerPhone: created.customer.whatsapp,
      customerEmail: created.customer.email,
      adminUrl: `${base}/admin`,
    });
    await sendMailSafe({ to: notifyTo, ...adminTpl });
  }

  const settings = await getSettings();
  const message = [
    `Hello Kashi Local, I'd like to book (request ${created.code}):`,
    `${input.quantity} × ${created.model.name}`,
    `${dmy(input.from)} to ${dmy(input.to)} (${created.days} day${created.days > 1 ? "s" : ""})`,
    input.delivery === "delivery" ? `Bring it to: ${input.address}, ${created.area.name}` : `I'll collect it, staying near ${created.area.name}`,
    `Name: ${input.name}`,
    input.notes ? `Note: ${input.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    code: created.code,
    status: created.status,
    total: created.total_amount,
    days: created.days,
    emailSent: Boolean(created.customer.email),
    whatsappUrl: settings.contact.whatsapp ? `https://wa.me/${settings.contact.whatsapp}?text=${encodeURIComponent(message)}` : null,
    message,
  };
}

// ---------------------------------------------------------------- reading

export async function listBookings(filter?: { status?: string[]; partnerId?: number }) {
  return q<BookingRow>(
    `select * from booking_overview
      where ($1::text[] is null or status::text = any($1::text[]))
        and ($2::int is null or partner_id = $2 or offered_partner_id = $2)
        and (status not in ('settled', 'cancelled') or created_at > now() - interval '30 days')
      order by case status when 'requested' then 0 when 'waitlisted' then 1 when 'offered' then 2 when 'accepted' then 3
                           else 4 end, pickup_date, id`,
    [filter?.status ?? null, filter?.partnerId ?? null],
  );
}

export async function getBooking(id: number) {
  const b = await one<BookingRow>("select * from booking_overview where id = $1", [id]);
  if (!b) throw notFound("Booking not found");
  return b;
}

export async function bookingDetail(id: number) {
  await pool.query("select release_expired_holds()");
  const booking = await getBooking(id);
  const settings = await getSettings();
  const { candidates } = await rankPartners(id, settings.rank_rule);
  const history = await bookingHistory(id);
  const payments = await q("select kind, amount, method, reference, received_at from payments where booking_id = $1 order by received_at", [id]);
  const settlement = await one("select id, partner_share, commission, status, paid_on, reference from partner_settlements where booking_id = $1", [id]);
  return {
    booking,
    candidates,
    history,
    payments,
    settlement,
    confirmationUrl: ["accepted", "confirmed"].includes(booking.status) ? confirmationLink(booking) : null,
  };
}

// The visitor's confirmation comes from Kashi Local and never names the partner.
export function confirmationLink(b: BookingRow) {
  if (!b.customer_whatsapp) return null;
  const name = (b.customer_name ?? "there").split(" ")[0];
  const lines = [
    `Namaste ${name}, your Kashi Local ride is confirmed (${b.code}).`,
    `${b.quantity} × ${b.model_name}, ${dmy(b.pickup_date)} to ${dmy(b.return_date)} (${b.days} day${b.days > 1 ? "s" : ""}).`,
    b.delivery === "delivery" ? `We'll bring it to: ${b.address}.` : `Collect it near ${b.area_name}; we'll send the exact spot.`,
    `Total ${inr(b.total_amount)}, paid by UPI at handover. Refundable deposit ${inr(b.deposit_amount)}.`,
    "Please carry your driving licence. Helmets are included.",
  ];
  return `https://wa.me/${b.customer_whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`;
}

// ---------------------------------------------------------------- moving a booking along

type Step = "confirm" | "handover" | "return" | "cancel" | "waitlist" | "requeue";
const FROM: Record<Step, string[]> = {
  confirm: ["accepted"],
  handover: ["confirmed"],
  return: ["handed_over"],
  cancel: ["requested", "waitlisted", "offered", "accepted", "confirmed"],
  waitlist: ["requested"],
  requeue: ["waitlisted"],
};
const TO: Record<Step, string> = {
  confirm: "confirmed",
  handover: "handed_over",
  return: "returned",
  cancel: "cancelled",
  waitlist: "waitlisted",
  requeue: "requested",
};

export async function moveBooking(
  id: number,
  step: Step,
  actor: Actor & { partnerId?: number },
  opts: { reason?: string; paid?: boolean; method?: string; reference?: string } = {},
) {
  const out = await tx(async (c: PoolClient) => {
    const b = await one<{ status: string; partner_id: number | null; rental_amount: number; days: number; total_amount: number }>(
      "select status, partner_id, rental_amount, days, total_amount from bookings where id = $1 for update",
      [id],
      c,
    );
    if (!b) throw notFound("Booking not found");
    if (actor.partnerId && b.partner_id !== actor.partnerId) throw notFound("Booking not found");
    if (!FROM[step].includes(b.status)) {
      throw conflict(`This booking is ${b.status.replace("_", " ")}, so it can't be marked ${TO[step].replace("_", " ")}.`);
    }

    const stamp = { confirm: "confirmed_at", handover: "handed_over_at", return: "returned_at", cancel: "cancelled_at" } as Record<string, string>;
    await c.query(
      `update bookings set status = $2${stamp[step] ? `, ${stamp[step]} = now()` : ""}${step === "cancel" ? ", cancel_reason = $3" : ""} where id = $1`,
      step === "cancel" ? [id, TO[step], opts.reason ?? null] : [id, TO[step]],
    );

    if (step === "cancel") {
      await withdrawOffers(c, { bookingId: id }, actor, "booking cancelled");
      await c.query("update bookings set status = 'cancelled' where id = $1", [id]);
      await c.query("update vehicle_blocks set released_at = now() where booking_id = $1 and released_at is null", [id]);
    }
    if (step === "handover" && opts.paid) {
      await c.query(
        "insert into payments (booking_id, kind, amount, method, reference, recorded_by) values ($1, 'rental', $2, $3, $4, $5)",
        [id, b.total_amount, opts.method ?? "upi", opts.reference ?? null, actor.userId ?? null],
      );
    }
    if (step === "return") {
      // Back early: free the days that are left. Then record what the partner is owed.
      await c.query(
        `update vehicle_blocks set during = daterange(lower(during), least(upper(during), current_date + 1))
          where booking_id = $1 and kind = 'booking' and released_at is null and lower(during) <= current_date`,
        [id],
      );
      const share = await one<{ share: number }>(
        `select coalesce(sum(v.net_rate_per_day), 0)::int * $2 as share
           from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
          where b.booking_id = $1 and b.kind = 'booking' and b.released_at is null`,
        [id, b.days],
        c,
      );
      await c.query(
        `insert into partner_settlements (booking_id, partner_id, rental_amount, partner_share)
         values ($1, $2, $3, $4) on conflict (booking_id) do nothing`,
        [id, b.partner_id, b.rental_amount, share!.share],
      );
    }
    await logEvent(c, actor, "booking", id, TO[step], opts.reason ? { reason: opts.reason } : {});
    return { status: TO[step] };
  });
  if (step === "requeue") await autoOffer([id]);
  if (step === "confirm" || step === "waitlist" || step === "handover" || step === "return" || step === "cancel") {
    const b = await one<BookingRow>("select * from booking_overview where id = $1", [id]);
    if (b?.customer_email) {
      const data = {
        code: b.code,
        customerName: b.customer_name ?? "there",
        modelName: b.model_name,
        quantity: b.quantity,
        pickupDate: b.pickup_date,
        returnDate: b.return_date,
        days: b.days,
        delivery: b.delivery,
        areaName: b.area_name,
        address: b.address,
        totalAmount: b.total_amount,
        depositAmount: b.deposit_amount,
        accountUrl: `${appBaseUrl()}/account`,
        reason: opts.reason ?? null,
      };
      const tpl =
        step === "confirm"
          ? bookingConfirmedEmailTemplate(data)
          : bookingStatusEmailTemplate(data, TO[step] as "waitlisted" | "handed_over" | "returned" | "cancelled");
      await sendMailSafe({ to: b.customer_email, ...tpl });
    }
    if (step === "confirm" && b?.customer_whatsapp) {
      await sendWhatsAppBookingConfirmationSafe({
        toDigits: b.customer_whatsapp,
        code: b.code,
        customerName: (b.customer_name ?? "there").split(/\s+/)[0],
        modelName: `${b.quantity} × ${b.model_name}`,
        dates: `${dmy(b.pickup_date)} to ${dmy(b.return_date)}`,
        total: inr(b.total_amount),
      });
    }
  }
  return out;
}

export async function markSettlementPaid(settlementId: number, actor: Actor, reference?: string) {
  return tx(async (c) => {
    const s = await one<{ booking_id: number; status: string }>(
      "select booking_id, status from partner_settlements where id = $1 for update",
      [settlementId],
      c,
    );
    if (!s) throw notFound("Payout not found");
    if (s.status === "paid") throw conflict("This payout is already marked paid.");
    await c.query("update partner_settlements set status = 'paid', paid_on = current_date, reference = $2 where id = $1", [
      settlementId,
      reference ?? null,
    ]);
    await c.query("update bookings set status = 'settled' where id = $1 and status = 'returned'", [s.booking_id]);
    await logEvent(c, actor, "booking", s.booking_id, "settled", { reference: reference ?? null });
    return { bookingId: s.booking_id };
  });
}

export function describeCondition(c: keyof typeof CONDITION_LABEL) {
  return CONDITION_LABEL[c];
}

export function assertStep(step: string): Step {
  if (step in FROM) return step as Step;
  throw new ApiError(404, "Unknown action");
}
