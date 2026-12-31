"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import rules from "@/content/rules.json";
import { api, inr, minutesLeft, shortDate } from "./api";
import { DOC_LABELS_EN, DocumentChecks, type DocLabels } from "./DocumentChecks";
import type { RequestDocument } from "./types";
import { useToast } from "./useToast";

const DOC_LABELS_HI: DocLabels = {
  title: "ग्राहक के कागज़ात",
  kinds: { aadhaar: "आधार कार्ड", driving_licence: "ड्राइविंग लाइसेंस" },
  status: { pending: "जाँचना है", verified: "सही है", rejected: "वापस किया" },
  missing: "अपलोड नहीं हुआ",
  view: "देखें",
  verify: "सही है",
  reject: "वापस करें",
  reasonLabel: "क्यों? ग्राहक को यह दिखेगा",
  reasonPlaceholder: "फ़ोटो साफ़ नहीं, नाम नहीं मिलता, लाइसेंस की तारीख निकल गई…",
  sendReject: "वापस करें",
  cancel: "रहने दें",
  verified: "सही माना",
  rejected: "वापस किया। ग्राहक नया अपलोड कर सकता है",
  allVerified: "दोनों सही हैं: Kashi Locals अब बुकिंग पक्की कर सकता है।",
  needed: "बुकिंग पक्की होने से पहले दोनों जाँचें।",
  uploaded: "अपलोड",
};

type Vehicle = {
  id: number;
  registration_no: string;
  model_name: string;
  type: "scooter" | "motorcycle";
  year: number | null;
  colour: string | null;
  status: "available" | "unavailable";
  status_now: string;
  booking_code: string | null;
  insurance_expiry: string | null;
  puc_expiry: string | null;
  permit_expiry: string | null;
  blocks: { id: number; kind: string; from: string; to: string; note: string | null }[];
};
type Offer = {
  id: number;
  expires_at: string;
  code: string;
  quantity: number;
  pickup_date: string;
  return_date: string;
  pickup_time: string;
  return_time: string;
  days: number;
  delivery: "delivery" | "pickup";
  area_name: string;
  notes: string | null;
  model_name: string;
  your_share: number;
  held: { id: number; reg: string }[];
  also_free: { id: number; reg: string }[];
};
type PBooking = {
  id: number;
  code: string;
  status: "accepted" | "confirmed" | "handed_over";
  quantity: number;
  pickup_date: string;
  return_date: string;
  pickup_time: string;
  return_time: string;
  days: number;
  delivery: "delivery" | "pickup";
  area_name: string;
  address: string | null;
  notes: string | null;
  model_name: string;
  customer_name: string | null;
  customer_whatsapp: string | null;
  overdue: boolean;
  vehicles: string[];
  your_share: number;
  request_id: number | null;
  documents_required: boolean;
  documents: RequestDocument[];
};
export type PartnerData = {
  user: { name: string };
  partner: {
    code: string;
    business_name: string;
    owner_name: string;
    status: string;
    pause_reason: string | null;
    rental_licence_expiry: string | null;
    rental_licence_no: string | null;
    upi_id: string | null;
    phone: string;
    whatsapp: string | null;
    email: string | null;
    address: string | null;
    base_area_name: string;
    delivery_area_names: string[];
    documents_checked_on: string | null;
    joined_on: string;
  };
  team: { whatsapp: string | null };
  vehicles: Vehicle[];
  offers: Offer[];
  bookings: PBooking[];
  earnings: { visitors_paid_week: number; your_share_week: number; rides_week: number; payout_due: number; paid_total: number; last_paid_on: string | null };
};

