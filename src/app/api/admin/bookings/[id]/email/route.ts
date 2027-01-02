import { requireAdmin } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";
import { bookingConfirmedEmailTemplate, bookingReceivedEmailTemplate, bookingStatusEmailTemplate } from "@/lib/email-templates";
import { logEvent } from "@/lib/events";
import { pool } from "@/lib/db";
import { ApiError, bad, handle } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { appBaseUrl, sendMail } from "@/lib/mail";

// POST /api/admin/bookings/:id/email: resends the appropriate email (received/confirmed/status)
// for this booking to the customer's email address via Gmail SMTP.
export const POST = handle<IdParams>(async (_req, { params }) => {
  const user = await requireAdmin();
  const { id: raw } = await params;
  const id = toId(raw);
  const b = await getBooking(id);
  if (!b.customer_email) throw bad("This visitor does not have an email address on file.");

  const base = appBaseUrl();
  const common = {
    code: b.code,
    customerName: b.customer_name ?? "there",
    modelName: b.model_name,
    quantity: b.quantity,
    pickupDate: b.pickup_date,
    returnDate: b.return_date,
    pickupTime: b.pickup_time,
    returnTime: b.return_time,
    days: b.days,
    delivery: b.delivery,
    areaName: b.area_name,
    address: b.address,
    totalAmount: b.total_amount,
    depositAmount: b.deposit_amount,
    accountUrl: `${base}/account`,
  };

  let tpl;
  if (b.status === "confirmed") {
    tpl = bookingConfirmedEmailTemplate(common);
  } else if (b.status === "handed_over" || b.status === "returned" || b.status === "cancelled" || b.status === "waitlisted") {
    tpl = bookingStatusEmailTemplate(common, b.status);
  } else {
    tpl = bookingReceivedEmailTemplate({
      ...common,
      notes: b.notes,
      rentalAmount: b.rental_amount,
      deliveryFee: b.delivery_fee,
      status: "requested",
    });
  }

  let res;
  try {
    res = await sendMail({ to: b.customer_email, ...tpl });
  } catch (err) {
    console.error(`[mail:error] resending booking ${id} email failed:`, (err as Error).message);
    throw new ApiError(502, "Could not send the email. Check the SMTP settings and the server log.");
  }
  await logEvent(pool, { type: "admin", userId: user.id }, "booking", id, "email_resent", {
    to: b.customer_email,
    mode: res.mode,
    status: b.status,
  });
  return Response.json({ ok: true, to: b.customer_email, mode: res.mode });
});

