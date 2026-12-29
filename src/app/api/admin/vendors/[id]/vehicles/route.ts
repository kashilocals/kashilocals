import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { vehicleInput } from "@/lib/validate";
import { addVehicle } from "@/lib/vendors";

// POST /api/admin/vendors/:id/vehicles {model_id, registration_no, ...}: the team adds a vendor's vehicle.
export const POST = handle<IdParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const input = await readJson(req, vehicleInput);
  return Response.json(await addVehicle(toId((await params).id), input, { type: "admin", userId: user.id }), { status: 201 });
});
