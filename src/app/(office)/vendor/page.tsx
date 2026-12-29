import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ChangePinForm from "@/components/office/ChangePinForm";
import PartnerApp, { type PartnerData } from "@/components/office/PartnerApp";
import { currentUser } from "@/lib/auth";
import { partnerHome } from "@/lib/partner";

export const metadata: Metadata = { title: "Vendor" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

export default async function VendorPage() {
  const user = await currentUser();
  if (!user) redirect("/vendor/login?next=/vendor");
  if (user.role !== "partner" || !user.partner_id) redirect("/admin");
  // A vendor registered by the team has a temporary PIN and must choose their own first.
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/vendor" />;
  const initial = JSON.parse(JSON.stringify({ user: { name: user.name }, ...(await partnerHome(user.partner_id)) })) as PartnerData;
  return <PartnerApp initial={initial} />;
}