type Lang = "hi" | "en";
const T = {
  en: {
    today: "Today", veh: "Vehicles", bk: "Bookings", earn: "Earnings", sc: "Scooters", mc: "Motorcycles",
    freeOf: (m: number) => `free of ${m}`, newr: "New request", left: "left", deliver: "Deliver to", collect: "Customer collects from your shop",
    share: "Your share", pick: (n: number) => `Choose ${n} vehicle${n > 1 ? "s" : ""}`, acc: "Accept", dec: "Decline",
    none: "No new requests right now", jobs: "Today's work", hand: "Hand over", give: "Handed over", back: "Returned", due: "Due back",
    wait: "Waiting for Kashi Locals to confirm", nojobs: "Nothing else today", day: (n: number) => (n > 1 ? "days" : "day"),
    st: { free: "Free", held: "Held for a request", booked: "Booked", on_ride: "On ride", busy: "Not available", repair: "In repair", partner_paused: "Paused" } as Record<string, string>,
    canBook: "Can be booked", unavail: "Not available on some dates", kinds: { shop_rental: "Rented at shop", repair: "Repair", personal: "Personal use" } as Record<string, string>,
    from: "From", to: "To", save: "Save", remove: "Remove", until: (d: string) => `till ${d}`,
    bst: { accepted: "Awaiting confirmation", confirmed: "Confirmed", handed_over: "On ride" } as Record<string, string>,
    noBk: "No bookings yet", visitor: "Visitor", overdue: "Overdue",
    week: "This week", rides: "Rentals", got: "Visitors paid", yours: "Your share", payout: "To receive from Kashi Locals", paidTotal: "Received so far", lastPaid: "Last payout",
    papers: "Papers", licence: "Rental licence", insurance: "Insurance", puc: "PUC", permit: "Permit", valid: "Valid till", pend: "Pending",
    paused: (r: string) => `Your account is paused: ${r}. Kashi Locals isn't sending you requests for now.`, logout: "Log out", lang: "हिंदी",
    accepted: "Accepted. Kashi Locals will confirm with the visitor", declined: "Declined", saved: "Saved",
    prof: "Profile", business: "Business", owner: "Owner", mobile: "Mobile (login)", wa: "WhatsApp", email: "Email", address: "Address",
    baseArea: "Base area", delivers: "Delivers to", noDelivery: "No delivery: customers collect from your shop",
    licenceNo: "Rental licence no.", upi: "UPI for payouts", docs: "Papers checked by Kashi Locals", notYet: "Not yet", joined: "With Kashi Locals since",
    callTeam: "To change these details or add a vehicle, call the Kashi Locals team.", msgTeam: "WhatsApp the team",
    pinH: "Change PIN", curPin: "Current PIN", newPin: "New PIN (6 digits)", pinAgain: "New PIN again",
    pin6: "Your new PIN must be 6 digits.", pinMismatch: "The two new PINs don't match.", pinSaved: "PIN changed",
    onboarding: "You're registered with Kashi Locals. Requests start once the team has checked your vehicles and papers and switches you on.",
  },
  hi: {
    today: "आज", veh: "गाड़ियाँ", bk: "बुकिंग", earn: "कमाई", sc: "स्कूटर", mc: "बाइक",
    freeOf: (m: number) => `खाली (${m} में से)`, newr: "नई रिक्वेस्ट", left: "बाकी", deliver: "पहुँचाना है", collect: "ग्राहक दुकान से लेगा",
    share: "आपका हिस्सा", pick: (n: number) => `${n} गाड़ी चुनें`, acc: "स्वीकार करें", dec: "मना करें",
    none: "अभी कोई नई रिक्वेस्ट नहीं", jobs: "आज का काम", hand: "गाड़ी देनी है", give: "गाड़ी दे दी", back: "गाड़ी वापस आई", due: "वापसी",
    wait: "Kashi Locals की पुष्टि का इंतज़ार", nojobs: "आज और कुछ नहीं", day: () => "दिन",
    st: { free: "खाली", held: "रिक्वेस्ट के लिए रुकी", booked: "बुक", on_ride: "चल रही", busy: "अभी नहीं", repair: "मरम्मत में", partner_paused: "रुका हुआ" } as Record<string, string>,
    canBook: "बुक हो सकती है", unavail: "कुछ तारीखों पर नहीं मिलेगी", kinds: { shop_rental: "दुकान से दी", repair: "मरम्मत", personal: "अपने काम में" } as Record<string, string>,
    from: "से", to: "तक", save: "सेव करें", remove: "हटाएँ", until: (d: string) => `${d} तक`,
    bst: { accepted: "पुष्टि बाकी", confirmed: "पक्की", handed_over: "चल रही" } as Record<string, string>,
    noBk: "अभी कोई बुकिंग नहीं", visitor: "ग्राहक", overdue: "देर हो गई",
    week: "इस हफ़्ते", rides: "बुकिंग", got: "ग्राहकों ने दिया", yours: "आपका हिस्सा", payout: "Kashi Locals से मिलना बाकी", paidTotal: "अब तक मिला", lastPaid: "पिछला भुगतान",
    papers: "कागज़ात", licence: "किराया लाइसेंस", insurance: "बीमा", puc: "PUC", permit: "परमिट", valid: "वैध", pend: "बाकी",
    paused: (r: string) => `आपका खाता अभी रुका हुआ है: ${r}। अभी नई रिक्वेस्ट नहीं आएँगी।`, logout: "लॉग आउट", lang: "English",
    accepted: "स्वीकार हो गया। Kashi Locals ग्राहक से पक्का करेगा", declined: "मना कर दिया", saved: "सेव हो गया",
    prof: "प्रोफ़ाइल", business: "दुकान", owner: "मालिक", mobile: "मोबाइल (लॉगिन)", wa: "WhatsApp", email: "ईमेल", address: "पता",
    baseArea: "मुख्य इलाका", delivers: "डिलीवरी के इलाके", noDelivery: "डिलीवरी नहीं: ग्राहक दुकान से लेंगे",
    licenceNo: "किराया लाइसेंस नंबर", upi: "भुगतान के लिए UPI", docs: "Kashi Locals ने कागज़ात जाँचे", notYet: "अभी नहीं", joined: "Kashi Locals से जुड़े",
    callTeam: "ये जानकारी बदलने या नई गाड़ी जोड़ने के लिए Kashi Locals टीम को फ़ोन करें।", msgTeam: "टीम को WhatsApp करें",
    pinH: "PIN बदलें", curPin: "अभी का PIN", newPin: "नया PIN (6 अंक)", pinAgain: "नया PIN दोबारा",
    pin6: "नया PIN 6 अंकों का होना चाहिए।", pinMismatch: "दोनों नए PIN एक जैसे नहीं हैं।", pinSaved: "PIN बदल गया",
    onboarding: "आप Kashi Locals में रजिस्टर हो गए हैं। टीम आपकी गाड़ियाँ और कागज़ात जाँचकर आपको चालू करेगी, तब से रिक्वेस्ट आएँगी।",
  },
};

