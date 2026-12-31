"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, dayName, inr, minutesLeft, shortDate, timeAgo } from "./api";
import BookingDrawer from "./BookingDrawer";
import { STATUS_LABEL, type Booking, type Overview, type Settings, type Todo } from "./types";
import { useToast } from "./useToast";

const RULES: { key: Settings["rank_rule"]; label: string; hint: string }[] = [
  { key: "margin", label: "Best margin", hint: "Highest margin first, then reliability, then distance" },
  { key: "reliable", label: "Most reliable", hint: "Partners who accept most often first, then margin" },
  { key: "near", label: "Nearest", hint: "Partners based in the visitor's area first, then margin" },
];

// Which bookings each stage card shows when clicked.
const STAGE_FILTER: Record<string, Booking["status"][]> = {
  requested: ["requested", "waitlisted"],
  offered: ["offered"],
  accepted: ["accepted"],
  confirmed: ["confirmed"],
  handed_over: ["handed_over"],
  returned: ["returned"],
};

export default function AdminDashboard({ initial, adminName }: { initial: Overview; adminName: string }) {
  const [data, setData] = useState<Overview>(initial);
  const [filter, setFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [contactDraft, setContactDraft] = useState(() => initial.settings.contact);
  const { show, node: toast } = useToast();
  const router = useRouter();

  const refresh = useCallback(async () => {
    try {
      setData(await api<Overview>("/api/admin/overview"));
    } catch (e) {
      show((e as Error).message, true);
    }
  }, [show]);

  // Fresh numbers every 10 seconds, and a ticking clock for offer countdowns.
  useEffect(() => {
    const poll = setInterval(refresh, 10_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [refresh]);

  async function act(key: string, path: string, body: unknown, done: string, method = "POST") {
    setBusy(key);
    try {
      await api(path, method, body);
      show(done);
      await refresh();
      return true;
    } catch (e) {
      show((e as Error).message, true);
      return false;
    } finally {
      setBusy(null);
    }
  }

  const s = data.settings;
  const saveSetting = (patch: Partial<Settings>, msg: string) => act("settings", "/api/admin/settings", patch, msg, "PATCH");

  const rows = useMemo(() => {
    const byStage = filter ? data.bookings.filter((b) => STAGE_FILTER[filter]?.includes(b.status)) : data.bookings;
    const term = search.trim().toLowerCase();
    if (!term) return byStage;
    return byStage.filter((b) =>
      [b.code, b.customer_name, b.customer_whatsapp, b.customer_email, b.model_name, b.area_name, b.partner_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [data.bookings, filter, search]);
  const todos = data.todos.filter((t) => !dismissed.includes(t.text));
  const todayStock = data.week[0];

  function todoButtons(t: Todo) {
    const key = `todo-${t.kind}-${t.bookingId ?? t.settlementId ?? t.partnerId ?? t.text}`;
    const dis = busy === key;
    switch (t.kind) {
      case "offer":
        return (
          <>
            {t.suggestion ? (
              <button
                className="o-btn pri sm"
                disabled={dis}
                onClick={() => act(key, `/api/admin/bookings/${t.bookingId}/offer`, { partnerId: t.suggestion!.partnerId }, `Offered to ${t.suggestion!.name}`)}
              >
                Offer to {t.suggestion.name.replace(/ (Rentals|Bikes|Motors|Rides)$/, "")}
              </button>
            ) : (
              <button className="o-btn sm" disabled={dis} onClick={() => act(key, `/api/admin/bookings/${t.bookingId}/waitlist`, {}, "Waitlisted")}>
                Waitlist
              </button>
            )}
            <button className="o-btn sm" onClick={() => setOpenId(t.bookingId!)}>
              Details
            </button>
          </>
        );
      case "waitlist":
        return (
          <>
            <button className="o-btn sm" disabled={dis} onClick={() => act(key, `/api/admin/bookings/${t.bookingId}/requeue`, {}, "Back in the queue")}>
              Try again
            </button>
            <button className="o-btn sm" onClick={() => setOpenId(t.bookingId!)}>
              Details
            </button>
          </>
        );
      case "confirm":
        return (
          <button
            className="o-btn ok sm"
            disabled={dis}
            onClick={async () => {
              if (await act(key, `/api/admin/bookings/${t.bookingId}/confirm`, {}, "Confirmed. Now send it on WhatsApp")) setOpenId(t.bookingId!);
            }}
          >
            Confirm
          </button>
        );
      case "payout":
        return (
          <button className="o-btn ok sm" disabled={dis} onClick={() => act(key, `/api/admin/settlements/${t.settlementId}/paid`, {}, "Payout marked paid")}>
            Mark paid
          </button>
        );
      case "overdue":
        return (
          <button className="o-btn sm" onClick={() => setOpenId(t.bookingId!)}>
            Details
          </button>
        );
      case "papers":
        return (
          <button className="o-btn sm" onClick={() => setDismissed((d) => [...d, t.text])}>
            Mark reminded
          </button>
        );
      default:
        return null;
    }
  }

  return (
    <>
      <header className="o-top">
        <a className="o-brand" href="/admin">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/logo.png" alt="" />
          <span>
            <b>Kashi Locals</b>
            <small>Dashboard · {dayName(data.today)}</small>
          </span>
        </a>
        <nav className="o-nav" aria-label="Admin">
          <Link href="/admin/vendors">Vendors</Link>
          <Link href="/admin/catalog">Catalogue</Link>
          <Link href="/admin/insights">Insights</Link>
        </nav>
        <span className="o-sp" />
        {todayStock && (
          <span className="o-pill">
            Free today: <b>{todayStock.scooters}</b> scooters · <b>{todayStock.motorcycles}</b> motorcycles
          </span>
        )}
        <span className="o-pill" title="Every 'Check availability' on the website">
          Searches: <b>{data.searches.today}</b> today · <b>{data.searches.week}</b> this week
          {data.searches.empty_week ? ` (${data.searches.empty_week} found nothing)` : ""}
        </span>
        <button
          className="o-btn sm"
          onClick={async () => {
            await api("/api/auth/logout", "POST", {});
            router.replace("/admin/login");
            router.refresh();
          }}
          title={`Logged in as ${adminName}`}
        >
          Log out
        </button>
      </header>

      <main className="o-wrap">
        <section aria-label="What's happening">
          <div className="o-sec-h">
            <h2>What&apos;s happening</h2>
            {filter && (
              <button className="o-btn sm" onClick={() => setFilter(null)}>
                Show all bookings
              </button>
            )}
          </div>
          <div className="o-stages">
            {data.stages.map((st) => (
              <button
                key={st.key}
                className={`o-stage${filter === st.key ? " on" : ""}`}
                aria-pressed={filter === st.key}
                onClick={() => setFilter(filter === st.key ? null : st.key)}
              >
                {st.needsYou && st.count > 0 && <i className="dot" aria-label="needs you" />}
                <b>{st.count}</b>
                <span>{st.label}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="o-cols">
          <div style={{ display: "grid", gap: 18 }}>
            <section className="o-card" aria-labelledby="needs">
              <div className="o-sec-h">
                <h2 id="needs">Needs you</h2>
                <span className="o-mut o-small">{todos.length ? `${todos.length} to do` : ""}</span>
              </div>
              {todos.length ? (
                <ul className="o-todos">
                  {todos.map((t) => (
                    <li key={t.text} className={`o-todo ${t.kind}`}>
                      <i className="k" />
                      <p>{t.text}</p>
                      {todoButtons(t)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="o-clear">All clear. Nothing needs you right now.</p>
              )}
            </section>

            <section className="o-card" aria-labelledby="bk">
              <div className="o-sec-h">
                <h2 id="bk">{filter ? data.stages.find((x) => x.key === filter)?.label : "Bookings"}</h2>
                <div className="o-row" style={{ gap: 8 }}>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search code, name, phone…"
                    aria-label="Search bookings"
                    style={{
                      minHeight: 34,
                      padding: "4px 10px",
                      border: "1px solid var(--line)",
                      borderRadius: 10,
                      font: "14px var(--font-body)",
                      minWidth: 200,
                    }}
                  />
                  <a className="o-btn sm" href="/api/admin/bookings/export" download>
                    Export CSV
                  </a>
                  <span className="o-mut o-small">{rows.length} shown</span>
                </div>
              </div>
              {rows.length ? (
                <table className="o-table">
                  <thead>
                    <tr>
                      <th>Request</th>
                      <th>Visitor</th>
                      <th>Ride</th>
                      <th>Dates</th>
                      <th>Where</th>
                      <th>Status</th>
                      <th>Partner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((b) => (
                      <tr key={b.id} onClick={() => setOpenId(b.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpenId(b.id)}>
                        <td>
                          <span className="code">{b.code}</span>
                          <div className="o-mut o-small" suppressHydrationWarning>{timeAgo(b.created_at)}</div>
                        </td>
                        <td>{b.customer_name}</td>
                        <td>
                          {b.quantity > 1 ? `${b.quantity} × ` : ""}
                          {b.model_name}
                          <div className="o-mut o-small">{inr(b.total_amount)}</div>
                          {b.documents_required && (
                            <div className="o-small" style={{ color: b.documents_verified >= 2 ? "var(--good)" : b.documents_rejected ? "var(--bad)" : undefined }}>
                              {b.documents_verified >= 2
                                ? "ID verified"
                                : b.documents_rejected
                                  ? "ID rejected: re-upload awaited"
                                  : `ID to check (${b.documents_verified}/2)`}
                            </div>
                          )}
                        </td>
                        <td>
                          {shortDate(b.pickup_date)} {b.pickup_time} – {shortDate(b.return_date)} {b.return_time}
                          <div className="o-mut o-small">
                            {b.days} day{b.days > 1 ? "s" : ""}
                          </div>
                        </td>
                        <td>
                          {b.delivery === "delivery" ? "Deliver to " : "Collect near "}
                          {b.area_name.split(" (")[0]}
                        </td>
                        <td>
                          <span className={`o-chip ${b.status}`}>{b.overdue ? "Overdue" : STATUS_LABEL[b.status]}</span>
                        </td>
                        <td className="o-small" suppressHydrationWarning>
                          {b.partner_name ??
                            (b.offered_partner_name && b.offer_expires_at
                              ? `${b.offered_partner_name} · ${minutesLeft(b.offer_expires_at, now)}`
                              : "–")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="o-mut">No bookings here.</p>
              )}
            </section>
          </div>

          <div style={{ display: "grid", gap: 18 }}>
            <section className="o-card o-ctl" aria-labelledby="ctl">
              <h2 id="ctl">Controls</h2>
              <div className="o-row">
                <div>
                  <h3>Auto-offer new requests</h3>
                  <p className="o-mut o-small" style={{ margin: 0 }}>
                    {s.auto_offer
                      ? "On: each request goes to the best partner, then the next if they decline or don't answer."
                      : "Off: you choose who gets each request."}
                  </p>
                </div>
                <button
                  className="o-switch"
                  role="switch"
                  aria-checked={s.auto_offer}
                  aria-label="Auto-offer new requests"
                  disabled={busy === "settings"}
                  onClick={() => saveSetting({ auto_offer: !s.auto_offer }, s.auto_offer ? "Auto-offer off" : "Auto-offer on")}
                />
              </div>
              <div>
                <h3>Choose partners by</h3>
                <div className="o-seg" role="group" aria-label="Choose partners by" style={{ marginTop: 6 }}>
                  {RULES.map((r) => (
                    <button key={r.key} aria-pressed={s.rank_rule === r.key} title={r.hint} onClick={() => saveSetting({ rank_rule: r.key }, `Ranking: ${r.label}`)}>
                      {r.label}
                    </button>
                  ))}
                </div>
                <p className="o-mut o-small" style={{ margin: "6px 0 0" }}>
                  {RULES.find((r) => r.key === s.rank_rule)?.hint}
                </p>
              </div>
              <div className="o-row">
                <h3>Partner must answer within</h3>
                <div className="o-seg" role="group" aria-label="Offer window">
                  {[10, 15, 30].map((m) => (
                    <button key={m} aria-pressed={s.offer_window_minutes === m} onClick={() => saveSetting({ offer_window_minutes: m }, `Partners get ${m} minutes`)}>
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
              <details>
                <summary className="o-small" style={{ cursor: "pointer", fontWeight: 600 }}>
                  Site contact &amp; social links
                </summary>
                <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                  <label className="o-field">
                    Business WhatsApp (with country code)
                    <input
                      placeholder="919876543210"
                      value={contactDraft.whatsapp}
                      onChange={(e) => setContactDraft({ ...contactDraft, whatsapp: e.target.value.replace(/\D/g, "") })}
                    />
                  </label>
                  <label className="o-field">
                    Public email
                    <input
                      type="email"
                      placeholder="hello@kashilocal.in"
                      value={contactDraft.email}
                      onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })}
                    />
                  </label>
                  <label className="o-field">
                    Instagram handle (without @)
                    <input
                      placeholder="kashilocal"
                      value={contactDraft.instagram}
                      onChange={(e) => setContactDraft({ ...contactDraft, instagram: e.target.value })}
                    />
                  </label>
                  <label className="o-field">
                    Facebook page
                    <input
                      placeholder="kashilocal"
                      value={contactDraft.facebook}
                      onChange={(e) => setContactDraft({ ...contactDraft, facebook: e.target.value })}
                    />
                  </label>
                  <button
                    className="o-btn pri sm"
                    disabled={busy === "settings"}
                    onClick={() => saveSetting({ contact: contactDraft }, "Site contact details saved")}
                  >
                    Save contact details
                  </button>
                </div>
              </details>
            </section>

            <section className="o-card" aria-labelledby="pt">
              <div className="o-sec-h">
                <h2 id="pt">Partners today</h2>
                <span className="o-mut o-small">free now / total</span>
              </div>
              <div className="o-partners">
                {data.partners.map((p) => {
                  const live = p.status === "live";
                  const acc = p.offers_answered ? Math.round((p.offers_accepted / p.offers_answered) * 100) : null;
                  return (
                    <div key={p.partner_id} className={`o-partner${live ? "" : " paused"}`}>
                      <div className="o-row">
                        <h3>{p.business_name}</h3>
                        <span className="o-row" style={{ gap: 8 }}>
                          <span className="o-small o-mut">{live ? "Live" : "Paused"}</span>
                          <button
                            className="o-switch"
                            role="switch"
                            aria-checked={live}
                            aria-label={`${p.business_name} live`}
                            disabled={busy === `p${p.partner_id}`}
                            onClick={() =>
                              act(
                                `p${p.partner_id}`,
                                `/api/admin/partners/${p.partner_id}`,
                                { status: live ? "paused" : "live" },
                                live ? `${p.business_name} paused` : `${p.business_name} is live`,
                                "PATCH",
                              )
                            }
                          />
                        </span>
                      </div>
                      {!live && p.pause_reason && <p className="o-small" style={{ margin: 0, color: "#8c2f22" }}>{p.pause_reason}</p>}
                      {[
                        ["Scooters", p.scooters_free_today, p.scooters],
                        ["Motorcycles", p.motorcycles_free_today, p.motorcycles],
                      ].map(([label, free, total]) => (
                        <div className="o-bar" key={label as string}>
                          <span>{label}</span>
                          <i>
                            <s style={{ width: `${(total as number) ? ((free as number) / (total as number)) * 100 : 0}%` }} />
                          </i>
                          <span>
                            {free}/{total}
                          </span>
                        </div>
                      ))}
                      <div className="meta">
                        <span>Delivers to {p.delivery_areas.length ? `${p.delivery_areas.length} areas` : "no areas (collect only)"}</span>
                        <span>Accepts {acc === null ? "–" : `${acc}%`}</span>
                        <span>Margin {p.avg_margin_pct ?? "–"}%</span>
                        {p.payout_due > 0 && <span>Payout due {inr(p.payout_due)}</span>}
                        {p.next_paper_expiry && <span>Papers until {shortDate(p.next_paper_expiry)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="o-card" aria-labelledby="wk">
              <div className="o-sec-h">
                <h2 id="wk">Next 7 days</h2>
                <span className="o-mut o-small">vehicles free each day</span>
              </div>
              <div className="o-week">
                <div className="h" />
                {data.week.map((d) => (
                  <div key={d.day} className="h">
                    {dayName(d.day)}
                  </div>
                ))}
                <div className="l">Scooters</div>
                {data.week.map((d) => (
                  <div key={d.day} className={d.scooters ? "" : "zero"}>
                    {d.scooters}
                  </div>
                ))}
                <div className="l">Motorcycles</div>
                {data.week.map((d) => (
                  <div key={d.day} className={d.motorcycles ? "" : "zero"}>
                    {d.motorcycles}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>

      {openId !== null && (
        <BookingDrawer id={openId} now={now} onClose={() => setOpenId(null)} onChanged={refresh} toast={show} />
      )}
      {toast}
    </>
  );
}
