import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import site from "@/content/site.json";
import { one, pool, q, tx } from "./db";
import { otpEmailTemplate } from "./email-templates";
import { ApiError } from "./http";
import { isSmtpConfigured, sendMail } from "./mail";
import { isWhatsAppConfigured, sendWhatsAppOtp } from "./whatsapp";

// Visitor logins: a 6-digit one-time code sent to the visitor's mobile / WhatsApp number OR email
// address (Gmail SMTP via nodemailer), needed before the final booking step.
// Separate from the team and vendor logins in auth.ts (cookie kl_session).

export const VISITOR_COOKIE = "kl_visitor";
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5; // wrong tries per code
const RESEND_SECONDS = 30; // one code per target per 30 seconds
const CODES_PER_HOUR = 5; // per phone/email
const CODES_PER_HOUR_PER_IP = 20;

export type OtpChannel = "phone" | "email";
export type Visitor = { id: number; name: string | null; whatsapp: string | null; email: string | null };

const isProd = () => process.env.NODE_ENV === "production";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const codeDigest = (channel: OtpChannel, target: string, code: string) => sha256(`${channel}:${target}:${code}`);

// ---------------------------------------------------------------- sending the code

// Phone/WhatsApp senders:
// - "whatsapp": real Meta WhatsApp Business Cloud API (requires WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID)
// - "console":  only prints the code in the server log (dev only; refused in production)
type PhoneSender = "console" | "whatsapp";

function phoneOtpSender(): PhoneSender {
  const raw = (process.env.OTP_SENDER ?? "").trim().toLowerCase();
  if (raw === "whatsapp") {
    if (!isWhatsAppConfigured()) throw new ApiError(503, "WhatsApp login is not configured yet. Please use email.");
    return "whatsapp";
  }
  if (raw === "console") {
    if (isProd()) throw new ApiError(503, "Login by mobile code is not set up yet. Please use email.");
    return "console";
  }
  if (raw) {
    console.error(`visitor login: OTP_SENDER "${raw}" is not supported yet`);
    throw new ApiError(503, "Login by mobile code is not set up yet. Please use email.");
  }
  // Auto-detect: use WhatsApp Cloud API if configured, else console only in dev.
  if (isWhatsAppConfigured()) return "whatsapp";
  if (isProd()) throw new ApiError(503, "Login by mobile code is not set up yet. Please use email.");
  return "console";
}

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

// The one place a phone login code leaves the server. To go live for SMS/WhatsApp, add a provider
// case here (MSG91 OTP, Twilio Verify, or Meta WhatsApp authentication template), add its name to
// PHONE_SENDERS, put its keys in the environment and set OTP_SENDER to it.
// `phone` is digits with the country code, e.g. '919876543210'.
async function deliverPhoneCode(sender: PhoneSender, phone: string, code: string): Promise<"whatsapp" | "console"> {
  switch (sender) {
    case "whatsapp": {
      const res = await sendWhatsAppOtp(phone, code);
      return res.mode === "whatsapp" ? "whatsapp" : "console";
    }
    case "console":
      console.log(`[visitor login] phone code for +${phone}: ${code} (valid ${CODE_MINUTES} minutes)`);
      return "console";
  }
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

const ipLog = new Map<string, number[]>();
function limitIp(ip: string) {
  const now = Date.now();
  const list = (ipLog.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= CODES_PER_HOUR_PER_IP) throw new ApiError(429, "Too many codes asked for. Try again in an hour.");
  list.push(now);
  ipLog.set(ip, list);
}

// `target` is already normalised by validate.ts:
// - phone: digits with country code (e.g. '919876543210')
// - email: lowercase trimmed email
export async function requestCode(channel: OtpChannel, target: string, ip: string) {
  const sender = channel === "email" ? emailOtpSender() : phoneOtpSender();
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
      throw new ApiError(429, `Too many codes for this ${channel === "email" ? "email" : "number"}. Try again in an hour.`);
    }
    await c.query("delete from login_codes where created_at < now() - interval '1 day'");
    const row = await one<{ id: number }>(
      `insert into login_codes (channel, target, phone, code_hash, expires_at)
       values ($1, $2, $3, $4, now() + make_interval(mins => $5)) returning id`,
      [channel, target, channel === "phone" ? target : null, codeDigest(channel, target, code), CODE_MINUTES],
      c,
    );
    return row!.id;
  });

  let deliveredMode: "smtp" | "whatsapp" | "console";
  try {
    deliveredMode =
      channel === "email"
        ? await deliverEmailCode(sender as EmailSender, target, code)
        : await deliverPhoneCode(sender as PhoneSender, target, code);
  } catch (err) {
    console.error(`visitor login: sending ${channel} code failed`, err);
    await pool.query("delete from login_codes where id = $1", [id]);
    throw new ApiError(502, "We couldn't send the code just now. Try again in a minute.");
  }

  return {
    channel,
    target,
    ...(channel === "phone" ? { phone: target } : { email: target }),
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
    const visitor =
      channel === "email"
        ? await one<Visitor>(
            `insert into customers (email, last_login_at) values ($1, now())
             on conflict (email) where email is not null do update set last_login_at = now()
             returning id, name, whatsapp, email::text as email`,
            [target],
            c,
          )
        : await one<Visitor>(
            `insert into customers (whatsapp, last_login_at) values ($1, now())
             on conflict (whatsapp) do update set last_login_at = now()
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
      where s.token_hash = $1 and s.expires_at > now()`,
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
