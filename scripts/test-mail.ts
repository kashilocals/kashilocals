// Test Gmail SMTP credentials from .env.local.
//   npm run mail:test                      -> verifies SMTP login only
//   npm run mail:test -- you@example.com   -> verifies login and sends a test OTP email
import "./env";
import { otpEmailTemplate } from "../src/lib/email-templates";
import { sendMail, verifySmtp } from "../src/lib/mail";

async function main() {
  const to = process.argv[2]?.trim();
  const check = await verifySmtp();
  if (!check.ok) {
    console.error(`SMTP verification failed: ${check.error}`);
    console.error("For Gmail, set SMTP_USER to your Gmail address and SMTP_PASS to a 16-character Google App Password.");
    process.exit(1);
  }
  console.log(`SMTP OK: connected to ${check.host}:${check.port} as ${check.user}`);

  if (to) {
    const tpl = otpEmailTemplate({ code: "123456", minutes: 10 });
    const res = await sendMail({ to, ...tpl });
    console.log(`Test email sent to ${to} (mode=${res.mode}${res.messageId ? `, messageId=${res.messageId}` : ""}).`);
  }
}

main().catch((err) => {
  console.error("Mail test error:", (err as Error).message);
  process.exit(1);
});

