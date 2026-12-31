"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLang } from "../LangProvider";
import { displayPhone, fill } from "../format";
import type { VisitorCustomer } from "./useVisitor";

type Channel = "phone" | "email";

async function post(path: string, body: unknown) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

// Log in with either a mobile / WhatsApp number or an email address and a 6-digit one-time code.
// Used before sending a ride request and on My bookings.
export function LoginBox({
  title,
  intro,
  level = 3,
  onLoggedIn,
}: {
  title: string;
  intro?: string;
  level?: 2 | 3;
  onLoggedIn: (customer: VisitorCustomer) => void;
}) {
  const uid = useId();
  const H = level === 2 ? "h2" : "h3";
  const T = useLang().site.account.login;
  const [channel, setChannel] = useState<Channel>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ channel: Channel; target: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  // Count down to "Resend code".
  useEffect(() => {
    if (!resendAt) return;
    const t = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= resendAt) window.clearInterval(t);
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendAt]);
  const wait = resendAt ? Math.max(0, Math.ceil((resendAt - now) / 1000)) : 0;

  useEffect(() => {
    if (sent) codeRef.current?.focus();
  }, [sent]);

  const sendCode = async (ch: Channel, rawValue: string) => {
    if (ch === "phone") {
      const digits = rawValue.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) {
        setError(T.errors.phone);
        return;
      }
    } else {
      const trimmed = rawValue.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setError(T.errors.email);
        return;
      }
    }

    setBusy(true);
    setError("");
    try {
      const payload = ch === "email" ? { channel: "email", email: rawValue.trim() } : { channel: "phone", phone: rawValue };
      const { ok, data } = await post("/api/account/code", payload);
      if (!ok) {
        setError(typeof data.error === "string" ? data.error : T.errors.network);
        return;
      }
      const n = Date.now();
      setNow(n);
      setResendAt(n + (Number(data.resendIn) || 30) * 1000);
      setCode("");
      const target = String(data.target ?? (ch === "email" ? data.email : data.phone));
      setSent({
        channel: ch,
        target,
        devCode: typeof data.devCode === "string" ? data.devCode : undefined,
      });
    } catch {
      setError(T.errors.network);
    } finally {
      setBusy(false);
    }
  };

  const onSend = (e: FormEvent) => {
    e.preventDefault();
    void sendCode(channel, channel === "email" ? email : phone);
  };

  const onVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!sent) return;
    if (!/^\d{6}$/.test(code)) {
      setError(T.errors.code);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload =
        sent.channel === "email"
          ? { channel: "email", email: sent.target, code }
          : { channel: "phone", phone: sent.target, code };
      const { ok, data } = await post("/api/account/verify", payload);
      if (!ok) {
        setError(typeof data.error === "string" ? data.error : T.errors.network);
        return;
      }
      onLoggedIn(data.customer as VisitorCustomer);
    } catch {
      setError(T.errors.network);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSent(null);
    setCode("");
    setError("");
    setResendAt(0);
  };

  const switchChannel = (ch: Channel) => {
    if (ch === channel) return;
    setChannel(ch);
    reset();
  };

  const sentDisplay = sent ? (sent.channel === "email" ? sent.target : displayPhone(sent.target)) : "";

  return (
    <div className="vlogin">
      <H id={`${uid}-h`}>{title}</H>
      {intro && <p className="fine">{intro}</p>}
      {!sent ? (
        <form className="vl-form" noValidate aria-labelledby={`${uid}-h`} onSubmit={onSend}>
          <div className="vl-tabs" role="radiogroup" aria-label={T.channelLabel}>
            <button
              type="button"
              role="radio"
              aria-checked={channel === "phone"}
              className={`vl-tab${channel === "phone" ? " active" : ""}`}
              onClick={() => switchChannel("phone")}
            >
              {T.tabPhone}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={channel === "email"}
              className={`vl-tab${channel === "email" ? " active" : ""}`}
              onClick={() => switchChannel("email")}
            >
              {T.tabEmail}
            </button>
          </div>
          {channel === "phone" ? (
            <>
              <label>
                {T.phone}
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={T.phonePlaceholder}
                  value={phone}
                  aria-describedby={`${uid}-hint`}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <p className="fine" id={`${uid}-hint`}>
                {T.phoneHint}
              </p>
            </>
          ) : (
            <>
              <label>
                {T.email}
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={T.emailPlaceholder}
                  value={email}
                  aria-describedby={`${uid}-hint`}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <p className="fine" id={`${uid}-hint`}>
                {T.emailHint}
              </p>
            </>
          )}
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn wide" type="submit" disabled={busy}>
            {busy ? T.sending : T.send}
          </button>
        </form>
      ) : (
        <form className="vl-form" noValidate aria-labelledby={`${uid}-h`} onSubmit={onVerify}>
          <p className="vl-sent">
            {fill(T.sentTo, { target: sentDisplay })}{" "}
            <button type="button" className="linkbtn" onClick={reset}>
              {sent.channel === "email" ? T.changeEmail : T.changeNumber}
            </button>
          </p>
          {sent.devCode && <p className="vl-dev">{fill(T.devCode, { code: sent.devCode })}</p>}
          <label>
            {T.code}
            <input
              ref={codeRef}
              className="vl-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </label>
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn wide" type="submit" disabled={busy}>
            {busy ? T.verifying : T.verify}
          </button>
          <button type="button" className="linkbtn" disabled={busy || wait > 0} onClick={() => void sendCode(sent.channel, sent.target)}>
            {wait > 0 ? fill(T.resendIn, { s: wait }) : T.resend}
          </button>
        </form>
      )}
    </div>
  );
}
