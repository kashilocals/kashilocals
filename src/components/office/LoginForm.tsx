"use client";
import { useState } from "react";

const COPY = {
  admin: {
    title: "Team login",
    lede: "For the Kashi Locals team. Enter your mobile number and PIN.",
    test: "Test login on this laptop (from db/seed/users.json): admin 9000000001 / 246810.",
  },
  vendor: {
    title: "Vendor login",
    lede: "Kashi Locals vendors: enter your mobile number and PIN. आपका मोबाइल नंबर और PIN डालें।",
    test: "Test logins on this laptop (from db/seed/users.json): Partner A 9000000101 / 101101; Partner B 9000000102 / 202202; Partner C 9000000103 / 303303.",
  },
} as const;

export default function LoginForm({
  portal,
  next,
  showTestLogins,
}: {
  portal: "admin" | "vendor";
  next: string | null;
  showTestLogins: boolean;
}) {
  const t = COPY[portal];
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, pin, portal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not log in");
      window.location.href = next && next.startsWith(data.home) ? next : data.home;
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/logo.png" alt="Kashi Locals" />
      <h1>{t.title}</h1>
      <p className="o-mut" style={{ margin: 0 }}>
        {t.lede}
      </p>
      <label className="o-field">
        Mobile number
        <input inputMode="numeric" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10 digits" />
      </label>
      <label className="o-field">
        PIN
        <input type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      <button className="o-btn pri" disabled={busy || !phone || !pin}>
        {busy ? "Logging in…" : "Log in"}
      </button>
      <p className="o-err" role="alert">
        {err}
      </p>
      {portal === "vendor" && <p className="o-hint">Forgot your PIN? Call the Kashi Locals team and we will set a new temporary PIN.</p>}
      {showTestLogins && <p className="o-hint">{t.test}</p>}
    </form>
  );
}
