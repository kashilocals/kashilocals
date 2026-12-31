import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { setPartnerStatus } from "./admin";
import { clearLoginLock } from "./auth";
import { one, pool, q, tx, type Db } from "./db";
import { logEvent, type Actor } from "./events";
import { bad, conflict, notFound } from "./http";
import { autoOffer, withdrawOffers } from "./offers";
import { hashPin } from "./password";
import type { newVendorInput, vehicleInput, vendorInput } from "./validate";

// Vendors ("partners" in the database) are registered by the Kashi Locals team. Each gets a login
// (role 'partner') with a temporary PIN that is shown to the team once and must be changed at first login.

export type VendorFields = z.infer<typeof vendorInput>;
export type NewVendorFields = z.infer<typeof newVendorInput>;
export type VehicleFields = z.infer<typeof vehicleInput>;

// ---------------------------------------------------------------- reads

export async function listVendors() {
  return q(
    `select p.id, p.code, p.business_name, p.owner_name, p.phone, p.status, p.pause_reason,
            p.base_area_id, a.name as base_area_name, p.rental_licence_expiry, p.documents_checked_on, p.joined_on,
            count(v.id) filter (where v.status = 'available')::int as vehicles_live,
            count(v.id) filter (where v.status <> 'retired')::int as vehicles_total,
            u.last_login_at, coalesce(u.must_change_pin, false) as must_change_pin, (u.id is not null) as has_login
       from partners p
       join areas a on a.id = p.base_area_id
       left join vehicles v on v.partner_id = p.id
       left join app_users u on u.partner_id = p.id and u.role = 'partner'
      group by p.id, a.name, u.id
      order by (p.status = 'left'), length(p.code), p.code`,
  );
}

export async function vendorDetail(id: number) {
  const vendor = await one(
    `select p.id, p.code, p.business_name, p.owner_name, p.phone, p.whatsapp, p.email::text as email, p.address,
            p.base_area_id, p.status, p.pause_reason, p.rental_licence_no, p.rental_licence_expiry, p.upi_id,
            p.joined_on, p.notes, p.documents_checked_on,
            coalesce((select array_agg(d.area_id order by ar.sort_order) from partner_delivery_areas d
                        join areas ar on ar.id = d.area_id where d.partner_id = p.id), '{}') as delivery_areas,
            u.id as user_id, u.last_login_at, coalesce(u.must_change_pin, false) as must_change_pin,
            coalesce(u.is_active, false) as login_active
       from partners p
       left join app_users u on u.partner_id = p.id and u.role = 'partner'
      where p.id = $1`,
    [id],
  );
  if (!vendor) throw notFound("Vendor not found");
  const vehicles = await q(
    `select v.id, v.model_id, m.name as model_name, m.type, m.price_per_day, v.registration_no, v.plate_type, v.year,
            v.colour, v.condition, v.net_rate_per_day, v.status, s.status_now, s.booking_code,
            v.insurance_expiry, v.puc_expiry, v.permit_expiry, v.notes
       from vehicles v
       join vehicle_models m on m.id = v.model_id
       left join vehicle_status_now s on s.vehicle_id = v.id
      where v.partner_id = $1
      order by (v.status = 'retired'), m.type, m.sort_order, v.registration_no`,
    [id],
  );
  return { vendor, vehicles };
}

// What the register / edit forms choose from.
export async function vendorFormOptions() {
  const areas = await q<{ id: string; name: string }>("select id, name from areas where is_active order by sort_order");
  const models = await q<{ id: string; name: string; type: string; price_per_day: number; condition: string }>(
    "select id, name, type, price_per_day, condition from vehicle_models where is_active order by type, sort_order",
  );
  return { areas, models };
}

// ---------------------------------------------------------------- helpers

