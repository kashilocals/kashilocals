import type { PoolClient } from "pg";
import { one, pool, q, tx, type Db } from "./db";
import { logEvent, SYSTEM, type Actor } from "./events";
import { ApiError, bad, conflict, notFound } from "./http";

// The visitor's ID documents for a website request: Aadhaar card and driving licence, each a PDF
// or a photo. They are uploaded with the request, checked by the team or by the partner who
// accepted a line of it, and a booking that needs them can't be confirmed until both are verified.

export const DOCUMENT_KINDS = ["aadhaar", "driving_licence"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type DocumentStatus = "pending" | "verified" | "rejected";

export const DOCUMENT_LABEL: Record<DocumentKind, string> = {
  aadhaar: "Aadhaar card",
  driving_licence: "Driving licence",
};

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
// Both files plus the form fields, with room for multipart overhead.
export const MAX_REQUEST_BYTES = 2 * MAX_DOCUMENT_BYTES + 512 * 1024;

export type UploadedDocument = { file_name: string; mime_type: string; size_bytes: number; content: Buffer };
export type DocumentInfo = {
  kind: DocumentKind;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: DocumentStatus;
  reject_reason: string | null;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  uploaded_at: string;
  purged_at: string | null; // when the file was deleted (30 days after the ride); the record stays
};

export function isDocumentKind(s: string): s is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(s);
}

const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString("latin1");

