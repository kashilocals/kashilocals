import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminTop from "@/components/office/AdminTop";
import CatalogManager, { type CatalogAreaAdmin, type CatalogModelAdmin } from "@/components/office/CatalogManager";
import ChangePinForm from "@/components/office/ChangePinForm";
import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const metadata: Metadata = { title: "Catalogue & pricing" };
export const instant = false;

export default async function AdminCatalogPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login?next=/admin/catalog");
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/admin/catalog" />;

  const [models, areas] = await Promise.all([
    q<CatalogModelAdmin>(
      `select id, type, name, engine_cc, transmission, spec, model_year, condition, price_per_day, deposit, image, sort_order, is_active
         from vehicle_models
        order by type, sort_order, price_per_day`,
    ),
    q<CatalogAreaAdmin>(
      `select id, name, delivery_fee, sort_order, is_active
         from areas
        order by sort_order, name`,
    ),
  ]);

  return (
    <>
      <AdminTop adminName={user.name} sub="Catalogue & pricing" current="catalog" />
      <main className="o-wrap">
        <div className="o-sec-h">
          <div>
            <h1>Catalogue &amp; pricing</h1>
            <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
              Manage models, daily rates, security deposits, and Varanasi delivery areas.
            </p>
          </div>
        </div>
        <CatalogManager initialModels={models} initialAreas={areas} />
      </main>
    </>
  );
}

