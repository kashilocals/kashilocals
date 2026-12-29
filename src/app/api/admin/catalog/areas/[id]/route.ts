import { requireAdmin } from "@/lib/auth";
import { one, pool } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { bad, conflict, handle, notFound, readJson } from "@/lib/http";
import { catalogAreaPatchInput } from "@/lib/validate";

type KeyParams = { params: Promise<{ id: string }> };

// PATCH /api/admin/catalog/areas/:id: update area name, delivery fee, sort order, or visibility.
export const PATCH = handle<KeyParams>(async (req, { params }) => {
  const user = await requireAdmin();
  const { id } = await params;
  const patch = await readJson(req, catalogAreaPatchInput);
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  if (!entries.length) throw bad("No changes provided.");

  const sets = entries.map(([k], i) => `${k} = $${i + 2}`).join(", ");
  const values = entries.map(([, v]) => v);
  try {
    const area = await one(
      `update areas set ${sets} where id = $1
       returning id, name, delivery_fee, sort_order, is_active`,
      [id, ...values],
    );
    if (!area) throw notFound("Area not found");
    await logEvent(pool, { type: "admin", userId: user.id }, "setting", `area:${id}`, "updated", patch as Record<string, unknown>);
    return Response.json({ area });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw conflict("Another area already uses that name.");
    }
    throw err;
  }
});

