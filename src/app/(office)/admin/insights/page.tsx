import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AdminTop from "@/components/office/AdminTop";
import ChangePinForm from "@/components/office/ChangePinForm";
import { inr } from "@/components/office/api";
import { STATUS_LABEL, type BookingStatus } from "@/components/office/types";
import { currentUser } from "@/lib/auth";
import { one, q } from "@/lib/db";

export const metadata: Metadata = { title: "Insights" };
export const instant = false;

export default async function AdminInsightsPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login?next=/admin/insights");
  if (user.role !== "admin") redirect("/vendor");
  if (user.must_change_pin) return <ChangePinForm name={user.name} home="/admin/insights" />;

  const [summary, payouts, byStatus, topModels, topAreas, missedAreas, searchStats] = await Promise.all([
    one<{
      total_bookings: number;
      active_bookings: number;
      completed_bookings: number;
      cancelled_bookings: number;
      waitlisted_bookings: number;
      gross_booked_value: number;
    }>(
      `select count(*)::int as total_bookings,
              count(*) filter (where status in ('requested','offered','accepted','confirmed','handed_over'))::int as active_bookings,
              count(*) filter (where status in ('returned','settled'))::int as completed_bookings,
              count(*) filter (where status = 'cancelled')::int as cancelled_bookings,
              count(*) filter (where status = 'waitlisted')::int as waitlisted_bookings,
              coalesce(sum(total_amount) filter (where status <> 'cancelled'), 0)::int as gross_booked_value
         from bookings
        where created_at > now() - interval '30 days'`,
    ),
    one<{
      settlement_revenue: number;
      commission_earned: number;
      payouts_due: number;
      payouts_paid: number;
    }>(
      `select coalesce(sum(rental_amount), 0)::int as settlement_revenue,
              coalesce(sum(commission), 0)::int as commission_earned,
              coalesce(sum(partner_share) filter (where status = 'due'), 0)::int as payouts_due,
              coalesce(sum(partner_share) filter (where status = 'paid'), 0)::int as payouts_paid
         from partner_settlements
        where created_at > now() - interval '30 days'`,
    ),
    q<{ status: BookingStatus; count: number }>(
      `select status::text as status, count(*)::int as count
         from bookings
        where created_at > now() - interval '30 days'
        group by status
        order by count desc`,
    ),
    q<{ model_name: string; bookings: number; revenue: number }>(
      `select m.name as model_name, count(*)::int as bookings,
              coalesce(sum(b.total_amount), 0)::int as revenue
         from bookings b join vehicle_models m on m.id = b.model_id
        where b.created_at > now() - interval '30 days' and b.status <> 'cancelled'
        group by m.name
        order by bookings desc, revenue desc
        limit 8`,
    ),
    q<{ area_name: string; bookings: number; searches: number }>(
      `select a.name as area_name,
              (select count(*)::int from bookings b where b.area_id = a.id and b.created_at > now() - interval '30 days') as bookings,
              (select count(*)::int from availability_searches s where s.area_id = a.id and s.searched_at > now() - interval '30 days') as searches
         from areas a
        order by bookings desc, searches desc
        limit 10`,
    ),
    q<{ area_name: string; missed: number }>(
      `select coalesce(a.name, 'Unknown') as area_name, count(*)::int as missed
         from availability_searches s left join areas a on a.id = s.area_id
        where s.models_free = 0 and s.searched_at > now() - interval '30 days'
        group by a.name
        order by missed desc
        limit 6`,
    ),
    one<{ total_searches: number; missed_searches: number }>(
      `select count(*)::int as total_searches,
              count(*) filter (where models_free = 0)::int as missed_searches
         from availability_searches
        where searched_at > now() - interval '30 days'`,
    ),
  ]);

  const maxModelBookings = Math.max(1, ...topModels.map((m) => m.bookings));
  const maxAreaCount = Math.max(1, ...topAreas.map((a) => a.searches + a.bookings));
  const totalS = searchStats?.total_searches ?? 0;
  const missedS = searchStats?.missed_searches ?? 0;
  const missRate = totalS ? Math.round((missedS / totalS) * 100) : 0;

  return (
    <>
      <AdminTop adminName={user.name} sub="Insights · last 30 days" current="insights" />
      <main className="o-wrap">
        <div className="o-sec-h">
          <div>
            <h1>Demand &amp; revenue insights</h1>
            <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
              Rolling 30-day snapshot of bookings, commission, searches, and missed demand.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 12,
            marginBottom: 20,
          }}
        >
          {[
            { label: "Booked value (excl. cancelled)", value: inr(summary?.gross_booked_value ?? 0) },
            { label: "Kashi Locals commission", value: inr(payouts?.commission_earned ?? 0) },
            { label: "Partner payouts due", value: inr(payouts?.payouts_due ?? 0) },
            { label: "Partner payouts paid", value: inr(payouts?.payouts_paid ?? 0) },
            { label: "Total bookings", value: String(summary?.total_bookings ?? 0) },
            { label: "Searches (0-stock rate)", value: `${totalS} (${missRate}%)` },
          ].map((k) => (
            <div key={k.label} className="o-card" style={{ padding: "14px 16px" }}>
              <div className="o-mut o-small">{k.label}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{k.value}</div>
            </div>
          ))}
        </div>

        <div className="o-cols">
          <div style={{ display: "grid", gap: 18 }}>
            <section className="o-card">
              <h2 style={{ marginBottom: 12 }}>Top models</h2>
              {topModels.length ? (
                <div style={{ display: "grid", gap: 10 }}>
                  {topModels.map((m) => (
                    <div key={m.model_name} style={{ display: "grid", gap: 4 }}>
                      <div className="o-row">
                        <b>{m.model_name}</b>
                        <span className="o-small o-mut">
                          {m.bookings} booking{m.bookings === 1 ? "" : "s"} · {inr(m.revenue)}
                        </span>
                      </div>
                      <div style={{ height: 8, background: "var(--sand)", borderRadius: 999, overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${(m.bookings / maxModelBookings) * 100}%`,
                            height: "100%",
                            background: "#f2a065",
                            borderRadius: 999,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="o-mut">No bookings in the last 30 days.</p>
              )}
            </section>

            <section className="o-card">
              <h2 style={{ marginBottom: 12 }}>Area demand (searches vs bookings)</h2>
              <div style={{ display: "grid", gap: 10 }}>
                {topAreas.map((a) => (
                  <div key={a.area_name} style={{ display: "grid", gap: 4 }}>
                    <div className="o-row">
                      <span>{a.area_name}</span>
                      <span className="o-small o-mut">
                        {a.bookings} booked · {a.searches} searched
                      </span>
                    </div>
                    <div style={{ height: 8, background: "var(--sand)", borderRadius: 999, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${((a.bookings + a.searches) / maxAreaCount) * 100}%`,
                          height: "100%",
                          background: "#5ea38f",
                          borderRadius: 999,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div style={{ display: "grid", gap: 18 }}>
            <section className="o-card">
              <h2 style={{ marginBottom: 12 }}>Bookings by status</h2>
              {byStatus.length ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {byStatus.map((row) => (
                    <div key={row.status} className="o-kv">
                      <span>
                        <span className={`o-chip ${row.status}`}>{STATUS_LABEL[row.status] ?? row.status}</span>
                      </span>
                      <b>{row.count}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="o-mut">No bookings yet.</p>
              )}
            </section>

            <section className="o-card">
              <h2 style={{ marginBottom: 8 }}>Missed demand (nothing free)</h2>
              <p className="o-mut o-small" style={{ marginTop: 0 }}>
                Areas where visitors checked availability and saw zero free models. Add vendors or vehicles here first.
              </p>
              {missedAreas.length ? (
                <div style={{ display: "grid", gap: 6 }}>
                  {missedAreas.map((a) => (
                    <div key={a.area_name} className="o-kv">
                      <span>{a.area_name}</span>
                      <b>{a.missed} missed</b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="o-mut">No missed searches in the last 30 days.</p>
              )}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}

