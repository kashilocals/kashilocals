"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLang } from "../LangProvider";
import { fill } from "../format";

// The last thing on a booking's page: cancel, behind a second confirmation with an optional reason.
export function CancelBooking({ code }: { code: string }) {
  const C = useLang().site.account.cancel;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const cancel = async () => {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/account/bookings/${encodeURIComponent(code)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(body.error || C.failed);
        return;
      }
      setOpen(false);
      router.refresh(); // the page re-reads the booking and shows it cancelled
    } catch {
      setErr(C.network);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="acc-cancel-sec no-print" aria-labelledby="cancel-h">
      {!open ? (
        <>
          <h2 id="cancel-h">{C.title}</h2>
          <p className="fine">{C.text}</p>
          <div className="acc-actions">
            <button type="button" className="btn danger" onClick={() => setOpen(true)}>
              {C.button}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="cancel-h">{fill(C.confirmTitle, { code })}</h2>
          <p className="fine">{C.confirmText}</p>
          <label className="fine">
            {C.reason}
            <input
              type="text"
              maxLength={200}
              placeholder={C.reasonPlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="acc-actions">
            <button type="button" className="btn danger" disabled={busy} onClick={() => void cancel()}>
              {busy ? C.cancelling : C.confirm}
            </button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>
              {C.keep}
            </button>
          </div>
          {err && (
            <p className="err" role="alert">
              {err}
            </p>
          )}
        </>
      )}
    </section>
  );
}
