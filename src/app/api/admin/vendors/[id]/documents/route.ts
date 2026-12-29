import { requireAdmin } from "@/lib/auth";
import { handle } from "@/lib/http";
import { toId, type IdParams } from "@/lib/ids";
import { markDocumentsChecked } from "@/lib/vendors";

// POST /api/admin/vendors/:id/documents: the team saw the licence, RCs and insurance today.
export const POST = handle<IdParams>(async (_req, { params }) => {
  const user = await requireAdmin();
  return Response.json(await markDocumentsChecked(toId((await params).id), { type: "admin", userId: user.id }));
});
