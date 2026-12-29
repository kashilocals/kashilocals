import { requirePartner } from "@/lib/auth";
import { handle } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { removeBlock } from "@/lib/partner";

// DELETE /api/partner/blocks/:id: the vehicle is back early from repair or the shop rental.
export const DELETE = handle<IdParams>(async (_req, { params }) => {
  const user = await requirePartner();
  return Response.json(await removeBlock(toId((await params).id), { type: "partner", userId: user.id, partnerId: user.partner_id }));
});
