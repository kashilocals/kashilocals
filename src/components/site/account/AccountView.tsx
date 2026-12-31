"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import site from "@/content/site.json";
import { displayPhone, fill, inr, shortDate } from "../format";
import { LoginBox } from "./LoginBox";
import { useVisitor, type VisitorBooking, type VisitorCustomer } from "./useVisitor";

const A = site.account;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// My bookings: log in with a one-time code, manage contact details, view and cancel requests.
export function AccountView() {
  const uid = useId();
  const visitor = useVisitor();
  const [editing, setEditing] = useState(false);

  return (
    <>
      <section className="ph" aria-labelledby={`${uid}-h1`}>
        <div className="wrap">
          <h1 id={`${uid}-h1`}>{A.title}</h1>
          <p className="lede">{A.lede}</p>
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          {visitor.status === "loading" ? (
            <p className="fine" role="status">
              {A.loading}
            </p>
          ) : visitor.status === "error" && !visitor.customer ? (
            <div className="acc-msg">
              <p className="err" role="alert">
                {A.loadError}
              </p>
              <button type="button" className="btn ghost" onClick={visitor.reload}>
                {A.retry}
              </button>
            </div>
          ) : !visitor.customer ? (
            <div className="acc-login">
              <LoginBox
                level={2}
                title={A.loginTitle}
                intro={A.loginIntro}
                onLoggedIn={(c) => {
                  visitor.setCustomer(c);
                  visitor.reload();
                }}
              />
            </div>
          ) : (
            <>
              <div className="acc-who">
                <span>
                  {fill(A.loggedInAs, {
                    who: visitor.customer.phone
                      ? displayPhone(visitor.customer.phone)
                      : (visitor.customer.email ?? ""),
                  })}
                  {visitor.customer.phone && visitor.customer.email ? ` · ${visitor.customer.email}` : ""}
                  {visitor.customer.name ? ` · ${visitor.customer.name}` : ""}
                </span>
                <div className="acc-actions">
                  <button type="button" className="btn ghost" onClick={() => setEditing((v) => !v)}>
                    {editing ? "Close" : "Edit details"}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => void visitor.logout()}>
                    {A.logout}
                  </button>
                </div>
              </div>

              {editing && (
                <ProfileEditor
                  customer={visitor.customer}
                  onSaved={(c) => {
                    visitor.setCustomer(c);
                    setEditing(false);
                  }}
                />
              )}

              {visitor.bookings.length === 0 ? (
                <div className="acc-msg">
                  <p>{A.empty}</p>
                  <Link className="btn" href={A.book.href}>
                    {A.book.label}
                  </Link>
                </div>
              ) : (
                <ul className="acc-list">
                  {visitor.bookings.map((b) => (
                    <BookingCard key={b.code} b={b} onCancelled={visitor.reload} />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}

function ProfileEditor({
  customer,
  onSaved,
}: {
  customer: VisitorCustomer;
  onSaved: (c: VisitorCustomer) => void;
}) {
  const [name, setName] = useState(customer.name ?? "");
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (name.trim().length < 2) {
      setErr("Please enter your name.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/account/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          ...(customer.phone ? {} : { whatsapp: phone.trim() }),
          ...(customer.email ? {} : { email: email.trim() }),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { customer?: VisitorCustomer; error?: string };
      if (!res.ok || !body.customer) {
        setErr(body.error || "Could not save your details.");
        return;
      }
      onSaved(body.customer);
    } catch {
      setErr("Could not reach Kashi Locals. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="acc-profile" onSubmit={submit} noValidate>
      <label>
        Your name
        <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        WhatsApp number
        {customer.phone ? (
          <input type="tel" readOnly value={displayPhone(customer.phone)} />
        ) : (
          <input
            type="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        )}
      </label>
      <label>
        Email address
        {customer.email ? (
          <input type="email" readOnly value={customer.email} />
        ) : (
          <input
            type="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </label>
      <div className="acc-profile-foot">
        <p className="err" role="alert">
          {err}
        </p>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save details"}
        </button>
      </div>
    </form>
  );
}

function BookingCard({ b, onCancelled }: { b: VisitorBooking; onCancelled: () => void }) {
  const L = A.lines;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const cancel = async () => {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/account/bookings/${encodeURIComponent(b.code)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(body.error || "Could not cancel this request.");
        return;
      }
      setConfirmOpen(false);
      onCancelled();
    } catch {
      setErr("Could not reach Kashi Locals. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="acc-card">
      <div className="acc-top">
        <Link className="acc-code" href={`/account/${encodeURIComponent(b.code)}`} style={{ textDecoration: "none", color: "inherit" }}>
          {b.code}
        </Link>
        <span className={`acc-st ${b.stage}`}>{b.status}</span>
      </div>
      <h3>
        {b.quantity > 1 ? `${b.quantity} × ` : ""}
        {b.model_name}
      </h3>
      <dl>
        <div>
          <dt>{L.dates}</dt>
          <dd>
            {shortDate(b.pickup_date)} to {shortDate(b.return_date)} ({b.days} {plural(b.days, A.dayOne, A.dayMany)})
          </dd>
        </div>
        <div>
          <dt>{L.staying}</dt>
          <dd>
            {b.delivery === "delivery" && b.address ? `${b.address}, ` : ""}
            {b.area_name} · {b.delivery === "delivery" ? L.delivery : L.pickup}
          </dd>
        </div>
        <div>
          <dt>{L.total}</dt>
          <dd>
            <b>{inr(b.total)}</b>
          </dd>
        </div>
        {b.deposit > 0 && (
          <div>
            <dt>{L.deposit}</dt>
            <dd>{inr(b.deposit)}</dd>
          </div>
        )}
        <div>
          <dt>{L.requested}</dt>
          <dd>{new Date(b.requested_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</dd>
        </div>
      </dl>

      {b.cancellable && (
        <div className="acc-cancel">
          {!confirmOpen ? (
            <button type="button" className="linkbtn danger" onClick={() => setConfirmOpen(true)}>
              Cancel request
            </button>
          ) : (
            <div className="acc-cancel-box">
              <input
                type="text"
                maxLength={200}
                placeholder="Reason (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="acc-actions">
                <button type="button" className="btn danger" disabled={busy} onClick={() => void cancel()}>
                  {busy ? "Cancelling…" : "Confirm cancel"}
                </button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setConfirmOpen(false)}>
                  Keep booking
                </button>
              </div>
              {err && (
                <p className="err" role="alert">
                  {err}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
