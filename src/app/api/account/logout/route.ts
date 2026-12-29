import { handle } from "@/lib/http";
import { logoutVisitor } from "@/lib/visitor-auth";

// POST /api/account/logout: ends the visitor's session.
export const POST = handle(async () => {
  await logoutVisitor();
  return Response.json({ ok: true });
});
