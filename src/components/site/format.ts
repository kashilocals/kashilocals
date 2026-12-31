// Shared types and small helpers for the visitor site. Safe to import from client components.
import creditsJson from "@/content/credits.json";

export type VehicleType = "scooter" | "motorcycle";
export type Delivery = "delivery" | "pickup";
export type Condition = "good" | "very_good" | "like_new";

export type Area = { id: string; name: string; delivery_fee: number };
export type Contact = { whatsapp: string; instagram: string; facebook: string; email: string };
export type CatalogModel = {
  id: string;
  type: VehicleType;
  name: string;
  spec: string;
  model_year: number | null;
  condition: Condition;
  price_per_day: number;
  deposit: number;
  image: string | null;
};

export type Credit = { author: string; license: string; url: string; title: string; source: string };
const CREDITS: Record<string, Credit> = creditsJson.photos;

export const CONDITION_LABEL: Record<Condition, string> = { good: "Good", very_good: "Very good", like_new: "Like new" };

export const img = (key: string) => `/img/${key}.jpg`;
export const creditFor = (key: string | null | undefined): Credit | undefined => (key ? CREDITS[key] : undefined);
export const allCredits = () => CREDITS;

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");

// '2027-01-18' -> '18 Jan', without the browser's time zone shifting the day. `locale` is the
// visitor's language (useLang().locale); English (India) by default.
export function shortDate(iso: string, locale = "en-IN") {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
}

// '2027-01-18', '10:00' -> '18 Jan, 10:00'. Bookings made before times existed have no time.
export const shortDateTime = (iso: string, time?: string | null, locale?: string) =>
  time ? `${shortDate(iso, locale)}, ${time}` : shortDate(iso, locale);

export const isIsoDate =(s: string | undefined | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Pick-up and return times: 24-hour, on the half hour, Varanasi time. The service runs round the clock.
export const DEFAULT_TIME = "08:00"; // pick-up and return default to 08:00, a 24-hour window
export const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
export const isTime = (s: string | undefined | null): s is string => !!s && /^([01]\d|2[0-3]):[03]0$/.test(s);

// A rental day is 24 hours from the pick-up time; anything up to 24 hours counts as one day.
// 18 Jan 10:00 to 20 Jan 10:00 is 2 days; to 20 Jan 13:00 is 3. The database counts the same way.
export function rentalHours(from: string, fromTime: string, to: string, toTime: string) {
  return (Date.parse(`${to}T${toTime}:00Z`) - Date.parse(`${from}T${fromTime}:00Z`)) / 3_600_000;
}
export function rentalDays(from: string, fromTime: string, to: string, toTime: string) {
  return Math.max(1, Math.ceil(rentalHours(from, fromTime, to, toTime) / 24));
}

// The date and time now in Varanasi, wherever the visitor is: { date: 'YYYY-MM-DD', time: 'HH:MM' }.
// Bookings run on Varanasi time, so "today" on the site is Varanasi's today, as on the server.
export function istNow() {
  const s = new Date(Date.now() + 5.5 * 3600_000).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

// Today's date as 'YYYY-MM-DD': Varanasi's today (see istNow), so a visitor abroad can't pick a
// day the server already counts as past.
export function localToday() {
  return istNow().date;
}

export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

// Social links once the accounts exist; empty values mean "coming soon", as in the static site.
export function socialLink(key: string, c: Contact): { href: string; text: string } | null {
  if (key === "instagram" && c.instagram) return { href: `https://instagram.com/${c.instagram}`, text: `@${c.instagram}` };
  if (key === "facebook" && c.facebook) return { href: `https://facebook.com/${c.facebook}`, text: `facebook.com/${c.facebook}` };
  if (key === "email" && c.email) return { href: `mailto:${c.email}`, text: c.email };
  return null;
}

export const EMPTY_CONTACT: Contact = { whatsapp: "", instagram: "", facebook: "", email: "" };

// The trip a visitor searched for, shared by the home booking card and the rides page.
export type Trip = {
  type: VehicleType | "";
  from: string;
  fromTime: string;
  to: string;
  toTime: string;
  delivery: Delivery;
  area: string;
  qty: number;
};
export const STORE_KEY = "kl-search";

export function tripQuery(t: Trip) {
  const p = new URLSearchParams();
  if (t.type) p.set("type", t.type);
  if (t.from) p.set("from", t.from);
  if (t.fromTime) p.set("fromTime", t.fromTime);
  if (t.to) p.set("to", t.to);
  if (t.toTime) p.set("toTime", t.toTime);
  p.set("delivery", t.delivery);
  if (t.area) p.set("area", t.area);
  p.set("qty", String(t.qty));
  return p.toString();
}

export function parseTrip(raw: Record<string, unknown> | null | undefined): Partial<Trip> {
  if (!raw) return {};
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : Array.isArray(raw[k]) ? String((raw[k] as unknown[])[0]) : undefined);
  const out: Partial<Trip> = {};
  const type = s("type");
  if (type === "scooter" || type === "motorcycle") out.type = type;
  const from = s("from");
  if (isIsoDate(from)) out.from = from;
  const to = s("to");
  if (isIsoDate(to)) out.to = to;
  const fromTime = s("fromTime");
  if (isTime(fromTime)) out.fromTime = fromTime;
  const toTime = s("toTime");
  if (isTime(toTime)) out.toTime = toTime;
  const delivery = s("delivery");
  if (delivery === "delivery" || delivery === "pickup") out.delivery = delivery;
  const area = s("area");
  if (area && /^[a-z0-9_-]{1,40}$/i.test(area)) out.area = area;
  const qty = Number(s("qty") ?? (typeof raw.qty === "number" ? raw.qty : NaN));
  if (Number.isInteger(qty) && qty >= 1 && qty <= 10) out.qty = Math.min(qty, 4);
  return out;
}

// '919876543210' -> '+91 98765 43210'; other countries: '+' and the digits.
export function displayPhone(digits: string) {
  if (/^91\d{10}$/.test(digits)) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}
