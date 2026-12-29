import { requireAdmin } from "@/lib/auth";
import { one, pool } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { conflict, handle, readJson } from "@/lib/http";
import { catalogAreaCreateInput } from "@/lib/validate";

// POST /api/admin/catalog/areas: add a new Varanasi delivery area.
export const POST = handle(async (req) => {
  const user = await requireAdmin();
  const input = await readJson(req, catalogAreaCreateInput);
  try {
    const area = await one(
      `insert into areas (id, name, delivery_fee, sort_order, is_active)
       values ($1, $2, $3, $4, $5)
       returning id, name, delivery_fee, sort_order, is_active`,
      [input.id, input.name, input.delivery_fee, input.sort_order, input.is_active],
    );
    await logEvent(pool, { type: "admin", userId: user.id }, "setting", `area:${input.id}`, "created", input as Record<string, unknown>);
    return Response.json({ area }, { status: 201 });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw conflict("An area with that ID or name already exists.");
    }
    throw err;
  }
});

