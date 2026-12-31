"use client";
import { useState } from "react";

// Shown instead of the dashboard or vendor pages while a user still has the temporary PIN the team gave them.
export default function ChangePinForm({ name, home }: { name: string; home: string }) {
  const [currentPin, setCurrent] = useState("");
  const [newPin, setNew] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(newPin)) return setErr("Your new PIN must be 6 digits.");
    if (newPin !== again) return setErr("The two new PINs don't match.");
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not change the PIN");
      window.location.href = home;
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="o-login">
      <form onSubmit={submit} noValidate>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/logo.png" alt="Kashi Locals" />
        <h1>Choose your PIN</h1>
        <p className="o-mut" style={{ margin: 0 }}>
          Welcome, {name}. Replace the temporary PIN you were given with your own 6-digit PIN. अपना नया 6 अंकों का PIN चुनें।
        </p>
        <label className="o-field">
          Temporary PIN
          <input type="password" inputMode="numeric" autoComplete="current-password" value={currentPin} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="o-field">
          New PIN (6 digits)
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newPin} onChange={(e) => setNew(e.target.value)} />
        </label>
        <label className="o-field">
          New PIN again
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        <button className="o-btn pri" disabled={busy || !currentPin || !newPin || !again}>
          {busy ? "Saving…" : "Save PIN"}
        </button>
        <p className="o-err" role="alert">
          {err}
        </p>
      </form>
    </main>
  );
}
