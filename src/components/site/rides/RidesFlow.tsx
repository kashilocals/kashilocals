/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type rides from "@/content/rides.json";
import { LoginBox } from "../account/LoginBox";
import { useVisitor } from "../account/useVisitor";
import { PhotoCredit } from "../Credits";
import {
  DEFAULT_TIME,
  displayPhone,
  fill,
  img,
  inr,
  istNow,
  parseTrip,
  rentalDays,
  shortDateTime,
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
import { useLang } from "../LangProvider";
import { TripWhen } from "../TripWhen";

type Filter = "all" | VehicleType;
// free: all free vehicles of the model; max: the most one line of a request can have.
type Stock = { free: number; max: number };
type AvailModel = CatalogModel & { stock: Stock | null };
type AvailResponse = {
  days: number;
  area: Area;
  models: (Omit<CatalogModel, "id"> & { model_id: string; free: number; max?: number; enough: boolean })[];
};
type Lookup = { key: string; data?: AvailResponse; error?: string };
type DocKind = "aadhaar" | "driving_licence";
type LineStatus = "requested" | "waitlisted";
type BookingResult = {
  code: string;
  status: LineStatus;
  total: number;
  days: number;
  whatsappUrl: string | null;
  message: string;
  lines: { code: string; status: LineStatus; model: string; quantity: number; total: number }[];
};
type Chosen = { m: CatalogModel; qty: number; stock: Stock | null };

const MAX_TOTAL = 10; // vehicles in one request, as the server allows
const MAX_FILE = 5 * 1024 * 1024;
const DOC_KINDS: DocKind[] = ["aadhaar", "driving_licence"];
// Some phones hand over HEIC photos with no type, so the extension counts too. The server checks the bytes.
const DOC_EXT = /\.(pdf|jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function fileProblem(f: File, label: string, D: (typeof rides)["details"]) {
  const typeOk = f.type === "application/pdf" || (f.type.startsWith("image/") && f.type !== "image/svg+xml") || (!f.type && DOC_EXT.test(f.name));
  if (!typeOk) return fill(D.errors.fileType, { doc: label });
  if (f.size > MAX_FILE) return fill(D.errors.fileSize, { doc: label });
  return "";
}

// Step 2 and 3 of booking: models with live stock for the trip (POST /api/availability), where the
// visitor can add one vehicle or several (also of different models), then the visitor's details and
// ID documents (POST /api/bookings), then the request codes. Nothing is paid on the website.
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
  const { rides: copy, rules, ui, locale } = useLang();
  const L = copy.list;
  const D = copy.details;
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
    fromTime: DEFAULT_TIME,
    to: "",
    toTime: DEFAULT_TIME,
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
  if (trip.from && trip.to && (trip.to < trip.from || (trip.to === trip.from && trip.toTime <= trip.fromTime)))
    tripError = copy.trip.errorOrder;
  else if (today && trip.from && trip.from < today) tripError = copy.trip.errorPast;
  else if (today && trip.from === today && trip.fromTime <= istNow().time) tripError = copy.trip.errorTime;
  const ok = !!(trip.from && trip.to) && !tripError;
  const days = ok ? rentalDays(trip.from, trip.fromTime, trip.to, trip.toTime) : 0;
  const area = areas.find((a) => a.id === trip.area);
  const when = ok ? `${shortDateTime(trip.from, trip.fromTime, locale)} – ${shortDateTime(trip.to, trip.toTime, locale)}` : "";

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

  // ---- live stock for the trip (per model, so it doesn't change as vehicles are added)
  const key = ok && trip.area ? JSON.stringify([trip.from, trip.to, trip.area, trip.delivery, trip.fromTime, trip.toTime]) : "";
  const [lookup, setLookup] = useState<Lookup | null>(null);
  useEffect(() => {
    if (!live || !key) return;
    const [from, to, areaId, delivery, fromTime, toTime] = JSON.parse(key) as [string, string, string, Delivery, string, string];
    const ctrl = new AbortController();
    fetch("/api/availability", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from, to, fromTime, toTime, area: areaId, delivery, quantity: 1 }),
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
  const stockById = new Map<string, Stock>(
    (current?.data?.models ?? []).map((m) => [m.model_id, { free: m.free, max: m.max ?? (m.enough ? m.free : 0) }]),
  );
  const stockOf = (id: string): Stock | null => (current?.data ? (stockById.get(id) ?? { free: 0, max: 0 }) : null);
  const list: AvailModel[] = models.filter((m) => filter === "all" || m.type === filter).map((m) => ({ ...m, stock: stockOf(m.id) }));

  // ---- the vehicles chosen: model id -> how many
  const [basket, setBasket] = useState<Record<string, number>>({});
  const chosen: Chosen[] = models.filter((m) => (basket[m.id] ?? 0) > 0).map((m) => ({ m, qty: basket[m.id], stock: stockOf(m.id) }));
  const totalQty = chosen.reduce((n, l) => n + l.qty, 0);
  const canAddMore = totalQty < MAX_TOTAL;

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
  const [files, setFiles] = useState<Record<DocKind, File | null>>({ aadhaar: null, driving_licence: null });
  const [fileKey, setFileKey] = useState(0); // remounts the file inputs after a request is sent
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
  const scrollNext = useRef<"details" | "slip" | null>(null);
  const [scrollTick, setScrollTick] = useState(0);

  useEffect(() => {
    const target = scrollNext.current === "slip" ? slipRef.current : scrollNext.current === "details" ? detailsRef.current : null;
    scrollNext.current = null;
    if (!target) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }, [scrollTick]);
  const scrollTo = (where: "details" | "slip") => {
    scrollNext.current = where;
    setScrollTick((t) => t + 1);
  };

  const setQty = (id: string, n: number) => {
    setBasket((b) => {
      const others = Object.entries(b).reduce((sum, [k, v]) => (k === id ? sum : sum + v), 0);
      const next = Math.max(0, Math.min(n, 10, MAX_TOTAL - others));
      const out = { ...b };
      if (next > 0) out[id] = next;
      else delete out[id];
      return out;
    });
    setDone(null);
    setFormError("");
  };
  const backToList = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  const pickFile = (kind: DocKind, e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    const problem = f ? fileProblem(f, D.docs[kind], D) : "";
    if (problem) e.target.value = "";
    setFormError(problem);
    setFiles((cur) => ({ ...cur, [kind]: problem ? null : f }));
  };

  const delivery = trip.delivery === "delivery";
  // "Bring it to me" is dropped off and collected again: the one-way fare twice, for every vehicle.
  const fare = area?.delivery_fee ?? 0;
  const fee = delivery ? fare * 2 * totalQty : 0;
  const rental = ok ? chosen.reduce((n, l) => n + l.m.price_per_day * days * l.qty, 0) : 0;
  const deposit = chosen.reduce((n, l) => n + l.m.deposit * l.qty, 0);
  const types = new Set(chosen.map((l) => l.m.type));
  const licenceKind = types.size > 1 ? D.licenceKinds.both : D.licenceKinds[chosen[0]?.m.type ?? "scooter"];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let err = "";
    const waDigits = whatsappVal.replace(/\D/g, "");
    const emailTrim = emailVal.trim();
    if (!chosen.length) err = D.errors.choose;
    else if (!customer) err = D.errors.login;
    else if (!ok) err = tripError || D.errors.dates;
    else if (name.trim().length < 2) err = D.errors.name;
    else if (!customer.phone && (waDigits.length < 10 || waDigits.length > 15)) err = D.errors.whatsapp;
    else if (!customer.email && emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) err = D.errors.email;
    else if (delivery && form.address.trim().length < 5) err = D.errors.address;
    else if (!files.aadhaar) err = D.errors.aadhaar;
    else if (!files.driving_licence) err = D.errors.driving_licence;
    else if (!form.licence) err = D.errors.licence;
    setFormError(err);
    if (err || !chosen.length || !customer || !files.aadhaar || !files.driving_licence) return;
    setSending(true);
    try {
      const body = new FormData();
      body.append(
        "payload",
        JSON.stringify({
          lines: chosen.map((l) => ({ model: l.m.id, quantity: l.qty })),
          from: trip.from,
          to: trip.to,
          fromTime: trip.fromTime,
          toTime: trip.toTime,
          delivery: trip.delivery,
          area: trip.area,
          address: delivery ? form.address.trim() : "",
          notes: form.notes.trim(),
          name: name.trim(),
          whatsapp: customer.phone ? "" : whatsappVal.trim(),
          email: customer.email ? "" : emailTrim,
          website: form.website,
        }),
      );
      body.append("aadhaar", files.aadhaar);
      body.append("driving_licence", files.driving_licence);
      const res = await fetch("/api/bookings", { method: "POST", body });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Logged out meanwhile (session ended): show the login box again, keeping the form.
        if (res.status === 401) visitor.setCustomer(null);
        setFormError((result as { error?: string }).error || D.errors.network);
        return;
      }
      visitor.setCustomer({
        ...customer,
        name: name.trim(),
        phone: customer.phone ?? (waDigits.length === 10 && /^[6-9]/.test(waDigits) ? `91${waDigits}` : waDigits || null),
        email: customer.email ?? (emailTrim || null),
      });
      store(STORE_KEY, { ...trip, type: filter === "all" ? "" : filter });
      setCopied("");
      setDone(result as BookingResult);
      scrollTo("slip");
    } catch {
      setFormError(D.errors.network);
    } finally {
      setSending(false);
    }
  };

  const copyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(copy.done.copied);
    } catch {
      setCopied(copy.done.copyFailed);
    }
  };

  const startAgain = () => {
    setDone(null);
    setBasket({});
    setFiles({ aadhaar: null, driving_licence: null });
    setFileKey((k) => k + 1);
    setForm((f) => ({ ...f, address: "", notes: "", licence: false }));
    visitor.reload();
    backToList();
  };

  // ---- the notice above the cards
  const kind = L.kinds[filter];
  const totalFree = list.reduce((a, m) => a + (m.stock?.free ?? 0), 0);
  let notice: { ok: boolean; title: string; text: string };
  if (tripError) notice = { ok: false, title: L.fixTrip, text: "" };
  else if (!ok || !key) notice = { ok: false, title: L.addDates, text: L.addDatesHint };
  else if (checking) notice = { ok: true, title: L.checking, text: "" };
  else if (current?.error === L.loadError) notice = { ok: false, title: L.loadError, text: "" };
  else if (current?.error) notice = { ok: false, title: L.fixTrip, text: "" };
  else if (totalFree > 0)
    notice = {
      ok: true,
      title: fill(L.freeTitle, { n: `${totalFree} ${plural(totalFree, L.vehicleOne, L.vehicleMany)}`, when }),
      text: L.freeText,
    };
  else notice = { ok: false, title: fill(L.noneTitle, { kind, when }), text: L.noneText };

  const step2 = chosen.length ? "done" : "cur";
  const step3 = done ? "done" : chosen.length ? "cur" : "";
  const several = totalQty > 1;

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
            <TripWhen value={trip} onChange={update} />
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
                qty={basket[m.id] ?? 0}
                canAddMore={canAddMore}
                onSet={(n) => setQty(m.id, n)}
              />
            ))}
          </div>
          <p className="fine photo-note">{L.photoNote}</p>
          {chosen.length > 0 && !done && (
            <div className="tray" aria-live="polite">
              <div>
                <b>{fill(L.tray, { n: totalQty, vehicles: plural(totalQty, L.vehicleOne, L.vehicleMany) })}</b>
                {ok && <span> · {inr(rental + fee)}</span>}
                {!canAddMore && (
                  <>
                    <br />
                    <span>{L.maxTotal}</span>
                  </>
                )}
              </div>
              <button type="button" className="btn" onClick={() => scrollTo("details")}>
                {L.trayContinue}
              </button>
            </div>
          )}
        </div>
      </section>

      {chosen.length > 0 && (
        <section className="band det" ref={detailsRef} aria-label={D.title}>
          <div className="wrap dgrid">
            <div className="pick">
              <div className="bd">
                <div className="lab">{chosen.length > 1 || several ? D.yourRides : D.yourRide}</div>
                <ul className="basket">
                  {chosen.map(({ m, qty, stock }) => (
                    <li key={m.id}>
                      {m.image ? <img src={img(m.image)} alt="" /> : <span />}
                      <div>
                        <h3>{m.name}</h3>
                        <p className="spec">
                          {m.spec} · {ui.conditions[m.condition].toLowerCase()} ·{" "}
                          {fill(D.lines.perDay, { price: inr(m.price_per_day) })}
                        </p>
                      </div>
                      <div className="side">
                        {done ? (
                          <b>× {qty}</b>
                        ) : (
                          <QtyStepper name={m.name} qty={qty} canAddMore={canAddMore} onSet={(n) => setQty(m.id, n)} small />
                        )}
                        {ok && <b>{inr(m.price_per_day * days * qty)}</b>}
                      </div>
                      {stock && qty > stock.max && <p className="over">{fill(L.overStock, { n: stock.max })}</p>}
                    </li>
                  ))}
                </ul>
                <div className="lines">
                  <div>
                    <span>{D.lines.days}</span>
                    <b>{ok ? `${days} (${when})` : D.lines.addDates}</b>
                  </div>
                  <div>
                    <span>{D.lines.vehicles}</span>
                    <b>{totalQty}</b>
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
                      <span>
                        {D.lines.deliveryFee}
                        {fee > 0 && (
                          <small className="calc">
                            {fill(D.lines.deliveryCalc, {
                              fare: inr(fare),
                              n: totalQty,
                              vehicles: plural(totalQty, L.vehicleOne, L.vehicleMany),
                            })}
                          </small>
                        )}
                      </span>
                      <b>{fee ? inr(fee) : D.lines.free}</b>
                    </div>
                  )}
                  <div className="sum">
                    <span>{D.lines.total}</span>
                    <b>{ok ? inr(rental + fee) : "–"}</b>
                  </div>
                  <div>
                    <span>{D.lines.deposit}</span>
                    <b>{inr(deposit)}</b>
                  </div>
                </div>
                <p className="fine" style={{ marginTop: 10 }}>
                  {D.depositNote}
                </p>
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
                    <fieldset className="docs full" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                      <legend className="lab">{D.docs.title}</legend>
                      <p className="fine">{D.docs.intro}</p>
                      <p className="must" role="note">
                        {D.docs.physical}
                      </p>
                      {DOC_KINDS.map((k) => {
                        const f = files[k];
                        return (
                          <div key={k} className={`file${f ? " has" : ""}`}>
                            <label>
                              {D.docs[k]}
                              <input
                                key={`${k}-${fileKey}`}
                                type="file"
                                accept="application/pdf,image/*"
                                aria-describedby={`${uid}-${k}`}
                                onChange={(e) => pickFile(k, e)}
                              />
                            </label>
                            <span className={f ? "picked" : "fine"} id={`${uid}-${k}`}>
                              {f ? fill(D.docs.picked, { name: f.name }) : D.docs.hint}
                            </span>
                          </div>
                        );
                      })}
                    </fieldset>
                    <details className="rules full">
                      <summary>{rules.customer.title}</summary>
                      <p className="fine">{rules.customer.intro}</p>
                      <ol>
                        {rules.customer.items.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ol>
                    </details>
                    <label className="cb full">
                      <input
                        type="checkbox"
                        checked={form.licence}
                        onChange={(e) => setForm({ ...form, licence: e.target.checked })}
                      />
                      <span>{fill(D.licence, { these: several ? D.licenceThese : D.licenceThis, kind: licenceKind })}</span>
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

// How many of one model: − n +. Going below 1 takes the model out of the request.
function QtyStepper({
  name,
  qty,
  canAddMore,
  onSet,
  small,
}: {
  name: string;
  qty: number;
  canAddMore: boolean;
  onSet: (n: number) => void;
  small?: boolean;
}) {
  const L = useLang().rides.list;
  return (
    <div className={`qty${small ? " sm" : ""}`} role="group" aria-label={fill(L.howMany, { name })}>
      <button type="button" aria-label={fill(L.fewer, { name })} onClick={() => onSet(qty - 1)}>
        −
      </button>
      <output aria-live="polite">
        <span key={qty}>{qty}</span>
      </output>
      <button type="button" aria-label={fill(L.more, { name })} disabled={!canAddMore || qty >= 10} onClick={() => onSet(qty + 1)}>
        +
      </button>
    </div>
  );
}

function ModelCard({
  m,
  days,
  qty,
  canAddMore,
  onSet,
}: {
  m: AvailModel;
  days: number;
  qty: number;
  canAddMore: boolean;
  onSet: (n: number) => void;
}) {
  const { rides, ui } = useLang();
  const L = rides.list;
  const s = m.stock;
  const out = !!s && s.free === 0;
  const short = !!s && s.max < Math.max(qty, 1);
  let badge = "";
  if (s) {
    if (s.free === 0) badge = L.outOfStock;
    else if (!short) badge = s.free <= 5 ? fill(L.left, { n: s.free }) : L.available;
    else badge = fill(L.onlyFree, { n: s.max });
  }
  const selected = qty > 0;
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
            {L.condition} <b>{ui.conditions[m.condition]}</b>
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
                <strong>{inr(m.price_per_day * days * Math.max(qty, 1))}</strong>
                {fill(L.forDays, { n: days, days: plural(days, L.dayOne, L.dayMany) })}
                {qty > 1 ? ` × ${qty}` : ""}
              </>
            ) : (
              L.addDatesForTotal
            )}
          </div>
        </div>
        {selected ? (
          <QtyStepper name={m.name} qty={qty} canAddMore={canAddMore} onSet={onSet} />
        ) : (
          <button type="button" className={`btn${short ? " ghost" : ""}`} disabled={!canAddMore} onClick={() => onSet(1)}>
            {short ? L.requestThis : L.choose}
          </button>
        )}
        {selected && s && qty > s.max && <p className="over">{fill(L.overStock, { n: s.max })}</p>}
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
  const { rides } = useLang();
  const L = rides.list;
  const DONE = rides.done;
  const waitlisted = result.status === "waitlisted";
  const lines = result.lines ?? [];
  return (
    <div className="done" role="status">
      <svg className="tick" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24" />
        <path d="M15 27l7 7 15-15" />
      </svg>
      <h2>{DONE.title}</h2>
      {lines.length > 1 ? (
        <div>
          <div className="lab">{DONE.codesLabel}</div>
          <ul className="codes">
            {lines.map((l) => (
              <li key={l.code}>
                <span>
                  <b>{l.code}</b> · {l.quantity} × {l.model}
                </span>
                <span className="fine">{l.status === "waitlisted" ? DONE.lineWaitlisted : DONE.lineRequested}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <div className="lab">{DONE.codeLabel}</div>
          <span className="code">{result.code}</span>
        </div>
      )}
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
      <p className="fine">{DONE.docsNote}</p>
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
