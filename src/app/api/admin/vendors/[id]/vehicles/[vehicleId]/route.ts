import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId } from "@/lib/ids";
import { vehicleInput } from "@/lib/validate";
import { updateVehicle } from "@/lib/vendors";

type Params = { params: Promise<{ id: string; vehicleId: string }> };

// PATCH /api/admin/vendors/:id/vehicles/:vehicleId {same fields as adding}. status 'retired' takes it off for good.
export const PATCH = handle<Params>(async (req, { params }) => {
  const user = await requireAdmin();
  const { id, vehicleId } = await params;
  const input = await readJson(req, vehicleInput);
  return Response.json(await updateVehicle(toId(id), toId(vehicleId), input, { type: "admin", userId: user.id }));
});
