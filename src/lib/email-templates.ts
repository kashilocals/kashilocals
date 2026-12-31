// HTML + plain-text email templates for Kashi Locals.
// Every dynamic value is HTML-escaped to avoid injection. Never include partner/vendor names
// in visitor-facing emails.

const esc = (v: string | number | null | undefined) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const dmy = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
// A date with its time when the booking has one: '18 Jan 2027, 10:00'.
const dmyAt = (iso: string, time?: string | null) => (time ? `${dmy(iso)}, ${time}` : dmy(iso));
const displayPhone = (digits: string) =>
  /^91\d{10}$/.test(digits) ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`;

function layout(opts: {
  preheader: string;
  heading: string;
  badge?: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
  footerNote?: string;
}) {
  const badgeHtml = opts.badge
    ? `<div style="display:inline-block;padding:4px 12px;border-radius:999px;background:#fff3e3;color:#9d4f1c;font-size:12px;font-weight:600;letter-spacing:0.02em;margin-bottom:14px;">${esc(opts.badge)}</div>`
    : "";
  const ctaHtml = opts.cta
    ? `<div style="margin:24px 0 8px;">
         <a href="${esc(opts.cta.url)}" style="display:inline-block;background:#f2a065;color:#1d1a16;text-decoration:none;font-weight:700;font-size:15px;padding:12px 24px;border-radius:999px;">${esc(opts.cta.label)}</a>
       </div>`
    : "";
  const footerNote = opts.footerNote ?? "Kashi Locals · Scooter & motorcycle rentals in Varanasi";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#fbf7f0;color:#1d1a16;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.55;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fbf7f0;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #eadfd0;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:20px 28px;background:#ffe7d1;border-bottom:1px solid #f0d7bf;">
              <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#1d1a16;">Kashi Locals</div>
              <div style="font-size:12px;color:#6e5a47;margin-top:2px;">Varanasi · Rides made easy</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${badgeHtml}
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#1d1a16;">${esc(opts.heading)}</h1>
              <div style="font-size:15px;color:#3c342b;">
                ${opts.bodyHtml}
              </div>
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#faf4ea;border-top:1px solid #eadfd0;font-size:12px;color:#7a6a58;">
              ${esc(footerNote)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function detailsTable(rows: Array<{ label: string; value: string; bold?: boolean }>) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #eadfd0;border-radius:14px;overflow:hidden;border-collapse:separate;border-spacing:0;">
    ${rows
      .map(
        (r, i) => `<tr>
          <td style="padding:10px 14px;font-size:13px;color:#6e5a47;background:#fbf7f0;${i > 0 ? "border-top:1px solid #efe6d9;" : ""}width:42%;vertical-align:top;">${esc(r.label)}</td>
          <td style="padding:10px 14px;font-size:14px;color:#1d1a16;background:#ffffff;${i > 0 ? "border-top:1px solid #efe6d9;" : ""}${r.bold ? "font-weight:700;" : ""}vertical-align:top;">${esc(r.value)}</td>
        </tr>`,
      )
      .join("")}
  </table>`;
}

// ---------------------------------------------------------------- OTP verification email