// What the file really is, from its first bytes. The browser's claimed type and the file name are
// never trusted. PDF and common photo formats only: SVG and other active content are refused.
export function sniffDocument(b: Buffer): { mime: string; ext: string } | null {
  if (b.length < 12) return null;
  if (ascii(b, 0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a") return { mime: "image/gif", ext: "gif" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (ascii(b, 4, 8) === "ftyp") {
    // ISO media: phone photos (HEIC/HEIF) and AVIF.
    const brand = ascii(b, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return { mime: "image/heic", ext: "heic" };
    if (["mif1", "msf1"].includes(brand)) return { mime: "image/heif", ext: "heif" };
    if (["avif", "avis"].includes(brand)) return { mime: "image/avif", ext: "avif" };
    return null;
  }
  if (b[0] === 0x42 && b[1] === 0x4d) return { mime: "image/bmp", ext: "bmp" };
  if ((ascii(b, 0, 4) === "II*\u0000") || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) {
    return { mime: "image/tiff", ext: "tiff" };
  }
  return null;
}

// A tidy file name for the back office: no folders, no odd characters, the real extension.
function cleanName(raw: string, ext: string) {
  const base = (raw.split(/[\\/]/).pop() ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .slice(0, 80);
  return `${base || "document"}.${ext}`;
}

// One file from a multipart form, checked and read into memory.
export async function readUpload(value: FormDataEntryValue | null, kind: DocumentKind): Promise<UploadedDocument> {
  const label = DOCUMENT_LABEL[kind];
  if (!value || typeof value === "string" || value.size === 0) throw bad(`Upload your ${label} (a PDF or a photo).`);
  if (value.size > MAX_DOCUMENT_BYTES) throw bad(`Your ${label} file is over 5 MB. Upload a smaller photo or PDF.`);
  const content = Buffer.from(await value.arrayBuffer());
  const type = sniffDocument(content);
  if (!type) throw bad(`Your ${label} must be a PDF or a photo (JPG, PNG, HEIC, WEBP and similar).`);
  return { file_name: cleanName(value.name ?? "", type.ext), mime_type: type.mime, size_bytes: content.length, content };
}

// A multipart body is read whole into memory, so refuse anything far larger than two files.
export function checkBodySize(req: Request) {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_REQUEST_BYTES) throw new ApiError(413, "Those files are too large. Each one can be up to 5 MB.");
}

// A body sent without Content-Length (chunked) is read with a running count and cut off at the limit.
async function readCapped(req: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => {});
        throw new ApiError(413, "Those files are too large. Each one can be up to 5 MB.");
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export async function readForm(req: Request) {
  checkBodySize(req);
  try {
    if (req.headers.get("content-length")) return await req.formData();
    const body = await readCapped(req, MAX_REQUEST_BYTES);
    return await new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw bad("We couldn't read the upload. Please try again.");
  }
}

export async function saveDocument(c: PoolClient, requestId: number, kind: DocumentKind, doc: UploadedDocument) {
  await c.query(
    `insert into request_documents (request_id, kind, file_name, mime_type, size_bytes, content)
     values ($1, $2, $3, $4, $5, $6)`,
    [requestId, kind, doc.file_name, doc.mime_type, doc.size_bytes, doc.content],
  );
}

// What the back office and the visitor see about a request's documents. Never the file itself.
export async function requestDocuments(requestId: number | null, db: Db = pool): Promise<DocumentInfo[]> {
  if (!requestId) return [];
  return q<DocumentInfo>(
    `select d.kind, d.file_name, d.mime_type, d.size_bytes, d.status, d.reject_reason, d.reviewed_at,
            u.name as reviewed_by_name, d.uploaded_at, d.purged_at
       from request_documents d left join app_users u on u.id = d.reviewed_by
      where d.request_id = $1
      order by d.kind`,
    [requestId],
    db,
  );
}

// True when every kind is uploaded and verified.
export async function documentsVerified(requestId: number | null, db: Db = pool) {
  if (!requestId) return false;
  const r = await one<{ verified: number }>(
    "select count(*)::int as verified from request_documents where request_id = $1 and status = 'verified'",
    [requestId],
    db,
  );
  return (r?.verified ?? 0) === DOCUMENT_KINDS.length;
}

// A partner sees a request's documents only once they have accepted a line of it, and only while
// that line is still theirs to deliver (not after it is cancelled or the ride is over).
async function assertAccess(requestId: number, actor: Actor & { partnerId?: number }, db: Db = pool) {
  const exists = await one<{ id: number }>("select id from requests where id = $1", [requestId], db);
  if (!exists) throw notFound("Request not found");
  if (actor.type === "admin") return;
  if (actor.type === "partner" && actor.partnerId) {
    const mine = await one<{ id: number }>(
      `select id from bookings
        where request_id = $1 and partner_id = $2 and status in ('accepted', 'confirmed', 'handed_over')
        limit 1`,
      [requestId, actor.partnerId],
      db,
    );
    if (mine) return;
  }
  throw notFound("Request not found");
}

export async function documentFile(requestId: number, kind: DocumentKind, actor: Actor & { partnerId?: number }) {
  await assertAccess(requestId, actor);
  const d = await one<{ file_name: string; mime_type: string; content: Buffer; purged: boolean }>(
    "select file_name, mime_type, content, purged_at is not null as purged from request_documents where request_id = $1 and kind = $2",
    [requestId, kind],
  );
  if (!d) throw notFound(`No ${DOCUMENT_LABEL[kind]} uploaded`);
  if (d.purged) throw new ApiError(410, `The ${DOCUMENT_LABEL[kind]} file was deleted 30 days after the ride.`);
  return d;
}

// The file as a private, uncached download that opens in the browser.
export function documentResponse(d: { file_name: string; mime_type: string; content: Buffer }) {
  return new Response(new Uint8Array(d.content), {
    headers: {
      "content-type": d.mime_type,
      "content-length": String(d.content.length),
      "content-disposition": `inline; filename="${d.file_name.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
      // The type comes from the file's own bytes (PDF or a photo), and the browser may not guess another.
      "x-content-type-options": "nosniff",
      // Other sites can't embed or fetch the file, even with the viewer's login.
      "cross-origin-resource-policy": "same-origin",
    },
  });
}

async function logOnLines(c: PoolClient, requestId: number, actor: Actor, action: string, detail: Record<string, unknown>) {
  const lines = await q<{ id: number }>("select id from bookings where request_id = $1", [requestId], c);
  for (const l of lines) await logEvent(c, actor, "booking", l.id, action, detail);
}

// The team or the accepting partner marks a document verified, or rejected with a reason the
// visitor sees so they can upload a better one.
export async function reviewDocument(
  requestId: number,
  kind: DocumentKind,
  input: { status: "verified" | "rejected"; reason?: string },
  actor: Actor & { partnerId?: number },
) {
  if (input.status === "rejected" && !input.reason) throw bad("Say why it's rejected, so the visitor can fix it.");
  return tx(async (c) => {
    await assertAccess(requestId, actor, c);
    const d = await one<{ id: number }>(
      `update request_documents
          set status = $3, reject_reason = $4, reviewed_by = $5, reviewed_at = now()
        where request_id = $1 and kind = $2
        returning id`,
      [requestId, kind, input.status, input.status === "rejected" ? input.reason : null, actor.userId ?? null],
      c,
    );
    if (!d) throw notFound(`No ${DOCUMENT_LABEL[kind]} uploaded yet`);
    await logOnLines(c, requestId, actor, input.status === "verified" ? "document_verified" : "document_rejected", {
      document: DOCUMENT_LABEL[kind],
      ...(input.reason && input.status === "rejected" ? { reason: input.reason } : {}),
    });
    return { documents: await requestDocuments(requestId, c) };
  });
}

// The visitor uploads a document again (it was rejected, or they picked the wrong file). A verified
// document stays as it is.
export async function replaceDocument(requestId: number, kind: DocumentKind, doc: UploadedDocument, actor: Actor) {
  return tx(async (c) => {
    const cur = await one<{ status: DocumentStatus }>(
      "select status from request_documents where request_id = $1 and kind = $2 for update",
      [requestId, kind],
      c,
    );
    if (cur?.status === "verified") throw conflict(`Your ${DOCUMENT_LABEL[kind]} is already verified.`);
    await c.query(
      `insert into request_documents (request_id, kind, file_name, mime_type, size_bytes, content)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (request_id, kind) do update
         set file_name = excluded.file_name, mime_type = excluded.mime_type, size_bytes = excluded.size_bytes,
             content = excluded.content, status = 'pending', reject_reason = null, reviewed_by = null,
             reviewed_at = null, uploaded_at = now()`,
      [requestId, kind, doc.file_name, doc.mime_type, doc.size_bytes, doc.content],
    );
    await logOnLines(c, requestId, actor, "document_uploaded", { document: DOCUMENT_LABEL[kind] });
    return { documents: await requestDocuments(requestId, c) };
  });
}

// ---------------------------------------------------------------- deleting old ID files

export const KEEP_DOCUMENT_DAYS = 30;

// Empties the Aadhaar and licence files of every request whose lines have all ended (returned,
// settled or cancelled) more than 30 days ago. A line ends when it was returned or cancelled, or
// else at its booked return time. The records stay, so the team still sees that a document was
// uploaded and verified, and when the file was deleted. Safe to run any number of times.
export async function purgeOldDocuments(): Promise<number> {
  return tx(async (c) => {
    const rows = await q<{ request_id: number }>(
      `with ended as (
         select b.request_id
           from bookings b
          where b.request_id is not null
          group by b.request_id
         having bool_and(b.status in ('returned', 'settled', 'cancelled'))
            and max(coalesce(b.returned_at, b.cancelled_at, (b.return_date + b.return_time)::timestamptz))
                < now() - make_interval(days => $1)
       )
       update request_documents d
          set content = ''::bytea, purged_at = now()
         from ended
        where d.request_id = ended.request_id and d.purged_at is null
       returning d.request_id`,
      [KEEP_DOCUMENT_DAYS],
      c,
    );
    const requests = [...new Set(rows.map((r) => r.request_id))];
    for (const id of requests) await logOnLines(c, id, SYSTEM, "documents_deleted", { after_days: KEEP_DOCUMENT_DAYS });
    return rows.length;
  });
}
