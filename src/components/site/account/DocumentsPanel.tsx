"use client";

import { useId, useState, type ChangeEvent } from "react";

type Kind = "aadhaar" | "driving_licence";
export type VisitorDocument = {
  kind: Kind;
  file_name: string;
  status: "pending" | "verified" | "rejected";
  reject_reason: string | null;
  uploaded_at: string;
};

const KINDS: Kind[] = ["aadhaar", "driving_licence"];
const LABEL: Record<Kind, string> = { aadhaar: "Aadhaar card", driving_licence: "Driving licence" };
const STATUS: Record<VisitorDocument["status"], string> = {
  pending: "Being checked",
  verified: "Verified",
  rejected: "Please upload it again",
};
const MAX_FILE = 5 * 1024 * 1024;
const DOC_EXT = /\.(pdf|jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i;

// The visitor's ID documents for a booking: whether each is checked, why one was rejected, and a
// way to upload a new copy until it's verified. Files are never shown back here.
export function DocumentsPanel({ code, initial, closed }: { code: string; initial: VisitorDocument[]; closed: boolean }) {
  const uid = useId();
  const [docs, setDocs] = useState(initial);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const byKind = new Map(docs.map((d) => [d.kind, d]));

  async function upload(kind: Kind, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const typeOk = file.type === "application/pdf" || (file.type.startsWith("image/") && file.type !== "image/svg+xml") || (!file.type && DOC_EXT.test(file.name));
    if (!typeOk) return setMsg({ text: `${LABEL[kind]}: please upload a PDF or a photo.`, bad: true });
    if (file.size > MAX_FILE) return setMsg({ text: `${LABEL[kind]} is over 5 MB. Please upload a smaller photo or PDF.`, bad: true });
    setBusy(kind);
    setMsg(null);
    try {
      const body = new FormData();
      body.append("kind", kind);
      body.append("file", file);
      const res = await fetch(`/api/account/bookings/${encodeURIComponent(code)}/documents`, { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { documents?: VisitorDocument[]; error?: string };
      if (!res.ok || !data.documents) throw new Error(data.error || "We couldn't upload that. Please try again.");
      setDocs(data.documents);
      setMsg({ text: `${LABEL[kind]} uploaded. We'll check it again shortly.`, bad: false });
    } catch (err) {
      setMsg({ text: (err as Error).message, bad: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="acc-receipt no-print" style={{ marginTop: 18 }} aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} style={{ fontSize: 20 }}>
        Your ID documents
      </h2>
      <p className="fine" style={{ marginTop: 4 }}>
        We check your Aadhaar card and driving licence before confirming. Only the Kashi Locals team and the shop handing over your
        vehicle can see them.
      </p>
      <dl className="acc-receipt-dl">
        {KINDS.map((kind) => {
          const d = byKind.get(kind);
          const canUpload = !closed && d?.status !== "verified";
          return (
            <div key={kind}>
              <dt>{LABEL[kind]}</dt>
              <dd style={{ display: "grid", gap: 6, justifyItems: "end", textAlign: "right" }}>
                <b style={{ color: d?.status === "verified" ? "#2f6b3f" : d?.status === "rejected" ? "#b4372a" : undefined }}>
                  {d ? STATUS[d.status] : "Not uploaded"}
                </b>
                {d?.status === "rejected" && d.reject_reason && <span className="fine">“{d.reject_reason}”</span>}
                {canUpload && (
                  <label className="btn ghost" style={{ position: "relative", cursor: busy ? "wait" : "pointer", minHeight: 40 }}>
                    {busy === kind ? "Uploading…" : d?.status === "rejected" || !d ? "Upload" : "Replace"}
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      disabled={!!busy}
                      onChange={(e) => upload(kind, e)}
                      style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
                    />
                  </label>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="fine" role="status" style={{ marginTop: 8, color: msg?.bad ? "#b4372a" : undefined }}>
        {msg?.text ?? "PDF or photo (JPG, PNG, HEIC…), up to 5 MB."}
      </p>
    </section>
  );
}
