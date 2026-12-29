import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AdminTop from "@/components/office/AdminTop";
import ChangePinForm from "@/components/office/ChangePinForm";
import NewVendor from "@/components/office/NewVendor";
import { currentUser } from "@/lib/auth";
import { vendorFormOptions } from "@/lib/vendors";

export const metadata: Metadata = { title: "Register vendor" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

export default async function NewVendorPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login?next=/admin/vendors/new");
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/admin/vendors/new" />;
  const options = await vendorFormOptions();
  return (
    <>
      <AdminTop adminName={user.name} sub="Register vendor" current="vendors" />
      <main className="o-wrap o-narrow">
        <div>
          <p className="o-small" style={{ margin: "0 0 4px" }}>
            <Link href="/admin/vendors">← All vendors</Link>
          </p>
          <h1>Register a vendor</h1>
          <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
            Their mobile number becomes their login. After saving you get a temporary PIN to send them; they choose their own PIN the first time
            they log in. A vendor code is given automatically.
          </p>
        </div>
        <section className="o-card">
          <NewVendor options={options} />
        </section>
      </main>
    </>
  );
}
