import { one } from "@/lib/db";
import { ApiError, conflict, handle, readJson } from "@/lib/http";
import { visitorProfileInput } from "@/lib/validate";
import { currentVisitor, publicVisitor, visitorBookings, type Visitor } from "@/lib/visitor-auth";

// GET /api/account/me: the logged-in visitor (or null) and their ride requests.
export const GET = handle(async () => {
  const visitor = await currentVisitor();
  if (!visitor) return Response.json({ customer: null, bookings: [] });
  return Response.json({ customer: publicVisitor(visitor), bookings: await visitorBookings(visitor.id) });
});

// PATCH /api/account/me {name?, whatsapp?, email?}: updates the visitor's name and fills in any
// missing contact field (already-verified phone/email cannot be overwritten here).
export const PATCH = handle(async (req) => {
  const visitor = await currentVisitor();
  if (!visitor) throw new ApiError(401, "Please log in first.");
  const input = await readJson(req, visitorProfileInput);
  const nextName = input.name !== undefined ? input.name : visitor.name;
  const nextWhatsapp = visitor.whatsapp ?? (input.whatsapp || null);
  const nextEmail = visitor.email ?? (input.email || null);
  try {
    const updated = await one<Visitor>(
      `update customers
          set name = $2, whatsapp = $3, email = nullif($4, '')
        where id = $1
        returning id, name, whatsapp, email::text as email`,
      [visitor.id, nextName, nextWhatsapp, nextEmail ?? ""],
    );
    return Response.json({ customer: publicVisitor(updated!) });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      const detail = (err as { detail?: string }).detail ?? "";
      if (/email/i.test(detail)) {
        throw conflict("That email address is already linked to another account.");
      }
      throw conflict("That WhatsApp number is already linked to another account.");
    }
    throw err;
  }
});
