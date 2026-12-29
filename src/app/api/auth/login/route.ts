import { login, portalHome } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { loginInput } from "@/lib/validate";

// POST /api/auth/login {phone, pin, portal?}: sets an httpOnly session cookie.
// portal "admin" or "vendor" refuses a login from the wrong page.
export const POST = handle(async (req) => {
  const { phone, pin, portal } = await readJson(req, loginInput);
  const user = await login(phone, pin, portal);
  return Response.json({ user, home: portalHome(user.role) });
});
