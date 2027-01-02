import nodemailer, { type Transporter } from "nodemailer";

// Gmail SMTP (or any standard SMTP) mailer powered by nodemailer.
// Uses environment variables:
//   SMTP_USER          Gmail address, e.g. kashilocal@gmail.com
//   SMTP_PASS          Gmail 16-character App Password (spaces are stripped automatically)
//   SMTP_HOST          Optional, defaults to "smtp.gmail.com"
//   SMTP_PORT          Optional, defaults to 587 (STARTTLS) or 465 (implicit TLS)
//   SMTP_SECURE        Optional, "true" | "false" (defaults to port === 465)
//   SMTP_FROM          Optional, defaults to "Kashi Locals <SMTP_USER>"
//   SMTP_REPLY_TO      Optional reply-to email
//   ADMIN_NOTIFY_EMAIL Optional address that receives alerts on new website bookings
//   APP_URL            Optional site origin for email links (defaults to http://localhost:3000)

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

export type MailResult = {
  sent: boolean;
  mode: "smtp" | "console" | "skipped";
  messageId?: string;
};

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo?: string;
};

const isProd = () => process.env.NODE_ENV === "production";

export function appBaseUrl(): string {
  const raw = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (raw) return raw;
  return isProd() ? "https://kashilocal.in" : "http://localhost:3000";
}

export function adminNotifyEmail(): string | null {
  const raw = (process.env.ADMIN_NOTIFY_EMAIL ?? "").trim();
  return raw || null;
}

export function getSmtpConfig(): SmtpConfig | null {
  const user = (process.env.SMTP_USER ?? "").trim();
  // Gmail displays App Passwords grouped in 4s ("abcd efgh ijkl mnop"); strip spaces safely.
  const pass = (process.env.SMTP_PASS ?? "").replace(/\s+/g, "").trim();
  if (!user || !pass) return null;

  const host = (process.env.SMTP_HOST ?? "").trim() || "smtp.gmail.com";
  const rawPort = Number((process.env.SMTP_PORT ?? "").trim());
  const port = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 587;
  const rawSecure = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  const secure = rawSecure ? rawSecure === "true" || rawSecure === "1" : port === 465;
  const from = (process.env.SMTP_FROM ?? "").trim() || `Kashi Locals <${user}>`;
  const replyTo = (process.env.SMTP_REPLY_TO ?? "").trim() || undefined;

  return { host, port, secure, user, pass, from, replyTo };
}

export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

let cachedKey = "";
let cachedTransporter: Transporter | null = null;

function getTransporter(cfg: SmtpConfig): Transporter {
  const key = `${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass}`;
  if (cachedTransporter && cachedKey === key) return cachedTransporter;

  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    // Give up on a stalled mail server instead of holding the visitor's request for minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  cachedKey = key;
  return cachedTransporter;
}

export async function verifySmtp(): Promise<{ ok: boolean; host?: string; port?: number; user?: string; error?: string }> {
  const cfg = getSmtpConfig();
  if (!cfg) {
    return { ok: false, error: "SMTP_USER and SMTP_PASS are not set." };
  }
  try {
    const transporter = getTransporter(cfg);
    await transporter.verify();
    return { ok: true, host: cfg.host, port: cfg.port, user: cfg.user };
  } catch (err) {
    return { ok: false, host: cfg.host, port: cfg.port, user: cfg.user, error: (err as Error).message };
  }
}

// Strict send: throws if SMTP fails (or is unconfigured in production).
export async function sendMail(msg: MailMessage): Promise<MailResult> {
  const cfg = getSmtpConfig();
  if (!cfg) {
    if (isProd()) {
      throw new Error("SMTP is not configured (set SMTP_USER and SMTP_PASS).");
    }
    console.log(`[mail:console] to=${msg.to} subject=${JSON.stringify(msg.subject)}\n${msg.text}`);
    return { sent: true, mode: "console" };
  }

  const transporter = getTransporter(cfg);
  const info = await transporter.sendMail({
    from: cfg.from,
    to: msg.to,
    replyTo: msg.replyTo ?? cfg.replyTo,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
  return { sent: true, mode: "smtp", messageId: info.messageId };
}

// For the live server log: "ra***@gmail.com", not the visitor's full address.
const masked = (to: string) => (isProd() ? to.replace(/^(.{0,2})[^@]*/, "$1***") : to);

// Best-effort send for booking notifications: never breaks the booking request/status change.
export async function sendMailSafe(msg: MailMessage): Promise<MailResult> {
  const cfg = getSmtpConfig();
  if (!cfg && isProd()) {
    console.warn(`[mail:skipped] SMTP not configured; skipped email "${msg.subject}" to ${masked(msg.to)}`);
    return { sent: false, mode: "skipped" };
  }
  try {
    return await sendMail(msg);
  } catch (err) {
    console.error(`[mail:error] failed sending "${msg.subject}" to ${masked(msg.to)}:`, (err as Error).message);
    return { sent: false, mode: cfg ? "smtp" : "console" };
  }
}

