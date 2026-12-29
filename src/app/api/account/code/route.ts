import { handle, readJson } from "@/lib/http";
import { codeRequestInput } from "@/lib/validate";
import { requestCode } from "@/lib/visitor-auth";

// POST /api/account/code {phone} | {email}: sends a 6-digit login code to the visitor's number or email.
// While developing without SMTP configured, the answer also carries devCode so the page can show it.
export const POST = handle(async (req) => {
  const { channel, target } = await readJson(req, codeRequestInput);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  return Response.json(await requestCode(channel, target, ip));
});