const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export default function PartnerApp({ initial }: { initial: PartnerData }) {
  const [data, setData] = useState(initial);
  const [lang, setLang] = useState<Lang>("hi");
  const [tab, setTab] = useState<"today" | "veh" | "bk" | "earn" | "prof">("today");
  const [pins, setPins] = useState({ current: "", next: "", again: "" });
  const [pinErr, setPinErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<number, number[]>>({});
  const [blockFor, setBlockFor] = useState<number | null>(null);
  const [block, setBlock] = useState({ kind: "shop_rental", from: todayIST(), to: todayIST() });
  const { show, node: toast } = useToast();
  const router = useRouter();
  const t = T[lang];
  const loc = lang === "hi" ? "hi-IN" : "en-IN";

  useEffect(() => {
    const saved = localStorage.getItem("kl-partner-lang");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice only exists in the browser
    if (saved === "en" || saved === "hi") setLang(saved);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setData(await api<PartnerData>("/api/partner/me"));
    } catch (e) {
      show((e as Error).message, true);
    }
  }, [show]);

  useEffect(() => {
    const poll = setInterval(refresh, 10_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [refresh]);

  async function act(key: string, path: string, method: string, body: unknown, done: string) {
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

  const today = todayIST();
  const count = (type: string) => {
    const all = data.vehicles.filter((v) => v.type === type);
    return { free: all.filter((v) => v.status_now === "free").length, total: all.length };
  };
  const jobs = data.bookings.filter(
    (b) => (b.status === "confirmed" && b.pickup_date <= today) || (b.status === "handed_over" && b.return_date <= today) || b.status === "accepted",
  );

  const offerCard = (o: Offer) => {
    const options = [...o.held, ...o.also_free];
    const chosen = picks[o.id] ?? o.held.map((h) => h.id);
    const toggle = (id: number) =>
      setPicks((p) => {
        const cur = p[o.id] ?? o.held.map((h) => h.id);
        return { ...p, [o.id]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
      });
    return (
      <article key={o.id} className="o-card o-req">
        <div className="o-row">
          <h2>
            {t.newr} · {o.code}
          </h2>
          <span className="timer" suppressHydrationWarning>
            {minutesLeft(o.expires_at, now)} {t.left}
          </span>
        </div>
        <p style={{ margin: "6px 0 0" }}>
          <b>
            {o.quantity} × {o.model_name}
          </b>
          <br />
          {shortDate(o.pickup_date, loc)} {o.pickup_time} – {shortDate(o.return_date, loc)} {o.return_time} · {o.days} {t.day(o.days)}
          <br />
          {o.delivery === "delivery" ? `${t.deliver}: ${o.area_name}` : t.collect}
        </p>
        {o.notes && <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>“{o.notes}”</p>}
        <div className="money">
          <span>{t.share}</span>
          <b>{inr(o.your_share)}</b>
        </div>
        {options.length > o.quantity && (
          <>
            <div className="o-small o-mut">{t.pick(o.quantity)}</div>
            <div className="o-picks">
              {options.map((v) => (
                <label key={v.id}>
                  <input type="checkbox" checked={chosen.includes(v.id)} onChange={() => toggle(v.id)} />
                  {v.reg}
                </label>
              ))}
            </div>
          </>
        )}
        <div className="o-acts">
          <button
            className="o-btn ok"
            style={{ flex: 1 }}
            disabled={busy === `o${o.id}` || chosen.length !== o.quantity}
            onClick={() => act(`o${o.id}`, `/api/partner/offers/${o.id}/accept`, "POST", { vehicleIds: chosen }, t.accepted)}
          >
            {t.acc}
          </button>
          <button className="o-btn warn" disabled={busy === `o${o.id}`} onClick={() => act(`o${o.id}`, `/api/partner/offers/${o.id}/decline`, "POST", {}, t.declined)}>
            {t.dec}
          </button>
        </div>
      </article>
    );
  };

  const bookingCard = (b: PBooking) => (
    <article key={b.id} className="o-card" style={{ display: "grid", gap: 6 }}>
      <div className="o-row">
        <h3>
          {b.code} · {b.quantity} × {b.model_name}
        </h3>
        <span className={`o-chip ${b.status}`}>{b.overdue ? t.overdue : t.bst[b.status]}</span>
      </div>
      <div className="o-small">
        {shortDate(b.pickup_date, loc)} {b.pickup_time} – {shortDate(b.return_date, loc)} {b.return_time} · {b.days} {t.day(b.days)} ·{" "}
        {b.vehicles.join(", ")}
      </div>
      <div className="o-small">{b.delivery === "delivery" ? `${t.deliver}: ${b.address ?? ""} ${b.area_name}` : t.collect}</div>
      {b.customer_name && (
        <div className="o-small">
          {t.visitor}: {b.customer_name} ·{" "}
          <a href={`https://wa.me/${b.customer_whatsapp}`} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        </div>
      )}
      {b.notes && <div className="o-small o-mut">“{b.notes}”</div>}
      <div className="o-kv">
        <span>{t.share}</span>
        <b>{inr(b.your_share)}</b>
      </div>
      {b.request_id && b.documents_required && (
        <DocumentChecks
          base={`/api/partner/requests/${b.request_id}/documents`}
          docs={b.documents}
          labels={lang === "hi" ? DOC_LABELS_HI : DOC_LABELS_EN}
          locale={loc}
          onChanged={refresh}
          toast={show}
        />
      )}
      {b.status === "accepted" && <p className="o-mut o-small" style={{ margin: 0 }}>{t.wait}</p>}
      {b.status === "confirmed" && <p className="o-hint" style={{ margin: 0 }}>{rules.vendor.handoverCheck[lang]}</p>}
      {b.status === "confirmed" && (
        <button className="o-btn ok" disabled={busy === `b${b.id}`} onClick={() => act(`b${b.id}`, `/api/partner/bookings/${b.id}/handover`, "POST", {}, t.give)}>
          {t.give}
        </button>
      )}
      {b.status === "handed_over" && (
        <button className="o-btn ok" disabled={busy === `b${b.id}`} onClick={() => act(`b${b.id}`, `/api/partner/bookings/${b.id}/return`, "POST", {}, t.back)}>
          {t.back} · {t.due} {shortDate(b.return_date, loc)} {b.return_time}
        </button>
      )}
    </article>
  );

  const paperDate = (d: string | null) => (d ? shortDate(d, loc) : t.pend);
  const earliest = (k: "insurance_expiry" | "puc_expiry" | "permit_expiry") =>
    data.vehicles.map((v) => v[k]).filter(Boolean).sort()[0] ?? null;

  return (
    <div className="o-app" lang={lang}>
      <header className="o-top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/logo.png" alt="Kashi Locals" style={{ height: 30, width: "auto" }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{data.partner.business_name}</b>
          <span className="o-mut o-small">{data.user.name}</span>
        </div>
        <button
          className="o-btn sm"
          onClick={() => {
            const next = lang === "hi" ? "en" : "hi";
            setLang(next);
            localStorage.setItem("kl-partner-lang", next);
          }}
        >
          {t.lang}
        </button>
        <button
          className="o-btn sm"
          onClick={async () => {
            await api("/api/auth/logout", "POST", {});
            router.replace("/vendor/login");
            router.refresh();
          }}
        >
          {t.logout}
        </button>
      </header>

      {data.partner.status !== "live" && (
        <p className="o-hint" style={{ margin: "12px 16px 0" }}>
          {data.partner.status === "onboarding" ? t.onboarding : t.paused(data.partner.pause_reason ?? "")}
        </p>
      )}

      {tab === "today" && (
        <section className="o-pane">
          <div className="o-sum">
            {(["scooter", "motorcycle"] as const).map((type) => {
              const c = count(type);
              return (
                <div className="o-card" key={type}>
                  <b>{c.free}</b>
                  <span className="o-small">
                    {type === "scooter" ? t.sc : t.mc} {t.freeOf(c.total)}
                  </span>
                </div>
              );
            })}
          </div>
          {data.offers.length ? data.offers.map(offerCard) : <p className="o-mut">{t.none}</p>}
          <h2>{t.jobs}</h2>
          {jobs.length ? jobs.map(bookingCard) : <p className="o-mut">{t.nojobs}</p>}
        </section>
      )}

      {tab === "veh" && (
        <section className="o-pane">
          {data.vehicles.map((v) => (
            <article key={v.id} className="o-card o-veh">
              <div className="top">
                <div>
                  <h3>{v.model_name}</h3>
                  <span className="o-small o-mut">
                    {v.registration_no}
                    {v.year ? ` · ${v.year}` : ""}
                    {v.colour ? ` · ${v.colour}` : ""}
                  </span>
                </div>
                <span className={`o-chip ${v.status === "unavailable" ? "busy" : v.status_now}`}>
                  {v.status === "unavailable" && v.status_now !== "on_ride" ? t.st.busy : t.st[v.status_now] ?? v.status_now}
                  {v.booking_code ? ` · ${v.booking_code}` : ""}
                </span>
              </div>
              <div className="o-row">
                <span>{t.canBook}</span>
                <button
                  className="o-switch"
                  role="switch"
                  aria-checked={v.status === "available"}
                  aria-label={`${v.registration_no}: ${t.canBook}`}
                  disabled={busy === `v${v.id}`}
                  onClick={() =>
                    act(`v${v.id}`, `/api/partner/vehicles/${v.id}`, "PATCH", { status: v.status === "available" ? "unavailable" : "available" }, t.saved)
                  }
                />
              </div>
              {v.blocks.length > 0 && (
                <ul className="o-blocks">
                  {v.blocks.map((b) => (
                    <li key={b.id}>
                      <span>
                        {t.kinds[b.kind] ?? b.kind}: {shortDate(b.from, loc)} – {shortDate(b.to, loc)}
                      </span>
                      <button className="o-btn sm" disabled={busy === `x${b.id}`} onClick={() => act(`x${b.id}`, `/api/partner/blocks/${b.id}`, "DELETE", undefined, t.saved)}>
                        {t.remove}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {blockFor === v.id ? (
                <form
                  className="o-blockform"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await act(`blk${v.id}`, `/api/partner/vehicles/${v.id}/blocks`, "POST", block, t.saved)) setBlockFor(null);
                  }}
                >
                  <label className="o-field full">
                    {t.unavail}
                    <select value={block.kind} onChange={(e) => setBlock({ ...block, kind: e.target.value })}>
                      {Object.entries(t.kinds).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="o-field">
                    {t.from}
                    <input type="date" min={today} value={block.from} onChange={(e) => setBlock({ ...block, from: e.target.value })} />
                  </label>
                  <label className="o-field">
                    {t.to}
                    <input type="date" min={block.from} value={block.to} onChange={(e) => setBlock({ ...block, to: e.target.value })} />
                  </label>
                  <button className="o-btn pri full" disabled={busy === `blk${v.id}`}>
                    {t.save}
                  </button>
                </form>
              ) : (
                <button className="o-btn sm" style={{ justifySelf: "start" }} onClick={() => setBlockFor(v.id)}>
                  {t.unavail}
                </button>
              )}
            </article>
          ))}
        </section>
      )}

      {tab === "bk" && <section className="o-pane">{data.bookings.length ? data.bookings.map(bookingCard) : <p className="o-mut">{t.noBk}</p>}</section>}

      {tab === "earn" && (
        <section className="o-pane">
          <div className="o-card">
            <h2 style={{ marginBottom: 6 }}>{t.week}</h2>
            <div className="o-kv">
              <span>{t.rides}</span>
              <b>{data.earnings.rides_week}</b>
            </div>
            <div className="o-kv">
              <span>{t.got}</span>
              <b>{inr(data.earnings.visitors_paid_week)}</b>
            </div>
            <div className="o-kv">
              <span>{t.yours}</span>
              <b>{inr(data.earnings.your_share_week)}</b>
            </div>
          </div>
          <div className="o-card">
            <div className="o-kv">
              <span>{t.payout}</span>
              <b>{inr(data.earnings.payout_due)}</b>
            </div>
            <div className="o-kv">
              <span>{t.paidTotal}</span>
              <b>{inr(data.earnings.paid_total)}</b>
            </div>
            {data.earnings.last_paid_on && (
              <div className="o-kv">
                <span>{t.lastPaid}</span>
                <span>{shortDate(data.earnings.last_paid_on, loc)}</span>
              </div>
            )}
          </div>
          <div className="o-card">
            <h2 style={{ marginBottom: 6 }}>{t.papers}</h2>
            {[
              [t.licence, data.partner.rental_licence_expiry],
              [t.insurance, earliest("insurance_expiry")],
              [t.puc, earliest("puc_expiry")],
              [t.permit, earliest("permit_expiry")],
            ].map(([label, d]) => (
              <div className="o-kv" key={label}>
                <span>{label}</span>
                <span>
                  {d ? `${t.valid} ` : ""}
                  {paperDate(d)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "prof" && (
        <section className="o-pane">
          <details className="o-card o-rules" open>
            <summary>
              <h2>{rules.vendor[lang].title}</h2>
            </summary>
            <ol>
              {rules.vendor[lang].items.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ol>
          </details>
          <div className="o-card">
            <h2 style={{ marginBottom: 6 }}>{data.partner.business_name}</h2>
            {(
              [
                [t.owner, data.partner.owner_name],
                [t.mobile, data.partner.phone],
                [t.wa, data.partner.whatsapp ? `+${data.partner.whatsapp}` : null],
                [t.email, data.partner.email],
                [t.address, data.partner.address],
                [t.baseArea, data.partner.base_area_name],
                [t.upi, data.partner.upi_id],
                [t.joined, shortDate(data.partner.joined_on, loc)],
              ] as [string, string | null][]
            ).map(([label, value]) => (
              <div className="o-kv" key={label}>
                <span>{label}</span>
                <span className="o-kv-v">{value ?? "–"}</span>
              </div>
            ))}
          </div>
          <div className="o-card">
            <h2 style={{ marginBottom: 6 }}>{t.delivers}</h2>
            {data.partner.delivery_area_names.length ? (
              <div className="o-picks" style={{ margin: 0 }}>
                {data.partner.delivery_area_names.map((a) => (
                  <span key={a} className="o-chip">
                    {a}
                  </span>
                ))}
              </div>
            ) : (
              <p className="o-mut o-small" style={{ margin: 0 }}>{t.noDelivery}</p>
            )}
          </div>
          <div className="o-card">
            <h2 style={{ marginBottom: 6 }}>{t.papers}</h2>
            <div className="o-kv">
              <span>{t.licenceNo}</span>
              <span>{data.partner.rental_licence_no ?? t.pend}</span>
            </div>
            <div className="o-kv">
              <span>{t.licence}</span>
              <span>
                {data.partner.rental_licence_expiry ? `${t.valid} ` : ""}
                {paperDate(data.partner.rental_licence_expiry)}
              </span>
            </div>
            <div className="o-kv">
              <span>{t.docs}</span>
              <span>{data.partner.documents_checked_on ? shortDate(data.partner.documents_checked_on, loc) : t.notYet}</span>
            </div>
          </div>
          <p className="o-hint" style={{ margin: 0 }}>
            {t.callTeam}
            {data.team.whatsapp && (
              <>
                {" "}
                <a href={`https://wa.me/${data.team.whatsapp}`} target="_blank" rel="noreferrer">
                  {t.msgTeam}
                </a>
              </>
            )}
          </p>
          <form
            className="o-card o-pinform"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (!/^\d{6}$/.test(pins.next)) return setPinErr(t.pin6);
              if (pins.next !== pins.again) return setPinErr(t.pinMismatch);
              setPinErr("");
              setBusy("pin");
              try {
                await api("/api/auth/pin", "POST", { currentPin: pins.current, newPin: pins.next });
                setPins({ current: "", next: "", again: "" });
                show(t.pinSaved);
              } catch (err) {
                setPinErr((err as Error).message);
              } finally {
                setBusy(null);
              }
            }}
          >
            <h2>{t.pinH}</h2>
            <label className="o-field">
              {t.curPin}
              <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={8} value={pins.current} onChange={(e) => setPins({ ...pins, current: e.target.value })} />
            </label>
            <label className="o-field">
              {t.newPin}
              <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pins.next} onChange={(e) => setPins({ ...pins, next: e.target.value })} />
            </label>
            <label className="o-field">
              {t.pinAgain}
              <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pins.again} onChange={(e) => setPins({ ...pins, again: e.target.value })} />
            </label>
            <button className="o-btn pri" disabled={busy === "pin" || !pins.current || !pins.next || !pins.again}>
              {t.pinH}
            </button>
            <p className="o-err" role="alert">
              {pinErr}
            </p>
          </form>
        </section>
      )}

      <nav className="o-tabs" role="tablist">
        {(["today", "veh", "bk", "earn", "prof"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t[k]}
            {k === "today" && data.offers.length > 0 && <span className="badge">{data.offers.length}</span>}
          </button>
        ))}
      </nav>
      {toast}
    </div>
  );
}
