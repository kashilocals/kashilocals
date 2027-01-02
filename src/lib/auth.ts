import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { one, pool } from "./db";
import { ApiError } from "./http";
import { hashPin, verifyPin } from "./password";

export const SESSION_COOKIE = "kl_session";
const SESSION_DAYS = 30;

export type SessionUser = {
  id: number;
  role: "admin" | "partner";
  name: string;
  phone: string;
  partner_id: number | null;
  must_change_pin: boolean;
};

// Each back-office login page serves one kind of user: /admin/login the team, /vendor/login vendors.
export type Portal = "admin" | "vendor";
export const portalHome = (role: SessionUser["role"]) => (role === "admin" ? "/admin" : "/vendor");

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// Five wrong PINs for one phone number locks it for 15 minutes (kept in memory; fine for one server).
const attempts = new Map<string, { n: number; until: number }>();
function throttle(phone: string) {
  const now = Date.now();
  if (attempts.size > 1000) for (const [k, a] of attempts) if (a.until < now) attempts.delete(k);
  const a = attempts.get(phone);
  if (a && a.n >= 5 && a.until > Date.now()) {
    throw new ApiError(429, "Too many wrong PINs. Try again in 15 minutes.");
  }
}
// After the team sets a new temporary PIN, earlier wrong tries no longer count.
export function clearLoginLock(phone: string) {
  attempts.delete(phone);
}
function failed(phone: string) {
  const a = attempts.get(phone);
  const fresh = !a || a.until < Date.now();
  attempts.set(phone, { n: fresh ? 1 : a.n + 1, until: Date.now() + 15 * 60_000 });
}

let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hashPin(randomBytes(8).toString("hex")));

export async function login(phone: string, pin: string, portal?: Portal): Promise<SessionUser> {
  throttle(phone);
  const u = await one<SessionUser & { pin_hash: string; is_active: boolean }>(
    "select id, role, name, phone, partner_id, must_change_pin, pin_hash, is_active from app_users where phone = $1",
    [phone],
  );
  // An unknown number still costs one PIN check, so the answer time doesn't reveal which numbers have a login.
  let ok = false;
  if (u) ok = await verifyPin(pin, u.pin_hash);
  else await verifyPin(pin, await dummyHash());
  if (!u || !u.is_active || !ok) {
    failed(phone);
    throw new ApiError(401, "That phone number and PIN don't match.");
  }
  if (portal && (portal === "admin") !== (u.role === "admin")) {
    throw new ApiError(403, portal === "admin" ? "This login is for the Kashi Locals team. Vendors log in at /vendor/login." : "This login is for vendors. The team logs in at /admin/login.");
  }
  attempts.delete(phone);
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))",
    [sha256(token), u.id, SESSION_DAYS],
  );
  await pool.query("update app_users set last_login_at = now() where id = $1", [u.id]);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return { id: u.id, role: u.role, name: u.name, phone: u.phone, partner_id: u.partner_id, must_change_pin: u.must_change_pin };
}

// A user replaces their PIN (always after a temporary PIN from the team). Other sessions are signed out.
export async function changePin(user: SessionUser, currentPin: string, newPin: string) {
  const row = await one<{ pin_hash: string }>("select pin_hash from app_users where id = $1", [user.id]);
  if (!row || !(await verifyPin(currentPin, row.pin_hash))) throw new ApiError(400, "Your current PIN is not right.");
  if (currentPin === newPin) throw new ApiError(400, "Choose a PIN different from the old one.");
  if (/^(\d)\1+$/.test(newPin) || "0123456789".includes(newPin) || "9876543210".includes(newPin)) {
    throw new ApiError(400, "That PIN is too easy to guess. Avoid repeated or running digits.");
  }
  await pool.query("update app_users set pin_hash = $1, must_change_pin = false where id = $2", [await hashPin(newPin), user.id]);
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? "";
  await pool.query("delete from sessions where user_id = $1 and token_hash <> $2", [user.id, sha256(token)]);
}

export async function logout() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await pool.query("delete from sessions where token_hash = $1", [sha256(token)]);
  store.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return one<SessionUser>(
    `select u.id, u.role, u.name, u.phone, u.partner_id, u.must_change_pin
       from sessions s join app_users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.is_active`,
    [sha256(token)],
  );
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) throw new ApiError(401, "Please log in.");
  if (u.role !== "admin") throw new ApiError(403, "Only the Kashi Locals team can do this.");
  if (u.must_change_pin) throw new ApiError(403, "Set your own PIN first.");
  return u;
}

export async function requirePartner(): Promise<SessionUser & { partner_id: number }> {
  const u = await currentUser();
  if (!u) throw new ApiError(401, "Please log in.");
  if (u.role !== "partner" || !u.partner_id) throw new ApiError(403, "This is for partners only.");
  if (u.must_change_pin) throw new ApiError(403, "Set your own PIN first.");
  return u as SessionUser & { partner_id: number };
}
