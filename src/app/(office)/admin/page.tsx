import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminDashboard from "@/components/office/AdminDashboard";
import ChangePinForm from "@/components/office/ChangePinForm";
import type { Overview } from "@/components/office/types";
import { currentUser } from "@/lib/auth";
import { adminOverview } from "@/lib/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

export default async function AdminPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login?next=/admin");
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/admin" />;
  // Same JSON shape the dashboard gets when it refreshes from /api/admin/overview.
  const initial = JSON.parse(JSON.stringify(await adminOverview())) as Overview;
  return <AdminDashboard initial={initial} adminName={user.name} />;
}
