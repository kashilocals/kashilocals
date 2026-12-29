import { setPartnerStatus } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { partnerStatusInput } from "@/lib/validate";

// PATCH /api/admin/partners/:id {status: live|paused, reason?}
export const PATCH = handle<IdParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { status, reason } = await readJson(req, partnerStatusInput);
  return Response.json(await setPartnerStatus(toId((await params).id), status, reason, { type: "admin", userId: user.id }));
});
