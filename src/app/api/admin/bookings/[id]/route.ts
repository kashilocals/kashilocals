import { requireAdmin } from "@/lib/auth";
import { bookingDetail } from "@/lib/bookings";
import { handle } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";

// GET /api/admin/bookings/:id: the booking, partners ranked for it, payments and history.
export const GET = handle<IdParams>(async (_req, { params }) => {
  await requireAdmin();
  return Response.json(await bookingDetail(toId((await params).id)));
});
