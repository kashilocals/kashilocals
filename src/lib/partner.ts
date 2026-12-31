import { one, pool, q, tx } from "./db";
import { logEvent, type Actor } from "./events";
import { ApiError, notFound } from "./http";
import { getSettings } from "./settings";

// Everything one partner's phone shows. A partner only ever sees their own vehicles, offers made
// to them and bookings they accepted. Visitor contact details appear only once a booking is confirmed.
export async function partnerHome(partnerId: number) {
  await pool.query("select release_expired_holds()");
  const partner = await one(
    `select p.id, p.code, p.business_name, p.owner_name, p.status, p.pause_reason, p.base_area_id, p.rental_licence_expiry, p.upi_id,
            p.phone, p.whatsapp, p.email::text as email, p.address, p.rental_licence_no, p.documents_checked_on, p.joined_on,
            a.name as base_area_name,
            coalesce((select array_agg(ar.name order by ar.sort_order) from partner_delivery_areas d
                        join areas ar on ar.id = d.area_id where d.partner_id = p.id), '{}') as delivery_area_names
       from partners p join areas a on a.id = p.base_area_id
      where p.id = $1`,
    [partnerId],
  );
  if (!partner) throw notFound("Partner not found");

  const vehicles = await q(
    `select v.id, v.registration_no, v.model_id, m.name as model_name, m.type, v.year, v.colour, v.condition,
            v.status, s.status_now, s.booking_code, v.net_rate_per_day, v.insurance_expiry, v.puc_expiry, v.permit_expiry,
            (select coalesce(json_agg(json_build_object('id', b.id, 'kind', b.kind, 'from', lower(b.during),
                     'to', upper(b.during) - 1, 'note', b.note) order by lower(b.during)), '[]')
               from vehicle_blocks b
              where b.vehicle_id = v.id and b.released_at is null and b.kind in ('shop_rental', 'repair', 'personal')
                and upper(b.during) > current_date) as blocks
       from vehicles v
       join vehicle_models m on m.id = v.model_id
       join vehicle_status_now s on s.vehicle_id = v.id
      where v.partner_id = $1 and v.status <> 'retired'
      order by m.type, m.sort_order, v.registration_no`,
    [partnerId],
  );

  const offers = await q(
    `select o.id, o.expires_at, k.code, k.quantity, k.pickup_date, k.return_date, k.days, k.delivery, a.name as area_name,
            to_char(k.pickup_time, 'HH24:MI') as pickup_time, to_char(k.return_time, 'HH24:MI') as return_time,
            k.notes, m.name as model_name, m.type,
            (select coalesce(sum(v.net_rate_per_day), 0)::int * k.days
               from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
              where b.offer_id = o.id and b.kind = 'hold' and b.released_at is null) as your_share,
            (select coalesce(json_agg(json_build_object('id', v.id, 'reg', v.registration_no)), '[]')
               from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
              where b.offer_id = o.id and b.kind = 'hold' and b.released_at is null) as held,
            (select coalesce(json_agg(json_build_object('id', f.vehicle_id, 'reg', v.registration_no)), '[]')
               from free_vehicles(k.model_id, k.pickup_date, k.return_date) f join vehicles v on v.id = f.vehicle_id
              where f.partner_id = $1) as also_free
       from offers o
       join bookings k on k.id = o.booking_id
       join areas a on a.id = k.area_id
       join vehicle_models m on m.id = k.model_id
      where o.partner_id = $1 and o.status = 'pending'
      order by o.expires_at`,
    [partnerId],
  );

  const bookings = await q(
    `select k.id, k.code, k.status, k.quantity, k.pickup_date, k.return_date, k.days, k.delivery, a.name as area_name,
            to_char(k.pickup_time, 'HH24:MI') as pickup_time, to_char(k.return_time, 'HH24:MI') as return_time,
            case when k.status in ('confirmed', 'handed_over') then k.address end as address,
            k.notes, m.name as model_name,
            case when k.status in ('confirmed', 'handed_over') then c.name end as customer_name,
            case when k.status in ('confirmed', 'handed_over') then c.whatsapp end as customer_whatsapp,
            (k.status = 'handed_over' and k.return_date < current_date) as overdue,
            (select coalesce(array_agg(v.registration_no order by v.registration_no), '{}')
               from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
              where b.booking_id = k.id and b.kind = 'booking' and b.released_at is null) as vehicles,
            (select coalesce(sum(v.net_rate_per_day), 0)::int * k.days
               from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
              where b.booking_id = k.id and b.kind = 'booking' and b.released_at is null) as your_share,
            -- The visitor's ID documents, for the partner who accepted to check (never the files here).
            k.request_id, k.documents_required,
            (select coalesce(json_agg(json_build_object('kind', d.kind, 'file_name', d.file_name, 'status', d.status,
                     'reject_reason', d.reject_reason, 'uploaded_at', d.uploaded_at) order by d.kind), '[]')
               from request_documents d where d.request_id = k.request_id) as documents
       from bookings k
       join areas a on a.id = k.area_id
       join vehicle_models m on m.id = k.model_id
       join customers c on c.id = k.customer_id
      where k.partner_id = $1 and k.status in ('accepted', 'confirmed', 'handed_over')
      order by k.pickup_date, k.id`,
    [partnerId],
  );

  const earnings = await one(
    `select coalesce(sum(s.rental_amount) filter (where s.created_at > date_trunc('week', now())), 0)::int as visitors_paid_week,
            coalesce(sum(s.partner_share) filter (where s.created_at > date_trunc('week', now())), 0)::int as your_share_week,
            count(*) filter (where s.created_at > date_trunc('week', now()))::int as rides_week,
            coalesce(sum(s.partner_share) filter (where s.status = 'due'), 0)::int as payout_due,
            coalesce(sum(s.partner_share) filter (where s.status = 'paid'), 0)::int as paid_total,
            max(s.paid_on) as last_paid_on
       from partner_settlements s where s.partner_id = $1`,
    [partnerId],
  );

  // The team's WhatsApp, for the profile's "call us to change these details".
  const teamWhatsapp = (await getSettings()).contact.whatsapp || null;

  return { partner, vehicles, offers, bookings, earnings, team: { whatsapp: teamWhatsapp } };
}

