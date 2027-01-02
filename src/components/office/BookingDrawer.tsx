"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, inr, minutesLeft, shortDate, timeAgo } from "./api";
import { DocumentChecks } from "./DocumentChecks";
import { STATUS_LABEL, type BookingDetail } from "./types";

const ACTION_LABEL: Record<string, string> = {
  requested: "Request received",
  offered: "Offered",
  accepted: "Accepted by the partner",
  declined: "Declined by the partner",
  expired: "No answer in time",
  offer_withdrawn: "Offer pulled back",
  confirmed: "Confirmed to the visitor",
  handed_over: "Handed over",
  returned: "Returned",
  settled: "Partner paid",
  cancelled: "Cancelled",
  waitlisted: "Waitlisted",
  email_resent: "Email sent to visitor",
  document_verified: "Document verified",
  document_rejected: "Document rejected",
  document_uploaded: "Visitor uploaded a document",
  documents_deleted: "ID files deleted (30 days after the ride)",
};

// One booking: what was asked for, who can take it, what to do next, and everything that happened.
export default function BookingDrawer({
  id,
  now,
  onClose,
  onChanged,
  toast,
}: {
  id: number;
  now: number;
  onClose: () => void;
  onChanged: () => Promise<void>;
  toast: (text: string, bad?: boolean) => void;
}) {
  const [d, setD] = useState<BookingDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(true);
  const [ref, setRef] = useState("");
  const [reason, setReason] = useState("");
  const closeBtn = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    try {
      setD(await api<BookingDetail>(`/api/admin/bookings/${id}`));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }, [id, toast]);

  useEffect(() => {
    let alive = true;
    api<BookingDetail>(`/api/admin/bookings/${id}`)
      .then((r) => alive && setD(r))
      .catch((e: Error) => toast(e.message, true));
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [id, onClose, toast]);

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    try {
      await api(path, "POST", body);
      toast(done);
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const b = d?.booking;
  const base = `/api/admin/bookings/${id}`;

  return (
    <>
      <div className="o-shade" onClick={onClose} />
      <aside className="o-drawer" role="dialog" aria-modal="true" aria-label={b ? `Booking ${b.code}` : "Booking"}>
        <div className="o-row">
          <h1>{b?.code ?? "Loading…"}</h1>
          <button ref={closeBtn} className="o-btn sm" onClick={onClose}>
            Close
          </button>
        </div>
        {b && d && (
          <>
            <div className="o-row" style={{ justifyContent: "flex-start" }}>
              <span className={`o-chip ${b.status}`}>{b.overdue ? "Overdue" : STATUS_LABEL[b.status]}</span>
              <span className="o-mut o-small">requested {timeAgo(b.created_at)}</span>
            </div>

            <dl className="o-dl">
              <dt>Visitor</dt>
              <dd>
                {b.customer_name ?? "Visitor"}
                {b.customer_whatsapp && (
                  <>
                    {" · "}
                    <a href={`https://wa.me/${b.customer_whatsapp}`} target="_blank" rel="noreferrer">
                      +{b.customer_whatsapp}
                    </a>
                  </>
                )}
                {b.customer_email && (
                  <>
                    {" · "}
                    <a href={`mailto:${b.customer_email}`}>{b.customer_email}</a>
                  </>
                )}
              </dd>
              <dt>Ride</dt>
              <dd>
                {b.quantity} × {b.model_name}
                {b.vehicles.length > 0 && <span className="o-mut"> · {b.vehicles.join(", ")}</span>}
              </dd>
              {d.siblings.length > 0 && (
                <>
                  <dt>Same request</dt>
                  <dd>
                    {d.siblings.map((s, i) => (
                      <span key={s.id}>
                        {i > 0 && ", "}
                        {s.code}: {s.quantity} × {s.model_name} <span className="o-mut">({STATUS_LABEL[s.status]})</span>
                      </span>
                    ))}
                  </dd>
                </>
              )}
              <dt>Dates</dt>
              <dd>
                {shortDate(b.pickup_date)} {b.pickup_time} to {shortDate(b.return_date)} {b.return_time} · {b.days} day{b.days > 1 ? "s" : ""}
              </dd>
              <dt>{b.delivery === "delivery" ? "Deliver to" : "Collects near"}</dt>
              <dd>
                {b.delivery === "delivery" ? `${b.address}, ` : ""}
                {b.area_name}
              </dd>
              {b.notes && (
                <>
                  <dt>Note</dt>
                  <dd>{b.notes}</dd>
                </>
              )}
              <dt>Visitor pays</dt>
              <dd>
                {inr(b.total_amount)} <span className="o-mut">({inr(b.price_per_day)} × {b.quantity} × {b.days}
                {b.delivery_fee ? ` + ${inr(b.delivery_fee)} delivery` : ""}) · deposit {inr(b.deposit_amount)}</span>
              </dd>
              {b.partner_name && (
                <>
                  <dt>Partner</dt>
                  <dd>{b.partner_name}</dd>
                </>
              )}
            </dl>

            {(b.status === "requested" || b.status === "waitlisted") && (
              <section>
                <div className="o-sec-h">
                  <h2>Offer to a partner</h2>
                  <button className="o-btn pri sm" disabled={busy || !d.candidates.some((c) => c.ok)} onClick={() => act(`${base}/offer`, {}, "Offered to the best partner")}>
                    Offer to best
                  </button>
                </div>
                <ul className="o-cands">
                  {d.candidates.map((c) => {
                    const possible = c.partner_status === "live" && c.free_count >= b.quantity;
                    return (
                      <li key={c.partner_id} className={`o-cand${c.ok ? "" : " no"}`}>
                        <div>
                          <b>{c.business_name}</b>
                          <div className="o-mut o-small">
                            {c.ok
                              ? `${c.free_count} free · margin ${inr(c.best_margin_per_day)}/day · accepts ${c.acceptance_rate === null ? "–" : `${Math.round(c.acceptance_rate * 100)}%`}${c.same_area ? " · same area" : ""}`
                              : c.why}
                          </div>
                        </div>
                        <button
                          className="o-btn sm"
                          disabled={busy || !possible}
                          onClick={() => act(`${base}/offer`, { partnerId: c.partner_id }, `Offered to ${c.business_name}`)}
                        >
                          Offer
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="o-acts" style={{ marginTop: 10 }}>
                  {b.status === "requested" ? (
                    <button className="o-btn sm" disabled={busy} onClick={() => act(`${base}/waitlist`, {}, "Waitlisted. Tell the visitor on WhatsApp")}>
                      Nothing free: waitlist
                    </button>
                  ) : (
                    <button className="o-btn sm" disabled={busy} onClick={() => act(`${base}/requeue`, {}, "Back in the queue")}>
                      Try again
                    </button>
                  )}
                </div>
              </section>
            )}

            {b.status === "offered" && b.offer_expires_at && (
              <p className="o-card" style={{ margin: 0 }}>
                Waiting for <b>{b.offered_partner_name}</b> to accept · {minutesLeft(b.offer_expires_at, now)} left. If they decline or
                don&apos;t answer, it comes back here{" "}
                {"(or goes to the next partner when auto-offer is on)."}
              </p>
            )}

            {b.request_id && b.documents_required && (
              <DocumentChecks
                base={`/api/admin/requests/${b.request_id}/documents`}
                docs={d.documents}
                onChanged={() => Promise.all([load(), onChanged()]).then(() => undefined)}
                toast={toast}
              />
            )}

            {b.status === "accepted" && (
              <div className="o-acts" style={{ flexWrap: "wrap" }}>
                <button
                  className="o-btn pri"
                  disabled={busy || (b.documents_required && b.documents_verified < 2)}
                  onClick={() => act(`${base}/confirm`, {}, "Confirmed. Now send it on WhatsApp")}
                >
                  Confirm to the visitor
                </button>
                {b.documents_required && b.documents_verified < 2 && (
                  <span className="o-small o-mut">Verify the Aadhaar card and driving licence first.</span>
                )}
              </div>
            )}

            {d.confirmationUrl && b.status === "confirmed" && (
              <a className="o-btn wa" href={d.confirmationUrl} target="_blank" rel="noreferrer">
                Send the confirmation on WhatsApp
              </a>
            )}

            <div className="o-acts" style={{ flexWrap: "wrap" }}>
              {b.customer_email && (
                <button
                  className="o-btn sm"
                  disabled={busy}
                  onClick={() => act(`${base}/email`, {}, `Email sent to ${b.customer_email}`)}
                >
                  Send email update
                </button>
              )}
              <button
                className="o-btn sm"
                onClick={async () => {
                  const summary = [
                    `Booking ${b.code} (${STATUS_LABEL[b.status]})`,
                    `Visitor: ${b.customer_name ?? "Visitor"}${b.customer_whatsapp ? ` · +${b.customer_whatsapp}` : ""}${b.customer_email ? ` · ${b.customer_email}` : ""}`,
                    `Ride: ${b.quantity} × ${b.model_name}`,
                    `Dates: ${shortDate(b.pickup_date)} ${b.pickup_time} to ${shortDate(b.return_date)} ${b.return_time} (${b.days} day${b.days > 1 ? "s" : ""})`,
                    `${b.delivery === "delivery" ? `Deliver to: ${b.address}, ` : "Collect near: "}${b.area_name}`,
                    `Total: ${inr(b.total_amount)} (deposit ${inr(b.deposit_amount)})`,
                    b.partner_name ? `Partner: ${b.partner_name}` : "",
                  ]
                    .filter(Boolean)
                    .join("\n");
                  try {
                    await navigator.clipboard.writeText(summary);
                    toast("Booking summary copied");
                  } catch {
                    toast("Could not copy summary", true);
                  }
                }}
              >
                Copy summary
              </button>
            </div>

            {b.status === "confirmed" && (
              <section className="o-card" style={{ display: "grid", gap: 8 }}>
                <h2>Handover</h2>
                <label className="o-row" style={{ justifyContent: "flex-start", gap: 8 }}>
                  <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Visitor paid {inr(b.total_amount)} by UPI to
                  Kashi Locals&apos; QR
                </label>
                {paid && (
                  <label className="o-field">
                    UPI reference (optional)
                    <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} />
                  </label>
                )}
                <button
                  className="o-btn ok"
                  disabled={busy}
                  onClick={() => act(`${base}/handover`, paid ? { paid: true, method: "upi", reference: ref || undefined } : {}, "Marked handed over")}
                >
                  Handed over
                </button>
              </section>
            )}

            {b.status === "handed_over" && (
              <div className="o-acts">
                <button className="o-btn ok" disabled={busy} onClick={() => act(`${base}/return`, {}, "Returned. Payout to the partner is now due")}>
                  Returned
                </button>
              </div>
            )}

            {d.settlement && (
              <section className="o-card">
                <h2>Partner payout</h2>
                <div className="o-kv">
                  <span>Partner&apos;s share</span>
                  <b>{inr(d.settlement.partner_share)}</b>
                </div>
                <div className="o-kv">
                  <span>Kashi Locals keeps</span>
                  <b>{inr(d.settlement.commission)}</b>
                </div>
                <div className="o-kv">
                  <span>Status</span>
                  <span>{d.settlement.status === "paid" ? `Paid ${d.settlement.paid_on ? shortDate(d.settlement.paid_on) : ""} ${d.settlement.reference ?? ""}` : "Due"}</span>
                </div>
                {d.settlement.status === "due" && (
                  <button
                    className="o-btn ok sm"
                    style={{ marginTop: 8 }}
                    disabled={busy}
                    onClick={() => act(`/api/admin/settlements/${d.settlement!.id}/paid`, {}, "Payout marked paid")}
                  >
                    Mark payout paid
                  </button>
                )}
              </section>
            )}

            {["requested", "waitlisted", "offered", "accepted", "confirmed"].includes(b.status) && (
              <details>
                <summary className="o-mut" style={{ cursor: "pointer" }}>
                  Cancel this booking
                </summary>
                <div className="o-acts" style={{ marginTop: 8 }}>
                  <input
                    className="o-field"
                    style={{ flex: 1, minHeight: 36, padding: "4px 10px", border: "1px solid var(--line)", borderRadius: 10 }}
                    placeholder="Reason (optional)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={200}
                  />
                  <button className="o-btn warn sm" disabled={busy} onClick={() => act(`${base}/cancel`, { reason: reason || undefined }, "Cancelled")}>
                    Cancel booking
                  </button>
                </div>
              </details>
            )}

            {d.payments.length > 0 && (
              <section>
                <h2>Payments</h2>
                {d.payments.map((p, i) => (
                  <div className="o-kv" key={i}>
                    <span>
                      {p.kind} by {p.method.toUpperCase()} {p.reference ? `· ${p.reference}` : ""}
                    </span>
                    <b>{inr(p.amount)}</b>
                  </div>
                ))}
              </section>
            )}

            <section>
              <h2 style={{ marginBottom: 8 }}>History</h2>
              <ol className="o-hist">
                {d.history.map((h, i) => (
                  <li key={i}>
                    <b>{ACTION_LABEL[h.action] ?? h.action.replace(/_/g, " ")}</b>
                    {typeof h.detail.partner === "string" ? ` · ${h.detail.partner}` : ""}
                    {Array.isArray(h.detail.vehicles) ? ` · ${(h.detail.vehicles as string[]).join(", ")}` : ""}
                    {typeof h.detail.reason === "string" && h.detail.reason ? ` · ${h.detail.reason}` : ""}
                    <div className="o-mut o-small">
                      {new Date(h.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} ·{" "}
                      {h.user_name ?? h.actor}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </aside>
    </>
  );
}
