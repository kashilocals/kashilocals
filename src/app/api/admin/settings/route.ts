import { updateSettings } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { settingsInput } from "@/lib/validate";

// PATCH /api/admin/settings {auto_offer?, rank_rule?, offer_window_minutes?, contact?}
export const PATCH = handle(async (req) => {
  const user = await requireAdmin();
  const patch = await readJson(req, settingsInput);
  return Response.json({ settings: await updateSettings(patch, { type: "admin", userId: user.id }) });
});
