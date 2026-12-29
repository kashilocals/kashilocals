import { requirePartner } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { addBlock } from "@/lib/partner";
import { blockInput } from "@/lib/validate";

// POST /api/partner/vehicles/:id/blocks {kind: shop_rental|repair|personal, from, to, note?}
export const POST = handle<IdParams>(async (req, { params }) => {
  const user = await requirePartner();
  const input = await readJson(req, blockInput);
  const out = await addBlock(toId((await params).id), input, { type: "partner", userId: user.id, partnerId: user.partner_id });
  return Response.json(out, { status: 201 });
});