// Short dashboard codes: A … Z, then AA, AB … (like spreadsheet columns). The first unused one wins.
export function codeFor(n: number): string {
  let s = "";
  for (let k = n + 1; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
}

async function nextCode(c: PoolClient) {
  // One registration at a time picks a code, so two can't take the same one.
  await c.query("select pg_advisory_xact_lock(hashtext('kashi_partner_code'))");
  const used = new Set((await q<{ code: string }>("select code from partners", [], c)).map((r) => r.code));
  for (let n = 0; ; n++) if (!used.has(codeFor(n))) return codeFor(n);
}

// A random 6-digit temporary PIN, never an easy one like 111111 or 123456.
function temporaryPin() {
  for (;;) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    if (!/^(\d)\1+$/.test(pin) && !"0123456789".includes(pin) && !"9876543210".includes(pin)) return pin;
  }
}

// Postgres unique-key errors as messages the team can act on.
function friendly(err: unknown): never {
  const e = err as { code?: string; constraint?: string };
  if (e.code === "23505") {
    if (e.constraint === "vehicles_registration_no_key") throw conflict("Another vehicle already has that registration number.");
    if (e.constraint === "partners_phone_key" || e.constraint === "app_users_phone_key") {
      throw conflict("That mobile number is already registered. Each vendor needs their own number.");
    }
    if (e.constraint === "partners_code_key") throw conflict("That vendor code was just taken. Please save again.");
  }
  throw err;
}

async function checkAreas(c: Db, base: string, delivery: string[]) {
  const ids = [...new Set([base, ...delivery])];
  const found = await q<{ id: string }>("select id from areas where id = any($1::text[])", [ids], c);
  if (found.length !== ids.length) throw bad("Choose areas from the list.");
}

async function phoneTaken(c: Db, phone: string, exceptPartnerId?: number) {
  const r = await one(
    `select 1 from partners where phone = $1 and id <> coalesce($2, 0)
     union all
     select 1 from app_users where phone = $1 and (partner_id is null or partner_id <> coalesce($2, 0))`,
    [phone, exceptPartnerId ?? null],
    c,
  );
  if (r) throw conflict("That mobile number is already registered. Each vendor needs their own number.");
}

const waFor = (f: VendorFields) => f.whatsapp ?? `91${f.phone}`;

async function setDeliveryAreas(c: PoolClient, partnerId: number, areas: string[]) {
  await c.query("delete from partner_delivery_areas where partner_id = $1", [partnerId]);
  if (areas.length) {
    await c.query(
      "insert into partner_delivery_areas (partner_id, area_id) select $1, unnest($2::text[]) on conflict do nothing",
      [partnerId, [...new Set(areas)]],
    );
  }
}

// ---------------------------------------------------------------- vendors

