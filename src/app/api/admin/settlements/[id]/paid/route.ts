import { requireAdmin } from "@/lib/auth";
import { markSettlementPaid } from "@/lib/bookings";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { paidInput } from "@/lib/validate";

// POST /api/admin/settlements/:id/paid {reference?}: the partner's payout was sent.
export const POST = handle<IdParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { reference } = await readJson(req, paidInput);
  return Response.json(await markSettlementPaid(toId((await params).id), { type: "admin", userId: user.id }, reference));
});