async function ownVehicle(vehicleId: number, partnerId: number) {
  const v = await one<{ id: number; registration_no: string }>(
    "select id, registration_no from vehicles where id = $1 and partner_id = $2",
    [vehicleId, partnerId],
  );
  if (!v) throw notFound("Vehicle not found");
  return v;
}

// One tap: can this vehicle be offered right now? The website's counts change at once.
export async function setVehicleStatus(vehicleId: number, status: "available" | "unavailable", actor: Actor & { partnerId: number }) {
  const v = await ownVehicle(vehicleId, actor.partnerId);
  await tx(async (c) => {
    await c.query("update vehicles set status = $2 where id = $1", [vehicleId, status]);
    await logEvent(c, actor, "vehicle", vehicleId, status === "available" ? "marked_free" : "marked_busy", { reg: v.registration_no });
  });
  return { ok: true };
}

// Rented at the shop, in repair or kept for personal use on some dates, so it isn't offered twice.
export async function addBlock(
  vehicleId: number,
  input: { kind: "shop_rental" | "repair" | "personal"; from: string; to: string; note?: string },
  actor: Actor & { partnerId: number },
) {
  const v = await ownVehicle(vehicleId, actor.partnerId);
  return tx(async (c) => {
    await c.query("select release_expired_holds()");
    try {
      const r = await one<{ id: number }>(
        `insert into vehicle_blocks (vehicle_id, kind, during, note, created_by)
         values ($1, $2, daterange($3::date, $4::date, '[]'), $5, $6) returning id`,
        [vehicleId, input.kind, input.from, input.to, input.note ?? null, actor.userId ?? null],
        c,
      );
      await logEvent(c, actor, "vehicle", vehicleId, `blocked_${input.kind}`, { reg: v.registration_no, from: input.from, to: input.to });
      return { id: r!.id };
    } catch (err) {
      if ((err as { code?: string }).code === "23P01") {
        throw new ApiError(409, `${v.registration_no} is booked or held on some of those days.`);
      }
      throw err;
    }
  });
}

export async function removeBlock(blockId: number, actor: Actor & { partnerId: number }) {
  const b = await one<{ vehicle_id: number }>(
    `update vehicle_blocks b set released_at = now()
       from vehicles v
      where b.id = $1 and v.id = b.vehicle_id and v.partner_id = $2
        and b.kind in ('shop_rental', 'repair', 'personal') and b.released_at is null
      returning b.vehicle_id`,
    [blockId, actor.partnerId],
  );
  if (!b) throw notFound("Block not found");
  await logEvent(pool, actor, "vehicle", b.vehicle_id, "unblocked", { block: blockId });
  return { ok: true };
}
