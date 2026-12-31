"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLang } from "../LangProvider";
import { displayPhone, fill, inr, shortDateTime } from "../format";

export type ReceiptData = {
  code: string;
  stage: "checking" | "waiting" | "confirmed" | "riding" | "done" | "cancelled";
  statusLabel: string;
  modelName: string;
  quantity: number;
  pickupDate: string;
  returnDate: string;
  pickupTime?: string;
  returnTime?: string;
  days: number;
  delivery: "delivery" | "pickup";
  areaName: string;
  address: string | null;
  notes: string | null;
  pricePerDay: number;
  rentalAmount: number;
  deliveryFee: number;
  totalAmount: number;
  depositAmount: number;
  createdAt: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  // Other bookings sent in the same request (several vehicles).
  sameRequest?: string[];
};

export function BookingReceipt({ r, children }: { r: ReceiptData; children?: ReactNode }) {
  const { site, ui, locale } = useLang();
  const L = site.account.lines;
  const R = ui.receipt;
  const days = `${r.days} ${r.days === 1 ? site.account.dayOne : site.account.dayMany}`;
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 680 }}>
        <div className="acc-receipt-actions no-print">
          <Link className="btn ghost" href="/account">
            {R.back}
          </Link>
          <button type="button" className="btn" onClick={() => window.print()}>
            {R.print}
          </button>
        </div>

        <article className="acc-receipt">
          <header className="acc-receipt-head">
            <div>
              <div className="acc-receipt-brand">{site.brand.name}</div>
              <div className="fine">{R.tagline}</div>
            </div>
            <div style={{ textAlign: "end" }}>
              <span className="acc-code">{r.code}</span>
              <div style={{ marginTop: 6 }}>
                <span className={`acc-st ${r.stage}`}>{r.statusLabel}</span>
              </div>
            </div>
          </header>

          <h2>
            {r.quantity > 1 ? `${r.quantity} × ` : ""}
            {r.modelName}
          </h2>

          <dl className="acc-receipt-dl">
            <div>
              <dt>{R.bookedBy}</dt>
              <dd>
                {r.customerName ?? R.guest}
                {r.customerPhone ? ` · ${displayPhone(r.customerPhone)}` : ""}
                {r.customerEmail ? ` · ${r.customerEmail}` : ""}
              </dd>
            </div>
            <div>
              <dt>{L.dates}</dt>
              <dd>
                {shortDateTime(r.pickupDate, r.pickupTime, locale)} – {shortDateTime(r.returnDate, r.returnTime, locale)} ({days})
              </dd>
            </div>
            <div>
              <dt>{r.delivery === "delivery" ? R.deliveryAddress : R.pickupArea}</dt>
              <dd>
                {r.delivery === "delivery" && r.address ? `${r.address}, ` : ""}
                {r.areaName}
              </dd>
            </div>
            {r.notes && (
              <div>
                <dt>{R.notes}</dt>
                <dd>{r.notes}</dd>
              </div>
            )}
            {r.sameRequest && r.sameRequest.length > 0 && (
              <div>
                <dt>{R.sameRequest}</dt>
                <dd>{r.sameRequest.join(", ")}</dd>
              </div>
            )}
            <div>
              <dt>{L.requested}</dt>
              <dd>
                {new Date(r.createdAt).toLocaleString(locale, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </dd>
            </div>
          </dl>

          <dl className="acc-receipt-dl acc-receipt-totals">
            <div>
              <dt>{fill(R.rental, { price: inr(r.pricePerDay), qty: r.quantity, days })}</dt>
              <dd>{inr(r.rentalAmount)}</dd>
            </div>
            {r.delivery === "delivery" && (
              <div>
                <dt>{R.delivery}</dt>
                <dd>{r.deliveryFee ? inr(r.deliveryFee) : R.free}</dd>
              </div>
            )}
            <div className="sum">
              <dt>{R.total}</dt>
              <dd>{inr(r.totalAmount)}</dd>
            </div>
            <div>
              <dt>{R.deposit}</dt>
              <dd>{inr(r.depositAmount)}</dd>
            </div>
          </dl>

          <p className="must" style={{ marginTop: 18 }}>
            {R.originals}
          </p>
          <p className="fine" style={{ marginTop: 10 }}>
            {R.fine}
          </p>
        </article>
        {children}
      </div>
    </section>
  );
}

