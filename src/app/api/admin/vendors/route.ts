import { requireAdmin } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { newVendorInput } from "@/lib/validate";
import { listVendors, registerVendor } from "@/lib/vendors";

// GET /api/admin/vendors: every vendor with vehicle counts.
export const GET = handle(async () => {
  await requireAdmin();
  return Response.json({ vendors: await listVendors() });
});

// POST /api/admin/vendors {business_name, owner_name, phone, ...}: register a vendor and their login.
// The answer carries the temporary PIN once; it is never stored or logged.
export const POST = handle(async (req) => {
  const user = await requireAdmin();
  const input = await readJson(req, newVendorInput);
  return Response.json(await registerVendor(input, { type: "admin", userId: user.id }), {
    status: 201,
    headers: { "cache-control": "no-store" },
  });
});
