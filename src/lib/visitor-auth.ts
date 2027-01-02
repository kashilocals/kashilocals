import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import site from "@/content/site.json";
import { one, pool, q, tx } from "./db";
import { otpEmailTemplate } from "./email-templates";
import { ApiError, hourlyLimiter } from "./http";
import { isSmtpConfigured, sendMail } from "./mail";

// Visitor logins: a 6-digit one-time code sent to the visitor's email address (Gmail SMTP via
// nodemailer). Logging in is how a visitor proves the email is theirs, and only a logged-in visitor
// can book. Their WhatsApp number is a contact detail they type in with the booking, not a login.
// Separate from the team and vendor logins in auth.ts (cookie kl_session).

export const VISITOR_COOKIE = "kl_visitor";
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5; // wrong tries per code
const RESEND_SECONDS = 30; // one code per target per 30 seconds
const CODES_PER_HOUR = 5; // per email
const CODES_PER_HOUR_PER_IP = 20;
// Across all visitors: a ceiling on codes sent per hour, so a flood of requests (from many
// addresses) can't get the Gmail account blocked for sending too much. Set
// OTP_MAX_PER_HOUR on the host to change it.
const CODES_PER_HOUR_TOTAL = Number(process.env.OTP_MAX_PER_HOUR) || 300;

export type OtpChannel = "email";
export type Visitor = { id: number; name: string | null; whatsapp: string | null; email: string | null };

const isProd = () => process.env.NODE_ENV === "production";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const codeDigest = (channel: OtpChannel, target: string, code: string) => sha256(`${channel}:${target}:${code}`);

// ---------------------------------------------------------------- sending the code

type EmailSender = "smtp" | "console";

function emailOtpSender(): EmailSender {
  const raw = (process.env.EMAIL_OTP_SENDER ?? "").trim().toLowerCase();
  if (raw === "smtp") {
    if (!isSmtpConfigured()) throw new ApiError(503, "Email login is not configured yet.");
    return "smtp";
  }
  if (raw === "console") {
    if (isProd()) throw new ApiError(503, "Email login is not set up yet.");
    return "console";
  }
  if (raw) {
    console.error(`visitor login: EMAIL_OTP_SENDER "${raw}" is not supported`);
    throw new ApiError(503, "Email login is not set up yet.");
  }
  // Auto-detect: use real Gmail SMTP whenever configured; fall back to console only in dev.
  if (isSmtpConfigured()) return "smtp";
  if (isProd()) throw new ApiError(503, "Email login is not configured yet.");
  return "console";
}

async function deliverEmailCode(sender: EmailSender, email: string, code: string): Promise<"smtp" | "console"> {
  if (sender === "console") {
    console.log(`[visitor login] email code for ${email}: ${code} (valid ${CODE_MINUTES} minutes)`);
    return "console";
  }
  const tpl = otpEmailTemplate({ code, minutes: CODE_MINUTES });
  const res = await sendMail({ to: email, ...tpl });
  return res.mode === "smtp" ? "smtp" : "console";
}

// ---------------------------------------------------------------- asking for a code

const limitIp = hourlyLimiter(CODES_PER_HOUR_PER_IP, "Too many codes asked for. Try again in an hour.");

// `target` is the email, already lowercased and trimmed by validate.ts.
export async function requestCode(channel: OtpChannel, target: string, ip: string) {
  const sender = emailOtpSender();
  limitIp(ip);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const id = await tx(async (c) => {
    // One target at a time, so two quick taps can't both pass the limits.
    await c.query("select pg_advisory_xact_lock(hashtext('login_code:' || $1 || ':' || $2))", [channel, target]);
    const recent = await one<{ last_30s: number; last_hour: number }>(
      `select count(*) filter (where created_at > now() - make_interval(secs => $3)) as last_30s,
              count(*) as last_hour
         from login_codes
        where channel = $1 and target = $2 and created_at > now() - interval '1 hour'`,
      [channel, target, RESEND_SECONDS],
      c,
    );
    if ((recent?.last_30s ?? 0) > 0) throw new ApiError(429, `Please wait ${RESEND_SECONDS} seconds before asking for another code.`);
    if ((recent?.last_hour ?? 0) >= CODES_PER_HOUR) {
      throw new ApiError(429, "Too many codes for this email. Try again in an hour.");
    }
    const everyone = await one<{ n: number }>(
      "select count(*)::int as n from login_codes where created_at > now() - interval '1 hour'",
      [],
      c,
    );
    if ((everyone?.n ?? 0) >= CODES_PER_HOUR_TOTAL) {
      console.error(`visitor login: ${CODES_PER_HOUR_TOTAL} codes sent in the last hour; refusing more (OTP_MAX_PER_HOUR).`);
      throw new ApiError(429, "We're getting a lot of login requests. Try again in a few minutes, or message us on WhatsApp.");
    }
    await c.query("delete from login_codes where created_at < now() - interval '1 day'");
    const row = await one<{ id: number }>(
      `insert into login_codes (channel, target, phone, code_hash, expires_at)
       values ($1, $2, $3, $4, now() + make_interval(mins => $5)) returning id`,
      [channel, target, null, codeDigest(channel, target, code), CODE_MINUTES],
      c,
    );
    return row!.id;
  });

  let deliveredMode: "smtp" | "console";
  try {
    deliveredMode = await deliverEmailCode(sender, target, code);
  } catch (err) {
    console.error("visitor login: sending the email code failed:", (err as Error).message);
    await pool.query("delete from login_codes where id = $1", [id]);
    throw new ApiError(502, "We couldn't send the code just now. Try again in a minute.");
  }

  return {
    channel,
    target,
    email: target,
    resendIn: RESEND_SECONDS,
    // Only while developing AND not actually delivered via SMTP, so real Gmail OTP delivery is testable in dev.
    ...(!isProd() && deliveredMode === "console" ? { devCode: code } : {}),
  };
}

