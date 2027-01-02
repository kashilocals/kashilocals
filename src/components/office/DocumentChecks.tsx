"use client";
import { useState } from "react";
import { api } from "./api";
import type { DocumentKind, RequestDocument } from "./types";

export type DocLabels = {
  title: string;
  kinds: Record<DocumentKind, string>;
  status: Record<RequestDocument["status"], string>;
  missing: string;
  view: string;
  verify: string;
  reject: string;
  reasonLabel: string;
  reasonPlaceholder: string;
  sendReject: string;
  cancel: string;
  verified: string;
  rejected: string;
  allVerified: string;
  needed: string;
  uploaded: string;
  deleted?: string;
};

export const DOC_LABELS_EN: DocLabels = {
  title: "Visitor's documents",
  kinds: { aadhaar: "Aadhaar card", driving_licence: "Driving licence" },
  status: { pending: "To check", verified: "Verified", rejected: "Rejected" },
  missing: "Not uploaded",
  view: "View",
  verify: "Verify",
  reject: "Reject",
  reasonLabel: "Why? The visitor sees this",
  reasonPlaceholder: "Photo is blurry, name doesn't match, licence expired…",
  sendReject: "Reject",
  cancel: "Cancel",
  verified: "Verified",
  rejected: "Rejected. The visitor can upload a new one",
  allVerified: "Both verified: this booking can be confirmed.",
  needed: "Check both before the booking is confirmed.",
  uploaded: "uploaded",
  deleted: "File deleted 30 days after the ride.",
};

const CHIP: Record<RequestDocument["status"], string> = { pending: "offered", verified: "confirmed", rejected: "requested" };
const KINDS: DocumentKind[] = ["aadhaar", "driving_licence"];

// The visitor's Aadhaar card and driving licence for one request: open each file, then verify it or
// reject it with a reason. Used by the team's booking drawer and the partner app.
export function DocumentChecks({
  base,
  docs,
  labels = DOC_LABELS_EN,
  locale,
  onChanged,
  toast,
}: {
  base: string; // e.g. /api/admin/requests/12/documents
  docs: RequestDocument[];
  labels?: DocLabels;
  locale?: string;
  onChanged: () => Promise<void> | void;
  toast: (text: string, bad?: boolean) => void;
}) {
  const [busy, setBusy] = useState<DocumentKind | null>(null);
  const [rejecting, setRejecting] = useState<DocumentKind | null>(null);
  const [reason, setReason] = useState("");
  const byKind = new Map(docs.map((d) => [d.kind, d]));
  const allOk = KINDS.every((k) => byKind.get(k)?.status === "verified");

  async function review(kind: DocumentKind, status: "verified" | "rejected") {
    setBusy(kind);
    try {
      await api(`${base}/${kind}`, "POST", status === "rejected" ? { status, reason: reason.trim() } : { status });
      toast(status === "verified" ? `${labels.kinds[kind]}: ${labels.verified}` : `${labels.kinds[kind]}: ${labels.rejected}`);
      setRejecting(null);
      setReason("");
      await onChanged();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="o-card" style={{ display: "grid", gap: 8 }}>
      <h2 style={{ margin: 0 }}>{labels.title}</h2>
      {KINDS.map((kind) => {
        const d = byKind.get(kind);
        return (
          <div key={kind} style={{ display: "grid", gap: 6, paddingBottom: 8, borderBottom: "1px dashed var(--line)" }}>
            <div className="o-row">
              <b>{labels.kinds[kind]}</b>
              <span className={`o-chip ${d ? CHIP[d.status] : "requested"}`}>{d ? labels.status[d.status] : labels.missing}</span>
            </div>
            {d && (
              <>
                <div className="o-small o-mut" style={{ overflowWrap: "anywhere" }}>
                  {d.file_name} · {labels.uploaded}{" "}
                  {new Date(d.uploaded_at).toLocaleDateString(locale ?? "en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
                  {d.reviewed_by_name ? ` · ${labels.status[d.status]}: ${d.reviewed_by_name}` : ""}
                </div>
                {d.status === "rejected" && d.reject_reason && <div className="o-small">“{d.reject_reason}”</div>}
                {d.purged_at ? (
                  <div className="o-small o-mut">{labels.deleted ?? DOC_LABELS_EN.deleted}</div>
                ) : rejecting === kind ? (
                  <div style={{ display: "grid", gap: 6 }}>
                    <label className="o-field">
                      {labels.reasonLabel}
                      <input value={reason} maxLength={200} placeholder={labels.reasonPlaceholder} onChange={(e) => setReason(e.target.value)} />
                    </label>
                    <div className="o-acts">
                      <button className="o-btn sm warn" disabled={busy === kind || !reason.trim()} onClick={() => review(kind, "rejected")}>
                        {labels.sendReject}
                      </button>
                      <button className="o-btn sm" disabled={busy === kind} onClick={() => setRejecting(null)}>
                        {labels.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="o-acts" style={{ flexWrap: "wrap" }}>
                    <a className="o-btn sm" href={`${base}/${kind}`} target="_blank" rel="noreferrer">
                      {labels.view}
                    </a>
                    {d.status !== "verified" && (
                      <button className="o-btn sm ok" disabled={busy === kind} onClick={() => review(kind, "verified")}>
                        {labels.verify}
                      </button>
                    )}
                    {d.status !== "rejected" && (
                      <button
                        className="o-btn sm warn"
                        disabled={busy === kind}
                        onClick={() => {
                          setRejecting(kind);
                          setReason("");
                        }}
                      >
                        {labels.reject}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
      <p className="o-small o-mut" style={{ margin: 0 }}>
        {allOk ? labels.allVerified : labels.needed}
      </p>
    </section>
  );
}
