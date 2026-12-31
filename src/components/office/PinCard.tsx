"use client";
import { useEffect, useState } from "react";

// The temporary PIN, shown once after registering a vendor or resetting their PIN, with a message
// ready to send. Nothing here is saved: once this card is closed the PIN can't be seen again.
export default function PinCard({
  name,
  phone,
  pin,
  isReset,
  onClose,
}: {
  name: string;
  phone: string;
  pin: string;
  isReset?: boolean;
  onClose?: () => void;
}) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the site's address is only known in the browser
    setOrigin(window.location.origin);
  }, []);

  const message =
    `Namaste ${name}. ${isReset ? "Your Kashi Locals vendor PIN has been reset." : "Welcome to Kashi Locals!"}\n` +
    `Your Kashi Locals vendor login: ${origin}/vendor/login\n` +
    `Mobile: ${phone}\n` +
    `Temporary PIN: ${pin}\n` +
    `You'll choose your own PIN at first login. Please don't share it with anyone.`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="o-card o-pincard" aria-live="polite">
      <h2>{isReset ? "New temporary PIN" : "Vendor registered"}</h2>
      <p className="o-small" style={{ margin: 0 }}>
        Send this to the vendor now. <b>The PIN is shown only once</b>; if it is lost, use Reset PIN.
      </p>
      <div className="o-pin" aria-label="Temporary PIN">
        {pin}
      </div>
      <textarea readOnly value={message} rows={6} aria-label="Message to send" onFocus={(e) => e.currentTarget.select()} />
      <div className="o-acts">
        <button className="o-btn pri" onClick={copy}>
          {copied ? "Copied" : "Copy message"}
        </button>
        <a className="o-btn wa" href={`https://wa.me/91${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </a>
        {onClose && (
          <button className="o-btn" onClick={onClose}>
            Done
          </button>
        )}
      </div>
    </section>
  );
}
