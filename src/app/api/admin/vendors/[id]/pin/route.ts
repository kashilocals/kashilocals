import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { resetVendorPin } from "@/lib/vendors";

// POST /api/admin/vendors/:id/pin: a new temporary PIN, shown once. The vendor is signed out everywhere.
export const POST = handle<IdParams>(async (_req, { params }) => {
  const user = await requireAdmin();
  return Response.json(await resetVendorPin(toId((await params).id), { type: "admin", userId: user.id }), {
    headers: { "cache-control": "no-store" },
  });
});
