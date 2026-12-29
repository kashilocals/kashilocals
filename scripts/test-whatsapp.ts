// Test Meta WhatsApp Business Cloud API credentials from .env.local.
//   npm run whatsapp:test -- 919876543210
import "./env";
import { getWhatsAppConfig, sendWhatsAppOtp } from "../src/lib/whatsapp";

async function main() {
  const to = (process.argv[2] ?? "").replace(/\D/g, "");
  const cfg = getWhatsAppConfig();
  if (!cfg) {
    console.error("WhatsApp Cloud API is not configured. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.local.");
    process.exit(1);
  }
  if (!to || to.length < 10) {
    console.error("Usage: npm run whatsapp:test -- 919876543210");
    process.exit(1);
  }
  const res = await sendWhatsAppOtp(to, "123456");
  console.log(`WhatsApp message sent to +${to} (mode=${res.mode}${res.messageId ? `, id=${res.messageId}` : ""}).`);
}

main().catch((err) => {
  console.error("WhatsApp test failed:", (err as Error).message);
  process.exit(1);
});

