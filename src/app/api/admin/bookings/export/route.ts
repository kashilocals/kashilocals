import { requireAdmin } from "@/lib/auth";
import { listBookings } from "@/lib/bookings";
import { handle } from "@/lib/http";

// Escape CSV cell and neutralize spreadsheet formula injection (=, +, -, @, \t, \r).
function csvCell(value: string | number | null | undefined): string {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

// GET /api/admin/bookings/export: downloads all recent/active bookings as a CSV spreadsheet.
export const GET = handle(async () => {
  await requireAdmin();
  const rows = await listBookings();
  const header = [
    "Code",
    "Status",
    "Created At",
    "Visitor Name",
    "WhatsApp",
    "Email",
    "Model",
    "Quantity",
    "Pick-up Date",
    "Pick-up Time",
    "Return Date",
    "Return Time",
    "Days",
    "Delivery Mode",
    "Area",
    "Address",
    "Rental Amount (INR)",
    "Delivery Fee (INR)",
    "Total Amount (INR)",
    "Deposit (INR)",
    "Partner",
    "Vehicles",
    "Notes",
  ];
  const lines = [
    header.map(csvCell).join(","),
    ...rows.map((b) =>
      [
        b.code,
        b.status,
        b.created_at,
        b.customer_name,
        b.customer_whatsapp,
        b.customer_email,
        b.model_name,
        b.quantity,
        b.pickup_date,
        b.pickup_time,
        b.return_date,
        b.return_time,
        b.days,
        b.delivery,
        b.area_name,
        b.address,
        b.rental_amount,
        b.delivery_fee,
        b.total_amount,
        b.deposit_amount,
        b.partner_name,
        b.vehicles.join(" / "),
        b.notes,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(lines.join("\r\n"), {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="kashi-locals-bookings-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
});

