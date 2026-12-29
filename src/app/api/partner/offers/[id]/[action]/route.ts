import { requirePartner } from "@/lib/auth";
import { handle, notFound, readJson } from "@/lib/http";
import { toId, type IdActionParams } from "@/lib/ids";
import { acceptOffer, declineOffer } from "@/lib/offers";
import { acceptInput, reasonInput } from "@/lib/validate";

// POST /api/partner/offers/:id/accept {vehicleIds?} | /decline {reason?}
export const POST = handle<IdActionParams>(async (req, { params }) => {
  const user = await requirePartner();
  const { id: raw, action } = await params;
  const actor = { type: "partner" as const, userId: user.id, partnerId: user.partner_id };
  if (action === "accept") {
    const { vehicleIds } = await readJson(req, acceptInput);
    return Response.json(await acceptOffer(toId(raw), actor, vehicleIds));
  }
  if (action === "decline") {
    const { reason } = await readJson(req, reasonInput);
    return Response.json(await declineOffer(toId(raw), actor, reason));
  }
  throw notFound("Unknown action");
});
