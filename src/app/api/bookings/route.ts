import { createRequest } from "@/lib/bookings";
import { one } from "@/lib/db";
import { readForm, readUpload } from "@/lib/documents";
import { ApiError, bad, clientIp, handle, hourlyLimiter } from "@/lib/http";
import { requestInput } from "@/lib/validate";
import { currentVisitor } from "@/lib/visitor-auth";

// Ten requests an hour from one address is plenty for a real visitor.
const limit = hourlyLimiter(10, "Too many requests. Message us on WhatsApp instead.");
// Each request stores two ID files, so on the live site one account can't send more than this in a
// day (not while developing, so npm run api:check can be run again and again).
const REQUESTS_PER_DAY = process.env.NODE_ENV === "production" ? 10 : Infinity;

// POST /api/bookings (multipart/form-data): a visitor's request from the website.
//   payload          JSON: {from, to, area, delivery, lines: [{model, quantity}], name, whatsapp, email, address, notes, website}
//   aadhaar          the visitor's Aadhaar card, a PDF or a photo (up to 5 MB)
//   driving_licence  the visitor's driving licence, a PDF or a photo (up to 5 MB)
// The visitor must be logged in with an email one-time code, so the booking always goes to a
// verified email. Each model in `lines` becomes its own booking line of one request.
export const POST = handle(async (req) => {
  const visitor = await currentVisitor();
  if (!visitor?.email) throw new ApiError(401, "Please verify your email to send your request.");
  const today = await one<{ n: number }>(
    "select count(*)::int as n from requests where customer_id = $1 and created_at > now() - interval '1 day'",
    [visitor.id],
  );
  if ((today?.n ?? 0) >= REQUESTS_PER_DAY) throw new ApiError(429, "Too many requests today. Message us on WhatsApp instead.");
  const form = await readForm(req);
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    throw bad("We couldn't read your request. Please try again.");
  }
  const input = requestInput.parse(payload);
  if (input.website) return Response.json({ code: "KL-0000", status: "requested", lines: [] }, { status: 201 }); // honeypot
  limit(clientIp(req));
  const documents = {
    aadhaar: await readUpload(form.get("aadhaar"), "aadhaar"),
    driving_licence: await readUpload(form.get("driving_licence"), "driving_licence"),
  };
  const result = await createRequest({
    ...input,
    visitorId: visitor.id,
    whatsapp: input.whatsapp,
    email: visitor.email,
    documents,
  });
  return Response.json(result, { status: 201 });
});
