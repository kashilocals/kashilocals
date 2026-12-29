import { availability } from "@/lib/catalog";
import { handle, readJson } from "@/lib/http";
import { availabilityInput } from "@/lib/validate";

// POST /api/availability {from, to, area, delivery, quantity, type?}
// Free count per model for those dates. Every search is logged as demand.
export const POST = handle(async (req) => {
  const input = await readJson(req, availabilityInput);
  return Response.json(await availability(input));
});
