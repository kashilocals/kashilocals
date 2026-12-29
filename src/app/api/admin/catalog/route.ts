import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { handle } from "@/lib/http";

// GET /api/admin/catalog: all vehicle models and delivery areas (including inactive ones).
export const GET = handle(async () => {
  await requireAdmin();
  const [models, areas] = await Promise.all([
    q(
      `select id, type, name, engine_cc, transmission, spec, model_year, condition, price_per_day, deposit, image, sort_order, is_active
         from vehicle_models
        order by type, sort_order, price_per_day`,
    ),
    q(
      `select id, name, delivery_fee, sort_order, is_active
         from areas
        order by sort_order, name`,
    ),
  ]);
  return Response.json({ models, areas });
});

