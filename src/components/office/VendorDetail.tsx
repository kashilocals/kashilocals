"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { api, inr, timeAgo } from "./api";
import PinCard from "./PinCard";
import { VENDOR_STATUS_LABEL, type AdminVehicle, type VendorFull, type VendorOptions, type VendorStatus } from "./types";
import { useToast } from "./useToast";
import VehicleForm from "./VehicleForm";
import VendorForm from "./VendorForm";

type Detail = { vendor: VendorFull; vehicles: AdminVehicle[] };

const CONDITION = { good: "Good", very_good: "Very good", like_new: "Like new" } as const;
const VEHICLE_STATUS: Record<string, string> = {
  free: "Free",
  held: "Held",
  booked: "Booked",
  on_ride: "On ride",
  busy: "Not available",
  repair: "In repair",
  partner_paused: "Vendor not live",
  retired: "Retired",
};

const fullDate = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–");

// Days from today (Varanasi) to d; negative when past.
function daysTo(d: string | null) {
  if (!d) return null;
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);
}
function ExpiryText({ d }: { d: string | null }) {
  const n = daysTo(d);
  if (n === null) return <span className="o-mut">–</span>;
  const cls = n < 0 ? "o-exp bad" : n <= 30 ? "o-exp soon" : "o-exp";
  return <span className={cls}>{fullDate(d)}{n < 0 ? " (expired)" : n <= 30 ? ` (${n} d)` : ""}</span>;
}

