import { requirePartner } from "@/lib/auth";
import { moveBooking } from "@/lib/bookings";
import { handle, notFound } from "@/lib/http";
import { toId, type IdActionParams } from "@/lib/ids";

// POST /api/partner/bookings/:id/handover | /return: only for bookings this partner accepted.
export const POST = handle<IdActionParams>(async (_req, { params }) => {
  const user = await requirePartner();
  const { id: raw, action } = await params;
  if (action !== "handover" && action !== "return") throw notFound("Unknown action");
  const actor = { type: "partner" as const, userId: user.id, partnerId: user.partner_id };
  return Response.json(await moveBooking(toId(raw), action, actor));
});
