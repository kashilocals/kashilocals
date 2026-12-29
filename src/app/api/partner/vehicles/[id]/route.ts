import { requirePartner } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { setVehicleStatus } from "@/lib/partner";
import { vehicleStatusInput } from "@/lib/validate";

// PATCH /api/partner/vehicles/:id {status: available|unavailable}
export const PATCH = handle<IdParams>(async (req, { params }) => {
  const user = await requirePartner();
  const { status } = await readJson(req, vehicleStatusInput);
  return Response.json(
    await setVehicleStatus(toId((await params).id), status, { type: "partner", userId: user.id, partnerId: user.partner_id }),
  );
});
