import { clientIp, handle, readJson } from "@/lib/http";
import { codeRequestInput } from "@/lib/validate";
import { requestCode } from "@/lib/visitor-auth";

// POST /api/account/code {email}: sends a 6-digit login code to the visitor's email.
// While developing without SMTP configured, the answer also carries devCode so the page can show it.
export const POST = handle(async (req) => {
  const { channel, target } = await readJson(req, codeRequestInput);
  return Response.json(await requestCode(channel, target, clientIp(req)));
});