export function otpEmailTemplate(input: { code: string; minutes: number }) {
  const subject = `${input.code} is your Kashi Locals verification code`;
  const text = [
    "Namaste,",
    "",
    `Your Kashi Locals 6-digit verification code is: ${input.code}`,
    "",
    `This code expires in ${input.minutes} minutes. Please do not share it with anyone.`,
    "",
    "If you didn't request this code, you can safely ignore this email.",
    "",
    "— Kashi Locals, Varanasi",
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;">Namaste,</p>
    <p style="margin:0 0 18px;">Use this 6-digit code to verify your email and continue with Kashi Locals:</p>
    <div style="margin:20px 0;padding:18px 20px;background:#fff8eb;border:2px dashed #e7c288;border-radius:14px;text-align:center;">
      <span style="font-size:34px;font-weight:800;letter-spacing:0.28em;color:#1d1a16;font-variant-numeric:tabular-nums;">${esc(input.code)}</span>
    </div>
    <p style="margin:0 0 10px;font-size:14px;color:#5c5042;">This code expires in <strong>${esc(input.minutes)} minutes</strong>. Please don't share it with anyone.</p>
    <p style="margin:0;font-size:13px;color:#7a6a58;">If you didn't ask for this code, you can safely ignore this email.</p>
  `;

  return {
    subject,
    text,
    html: layout({
      preheader: `Your verification code is ${input.code} (valid for ${input.minutes} minutes).`,
      heading: "Your verification code",
      badge: "Login verification",
      bodyHtml,
      footerNote: "Sent automatically by Kashi Locals for email verification.",
    }),
  };
}

// ---------------------------------------------------------------- Booking request received (to visitor)

export type BookingEmailData = {
  code: string;
  customerName: string;
  modelName: string;
  quantity: number;
  pickupDate: string;
  returnDate: string;
  pickupTime?: string | null;
  returnTime?: string | null;
  days: number;
  delivery: "delivery" | "pickup";
  areaName: string;
  address?: string | null;
  notes?: string | null;
  rentalAmount: number;
  deliveryFee: number;
  totalAmount: number;
  depositAmount: number;
  status: "requested" | "waitlisted";
  accountUrl: string;
  // A request for several models: "2 × Honda Activa 6G, 1 × Bajaj Pulsar 150". Defaults to quantity × model.
  rideLabel?: string;
};

const rideOf = (b: { quantity: number; modelName: string; rideLabel?: string }) => b.rideLabel ?? `${b.quantity} × ${b.modelName}`;

export function bookingReceivedEmailTemplate(b: BookingEmailData) {
  const waitlisted = b.status === "waitlisted";
  const ride = rideOf(b);
  const firstName = b.customerName.trim().split(/\s+/)[0] || "there";
  const subject = waitlisted
    ? `Request waitlisted (${b.code}) · Kashi Locals`
    : `Request received (${b.code}) · Kashi Locals`;
  const where = b.delivery === "delivery" ? `Delivery to ${b.address}, ${b.areaName}` : `Self pickup near ${b.areaName}`;
  const dayLabel = `${b.days} day${b.days > 1 ? "s" : ""}`;

  const text = [
    `Namaste ${firstName},`,
    "",
    waitlisted
      ? `We received your request ${b.code}, but not everything you asked for is free for those dates right now. You're on our waitlist and we'll reach out with options.`
      : `We received your booking request ${b.code} and are checking availability for your dates.`,
    "",
    `Ride: ${ride}`,
    `Dates: ${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${dayLabel})`,
    `Location: ${where}`,
    `Rental: ${inr(b.rentalAmount)}`,
    ...(b.delivery === "delivery" ? [`Delivery fee: ${b.deliveryFee ? inr(b.deliveryFee) : "Free"}`] : []),
    `Total: ${inr(b.totalAmount)}`,
    `Refundable deposit: ${inr(b.depositAmount)}`,
    b.notes ? `Note: ${b.notes}` : "",
    "",
    "Nothing is paid online. Payment is taken at handover once confirmed.",
    "We check your Aadhaar card and driving licence before confirming. If one needs a clearer copy, you can upload it again from your bookings page.",
    `Track your booking: ${b.accountUrl}`,
    "",
    "— Kashi Locals, Varanasi",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const rows = [
    { label: "Request code", value: b.code, bold: true },
    { label: "Ride", value: ride },
    { label: "Dates", value: `${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${dayLabel})` },
    { label: b.delivery === "delivery" ? "Deliver to" : "Collect near", value: b.delivery === "delivery" ? `${b.address}, ${b.areaName}` : b.areaName },
    { label: "Rental", value: inr(b.rentalAmount) },
    ...(b.delivery === "delivery" ? [{ label: "Delivery fee", value: b.deliveryFee ? inr(b.deliveryFee) : "Free" }] : []),
    { label: "Total", value: inr(b.totalAmount), bold: true },
    { label: "Refundable deposit", value: inr(b.depositAmount) },
    ...(b.notes ? [{ label: "Your note", value: b.notes }] : []),
  ];

  const bodyHtml = `
    <p style="margin:0 0 12px;">Namaste ${esc(firstName)},</p>
    <p style="margin:0 0 12px;">${
      waitlisted
        ? `We've saved your request <strong>${esc(b.code)}</strong>. Nothing is free for those dates right now, so you're on our waiting list — we'll contact you as soon as one opens up or with alternatives.`
        : `We've received your request <strong>${esc(b.code)}</strong> and are checking vehicle availability for your dates. We'll send you a confirmation shortly.`
    }</p>
    ${detailsTable(rows)}
    <p style="margin:0 0 12px;font-size:14px;color:#5c5042;">We check your Aadhaar card and driving licence before confirming. If one needs a clearer copy, you can upload it again from your bookings page.</p>
    <p style="margin:0;font-size:14px;color:#5c5042;">Nothing is charged on the website. Payment is made at handover once we confirm your booking.</p>
  `;

  return {
    subject,
    text,
    html: layout({
      preheader: `${b.code} · ${ride} (${dmyAt(b.pickupDate, b.pickupTime)} – ${dmyAt(b.returnDate, b.returnTime)})`,
      heading: waitlisted ? "You're on our waitlist" : "Booking request received",
      badge: waitlisted ? "Waitlisted" : "Checking availability",
      bodyHtml,
      cta: { label: "View my bookings", url: b.accountUrl },
    }),
  };
}

// ---------------------------------------------------------------- New booking alert (to admin team)

export function adminNewBookingEmailTemplate(b: BookingEmailData & { customerPhone: string | null; customerEmail: string | null; adminUrl: string }) {
  const ride = rideOf(b);
  const subject = `[New booking] ${b.code} · ${ride} (${b.status})`;
  const where = b.delivery === "delivery" ? `${b.address}, ${b.areaName}` : `Pickup near ${b.areaName}`;

  const text = [
    `New website booking ${b.code} (${b.status})`,
    `Visitor: ${b.customerName}`,
    b.customerPhone ? `Phone/WhatsApp: ${displayPhone(b.customerPhone)}` : "",
    b.customerEmail ? `Email: ${b.customerEmail}` : "",
    `Ride: ${ride}`,
    `Dates: ${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${b.days} day${b.days > 1 ? "s" : ""})`,
    `Area/Address: ${where}`,
    `Total: ${inr(b.totalAmount)} (deposit ${inr(b.depositAmount)})`,
    b.notes ? `Note: ${b.notes}` : "",
    "",
    `Open dashboard: ${b.adminUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const rows = [
    { label: "Booking code", value: b.code, bold: true },
    { label: "Status", value: b.status },
    { label: "Visitor", value: b.customerName },
    ...(b.customerPhone ? [{ label: "WhatsApp / Phone", value: displayPhone(b.customerPhone) }] : []),
    ...(b.customerEmail ? [{ label: "Email", value: b.customerEmail }] : []),
    { label: "Ride", value: ride },
    { label: "Documents", value: "Aadhaar and driving licence uploaded: verify them before confirming" },
    { label: "Dates", value: `${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${b.days} day${b.days > 1 ? "s" : ""})` },
    { label: b.delivery === "delivery" ? "Deliver to" : "Pickup near", value: where },
    { label: "Total", value: `${inr(b.totalAmount)} (deposit ${inr(b.depositAmount)})`, bold: true },
    ...(b.notes ? [{ label: "Note", value: b.notes }] : []),
  ];

  return {
    subject,
    text,
    html: layout({
      preheader: `${b.code} from ${b.customerName} — ${ride}`,
      heading: `New booking: ${b.code}`,
      badge: b.status === "waitlisted" ? "Waitlisted" : "Needs partner",
      bodyHtml: `<p style="margin:0 0 12px;">A new request arrived from the website.</p>${detailsTable(rows)}`,
      cta: { label: "Open admin dashboard", url: b.adminUrl },
      footerNote: "Internal Kashi Locals booking alert.",
    }),
  };
}

// ---------------------------------------------------------------- Booking confirmed (to visitor)

export type BookingUpdateEmailData = {
  code: string;
  customerName: string;
  modelName: string;
  quantity: number;
  pickupDate: string;
  returnDate: string;
  pickupTime?: string | null;
  returnTime?: string | null;
  days: number;
  delivery: "delivery" | "pickup";
  areaName: string;
  address?: string | null;
  totalAmount: number;
  depositAmount: number;
  accountUrl: string;
  reason?: string | null;
};

export function bookingConfirmedEmailTemplate(b: BookingUpdateEmailData) {
  const firstName = b.customerName.trim().split(/\s+/)[0] || "there";
  const subject = `Your Kashi Locals ride is confirmed (${b.code})`;
  const where = b.delivery === "delivery" ? `We'll deliver it to: ${b.address}, ${b.areaName}` : `Pickup near ${b.areaName} — we'll share the exact spot shortly.`;
  const dayLabel = `${b.days} day${b.days > 1 ? "s" : ""}`;

  const text = [
    `Namaste ${firstName},`,
    "",
    `Your Kashi Locals ride is confirmed (${b.code})!`,
    "",
    `Ride: ${b.quantity} × ${b.modelName}`,
    `Dates: ${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${dayLabel})`,
    where,
    `Total: ${inr(b.totalAmount)} (paid by UPI at handover)`,
    `Refundable deposit: ${inr(b.depositAmount)}`,
    "",
    "Please carry your valid driving licence. Helmets are included.",
    `View booking details: ${b.accountUrl}`,
    "",
    "— Kashi Locals, Varanasi",
  ].join("\n");

  const rows = [
    { label: "Booking code", value: b.code, bold: true },
    { label: "Ride", value: `${b.quantity} × ${b.modelName}` },
    { label: "Dates", value: `${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${dayLabel})` },
    { label: b.delivery === "delivery" ? "Delivery address" : "Pickup area", value: b.delivery === "delivery" ? `${b.address}, ${b.areaName}` : `Near ${b.areaName} (exact spot shared separately)` },
    { label: "Total (UPI at handover)", value: inr(b.totalAmount), bold: true },
    { label: "Refundable deposit", value: inr(b.depositAmount) },
  ];

  const bodyHtml = `
    <p style="margin:0 0 12px;">Namaste ${esc(firstName)},</p>
    <p style="margin:0 0 12px;">Great news — your ride <strong>${esc(b.code)}</strong> is confirmed!</p>
    ${detailsTable(rows)}
    <p style="margin:0;font-size:14px;color:#5c5042;">Please carry your valid driving licence at handover. Helmets are included with every vehicle.</p>
  `;

  return {
    subject,
    text,
    html: layout({
      preheader: `Confirmed: ${b.quantity} × ${b.modelName}, ${dmyAt(b.pickupDate, b.pickupTime)} – ${dmyAt(b.returnDate, b.returnTime)}`,
      heading: "Your ride is confirmed!",
      badge: "Confirmed",
      bodyHtml,
      cta: { label: "View booking", url: b.accountUrl },
    }),
  };
}

// ---------------------------------------------------------------- Status updates (waitlisted, handed_over, returned, cancelled)

export function bookingStatusEmailTemplate(
  b: BookingUpdateEmailData,
  status: "waitlisted" | "handed_over" | "returned" | "cancelled",
) {
  const firstName = b.customerName.trim().split(/\s+/)[0] || "there";
  const meta = {
    waitlisted: {
      badge: "Waitlisted",
      heading: "Update on your request",
      subject: `Waitlist update for ${b.code} · Kashi Locals`,
      line: `Your request ${b.code} is currently on our waitlist while we check for a vehicle for your dates. We'll reach out as soon as one opens up.`,
    },
    handed_over: {
      badge: "On your ride",
      heading: "Enjoy your ride in Kashi!",
      subject: `Ride started (${b.code}) · Kashi Locals`,
      line: `Your ${b.quantity} × ${b.modelName} (${b.code}) has been handed over. Ride safe, and enjoy Varanasi! Return is scheduled for ${dmyAt(b.returnDate, b.returnTime)}.`,
    },
    returned: {
      badge: "Completed",
      heading: "Thanks for riding with Kashi Locals",
      subject: `Ride completed (${b.code}) · Kashi Locals`,
      line: `We've received your ${b.quantity} × ${b.modelName} back (${b.code}). Thank you for choosing Kashi Locals — we hope you had a wonderful trip in Varanasi!`,
    },
    cancelled: {
      badge: "Cancelled",
      heading: "Your booking was cancelled",
      subject: `Booking cancelled (${b.code}) · Kashi Locals`,
      line: `Your booking ${b.code} (${b.quantity} × ${b.modelName}, ${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)}) has been cancelled.${b.reason ? ` Reason: ${b.reason}` : ""}`,
    },
  }[status];

  const text = [
    `Namaste ${firstName},`,
    "",
    meta.line,
    "",
    `View your bookings: ${b.accountUrl}`,
    "",
    "— Kashi Locals, Varanasi",
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px;">Namaste ${esc(firstName)},</p>
    <p style="margin:0 0 12px;">${esc(meta.line)}</p>
    ${detailsTable([
      { label: "Booking code", value: b.code, bold: true },
      { label: "Ride", value: `${b.quantity} × ${b.modelName}` },
      { label: "Dates", value: `${dmyAt(b.pickupDate, b.pickupTime)} to ${dmyAt(b.returnDate, b.returnTime)} (${b.days} day${b.days > 1 ? "s" : ""})` },
      ...(status === "cancelled" && b.reason ? [{ label: "Reason", value: b.reason }] : []),
    ])}
  `;

  return {
    subject: meta.subject,
    text,
    html: layout({
      preheader: meta.line,
      heading: meta.heading,
      badge: meta.badge,
      bodyHtml,
      cta: { label: "View my bookings", url: b.accountUrl },
    }),
  };
}

