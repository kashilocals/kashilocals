import { requireAdmin } from "@/lib/auth";
import { one, pool } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { bad, handle, notFound, readJson } from "@/lib/http";
import { catalogModelPatchInput } from "@/lib/validate";

type KeyParams = { params: Promise<{ id: string }> };

// PATCH /api/admin/catalog/models/:id: update model pricing, deposit, condition, order, or visibility.
export const PATCH = handle<KeyParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { id } = await params;
  const patch = await readJson(req, catalogModelPatchInput);
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  if (!entries.length) throw bad("No changes provided.");

  const sets = entries.map(([k], i) => `${k} = $${i + 2}`).join(", ");
  const values = entries.map(([, v]) => v);
  const updated = await one(
    `update vehicle_models set ${sets} where id = $1
     returning id, type, name, engine_cc, transmission, spec, model_year, condition, price_per_day, deposit, image, sort_order, is_active`,
    [id, ...values],
  );
  if (!updated) throw notFound("Model not found");
  await logEvent(pool, { type: "admin", userId: user.id }, "setting", `model:${id}`, "updated", patch as Record<string, unknown>);
  return Response.json({ model: updated });
});

