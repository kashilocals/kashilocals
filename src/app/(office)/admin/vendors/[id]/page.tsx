import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import AdminTop from "@/components/office/AdminTop";
import ChangePinForm from "@/components/office/ChangePinForm";
import type { AdminVehicle, VendorFull } from "@/components/office/types";
import VendorDetail from "@/components/office/VendorDetail";
import { currentUser } from "@/lib/auth";
import { ApiError } from "@/lib/http";
import { vendorDetail, vendorFormOptions } from "@/lib/vendors";

export const metadata: Metadata = { title: "Vendor" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

export default async function VendorDetailPage({ params }: PageProps<"/admin/vendors/[id]">) {
  const { id: raw } = await params;
  const user = await currentUser();
  if (!user) redirect(`/admin/login?next=/admin/vendors/${encodeURIComponent(raw)}`);
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home={`/admin/vendors/${encodeURIComponent(raw)}`} />;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();
  let detail;
  try {
    detail = await vendorDetail(id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const initial = JSON.parse(JSON.stringify(detail)) as { vendor: VendorFull; vehicles: AdminVehicle[] };
  const options = await vendorFormOptions();
  return (
    <>
      <AdminTop adminName={user.name} sub={`Vendor ${initial.vendor.code}`} current="vendors" />
      <main className="o-wrap">
        <VendorDetail key={initial.vendor.id} initial={initial} options={options} />
      </main>
    </>
  );
}
