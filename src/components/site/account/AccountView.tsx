"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useLang } from "../LangProvider";
import { displayPhone, fill, inr, shortDateTime } from "../format";
import { LoginBox } from "./LoginBox";
import { useVisitor, type VisitorBooking, type VisitorCustomer } from "./useVisitor";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// My bookings: log in with a one-time code, manage contact details, see requests (each opens its own page).
export function AccountView() {
  const { site, ui } = useLang();
  const A = site.account;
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
                    {editing ? ui.profile.close : ui.profile.edit}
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
                    <BookingCard key={b.code} b={b} />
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
  const P = useLang().ui.profile;
  const [name, setName] = useState(customer.name ?? "");
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [email, setEmail] = useState(customer.email ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (name.trim().length < 2) {
      setErr(P.errorName);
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
        setErr(body.error || P.errorSave);
        return;
      }
      onSaved(body.customer);
    } catch {
      setErr(P.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="acc-profile" onSubmit={submit} noValidate>
      <label>
        {P.name}
        <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {P.whatsapp}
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
        {P.email}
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
          {busy ? P.saving : P.save}
        </button>
      </div>
    </form>
  );
}

// One request in the list. The whole card opens the booking's page, which has the full details,
// the ID documents, the rules and (at the very end) the cancel button: cancelling takes a
// deliberate extra step rather than sitting on the list.
function BookingCard({ b }: { b: VisitorBooking }) {
  const { site, locale } = useLang();
  const A = site.account;
  const L = A.lines;
  return (
    <li className="acc-card">
      <Link className="acc-open" href={`/account/${encodeURIComponent(b.code)}`}>
        <div className="acc-top">
          <span className="acc-code">{b.code}</span>
          <span className={`acc-st ${b.stage}`}>{A.statuses[b.stage] ?? b.status}</span>
        </div>
        <h3>
          {b.quantity > 1 ? `${b.quantity} × ` : ""}
          {b.model_name}
        </h3>
        <dl>
          <div>
            <dt>{L.dates}</dt>
            <dd>
              {shortDateTime(b.pickup_date, b.pickup_time, locale)} – {shortDateTime(b.return_date, b.return_time, locale)} ({b.days}{" "}
              {plural(b.days, A.dayOne, A.dayMany)})
            </dd>
          </div>
          <div>
            <dt>{L.staying}</dt>
            <dd>
              {b.area_name} · {b.delivery === "delivery" ? L.delivery : L.pickup}
            </dd>
          </div>
          <div>
            <dt>{L.total}</dt>
            <dd>
              <b>{inr(b.total)}</b>
            </dd>
          </div>
        </dl>
        <span className="acc-more">
          {A.open} <i aria-hidden="true">→</i>
        </span>
      </Link>
    </li>
  );
}
