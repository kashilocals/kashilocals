import { moveBooking } from "@/lib/bookings";
import { one } from "@/lib/db";
import { VISITOR } from "@/lib/events";
import { ApiError, handle, notFound, readJson } from "@/lib/http";
import { reasonInput } from "@/lib/validate";
import { currentVisitor } from "@/lib/visitor-auth";

type CodeParams = { params: Promise<{ code: string }> };

// POST /api/account/bookings/:code/cancel {reason?}: lets a logged-in visitor cancel their own
// booking before handover. Releases any held vehicles and emails the cancellation confirmation.
export const POST = handle<CodeParams>(async (req, { params }) => {
  const visitor = await currentVisitor();
  if (!visitor) throw new ApiError(401, "Please log in to cancel your booking.");
  const { code } = await params;
  const booking = await one<{ id: number }>(
    "select id from bookings where upper(code) = upper($1) and customer_id = $2",
    [code.trim(), visitor.id],
  );
  if (!booking) throw notFound("Booking not found");
  const { reason } = await readJson(req, reasonInput);
  return Response.json(await moveBooking(booking.id, "cancel", VISITOR, { reason: reason || "Cancelled by visitor" }));
});
