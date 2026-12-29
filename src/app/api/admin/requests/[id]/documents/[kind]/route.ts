import { requireAdmin } from "@/lib/auth";
import { documentFile, documentResponse, isDocumentKind, reviewDocument } from "@/lib/documents";
import { handle, notFound, readJson } from "@/lib/http";
import { toId } from "@/lib/ids";
import { documentReviewInput } from "@/lib/validate";

type Params = { params: Promise<{ id: string; kind: string }> };

async function target(params: Params["params"]) {
  const { id, kind } = await params;
  if (!isDocumentKind(kind)) throw notFound("Unknown document");
  return { requestId: toId(id), kind };
}

// GET /api/admin/requests/:id/documents/aadhaar | driving_licence: the file, to look at.
export const GET = handle<Params>(async (_req, { params }) => {
  const user = await requireAdmin();
  const { requestId, kind } = await target(params);
  return documentResponse(await documentFile(requestId, kind, { type: "admin", userId: user.id }));
});

// POST /api/admin/requests/:id/documents/:kind {status: verified | rejected, reason?}
export const POST = handle<Params>(async (req, { params }) => {
  const user = await requireAdmin();
  const { requestId, kind } = await target(params);
  const input = await readJson(req, documentReviewInput);
  return Response.json(await reviewDocument(requestId, kind, input, { type: "admin", userId: user.id }));
});