export default function VendorDetail({ initial, options }: { initial: Detail; options: VendorOptions }) {
  const [data, setData] = useState<Detail>(initial);
  const [editing, setEditing] = useState(false);
  const [vehicleForm, setVehicleForm] = useState<AdminVehicle | "new" | null>(null);
  const [pin, setPin] = useState<{ phone: string; pin: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [showRetired, setShowRetired] = useState(false);
  const { show, node: toast } = useToast();
  const v = data.vendor;
  const areaName = (id: string) => options.areas.find((a) => a.id === id)?.name ?? id;

  const refresh = useCallback(async () => {
    try {
      setData(await api<Detail>(`/api/admin/vendors/${initial.vendor.id}`));
    } catch (e) {
      show((e as Error).message, true);
    }
  }, [initial.vendor.id, show]);

  async function act<T>(key: string, path: string, method: string, body: unknown, done: string): Promise<T | null> {
    setBusy(key);
    try {
      const r = await api<T>(path, method, body);
      show(done);
      await refresh();
      return r;
    } catch (e) {
      show((e as Error).message, true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function setStatus(status: VendorStatus) {
    if (status === "left" && !confirm(`Mark ${v.business_name} as left? Their login stops working and they get no more requests.`)) return;
    const r = await act<{ requeued: number }>("status", `/api/admin/vendors/${v.id}/status`, "PATCH", { status, reason: reason.trim() || undefined }, `${v.business_name}: ${VENDOR_STATUS_LABEL[status]}`);
    if (r) {
      setReason("");
      if (r.requeued) show(`${r.requeued} waiting request${r.requeued > 1 ? "s" : ""} taken back from ${v.business_name}`);
    }
  }

  async function resetPin() {
    if (!confirm(`Give ${v.owner_name} a new temporary PIN? Their current PIN stops working and they are signed out.`)) return;
    const r = await act<{ phone: string; pin: string }>("pin", `/api/admin/vendors/${v.id}/pin`, "POST", {}, "New temporary PIN made");
    if (r) setPin({ phone: r.phone, pin: r.pin });
  }

  const vehicles = data.vehicles.filter((x) => showRetired || x.status !== "retired");
  const retiredCount = data.vehicles.filter((x) => x.status === "retired").length;
  const others = (["onboarding", "live", "paused", "left"] as VendorStatus[]).filter((s) => s !== v.status);

  return (
    <>
      <div className="o-sec-h">
        <div>
          <p className="o-small" style={{ margin: "0 0 4px" }}>
            <Link href="/admin/vendors">← All vendors</Link>
          </p>
          <h1>
            {v.business_name} <span className="o-code">{v.code}</span>
          </h1>
        </div>
        <span className={`o-chip v-${v.status}`}>{VENDOR_STATUS_LABEL[v.status]}</span>
      </div>
      {v.status === "paused" && v.pause_reason && <p className="o-hint" style={{ margin: 0 }}>Paused: {v.pause_reason}</p>}

      {pin && <PinCard name={v.owner_name} phone={pin.phone} pin={pin.pin} isReset onClose={() => setPin(null)} />}

      <div className="o-cols">
        <div style={{ display: "grid", gap: 18 }}>
          <section className="o-card" aria-labelledby="det">
            <div className="o-sec-h">
              <h2 id="det">Details</h2>
              {!editing && (
                <button className="o-btn sm" onClick={() => setEditing(true)}>
                  Edit
                </button>
              )}
            </div>
            {editing ? (
              <VendorForm
                options={options}
                vendor={v}
                onSaved={async () => {
                  setEditing(false);
                  show("Vendor saved");
                  await refresh();
                }}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <dl className="o-dl">
                <dt>Owner</dt>
                <dd>{v.owner_name}</dd>
                <dt>Mobile (login)</dt>
                <dd>
                  <a href={`tel:+91${v.phone}`}>{v.phone}</a>
                </dd>
                <dt>WhatsApp</dt>
                <dd>{v.whatsapp ? <a href={`https://wa.me/${v.whatsapp}`} target="_blank" rel="noreferrer">+{v.whatsapp}</a> : "–"}</dd>
                <dt>Email</dt>
                <dd>{v.email ?? "–"}</dd>
                <dt>Base area</dt>
                <dd>{areaName(v.base_area_id)}</dd>
                <dt>Address</dt>
                <dd>{v.address ?? "–"}</dd>
                <dt>Delivers to</dt>
                <dd>{v.delivery_areas.length ? v.delivery_areas.map(areaName).join(", ") : "No delivery (visitors collect)"}</dd>
                <dt>Licence no.</dt>
                <dd>{v.rental_licence_no ?? <span className="o-exp bad">Not given</span>}</dd>
                <dt>Licence valid till</dt>
                <dd>
                  <ExpiryText d={v.rental_licence_expiry} />
                </dd>
                <dt>UPI for payouts</dt>
                <dd>{v.upi_id ?? "–"}</dd>
                <dt>Joined</dt>
                <dd>{fullDate(v.joined_on)}</dd>
                <dt>Notes</dt>
                <dd style={{ whiteSpace: "pre-wrap" }}>{v.notes ?? "–"}</dd>
              </dl>
            )}
          </section>

          <section className="o-card" aria-labelledby="veh">
            <div className="o-sec-h">
              <h2 id="veh">Vehicles</h2>
              <span className="o-row" style={{ gap: 8 }}>
                {retiredCount > 0 && (
                  <button className="o-btn sm" onClick={() => setShowRetired((s) => !s)}>
                    {showRetired ? "Hide retired" : `Show retired (${retiredCount})`}
                  </button>
                )}
                {vehicleForm === null && (
                  <button className="o-btn pri sm" onClick={() => setVehicleForm("new")}>
                    Add vehicle
                  </button>
                )}
              </span>
            </div>
            {vehicleForm === "new" && (
              <VehicleForm
                vendorId={v.id}
                options={options}
                onCancel={() => setVehicleForm(null)}
                onSaved={async (msg) => {
                  setVehicleForm(null);
                  show(msg);
                  await refresh();
                }}
              />
            )}
            {vehicles.length ? (
              <ul className="o-vlist">
                {vehicles.map((x) =>
                  vehicleForm !== null && vehicleForm !== "new" && vehicleForm.id === x.id ? (
                    <li key={x.id}>
                      <VehicleForm
                        vendorId={v.id}
                        options={options}
                        vehicle={x}
                        onCancel={() => setVehicleForm(null)}
                        onSaved={async (msg) => {
                          setVehicleForm(null);
                          show(msg);
                          await refresh();
                        }}
                      />
                    </li>
                  ) : (
                    <li key={x.id} className={x.status === "retired" ? "retired" : ""}>
                      <div className="o-row">
                        <div>
                          <b>{x.registration_no}</b> · {x.model_name}
                          <div className="o-small o-mut">
                            {[x.year, x.colour, CONDITION[x.condition], x.plate_type === "private" ? "private plate" : "commercial plate"].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        <span className="o-row" style={{ gap: 8 }}>
                          <span className={`o-chip ${x.status === "retired" ? "cancelled" : x.status === "unavailable" ? "busy" : (x.status_now ?? "")}`}>
                            {x.status === "retired" ? "Retired" : x.status === "unavailable" ? "Switched off" : VEHICLE_STATUS[x.status_now ?? ""] ?? x.status_now}
                            {x.booking_code ? ` · ${x.booking_code}` : ""}
                          </span>
                          {vehicleForm === null && (
                            <button className="o-btn sm" onClick={() => setVehicleForm(x)}>
                              Edit
                            </button>
                          )}
                        </span>
                      </div>
                      <div className="o-vmeta o-small">
                        <span>
                          Net {inr(x.net_rate_per_day)}/day · visitor {inr(x.price_per_day)}
                          {x.net_rate_per_day >= x.price_per_day && <b className="o-exp bad"> · no margin</b>}
                        </span>
                        <span>
                          Insurance <ExpiryText d={x.insurance_expiry} />
                        </span>
                        <span>
                          PUC <ExpiryText d={x.puc_expiry} />
                        </span>
                        <span>
                          Permit <ExpiryText d={x.permit_expiry} />
                        </span>
                        {x.plate_type === "private" && <b className="o-exp soon">Private plate</b>}
                      </div>
                      {x.notes && <div className="o-small o-mut">{x.notes}</div>}
                    </li>
                  ),
                )}
              </ul>
            ) : (
              vehicleForm !== "new" && <p className="o-mut">No vehicles yet. Add the vendor&apos;s vehicles here; vendors can&apos;t add them themselves.</p>
            )}
          </section>
        </div>

        <div style={{ display: "grid", gap: 18 }}>
          <section className="o-card o-ctl" aria-labelledby="st">
            <h2 id="st">Status</h2>
            <p className="o-small o-mut" style={{ margin: 0 }}>
              {v.status === "live"
                ? "Live: gets requests, and their free vehicles count on the website."
                : v.status === "onboarding"
                  ? "Onboarding: can log in, but gets no requests and their vehicles don't count on the website yet."
                  : v.status === "paused"
                    ? "Paused: no requests; their vehicles don't count on the website."
                    : "Left: can't log in; no requests."}
            </p>
            {(v.status === "live" || v.status === "onboarding") && (
              <label className="o-field">
                Reason <span className="o-mut o-small">(shown to the vendor if you pause)</span>
                <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Licence renewal pending" />
              </label>
            )}
            <div className="o-acts">
              {others.map((s) => (
                <button key={s} className={`o-btn sm${s === "live" ? " ok" : s === "left" ? " warn" : ""}`} disabled={busy === "status"} onClick={() => setStatus(s)}>
                  {s === "live" ? "Make live" : s === "paused" ? "Pause" : s === "onboarding" ? "Back to onboarding" : "Mark as left"}
                </button>
              ))}
            </div>
          </section>

          <section className="o-card o-ctl" aria-labelledby="lg">
            <h2 id="lg">Login</h2>
            <div className="o-kv">
              <span>Logs in at</span>
              <span>/vendor/login</span>
            </div>
            <div className="o-kv">
              <span>Mobile</span>
              <b>{v.phone}</b>
            </div>
            <div className="o-kv">
              <span>PIN</span>
              <span>{!v.user_id ? "No login yet" : v.must_change_pin ? "Temporary (not changed yet)" : "Their own"}</span>
            </div>
            <div className="o-kv">
              <span>Last login</span>
              <span suppressHydrationWarning>{v.last_login_at ? timeAgo(v.last_login_at) : "Never"}</span>
            </div>
            {!v.login_active && v.user_id && <p className="o-hint" style={{ margin: 0 }}>Login switched off (vendor has left).</p>}
            <button className="o-btn" disabled={busy === "pin"} onClick={resetPin}>
              {v.user_id ? "Reset PIN" : "Create login"}
            </button>
          </section>

          <section className="o-card o-ctl" aria-labelledby="dc">
            <h2 id="dc">Documents</h2>
            <p className="o-small o-mut" style={{ margin: 0 }}>
              Rental licence, each vehicle&apos;s RC, insurance and PUC, seen by the team.
            </p>
            <div className="o-kv">
              <span>Last checked</span>
              <b>{v.documents_checked_on ? fullDate(v.documents_checked_on) : "Never"}</b>
            </div>
            <button
              className="o-btn ok"
              disabled={busy === "docs"}
              onClick={() => act("docs", `/api/admin/vendors/${v.id}/documents`, "POST", {}, "Documents marked checked today")}
            >
              Documents checked today
            </button>
          </section>

          {data.vehicles.some((x) => x.status !== "retired") && (
            <section className="o-card" aria-label="Fleet summary">
              <div className="o-kv">
                <span>Vehicles on / total</span>
                <b>
                  {data.vehicles.filter((x) => x.status === "available").length} / {data.vehicles.filter((x) => x.status !== "retired").length}
                </b>
              </div>
              <div className="o-kv">
                <span>Next paper expiry</span>
                <ExpiryText
                  d={
                    data.vehicles
                      .filter((x) => x.status !== "retired")
                      .flatMap((x) => [x.insurance_expiry, x.puc_expiry, x.permit_expiry])
                      .filter((d): d is string => !!d)
                      .sort()[0] ?? null
                  }
                />
              </div>
              <div className="o-kv">
                <span>Lowest net rate</span>
                <span>{inr(Math.min(...data.vehicles.filter((x) => x.status !== "retired").map((x) => x.net_rate_per_day)))}/day</span>
              </div>
              <p className="o-small o-mut" style={{ margin: "6px 0 0" }}>
                Dates turn amber 30 days before they expire and red once expired.
              </p>
            </section>
          )}
        </div>
      </div>
      {toast}
    </>
  );
}