// Registers a vendor with their login. The temporary PIN is returned once, for the team to send;
// only its hash is stored.
export async function registerVendor(f: NewVendorFields, actor: Actor) {
  const pin = temporaryPin();
  const pinHash = await hashPin(pin);
  try {
    const out = await tx(async (c) => {
      await checkAreas(c, f.base_area_id, f.delivery_areas);
      await phoneTaken(c, f.phone);
      const code = await nextCode(c);
      const p = await one<{ id: number }>(
        `insert into partners (code, business_name, owner_name, phone, whatsapp, email, base_area_id, address, status,
                               rental_licence_no, rental_licence_expiry, upi_id, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
        [code, f.business_name, f.owner_name, f.phone, waFor(f), f.email, f.base_area_id, f.address, f.status,
          f.rental_licence_no, f.rental_licence_expiry, f.upi_id, f.notes],
        c,
      );
      await setDeliveryAreas(c, p!.id, f.delivery_areas);
      await c.query(
        `insert into app_users (role, name, phone, partner_id, pin_hash, must_change_pin)
         values ('partner', $1, $2, $3, $4, true)`,
        [f.owner_name, f.phone, p!.id, pinHash],
      );
      await logEvent(c, actor, "partner", p!.id, "registered", { code, business_name: f.business_name, status: f.status });
      return { id: p!.id, code };
    });
    return { ...out, phone: f.phone, pin };
  } catch (err) {
    friendly(err);
  }
}

export async function updateVendor(id: number, f: VendorFields, actor: Actor) {
  try {
    await tx(async (c) => {
      const before = await one<Record<string, unknown>>("select * from partners where id = $1 for update", [id], c);
      if (!before) throw notFound("Vendor not found");
      await checkAreas(c, f.base_area_id, f.delivery_areas);
      if (f.phone !== before.phone) await phoneTaken(c, f.phone, id);
      await c.query(
        `update partners set business_name = $2, owner_name = $3, phone = $4, whatsapp = $5, email = $6, base_area_id = $7,
                address = $8, rental_licence_no = $9, rental_licence_expiry = $10, upi_id = $11, notes = $12
          where id = $1`,
        [id, f.business_name, f.owner_name, f.phone, waFor(f), f.email, f.base_area_id, f.address,
          f.rental_licence_no, f.rental_licence_expiry, f.upi_id, f.notes],
      );
      await setDeliveryAreas(c, id, f.delivery_areas);
      // The mobile number is also their login.
      await c.query("update app_users set phone = $2, name = $3 where partner_id = $1 and role = 'partner'", [id, f.phone, f.owner_name]);
      const changed = Object.keys(f).filter((k) => k !== "delivery_areas" && String(before[k] ?? "") !== String(f[k as keyof VendorFields] ?? ""));
      await logEvent(c, actor, "partner", id, "edited", { changed });
    });
    return { ok: true };
  } catch (err) {
    friendly(err);
  }
}

// onboarding / live / paused / left. Pausing or leaving pulls back offers waiting with the vendor.
// A vendor who has left can't log in any more.
export async function changeVendorStatus(id: number, status: "onboarding" | "live" | "paused" | "left", reason: string | undefined, actor: Actor) {
  let out: { ok: boolean; requeued: number };
  if (status === "live" || status === "paused") {
    out = await setPartnerStatus(id, status, reason, actor);
  } else {
    const requeued = await tx(async (c) => {
      const p = await one<{ business_name: string }>(
        "update partners set status = $2, pause_reason = $3 where id = $1 returning business_name",
        [id, status, status === "left" ? (reason ?? "Left Kashi Locals") : (reason ?? null)],
        c,
      );
      if (!p) throw notFound("Vendor not found");
      await logEvent(c, actor, "partner", id, status === "left" ? "left" : "onboarding", { reason: reason ?? null });
      return withdrawOffers(c, { partnerId: id }, actor, `${p.business_name} ${status === "left" ? "left" : "back to onboarding"}`);
    });
    if (requeued.length) await autoOffer(requeued);
    out = { ok: true, requeued: requeued.length };
  }
  await pool.query("update app_users set is_active = $2 where partner_id = $1 and role = 'partner'", [id, status !== "left"]);
  if (status === "left") {
    await pool.query("delete from sessions where user_id in (select id from app_users where partner_id = $1)", [id]);
  }
  return out;
}

// A new temporary PIN (shown once). They must choose their own at next login; every session is signed out.
export async function resetVendorPin(id: number, actor: Actor) {
  const pin = temporaryPin();
  const pinHash = await hashPin(pin);
  try {
    return await tx(async (c) => {
      const p = await one<{ owner_name: string; phone: string; status: string }>(
        "select owner_name, phone, status from partners where id = $1 for update",
        [id],
        c,
      );
      if (!p) throw notFound("Vendor not found");
      const u = await one<{ id: number }>(
        "update app_users set pin_hash = $2, must_change_pin = true, is_active = $3 where partner_id = $1 and role = 'partner' returning id",
        [id, pinHash, p.status !== "left"],
        c,
      );
      if (u) {
        await c.query("delete from sessions where user_id = $1", [u.id]);
      } else {
        // A vendor loaded without a login gets one now.
        await phoneTaken(c, p.phone, id);
        await c.query(
          "insert into app_users (role, name, phone, partner_id, pin_hash, must_change_pin) values ('partner', $1, $2, $3, $4, true)",
          [p.owner_name, p.phone, id, pinHash],
        );
      }
      await logEvent(c, actor, "partner", id, "pin_reset");
      clearLoginLock(p.phone);
      return { ok: true, phone: p.phone, pin };
    });
  } catch (err) {
    friendly(err);
  }
}

export async function markDocumentsChecked(id: number, actor: Actor) {
  const r = await one<{ documents_checked_on: string }>(
    "update partners set documents_checked_on = current_date where id = $1 returning documents_checked_on",
    [id],
  );
  if (!r) throw notFound("Vendor not found");
  await logEvent(pool, actor, "partner", id, "documents_checked", { on: r.documents_checked_on });
  return r;
}

// ---------------------------------------------------------------- vehicles (added by the team, not the vendor)

async function checkVehicle(c: Db, f: VehicleFields, exceptId?: number) {
  const m = await one("select 1 from vehicle_models where id = $1", [f.model_id], c);
  if (!m) throw bad("Choose a model from the list.");
  // 'UP65AB1234' and 'UP65 AB 1234' are the same plate.
  const dup = await one(
    "select 1 from vehicles where replace(replace(registration_no, ' ', ''), '-', '') = replace(replace($1, ' ', ''), '-', '') and id <> coalesce($2, 0)",
    [f.registration_no, exceptId ?? null],
    c,
  );
  if (dup) throw conflict("Another vehicle already has that registration number.");
}

// Bookings or holds that haven't finished yet: the vehicle can't change model or be retired under them.
async function hasOpenWork(c: Db, vehicleId: number) {
  const r = await one(
    `select 1 from vehicle_blocks
      where vehicle_id = $1 and released_at is null and kind in ('hold', 'booking') and upper(during) > current_date`,
    [vehicleId],
    c,
  );
  return !!r;
}

export async function addVehicle(partnerId: number, f: VehicleFields, actor: Actor) {
  try {
    return await tx(async (c) => {
      const p = await one("select 1 from partners where id = $1", [partnerId], c);
      if (!p) throw notFound("Vendor not found");
      await checkVehicle(c, f);
      const v = await one<{ id: number }>(
        `insert into vehicles (partner_id, model_id, registration_no, plate_type, year, colour, condition, net_rate_per_day,
                               status, insurance_expiry, puc_expiry, permit_expiry, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
        [partnerId, f.model_id, f.registration_no, f.plate_type, f.year, f.colour, f.condition, f.net_rate_per_day,
          f.status, f.insurance_expiry, f.puc_expiry, f.permit_expiry, f.notes],
        c,
      );
      await logEvent(c, actor, "vehicle", v!.id, "added", { reg: f.registration_no, partner_id: partnerId, model: f.model_id });
      return { id: v!.id };
    });
  } catch (err) {
    friendly(err);
  }
}

export async function updateVehicle(partnerId: number, vehicleId: number, f: VehicleFields, actor: Actor) {
  try {
    await tx(async (c) => {
      const before = await one<{ model_id: string; status: string; registration_no: string }>(
        "select model_id, status, registration_no from vehicles where id = $1 and partner_id = $2 for update",
        [vehicleId, partnerId],
        c,
      );
      if (!before) throw notFound("Vehicle not found");
      await checkVehicle(c, f, vehicleId);
      if ((f.model_id !== before.model_id || (f.status === "retired" && before.status !== "retired")) && (await hasOpenWork(c, vehicleId))) {
        throw conflict(
          f.status === "retired"
            ? "This vehicle has a booking or request that isn't finished. Retire it after that."
            : "This vehicle has a booking or request that isn't finished, so its model can't change now.",
        );
      }
      await c.query(
        `update vehicles set model_id = $2, registration_no = $3, plate_type = $4, year = $5, colour = $6, condition = $7,
                net_rate_per_day = $8, status = $9, insurance_expiry = $10, puc_expiry = $11, permit_expiry = $12, notes = $13
          where id = $1`,
        [vehicleId, f.model_id, f.registration_no, f.plate_type, f.year, f.colour, f.condition, f.net_rate_per_day,
          f.status, f.insurance_expiry, f.puc_expiry, f.permit_expiry, f.notes],
      );
      const action = f.status === "retired" && before.status !== "retired" ? "retired" : "edited";
      await logEvent(c, actor, "vehicle", vehicleId, action, { reg: f.registration_no, partner_id: partnerId });
    });
    return { ok: true };
  } catch (err) {
    friendly(err);
  }
}
