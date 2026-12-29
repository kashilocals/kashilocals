import { createBooking } from "@/lib/bookings";
import { ApiError, handle, readJson } from "@/lib/http";
import { bookingInput } from "@/lib/validate";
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

// POST /api/bookings: a visitor's request from the website. The visitor must be logged in
// (phone or email one-time code); any already-verified phone/email on their session always wins.
export const POST = handle(async (req) => {
  const visitor = await currentVisitor();
  if (!visitor) throw new ApiError(401, "Please log in to send your request.");
  const input = await readJson(req, bookingInput);
  if (input.website) return Response.json({ code: "KL-0000", status: "requested" }, { status: 201 }); // honeypot
  limit(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local");
  const result = await createBooking({
    ...input,
    visitorId: visitor.id,
    whatsapp: visitor.whatsapp ?? input.whatsapp,
    email: visitor.email ?? input.email,
  });
  return Response.json(result, { status: 201 });
});
