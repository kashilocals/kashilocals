import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { vendorStatusInput } from "@/lib/validate";
import { changeVendorStatus } from "@/lib/vendors";

// PATCH /api/admin/vendors/:id/status {status: onboarding|live|paused|left, reason?}
export const PATCH = handle<IdParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { status, reason } = await readJson(req, vendorStatusInput);
  return Response.json(await changeVendorStatus(toId((await params).id), status, reason, { type: "admin", userId: user.id }));
});
