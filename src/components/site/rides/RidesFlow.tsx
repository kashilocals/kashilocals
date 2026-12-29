/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import copy from "@/content/rides.json";
import { LoginBox } from "../account/LoginBox";
import { useVisitor } from "../account/useVisitor";
import { PhotoCredit } from "../Credits";
import {
  CONDITION_LABEL,
  displayPhone,
  fill,
  img,
  inr,
  parseTrip,
  shortDate,
  STORE_KEY,
  tripQuery,
  type Area,
  type CatalogModel,
  type Delivery,
  type Trip,
  type VehicleType,
} from "../format";
import { store, useStored, useToday } from "../hooks";
import { InfoIcon } from "../icons";

type Filter = "all" | VehicleType;
type Stock = { free: number; enough: boolean };
type AvailModel = CatalogModel & { stock: Stock | null };
type AvailResponse = { days: number; area: Area; models: (Omit<CatalogModel, "id"> & { model_id: string } & Stock)[] };
type Lookup = { key: string; data?: AvailResponse; error?: string };
type BookingResult = {
  code: string;
  status: "requested" | "waitlisted";
  total: number;
  days: number;
  whatsappUrl: string | null;
  message: string;
};

const L = copy.list;
const D = copy.details;
const DONE = copy.done;
const DAY = 86_400_000;

