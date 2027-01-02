import { one } from "@/lib/db";
import { isDocumentKind, readForm, readUpload, replaceDocument, requestDocuments } from "@/lib/documents";
import { VISITOR } from "@/lib/events";
import { ApiError, bad, handle, notFound } from "@/lib/http";
import { currentVisitor } from "@/lib/visitor-auth";

type CodeParams = { params: Promise<{ code: string }> };

// What the visitor may see about a document: never who reviewed it (that can be the vendor).
const forVisitor = (docs: Awaited<ReturnType<typeof requestDocuments>>) =>
  docs.map((d) => ({
    kind: d.kind,
    file_name: d.file_name,
    mime_type: d.mime_type,
    size_bytes: d.size_bytes,
    status: d.status,
    reject_reason: d.reject_reason,
    uploaded_at: d.uploaded_at,
    purged_at: d.purged_at,
  }));

async function ownRequest(code: string) {
  const visitor = await currentVisitor();
  if (!visitor) throw new ApiError(401, "Please log in first.");
  const b = await one<{ request_id: number | null; status: string }>(
    "select request_id, status::text as status from bookings where upper(code) = upper($1) and customer_id = $2",
    [code.trim(), visitor.id],
  );
  if (!b) throw notFound("Booking not found");
  return b;
}

// GET /api/account/bookings/:code/documents: the visitor's documents for this booking's request
// (names and review status only).
export const GET = handle<CodeParams>(async (_req, { params }) => {
  const b = await ownRequest((await params).code);
  return Response.json({ documents: forVisitor(await requestDocuments(b.request_id)) });
});

// POST /api/account/bookings/:code/documents (multipart: kind = aadhaar | driving_licence, file):
// the visitor uploads a document again, for example after the team asked for a clearer copy.
export const POST = handle<CodeParams>(async (req, { params }) => {
  const b = await ownRequest((await params).code);
  if (!b.request_id) throw bad("This booking was made before document uploads; nothing to upload.");
  if (["returned", "settled", "cancelled"].includes(b.status)) throw bad("This booking is closed.");
  const form = await readForm(req);
  const kind = String(form.get("kind") ?? "");
  if (!isDocumentKind(kind)) throw bad("Choose which document you're uploading.");
  const doc = await readUpload(form.get("file"), kind);
  const { documents } = await replaceDocument(b.request_id, kind, doc, VISITOR);
  return Response.json({ documents: forVisitor(documents) });
});
