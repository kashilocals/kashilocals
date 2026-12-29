import { listAreas, listModels } from "@/lib/catalog";
import { handle } from "@/lib/http";
import { publicContact } from "@/lib/settings";

// GET /api/catalog: areas, models with prices, and the brand's contact details. No stock, no partners.
export const GET = handle(async () => {
  const [areas, models, contact] = await Promise.all([listAreas(), listModels(), publicContact()]);
  return Response.json({ areas, models, contact });
});
