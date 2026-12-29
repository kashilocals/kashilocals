import { requireAdmin } from "@/lib/auth";
import { adminOverview } from "@/lib/dashboard";
import { handle } from "@/lib/http";

// GET /api/admin/overview: stages, to-do list, bookings, partners, the week's stock and settings.
export const GET = handle(async () => {
  await requireAdmin();
  return Response.json(await adminOverview());
});
