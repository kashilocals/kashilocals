import { createRequest } from "@/lib/bookings";
import { readForm, readUpload } from "@/lib/documents";
import { ApiError, bad, handle } from "@/lib/http";
import { requestInput } from "@/lib/validate";
import { currentVisitor } from "@/lib/visitor-auth";

// Ten requests an hour from one address is plenty for a real visitor.
const recent = new Map<string, number[]>();
function limit(ip: string) {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= 10) throw new ApiError(429, "Too many requests. Message us on WhatsApp instead.");
  list.push(now);
  recent.set(ip, list);
}

// POST /api/bookings (multipart/form-data): a visitor's request from the website.
//   payload          JSON: {from, to, area, delivery, lines: [{model, quantity}], name, whatsapp, email, address, notes, website}
//   aadhaar          the visitor's Aadhaar card, a PDF or a photo (up to 5 MB)
//   driving_licence  the visitor's driving licence, a PDF or a photo (up to 5 MB)
// The visitor must be logged in (phone or email one-time code); any already-verified phone/email on
// their session always wins. Each model in `lines` becomes its own booking line of one request.
export const POST = handle(async (req) => {
  const visitor = await currentVisitor();
  if (!visitor) throw new ApiError(401, "Please log in to send your request.");
  const form = await readForm(req);
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    throw bad("We couldn't read your request. Please try again.");
  }
  const input = requestInput.parse(payload);
  if (input.website) return Response.json({ code: "KL-0000", status: "requested", lines: [] }, { status: 201 }); // honeypot
  limit(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local");
  const documents = {
    aadhaar: await readUpload(form.get("aadhaar"), "aadhaar"),
    driving_licence: await readUpload(form.get("driving_licence"), "driving_licence"),
  };
  const result = await createRequest({
    ...input,
    visitorId: visitor.id,
    whatsapp: visitor.whatsapp ?? input.whatsapp,
    email: visitor.email ?? input.email,
    documents,
  });
  return Response.json(result, { status: 201 });
});
