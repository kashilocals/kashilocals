import { handle, readJson } from "@/lib/http";
import { codeVerifyInput } from "@/lib/validate";
import { publicVisitor, verifyCode } from "@/lib/visitor-auth";

// POST /api/account/verify {phone, code} | {email, code}: checks the code and sets the kl_visitor cookie.
export const POST = handle(async (req) => {
  const { channel, target, code } = await readJson(req, codeVerifyInput);
  const visitor = await verifyCode(channel, target, code);
  return Response.json({ customer: publicVisitor(visitor) });
});
