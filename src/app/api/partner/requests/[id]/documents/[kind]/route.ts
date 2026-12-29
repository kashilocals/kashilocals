import { requirePartner } from "@/lib/auth";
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

// GET /api/partner/requests/:id/documents/aadhaar | driving_licence: only for a request this
// partner has accepted a line of.
export const GET = handle<Params>(async (_req, { params }) => {
  const user = await requirePartner();
  const { requestId, kind } = await target(params);
  return documentResponse(await documentFile(requestId, kind, { type: "partner", userId: user.id, partnerId: user.partner_id }));
});

// POST /api/partner/requests/:id/documents/:kind {status: verified | rejected, reason?}
export const POST = handle<Params>(async (req, { params }) => {
  const user = await requirePartner();
  const { requestId, kind } = await target(params);
  const input = await readJson(req, documentReviewInput);
  return Response.json(
    await reviewDocument(requestId, kind, input, { type: "partner", userId: user.id, partnerId: user.partner_id }),
  );
});
