import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AdminTop from "@/components/office/AdminTop";
import ChangePinForm from "@/components/office/ChangePinForm";
import { VENDOR_STATUS_LABEL, type VendorRow } from "@/components/office/types";
import { currentUser } from "@/lib/auth";
import { todayIST } from "@/lib/catalog";
import { listVendors } from "@/lib/vendors";

export const metadata: Metadata = { title: "Vendors" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

const fmt = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–";

export default async function VendorsPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login?next=/admin/vendors");
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/admin/vendors" />;
  const vendors = (await listVendors()) as VendorRow[];
  const today = todayIST();
  const soon = new Date(Date.parse(today) + 30 * 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <AdminTop adminName={user.name} sub="Vendors" current="vendors" />
      <main className="o-wrap">
        <div className="o-sec-h">
          <div>
            <h1>Vendors</h1>
            <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
              Rental shops the team has registered. Visitors never see them. Vendors log in at /vendor/login with their mobile and PIN.
            </p>
          </div>
          <Link className="o-btn pri" href="/admin/vendors/new">
            Register vendor
          </Link>
        </div>
        <section className="o-card">
          {vendors.length ? (
            <table className="o-table o-vtable">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Business</th>
                  <th>Owner</th>
                  <th>Mobile</th>
                  <th>Status</th>
                  <th>Base area</th>
                  <th title="Vehicles switched on / all vehicles (not retired)">Vehicles on / total</th>
                  <th>Licence valid till</th>
                  <th>Documents checked</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((v) => {
                  const lic = v.rental_licence_expiry;
                  const licCls = !lic || lic < today ? "o-exp bad" : lic <= soon ? "o-exp soon" : "";
                  return (
                    <tr key={v.id} className={v.status === "left" ? "left" : ""}>
                      <td>
                        <Link className="o-code" href={`/admin/vendors/${v.id}`}>
                          {v.code}
                        </Link>
                      </td>
                      <td>
                        <Link href={`/admin/vendors/${v.id}`}>
                          <b>{v.business_name}</b>
                        </Link>
                        {v.has_login && v.must_change_pin && <div className="o-small o-mut">Hasn&apos;t set own PIN yet</div>}
                        {!v.has_login && <div className="o-small o-mut">No login</div>}
                      </td>
                      <td>{v.owner_name}</td>
                      <td>
                        <a href={`tel:+91${v.phone}`}>{v.phone}</a>
                      </td>
                      <td>
                        <span className={`o-chip v-${v.status}`} title={v.pause_reason ?? undefined}>
                          {VENDOR_STATUS_LABEL[v.status]}
                        </span>
                      </td>
                      <td>{v.base_area_name}</td>
                      <td>
                        {v.vehicles_live} / {v.vehicles_total}
                      </td>
                      <td className={licCls}>{lic ? fmt(lic) : "Not given"}</td>
                      <td>{fmt(v.documents_checked_on)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="o-mut">No vendors yet. Register the first one.</p>
          )}
        </section>
      </main>
    </>
  );
}
