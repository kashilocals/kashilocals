// Meta WhatsApp Business Cloud API adapter (native fetch, zero extra dependencies).
//
// Environment variables:
//   WHATSAPP_TOKEN            Permanent System User access token from Meta Business Manager
//   WHATSAPP_PHONE_NUMBER_ID  Phone Number ID from WhatsApp -> API Setup
//   WHATSAPP_API_VERSION      Optional Graph API version (default: "v21.0")
//   WHATSAPP_OTP_TEMPLATE     Optional approved Authentication template name (e.g. "kashi_otp")
//   WHATSAPP_TEMPLATE_LANG    Optional language code (default: "en_US")
//   WHATSAPP_BOOKING_TEMPLATE Optional approved Utility template for automated booking confirmations
//
// Note: Meta allows free-form text ONLY inside the 24-hour customer service window (after the user
// messages you). To initiate messages (OTPs, confirmations), Meta requires an approved template.

export type WhatsAppConfig = {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
  otpTemplate: string | null;
  bookingTemplate: string | null;
  templateLang: string;
};

export type WhatsAppResult = {
  sent: boolean;
  mode: "whatsapp" | "console" | "skipped";
  messageId?: string;
};

const isProd = () => process.env.NODE_ENV === "production";

export function getWhatsAppConfig(): WhatsAppConfig | null {
  const token = (process.env.WHATSAPP_TOKEN ?? "").trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
  if (!token || !phoneNumberId) return null;
  return {
    token,
    phoneNumberId,
    apiVersion: (process.env.WHATSAPP_API_VERSION ?? "").trim() || "v21.0",
    otpTemplate: (process.env.WHATSAPP_OTP_TEMPLATE ?? "").trim() || null,
    bookingTemplate: (process.env.WHATSAPP_BOOKING_TEMPLATE ?? "").trim() || null,
    templateLang: (process.env.WHATSAPP_TEMPLATE_LANG ?? "").trim() || "en_US",
  };
}

export function isWhatsAppConfigured(): boolean {
  return getWhatsAppConfig() !== null;
}

function endpoint(cfg: WhatsAppConfig) {
  return `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
}

async function postGraph(cfg: WhatsAppConfig, payload: Record<string, unknown>): Promise<string | undefined> {
  const res = await fetch(endpoint(cfg), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...payload,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };
  if (!res.ok) {
    throw new Error(body.error?.message || `WhatsApp API error ${res.status}`);
  }
  return body.messages?.[0]?.id;
}

// Send a free-form WhatsApp text message (only works within 24h after the user messages you).
export async function sendWhatsAppText(toDigits: string, text: string): Promise<WhatsAppResult> {
  const cfg = getWhatsAppConfig();
  if (!cfg) {
    if (isProd()) throw new Error("WhatsApp Cloud API is not configured.");
    console.log(`[whatsapp:console] to=+${toDigits}\n${text}`);
    return { sent: true, mode: "console" };
  }
  const messageId = await postGraph(cfg, {
    to: toDigits,
    type: "text",
    text: { preview_url: false, body: text },
  });
  return { sent: true, mode: "whatsapp", messageId };
}

// Send an approved WhatsApp template with body text parameters (works anytime, outside 24h window).
export async function sendWhatsAppTemplate(
  toDigits: string,
  templateName: string,
  bodyParams: string[],
  lang?: string,
): Promise<WhatsAppResult> {
  const cfg = getWhatsAppConfig();
  if (!cfg) {
    if (isProd()) throw new Error("WhatsApp Cloud API is not configured.");
    console.log(`[whatsapp:console] template=${templateName} to=+${toDigits} params=${JSON.stringify(bodyParams)}`);
    return { sent: true, mode: "console" };
  }
  const components =
    bodyParams.length > 0
      ? [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }]
      : [];
  const messageId = await postGraph(cfg, {
    to: toDigits,
    type: "template",
    template: {
      name: templateName,
      language: { code: lang || cfg.templateLang },
      ...(components.length ? { components } : {}),
    },
  });
  return { sent: true, mode: "whatsapp", messageId };
}

// Send a 6-digit OTP via an approved Meta Authentication template (body param + copy-code button).
export async function sendWhatsAppOtp(toDigits: string, code: string): Promise<WhatsAppResult> {
  const cfg = getWhatsAppConfig();
  if (!cfg) {
    if (isProd()) throw new Error("WhatsApp Cloud API is not configured.");
    console.log(`[whatsapp:console] OTP for +${toDigits}: ${code}`);
    return { sent: true, mode: "console" };
  }
  if (!cfg.otpTemplate) {
    // Fallback to plain text if testing with an open 24h Meta test number window.
    return sendWhatsAppText(toDigits, `Your Kashi Locals verification code is ${code}. It expires in 10 minutes.`);
  }
  const messageId = await postGraph(cfg, {
    to: toDigits,
    type: "template",
    template: {
      name: cfg.otpTemplate,
      language: { code: cfg.templateLang },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  });
  return { sent: true, mode: "whatsapp", messageId };
}

// Best-effort helper for booking confirmation notifications. Never throws.
export async function sendWhatsAppBookingConfirmationSafe(input: {
  toDigits: string;
  code: string;
  customerName: string;
  modelName: string;
  dates: string;
  total: string;
}): Promise<WhatsAppResult> {
  const cfg = getWhatsAppConfig();
  if (!cfg || !cfg.bookingTemplate) {
    return { sent: false, mode: "skipped" };
  }
  try {
    return await sendWhatsAppTemplate(input.toDigits, cfg.bookingTemplate, [
      input.customerName,
      input.code,
      input.modelName,
      input.dates,
      input.total,
    ]);
  } catch (err) {
    console.error(`[whatsapp:error] failed sending confirmation for ${input.code}`, err);
    return { sent: false, mode: "whatsapp" };
  }
}

