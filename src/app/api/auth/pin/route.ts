import { changePin, currentUser } from "@/lib/auth";
import { ApiError, handle, readJson } from "@/lib/http";
import { changePinInput } from "@/lib/validate";

// POST /api/auth/pin {currentPin, newPin}: the signed-in admin or vendor sets a new PIN.
export const POST = handle(async (req) => {
  const user = await currentUser();
  if (!user) throw new ApiError(401, "Please log in.");
  const { currentPin, newPin } = await readJson(req, changePinInput);
  await changePin(user, currentPin, newPin);
  return Response.json({ ok: true });
});