const tripDays = (from: string, to: string) => Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / DAY));
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// Step 2 and 3 of booking: models with live stock for the trip (POST /api/availability), then the
// visitor's details (POST /api/bookings), then the request code. Nothing is paid on the website.
// `live` is false for the loading shell, so it never fires a search of its own.
export function RidesFlow({
  areas,
  models,
  initial,
  hasQuery,
  live = true,
}: {
  areas: Area[];
  models: CatalogModel[];
  initial: Partial<Trip>;
  hasQuery: boolean;
  live?: boolean;
}) {
  const uid = useId();
  const today = useToday();
  const raw = useStored(STORE_KEY);
  const stored = useMemo(() => {
    try {
      return parseTrip(JSON.parse(raw ?? "null"));
    } catch {
      return {};
    }
  }, [raw]);

  // ---- the trip: from the home page's link, else the visitor's last search, then their edits here
  const [edits, setEdits] = useState<Partial<Trip>>({});
  const trip: Trip = {
    type: "",
    from: "",
    to: "",
    delivery: "delivery",
    area: "",
    qty: 1,
    ...(hasQuery ? initial : stored),
    ...edits,
  };
  if (!areas.some((a) => a.id === trip.area)) trip.area = areas[0]?.id ?? "";
  const [pickedFilter, setPickedFilter] = useState<Filter | null>(null);
  const filter: Filter = pickedFilter ?? (trip.type || "all");

  let tripError = "";
  if (trip.from && trip.to && trip.to < trip.from) tripError = copy.trip.errorOrder;
  else if (today && trip.from && trip.from < today) tripError = copy.trip.errorPast;
  const ok = !!(trip.from && trip.to) && !tripError;
  const days = ok ? tripDays(trip.from, trip.to) : 0;
  const area = areas.find((a) => a.id === trip.area);
  const when = ok ? `${shortDate(trip.from)} to ${shortDate(trip.to)}` : "";

  const remember = (t: Trip, f: Filter) => {
    store(STORE_KEY, { ...t, type: f === "all" ? "" : f });
    window.history.replaceState(null, "", `?${tripQuery({ ...t, type: f === "all" ? "" : f })}`);
  };
  const update = (patch: Partial<Trip>) => {
    setEdits((e) => ({ ...e, ...patch }));
    remember({ ...trip, ...patch }, filter);
  };
  const pickFilter = (f: Filter) => {
    setPickedFilter(f);
    remember(trip, f);
  };

  // ---- live stock for the trip
  const key = ok && trip.area ? JSON.stringify([trip.from, trip.to, trip.area, trip.delivery, trip.qty]) : "";
  const [lookup, setLookup] = useState<Lookup | null>(null);
  useEffect(() => {
    if (!live || !key) return;
    const [from, to, areaId, delivery, quantity] = JSON.parse(key) as [string, string, string, Delivery, number];
    const ctrl = new AbortController();
    fetch("/api/availability", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from, to, area: areaId, delivery, quantity }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (res.ok) setLookup({ key, data: body as AvailResponse });
        else setLookup({ key, error: (body as { error?: string }).error || L.loadError });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name !== "AbortError") setLookup({ key, error: L.loadError });
      });
    return () => ctrl.abort();
  }, [key, live]);

  const current = lookup && lookup.key === key ? lookup : null;
  const checking = !!key && !current;
  const stockById = new Map((current?.data?.models ?? []).map((m) => [m.model_id, { free: m.free, enough: m.enough }]));
  const list: AvailModel[] = models
    .filter((m) => filter === "all" || m.type === filter)
    .map((m) => ({ ...m, stock: current?.data ? (stockById.get(m.id) ?? { free: 0, enough: false }) : null }));

  // ---- choosing a ride and sending the request
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = models.find((m) => m.id === chosenId) ?? null;
  const chosenStock = chosen && current?.data ? (stockById.get(chosen.id) ?? { free: 0, enough: false }) : null;
  // The visitor logs in with a one-time code before sending; the request goes to that number.
  const visitor = useVisitor(live);
  const customer = visitor.customer;
  // name/whatsapp/email are null until the visitor types, so known values fill the fields.
  const [form, setForm] = useState<{
    name: string | null;
    whatsapp: string | null;
    email: string | null;
    address: string;
    notes: string;
    licence: boolean;
    website: string;
  }>({
    name: null,
    whatsapp: null,
    email: null,
    address: "",
    notes: "",
    licence: false,
    website: "",
  });
  const name = form.name ?? customer?.name ?? "";
  const whatsappVal = customer?.phone ?? form.whatsapp ?? "";
  const emailVal = customer?.email ?? form.email ?? "";
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<BookingResult | null>(null);
  const [copied, setCopied] = useState("");
  const detailsRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const slipRef = useRef<HTMLDivElement>(null);
  const scrollNext = useRef(false);

  useEffect(() => {
    if (!scrollNext.current) return;
    scrollNext.current = false;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // After choosing a ride, show the details step; after sending, show the request code.
    const target = done ? slipRef.current : detailsRef.current;
    target?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }, [chosenId, done]);

  const choose = (id: string) => {
    setChosenId(id);
    setDone(null);
    setFormError("");
    scrollNext.current = true;
  };
  const backToList = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  const delivery = trip.delivery === "delivery";
  const fee = delivery ? (area?.delivery_fee ?? 0) : 0;
  const rental = chosen && ok ? chosen.price_per_day * days * trip.qty : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let err = "";
    const waDigits = whatsappVal.replace(/\D/g, "");
    const emailTrim = emailVal.trim();
    if (!chosen) err = D.errors.choose;
    else if (!customer) err = D.errors.login;
    else if (!ok) err = tripError || D.errors.dates;
    else if (name.trim().length < 2) err = D.errors.name;
    else if (!customer.phone && (waDigits.length < 10 || waDigits.length > 15)) err = D.errors.whatsapp;
    else if (!customer.email && emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) err = D.errors.email;
    else if (delivery && form.address.trim().length < 5) err = D.errors.address;
    else if (!form.licence) err = D.errors.licence;
    setFormError(err);
    if (err || !chosen || !customer) return;
    setSending(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: chosen.id,
          quantity: trip.qty,
          from: trip.from,
          to: trip.to,
          delivery: trip.delivery,
          area: trip.area,
          address: delivery ? form.address.trim() : "",
          notes: form.notes.trim(),
          name: name.trim(),
          whatsapp: customer.phone ? "" : whatsappVal.trim(),
          email: customer.email ? "" : emailTrim,
          website: form.website,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Logged out meanwhile (session ended): show the login box again, keeping the form.
        if (res.status === 401) visitor.setCustomer(null);
        setFormError((body as { error?: string }).error || D.errors.network);
        return;
      }
      if (customer) {
        visitor.setCustomer({
          ...customer,
          name: name.trim(),
          phone: customer.phone ?? (waDigits.length === 10 && /^[6-9]/.test(waDigits) ? `91${waDigits}` : waDigits || null),
          email: customer.email ?? (emailTrim || null),
        });
      }
      store(STORE_KEY, { ...trip, type: filter === "all" ? "" : filter });
      setCopied("");
      scrollNext.current = true;
      setDone(body as BookingResult);
    } catch {
      setFormError(D.errors.network);
    } finally {
      setSending(false);
    }
  };

  const copyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(DONE.copied);
    } catch {
      setCopied(DONE.copyFailed);
    }
  };

  const startAgain = () => {
    setDone(null);
    setChosenId(null);
    setForm((f) => ({ ...f, address: "", notes: "", licence: false }));
    visitor.reload();
    backToList();
  };

  // ---- the notice above the cards
  const kind = L.kinds[filter];
  const totalFree = list.reduce((a, m) => a + (m.stock?.free ?? 0), 0);
  const anyEnough = list.some((m) => m.stock?.enough);
  let notice: { ok: boolean; title: string; text: string };
  if (tripError) notice = { ok: false, title: L.fixTrip, text: "" };
  else if (!ok || !key) notice = { ok: false, title: L.addDates, text: L.addDatesHint };
  else if (checking) notice = { ok: true, title: L.checking, text: "" };
  else if (current?.error === L.loadError) notice = { ok: false, title: L.loadError, text: "" };
  else if (current?.error) notice = { ok: false, title: L.fixTrip, text: "" };
  else if (anyEnough)
    notice = {
      ok: true,
      title: fill(L.freeTitle, { n: `${totalFree} ${plural(totalFree, L.vehicleOne, L.vehicleMany)}`, when }),
      text: L.freeText,
    };
  else if (totalFree > 0) notice = { ok: false, title: fill(L.fewTitle, { qty: trip.qty, when }), text: L.fewText };
  else notice = { ok: false, title: fill(L.noneTitle, { kind, when }), text: L.noneText };

  const step2 = chosen ? "done" : "cur";
  const step3 = done ? "done" : chosen ? "cur" : "";

  return (
    <>
      <section className="ph" aria-labelledby={`${uid}-h1`}>
        <div className="wrap">
          <ol className="stepper" aria-label={copy.stepsLabel}>
            <li className="done">
              <Link href="/#book">{copy.steps[0]}</Link>
            </li>
            <li className={step2} aria-current={step2 === "cur" ? "step" : undefined}>
              {copy.steps[1]}
            </li>
            <li className={step3 || undefined} aria-current={step3 === "cur" ? "step" : undefined}>
              {copy.steps[2]}
            </li>
          </ol>
          <h1 id={`${uid}-h1`}>{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <form className="trip" noValidate aria-label={copy.trip.label} onSubmit={(e) => e.preventDefault()}>
            <label>
              {copy.trip.from}
              <input type="date" min={today || undefined} value={trip.from} onChange={(e) => update({ from: e.target.value })} />
            </label>
            <label>
              {copy.trip.to}
              <input
                type="date"
                min={trip.from || today || undefined}
                value={trip.to}
                onChange={(e) => update({ to: e.target.value })}
              />
            </label>
            <div className="tdel">
              <div className="lab" id={`${uid}-del`}>
                {copy.trip.delivery}
              </div>
              <div className="seg" role="radiogroup" aria-labelledby={`${uid}-del`}>
                {copy.trip.deliveries.map((d) => (
                  <Fragment key={d.value}>
                    <input
                      type="radio"
                      id={`${uid}-d-${d.value}`}
                      name="delivery"
                      checked={trip.delivery === d.value}
                      onChange={() => update({ delivery: d.value as Delivery })}
                    />
                    <label htmlFor={`${uid}-d-${d.value}`}>{d.label}</label>
                  </Fragment>
                ))}
              </div>
            </div>
            <label>
              {copy.trip.area}
              <select value={trip.area} disabled={!areas.length} onChange={(e) => update({ area: e.target.value })}>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {copy.trip.qty}
              <select value={trip.qty} onChange={(e) => update({ qty: Number(e.target.value) })}>
                {copy.trip.quantities.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="err" role="alert">
              {tripError || (current?.error && current.error !== L.loadError ? current.error : "")}
            </p>
          </form>
        </div>
      </section>

      <section className="band" ref={listRef} aria-labelledby={`${uid}-lh`} style={{ scrollMarginTop: "var(--top-h)" }}>
        <div className="wrap">
          <h2 id={`${uid}-lh`} className="sr">
            {L.heading}
          </h2>
          <div className="bar">
            <div className="chips" role="group" aria-label={L.filterLabel}>
              {L.filters.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className="chip"
                  aria-pressed={filter === f.value}
                  onClick={() => pickFilter(f.value as Filter)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="fine">
              {list.length} {plural(list.length, L.modelOne, L.modelMany)}
            </span>
          </div>
          <div className={`notice${notice.ok ? " ok" : ""}`} role="status">
            <InfoIcon />
            <div>
              <b>{notice.title}</b>
              {notice.text && <span>{notice.text}</span>}
            </div>
          </div>
          <div className={`grid${checking ? " busy" : ""}`} aria-busy={checking}>
            {list.map((m) => (
              <ModelCard
                key={m.id}
                m={m}
                days={days}
                qty={trip.qty}
                selected={chosenId === m.id}
                onChoose={() => choose(m.id)}
              />
            ))}
          </div>
          <p className="fine photo-note">{L.photoNote}</p>
        </div>
      </section>

      {chosen && (
        <section className="band det" ref={detailsRef} aria-label={D.title}>
          <div className="wrap dgrid">
            <div className="pick">
              {chosen.image && <img src={img(chosen.image)} alt={chosen.name} />}
              <div className="bd">
                <div className="lab">{D.yourRide}</div>
                <h3>{chosen.name}</h3>
                <p className="spec">
                  {chosen.spec}
                  {chosen.model_year ? ` · ${chosen.model_year}` : ""} · {L.condition.toLowerCase()}{" "}
                  {CONDITION_LABEL[chosen.condition].toLowerCase()}
                </p>
                <div className="lines">
                  <div>
                    <span>{D.lines.price}</span>
                    <b>{inr(chosen.price_per_day)}</b>
                  </div>
                  <div>
                    <span>{D.lines.days}</span>
                    <b>{ok ? `${days} (${when})` : D.lines.addDates}</b>
                  </div>
                  <div>
                    <span>{D.lines.vehicles}</span>
                    <b>{trip.qty}</b>
                  </div>
                  <div>
                    <span>{D.lines.delivery}</span>
                    <b>{copy.trip.deliveries.find((d) => d.value === trip.delivery)?.label}</b>
                  </div>
                  {ok && (
                    <div>
                      <span>{D.lines.rental}</span>
                      <b>{inr(rental)}</b>
                    </div>
                  )}
                  {delivery && (
                    <div>
                      <span>{D.lines.deliveryFee}</span>
                      <b>{fee ? inr(fee) : D.lines.free}</b>
                    </div>
                  )}
                  <div className="sum">
                    <span>{D.lines.total}</span>
                    <b>{ok ? inr(rental + fee) : "–"}</b>
                  </div>
                  <div>
                    <span>{D.lines.deposit}</span>
                    <b>{inr(chosen.deposit * trip.qty)}</b>
                  </div>
                </div>
                <p className="fine" style={{ marginTop: 10 }}>
                  {D.depositNote}
                </p>
                {chosenStock && !chosenStock.enough && (
                  <p className="fine" style={{ marginTop: 12 }}>
                    {D.outOfStockNote}
                  </p>
                )}
                {!done && (
                  <button type="button" className="btn ghost" style={{ marginTop: 14 }} onClick={backToList}>
                    {D.chooseAnother}
                  </button>
                )}
              </div>
            </div>

            <div className="slip" ref={slipRef}>
              {done ? (
                <Done result={done} copied={copied} onCopy={copyMessage} onAgain={startAgain} />
              ) : visitor.status === "loading" && live ? (
                <>
                  <h2>{D.title}</h2>
                  <p className="fine" role="status">
                    {D.login.checking}
                  </p>
                </>
              ) : !customer ? (
                <>
                  <h2>{D.title}</h2>
                  <LoginBox title={D.login.title} intro={D.login.intro} onLoggedIn={visitor.setCustomer} />
                </>
              ) : (
                <>
                  <h2>{D.title}</h2>
                  <p className="who">
                    <span>{D.login.loggedInAs}</span>
                    <b>{customer.phone ? displayPhone(customer.phone) : customer.email}</b>
                    <span aria-hidden="true">·</span>
                    <button type="button" className="linkbtn" onClick={() => void visitor.logout()}>
                      {D.login.notYou}
                    </button>
                  </p>
                  <form noValidate onSubmit={submit}>
                    <label>
                      {D.name}
                      <input autoComplete="name" value={name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </label>
                    <label>
                      {D.whatsapp}
                      {customer.phone ? (
                        <>
                          <input type="tel" readOnly value={displayPhone(customer.phone)} aria-describedby={`${uid}-wa`} />
                          <span className="fine" id={`${uid}-wa`} style={{ fontWeight: 400 }}>
                            {D.login.verified}
                          </span>
                        </>
                      ) : (
                        <>
                          <input
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            placeholder={D.whatsappPlaceholder}
                            value={whatsappVal}
                            aria-describedby={`${uid}-wa`}
                            onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                          />
                          <span className="fine" id={`${uid}-wa`} style={{ fontWeight: 400 }}>
                            {D.whatsappHint}
                          </span>
                        </>
                      )}
                    </label>
                    <label className="full">
                      {customer.email ? D.emailVerifiedLabel : D.email}
                      {customer.email ? (
                        <>
                          <input type="email" readOnly value={customer.email} aria-describedby={`${uid}-em`} />
                          <span className="fine" id={`${uid}-em`} style={{ fontWeight: 400 }}>
                            {D.login.verifiedEmail}
                          </span>
                        </>
                      ) : (
                        <>
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            placeholder={D.emailPlaceholder}
                            value={emailVal}
                            aria-describedby={`${uid}-em`}
                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                          />
                          <span className="fine" id={`${uid}-em`} style={{ fontWeight: 400 }}>
                            {D.emailHint}
                          </span>
                        </>
                      )}
                    </label>
                    {delivery && (
                      <label className="full">
                        {D.address}
                        <textarea
                          autoComplete="street-address"
                          placeholder={D.addressPlaceholder}
                          value={form.address}
                          onChange={(e) => setForm({ ...form, address: e.target.value })}
                        />
                      </label>
                    )}
                    <details className="note-d full" open={!!form.notes}>
                      <summary>{D.noteToggle}</summary>
                      <textarea
                        aria-label={D.noteToggle}
                        placeholder={D.notePlaceholder}
                        value={form.notes}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      />
                    </details>
                    <label className="cb full">
                      <input
                        type="checkbox"
                        checked={form.licence}
                        onChange={(e) => setForm({ ...form, licence: e.target.checked })}
                      />
                      <span>{fill(D.licence, { kind: D.licenceKinds[chosen.type] })}</span>
                    </label>
                    <div className="hp" aria-hidden="true">
                      <label>
                        {D.honeypot}
                        <input
                          tabIndex={-1}
                          autoComplete="off"
                          name="website"
                          value={form.website}
                          onChange={(e) => setForm({ ...form, website: e.target.value })}
                        />
                      </label>
                    </div>
                    <p className="err full" role="alert">
                      {formError}
                    </p>
                    <div className="full">
                      <button className="btn wide" type="submit" disabled={sending}>
                        {sending ? D.sending : D.submit}
                      </button>
                    </div>
                  </form>
                  <p className="fine" style={{ marginTop: 12 }}>
                    {D.fine}
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

function ModelCard({
  m,
  days,
  qty,
  selected,
  onChoose,
}: {
  m: AvailModel;
  days: number;
  qty: number;
  selected: boolean;
  onChoose: () => void;
}) {
  const s = m.stock;
  const out = !!s && s.free === 0;
  const short = !!s && !s.enough;
  let badge = "";
  if (s) {
    if (s.free === 0) badge = L.outOfStock;
    else if (s.enough) badge = s.free <= 5 ? fill(L.left, { n: s.free }) : L.available;
    else badge = fill(L.onlyFree, { n: s.free });
  }
  return (
    <article className={`car${out ? " oos" : ""}${selected ? " sel" : ""}`}>
      <figure>
        {m.image && <img src={img(m.image)} alt={m.name} loading="lazy" />}
        {badge && <span className={`st${short && !out ? " few" : ""}`}>{badge}</span>}
        <PhotoCredit image={m.image} />
      </figure>
      <div className="bd">
        <div>
          <h3>{m.name}</h3>
          <p className="spec">{m.spec}</p>
        </div>
        <div className="tags">
          <span className="tag">{m.type === "scooter" ? L.scooter : L.motorcycle}</span>
          {m.model_year && (
            <span className="tag">
              {L.modelYear} <b>{m.model_year}</b>
            </span>
          )}
          <span className="tag">
            {L.condition} <b>{CONDITION_LABEL[m.condition]}</b>
          </span>
        </div>
        <div className="pr">
          <div>
            <b>{inr(m.price_per_day)}</b>
            <small> {L.perDay}</small>
          </div>
          <div className="tot">
            {days ? (
              <>
                <strong>{inr(m.price_per_day * days * qty)}</strong>
                {fill(L.forDays, { n: days, days: plural(days, L.dayOne, L.dayMany) })}
                {qty > 1 ? ` × ${qty}` : ""}
              </>
            ) : (
              L.addDatesForTotal
            )}
          </div>
        </div>
        <button type="button" className={`btn${short && !selected ? " ghost" : ""}`} onClick={onChoose}>
          {selected ? L.chosen : short ? L.requestThis : L.choose}
        </button>
      </div>
    </article>
  );
}

function Done({
  result,
  copied,
  onCopy,
  onAgain,
}: {
  result: BookingResult;
  copied: string;
  onCopy: (text: string) => void;
  onAgain: () => void;
}) {
  const waitlisted = result.status === "waitlisted";
  return (
    <div className="done" role="status">
      <h2>{DONE.title}</h2>
      <div>
        <div className="lab">{DONE.codeLabel}</div>
        <span className="code">{result.code}</span>
      </div>
      <p className={`status${waitlisted ? " wait" : ""}`}>{waitlisted ? DONE.waitlisted : DONE.requested}</p>
      <p>
        <b>{DONE.confirmLine}</b>
      </p>
      <p className="fine">
        {DONE.totalLabel}: {inr(result.total)} · {result.days} {plural(result.days, L.dayOne, L.dayMany)}
      </p>
      <div>
        <b style={{ fontSize: 15 }}>{DONE.nextTitle}</b>
        <ol>
          {DONE.next.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ol>
      </div>
      {result.whatsappUrl ? (
        <>
          <div className="row">
            <a className="btn" href={result.whatsappUrl} target="_blank" rel="noopener noreferrer">
              {DONE.sendWhatsapp}
            </a>
          </div>
          <p className="fine">{DONE.sendWhatsappNote}</p>
        </>
      ) : (
        <>
          <div>
            <div className="lab">{DONE.messageTitle}</div>
            <pre>{result.message}</pre>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={() => onCopy(result.message)}>
              {copied || DONE.copy}
            </button>
          </div>
          <p className="fine">{DONE.copyNote}</p>
        </>
      )}
      <div className="row">
        <button type="button" className="btn ghost" onClick={onAgain}>
          {DONE.again}
        </button>
        <Link className="btn ghost" href={DONE.account.href}>
          {DONE.account.label}
        </Link>
      </div>
    </div>
  );
}