"use client";

import { useId, useState, type ChangeEvent } from "react";
import { useLang } from "../LangProvider";
import { fill } from "../format";

type Kind = "aadhaar" | "driving_licence";
export type VisitorDocument = {
  kind: Kind;
  file_name: string;
  status: "pending" | "verified" | "rejected";
  reject_reason: string | null;
  uploaded_at: string;
  purged_at?: string | null;
};

const KINDS: Kind[] = ["aadhaar", "driving_licence"];
const MAX_FILE = 5 * 1024 * 1024;
const DOC_EXT = /\.(pdf|jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i;

// The visitor's ID documents for a booking: whether each is checked, why one was rejected, and a
// way to upload a new copy until it's verified. Files are never shown back here.
export function DocumentsPanel({ code, initial, closed }: { code: string; initial: VisitorDocument[]; closed: boolean }) {
  const T = useLang().ui.documents;
  const LABEL = T.kinds;
  const STATUS = T.status;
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
    if (!typeOk) return setMsg({ text: fill(T.fileType, { doc: LABEL[kind] }), bad: true });
    if (file.size > MAX_FILE) return setMsg({ text: fill(T.fileSize, { doc: LABEL[kind] }), bad: true });
    setBusy(kind);
    setMsg(null);
    try {
      const body = new FormData();
      body.append("kind", kind);
      body.append("file", file);
      const res = await fetch(`/api/account/bookings/${encodeURIComponent(code)}/documents`, { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { documents?: VisitorDocument[]; error?: string };
      if (!res.ok || !data.documents) throw new Error(data.error || T.failed);
      setDocs(data.documents);
      setMsg({ text: fill(T.uploaded, { doc: LABEL[kind] }), bad: false });
    } catch (err) {
      setMsg({ text: (err as Error).message, bad: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="acc-receipt no-print" style={{ marginTop: 18 }} aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} style={{ fontSize: 20 }}>
        {T.title}
      </h2>
      <p className="fine" style={{ marginTop: 4 }}>
        {T.intro}
      </p>
      <p className="must" role="note" style={{ marginTop: 10 }}>
        {T.originals}
      </p>
      <dl className="acc-receipt-dl">
        {KINDS.map((kind) => {
          const d = byKind.get(kind);
          const canUpload = !closed && d?.status !== "verified";
          return (
            <div key={kind}>
              <dt>{LABEL[kind]}</dt>
              <dd style={{ display: "grid", gap: 6, justifyItems: "end", textAlign: "end" }}>
                <b style={{ color: d?.status === "verified" ? "#2f6b3f" : d?.status === "rejected" ? "#b4372a" : undefined }}>
                  {d ? STATUS[d.status] : T.missing}
                </b>
                {d?.purged_at && <span className="fine">{T.deleted}</span>}
                {d?.status === "rejected" && d.reject_reason && <span className="fine">“{d.reject_reason}”</span>}
                {canUpload && (
                  <label className="btn ghost" style={{ position: "relative", cursor: busy ? "wait" : "pointer", minHeight: 40 }}>
                    {busy === kind ? T.uploading : d?.status === "rejected" || !d ? T.upload : T.replace}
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
        {msg?.text ?? T.hint}
      </p>
    </section>
  );
}
