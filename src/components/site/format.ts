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

// '2027-01-18' -> '18 Jan', without the browser's time zone shifting the day.
export function shortDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export const isIsoDate = (s: string | undefined | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Today's date in the visitor's browser as 'YYYY-MM-DD'.
export function localToday() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
export type Trip = { type: VehicleType | ""; from: string; to: string; delivery: Delivery; area: string; qty: number };
export const STORE_KEY = "kl-search";

export function tripQuery(t: Trip) {
  const p = new URLSearchParams();
  if (t.type) p.set("type", t.type);
  if (t.from) p.set("from", t.from);
  if (t.to) p.set("to", t.to);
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