// ---------------------------------------------------------------- checking the code

export async function verifyCode(channel: OtpChannel, target: string, code: string): Promise<Visitor> {
  const out = await tx(async (c) => {
    // Only the latest code for the target counts: asking again replaces the earlier one.
    const row = await one<{ id: number; code_hash: string; attempts: number; used: boolean; live: boolean }>(
      `select id, code_hash, attempts, used_at is not null as used, expires_at > now() as live
         from login_codes
        where channel = $1 and target = $2
        order by id desc limit 1 for update`,
      [channel, target],
      c,
    );
    if (!row) return { error: new ApiError(400, "Ask for a code first.") };
    if (row.used) return { error: new ApiError(400, "That code was already used. Ask for a new one.") };
    if (!row.live) return { error: new ApiError(400, "That code has expired. Ask for a new one.") };
    if (row.attempts >= MAX_ATTEMPTS) return { error: new ApiError(429, "Too many wrong tries. Ask for a new code.") };

    const given = Buffer.from(codeDigest(channel, target, code), "hex");
    const stored = Buffer.from(row.code_hash, "hex");
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
      // Counted even though the request fails: the update is committed, the error thrown after.
      await c.query("update login_codes set attempts = attempts + 1 where id = $1", [row.id]);
      const left = MAX_ATTEMPTS - row.attempts - 1;
      return {
        error:
          left > 0
            ? new ApiError(400, `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`)
            : new ApiError(429, "Too many wrong tries. Ask for a new code."),
      };
    }

    await c.query("update login_codes set used_at = now(), attempts = attempts + 1 where id = $1", [row.id]);
    const visitor = await one<Visitor>(
      `insert into customers (email, last_login_at) values ($1, now())
       on conflict (email) where email is not null do update set last_login_at = now()
       returning id, name, whatsapp, email::text as email`,
      [target],
      c,
    );
    const token = randomBytes(32).toString("base64url");
    await c.query("delete from customer_sessions where expires_at < now()");
    await c.query(
      "insert into customer_sessions (token_hash, customer_id, expires_at) values ($1, $2, now() + make_interval(days => $3))",
      [sha256(token), visitor!.id, SESSION_DAYS],
    );
    return { visitor: visitor!, token };
  });
  if ("error" in out) throw out.error;

  const store = await cookies();
  store.set(VISITOR_COOKIE, out.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd(),
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return out.visitor;
}

// ---------------------------------------------------------------- the session

export async function currentVisitor(): Promise<Visitor | null> {
  const store = await cookies();
  const token = store.get(VISITOR_COOKIE)?.value;
  if (!token) return null;
  return one<Visitor>(
    `select c.id, c.name, c.whatsapp, c.email::text as email
       from customer_sessions s join customers c on c.id = s.customer_id
      where s.token_hash = $1 and s.expires_at > now() and c.email is not null`,
    [sha256(token)],
  );
}

export async function logoutVisitor() {
  const store = await cookies();
  const token = store.get(VISITOR_COOKIE)?.value;
  if (token) await pool.query("delete from customer_sessions where token_hash = $1", [sha256(token)]);
  store.delete(VISITOR_COOKIE);
}

// ---------------------------------------------------------------- what the visitor sees

type Stage = keyof typeof site.account.statuses;
const STAGE: Record<string, Stage> = {
  requested: "checking",
  offered: "checking",
  accepted: "checking",
  waitlisted: "waiting",
  confirmed: "confirmed",
  handed_over: "riding",
  returned: "done",
  settled: "done",
  cancelled: "cancelled",
};

const CANCELLABLE_STATUSES = new Set(["requested", "waitlisted", "offered", "accepted", "confirmed"]);

// The visitor's own requests, newest first. Only what the visitor needs: never who supplies the vehicle.
export async function visitorBookings(customerId: number) {
  const rows = await q<{
    code: string;
    model_name: string;
    vehicle_type: "scooter" | "motorcycle";
    quantity: number;
    pickup_date: string;
    return_date: string;
    pickup_time: string;
    return_time: string;
    days: number;
    delivery: "delivery" | "pickup";
    area_name: string;
    address: string | null;
    status: string;
    total: number;
    deposit: number;
    requested_at: string;
  }>(
    `select b.code, m.name as model_name, m.type as vehicle_type, b.quantity, b.pickup_date, b.return_date, b.days,
            b.delivery, a.name as area_name, b.address, b.status::text as status, b.total_amount as total,
            b.deposit_amount as deposit, b.created_at as requested_at,
            to_char(b.pickup_time, 'HH24:MI') as pickup_time, to_char(b.return_time, 'HH24:MI') as return_time
       from bookings b
       join vehicle_models m on m.id = b.model_id
       join areas a on a.id = b.area_id
      where b.customer_id = $1
      order by b.created_at desc, b.id desc
      limit 50`,
    [customerId],
  );
  return rows.map(({ status, ...b }) => {
    const stage = STAGE[status] ?? "checking";
    return {
      ...b,
      stage,
      status: site.account.statuses[stage],
      cancellable: CANCELLABLE_STATUSES.has(status),
    };
  });
}

export function publicVisitor(v: Visitor) {
  return { name: v.name, phone: v.whatsapp, email: v.email };
}
