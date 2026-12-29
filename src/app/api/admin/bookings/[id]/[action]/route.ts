import { requireAdmin } from "@/lib/auth";
import { assertStep, moveBooking } from "@/lib/bookings";
import { handle, readJson } from "@/lib/http";
import { toId, type IdActionParams } from "@/lib/ids";
import { offerBooking } from "@/lib/offers";
import { handoverInput, offerActionInput, reasonInput } from "@/lib/validate";

// POST /api/admin/bookings/:id/offer      {partnerId?}  offer to that partner, or the best one
//      /confirm | /handover {paid?, method?, reference?} | /return | /cancel {reason?} | /waitlist | /requeue
export const POST = handle<IdActionParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { id: raw, action } = await params;
  const id = toId(raw);
  const actor = { type: "admin" as const, userId: user.id };
  if (action === "offer") {
    const { partnerId } = await readJson(req, offerActionInput);
    return Response.json(await offerBooking(id, actor, partnerId));
  }
  const step = assertStep(action);
  const opts = step === "handover" ? await readJson(req, handoverInput) : await readJson(req, reasonInput);
  return Response.json(await moveBooking(id, step, actor, opts));
});
