import { requirePartner } from "@/lib/auth";
import { handle } from "@/lib/http";
import { partnerHome } from "@/lib/partner";

// GET /api/partner/me: this partner's vehicles, waiting requests, bookings and earnings.
export const GET = handle(async () => {
  const user = await requirePartner();
  return Response.json({ user: { name: user.name }, ...(await partnerHome(user.partner_id)) });
});
