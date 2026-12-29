import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { vendorInput } from "@/lib/validate";
import { updateVendor, vendorDetail } from "@/lib/vendors";

// GET /api/admin/vendors/:id: the vendor, their delivery areas, login state and vehicles.
export const GET = handle<IdParams>(async (_req, { params }) => {
  await requireAdmin();
  return Response.json(await vendorDetail(toId((await params).id)));
});

// PATCH /api/admin/vendors/:id {same fields as registering, without status}
export const PATCH = handle<IdParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const input = await readJson(req, vendorInput);
  return Response.json(await updateVendor(toId((await params).id), input, { type: "admin", userId: user.id }));
});
