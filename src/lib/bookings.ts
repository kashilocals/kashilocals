import type { PoolClient } from "pg";
import { CONDITION_LABEL, checkTripDates } from "./catalog";
import { one, pool, q, tx } from "./db";
import {
  adminNewBookingEmailTemplate,
  bookingConfirmedEmailTemplate,
  bookingReceivedEmailTemplate,
  bookingStatusEmailTemplate,
} from "./email-templates";
import { DOCUMENT_LABEL, documentsVerified, requestDocuments, saveDocument, type UploadedDocument } from "./documents";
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
  request_id: number | null;
  documents_required: boolean;
  documents_verified: number;
  documents_rejected: number;
  pickup_time: string;
  return_time: string;
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const dmy = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
// '18 Jan, 10:00 to 20 Jan, 10:00' for a booking line.
const tripWhen = (b: { pickup_date: string; return_date: string; pickup_time: string; return_time: string }) =>
  `${dmy(b.pickup_date)}, ${b.pickup_time} to ${dmy(b.return_date)}, ${b.return_time}`;

// ---------------------------------------------------------------- new requests from the website

type Model = { id: string; name: string; price_per_day: number; deposit: number };

// A visitor's request from the website: one or more models (each with how many), one trip, and
// their Aadhaar card and driving licence. Every model becomes its own booking line, so each line is
// offered, accepted and paid out as before, and different partners can take different lines.
export async function createRequest(input: {
  visitorId?: number;
  lines: { model: string; quantity: number }[];
  from: string;
  to: string;
  fromTime: string;
  toTime: string;
  delivery: "delivery" | "pickup";
  area: string;
  address: string;
  notes: string;
  name: string;
  whatsapp: string;
  email?: string;
  documents: { aadhaar: UploadedDocument; driving_licence: UploadedDocument };
}) {
  checkTripDates(input.from, input.to, input.fromTime, input.toTime);
  const created = await tx(async (c) => {
    await c.query("select release_expired_holds()");
    const models = await q<Model>(
      "select id, name, price_per_day, deposit from vehicle_models where id = any($1::text[]) and is_active",
      [input.lines.map((l) => l.model)],
      c,
    );
    const modelById = new Map(models.map((m) => [m.id, m]));
    if (input.lines.some((l) => !modelById.has(l.model))) throw bad("Choose your scooters or motorcycles from the list.");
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

    // The documents belong to the whole request: one Aadhaar and one licence, whatever the lines.
    const request = await one<{ id: number }>("insert into requests (customer_id) values ($1) returning id", [customer!.id], c);
    await saveDocument(c, request!.id, "aadhaar", input.documents.aadhaar);
    await saveDocument(c, request!.id, "driving_licence", input.documents.driving_licence);

    // "Bring it to me" is a round trip for every vehicle: dropped off at the start and collected at
    // the end. areas.delivery_fee is the one-way fare for one vehicle, so a line pays 2 x fare x vehicles.
    const lineFee = (quantity: number) => (input.delivery === "delivery" ? area.delivery_fee * 2 * quantity : 0);
    const deliveryFee = input.lines.reduce((n, l) => n + lineFee(l.quantity), 0);
    const lines: {
      id: number;
      code: string;
      rental_amount: number;
      total_amount: number;
      days: number;
      status: "requested" | "waitlisted";
      model: Model;
      quantity: number;
      deposit: number;
    }[] = [];
    for (const line of input.lines) {
      const model = modelById.get(line.model)!;
      // Requests for something nobody has free still come in: the team waitlists them and tells
      // the visitor on WhatsApp, and the request still counts as demand.
      const stock = await one<{ max_from_one_partner: number }>(
        "select max_from_one_partner from model_availability($1, $2, $3, $4) where model_id = $5",
        [input.from, input.to, input.area, input.delivery, model.id],
        c,
      );
      const status: "requested" | "waitlisted" = (stock?.max_from_one_partner ?? 0) >= line.quantity ? "requested" : "waitlisted";
      const deposit = model.deposit * line.quantity;
      const b = await one<{ id: number; code: string; rental_amount: number; total_amount: number; days: number }>(
        `insert into bookings (customer_id, model_id, quantity, pickup_date, return_date, delivery, area_id, address,
           notes, status, price_per_day, delivery_fee, deposit_amount, source, request_id, documents_required,
           pickup_time, return_time)
         values ($1, $2, $3, $4, $5, $6, $7, nullif($8, ''), nullif($9, ''), $10, $11, $12, $13, 'website', $14, true, $15, $16)
         returning id, code, rental_amount, total_amount, days`,
        [
          customer!.id,
          model.id,
          line.quantity,
          input.from,
          input.to,
          input.delivery,
          area.id,
          input.delivery === "delivery" ? input.address : "",
          input.notes,
          status,
          model.price_per_day,
          lineFee(line.quantity),
          deposit,
          request!.id,
          input.fromTime,
          input.toTime,
        ],
        c,
      );
      await logEvent(c, VISITOR, "booking", b!.id, "requested", {
        source: "website",
        in_stock: status === "requested",
        ...(input.lines.length > 1 ? { lines: input.lines.length } : {}),
      });
      lines.push({ ...b!, status, model, quantity: line.quantity, deposit });
    }
    return { lines, area, deliveryFee, customer: customer! };
  });

  const requested = created.lines.filter((l) => l.status === "requested").map((l) => l.id);
  if (requested.length) await autoOffer(requested);

  const codes = created.lines.map((l) => l.code).join(", ");
  const status: "requested" | "waitlisted" = created.lines.some((l) => l.status === "waitlisted") ? "waitlisted" : "requested";
  const rideLabel = created.lines.map((l) => `${l.quantity} × ${l.model.name}`).join(", ");
  const rental = created.lines.reduce((n, l) => n + l.rental_amount, 0);
  const total = created.lines.reduce((n, l) => n + l.total_amount, 0);
  const deposit = created.lines.reduce((n, l) => n + l.deposit, 0);
  const days = created.lines[0].days;

  // Send booking request email(s) via Gmail SMTP (best-effort so mail issues never break bookings).
  const base = appBaseUrl();
  const emailData = {
    code: codes,
    customerName: input.name,
    modelName: created.lines[0].model.name,
    quantity: created.lines.reduce((n, l) => n + l.quantity, 0),
    rideLabel,
    pickupDate: input.from,
    returnDate: input.to,
    pickupTime: input.fromTime,
    returnTime: input.toTime,
    days,
    delivery: input.delivery,
    areaName: created.area.name,
    address: input.delivery === "delivery" ? input.address : null,
    notes: input.notes || null,
    rentalAmount: rental,
    deliveryFee: created.deliveryFee,
    totalAmount: total,
    depositAmount: deposit,
    status,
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
  const several = created.lines.length > 1 || created.lines[0].quantity > 1;
  const message = [
    `Hello Kashi Locals, I'd like to book (request ${codes}):`,
    ...created.lines.map((l) => `${l.quantity} × ${l.model.name}`),
    `${dmy(input.from)}, ${input.fromTime} to ${dmy(input.to)}, ${input.toTime} (${days} day${days > 1 ? "s" : ""})`,
    input.delivery === "delivery"
      ? `Bring ${several ? "them" : "it"} to: ${input.address}, ${created.area.name}`
      : `I'll collect ${several ? "them" : "it"}, staying near ${created.area.name}`,
    `Name: ${input.name}`,
    `My Aadhaar card and driving licence are uploaded with the request.`,
    input.notes ? `Note: ${input.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    code: codes,
    status,
    lines: created.lines.map((l) => ({
      code: l.code,
      status: l.status,
      model: l.model.name,
      quantity: l.quantity,
      total: l.total_amount,
    })),
    total,
    days,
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
  const documents = await requestDocuments(booking.request_id);
  // The other vehicles the visitor asked for in the same request (each is its own booking).
  const siblings = booking.request_id
    ? await q<{ id: number; code: string; status: string; quantity: number; model_name: string }>(
        `select k.id, k.code, k.status, k.quantity, m.name as model_name
           from bookings k join vehicle_models m on m.id = k.model_id
          where k.request_id = $1 and k.id <> $2 order by k.id`,
        [booking.request_id, id],
      )
    : [];
  return {
    booking,
    candidates,
    history,
    payments,
    settlement,
    documents,
    siblings,
    confirmationUrl: ["accepted", "confirmed"].includes(booking.status) ? confirmationLink(booking) : null,
  };
}

// The visitor's confirmation comes from Kashi Locals and never names the partner.
export function confirmationLink(b: BookingRow) {
  if (!b.customer_whatsapp) return null;
  const name = (b.customer_name ?? "there").split(" ")[0];
  const lines = [
    `Namaste ${name}, your Kashi Locals ride is confirmed (${b.code}).`,
    `${b.quantity} × ${b.model_name}, ${tripWhen(b)} (${b.days} day${b.days > 1 ? "s" : ""}).`,
    b.delivery === "delivery" ? `We'll bring it to: ${b.address}.` : `Collect it near ${b.area_name}; we'll send the exact spot.`,
    `Total ${inr(b.total_amount)}, paid by UPI at handover. Refundable deposit ${inr(b.deposit_amount)}.`,
    "Please bring your original Aadhaar card and driving licence to pick-up and drop-off. Helmets are included.",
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
    const b = await one<{
      status: string;
      partner_id: number | null;
      rental_amount: number;
      days: number;
      total_amount: number;
      request_id: number | null;
      documents_required: boolean;
    }>(
      "select status, partner_id, rental_amount, days, total_amount, request_id, documents_required from bookings where id = $1 for update",
      [id],
      c,
    );
    if (!b) throw notFound("Booking not found");
    if (actor.partnerId && b.partner_id !== actor.partnerId) throw notFound("Booking not found");
    if (!FROM[step].includes(b.status)) {
      throw conflict(`This booking is ${b.status.replace("_", " ")}, so it can't be marked ${TO[step].replace("_", " ")}.`);
    }
    // The visitor's ID is checked before the ride is promised to them.
    if (step === "confirm" && b.documents_required && !(await documentsVerified(b.request_id, c))) {
      throw conflict(`Verify the visitor's ${DOCUMENT_LABEL.aadhaar} and ${DOCUMENT_LABEL.driving_licence.toLowerCase()} before confirming.`);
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
        pickupTime: b.pickup_time,
        returnTime: b.return_time,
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
        dates: tripWhen(b),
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
