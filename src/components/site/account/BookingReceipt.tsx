"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import site from "@/content/site.json";
import { displayPhone, inr, shortDate } from "../format";

export type ReceiptData = {
  code: string;
  stage: "checking" | "waiting" | "confirmed" | "riding" | "done" | "cancelled";
  statusLabel: string;
  modelName: string;
  quantity: number;
  pickupDate: string;
  returnDate: string;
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
  // Other bookings sent in the same request (several vehicles), and the one that carries the delivery fee.
  sameRequest?: string[];
  feeOn?: string | null;
};

export function BookingReceipt({ r, children }: { r: ReceiptData; children?: ReactNode }) {
  const L = site.account.lines;
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 680 }}>
        <div className="acc-receipt-actions no-print">
          <Link className="btn ghost" href="/account">
            ← Back to My bookings
          </Link>
          <button type="button" className="btn" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>

        <article className="acc-receipt">
          <header className="acc-receipt-head">
            <div>
              <div className="acc-receipt-brand">Kashi Locals</div>
              <div className="fine">Varanasi · Scooter &amp; motorcycle rentals</div>
            </div>
            <div style={{ textAlign: "right" }}>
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
              <dt>Booked by</dt>
              <dd>
                {r.customerName ?? "Guest"}
                {r.customerPhone ? ` · ${displayPhone(r.customerPhone)}` : ""}
                {r.customerEmail ? ` · ${r.customerEmail}` : ""}
              </dd>
            </div>
            <div>
              <dt>{L.dates}</dt>
              <dd>
                {shortDate(r.pickupDate)} to {shortDate(r.returnDate)} ({r.days} day{r.days === 1 ? "" : "s"})
              </dd>
            </div>
            <div>
              <dt>{r.delivery === "delivery" ? "Delivery address" : "Pickup area"}</dt>
              <dd>
                {r.delivery === "delivery" && r.address ? `${r.address}, ` : ""}
                {r.areaName}
              </dd>
            </div>
            {r.notes && (
              <div>
                <dt>Notes</dt>
                <dd>{r.notes}</dd>
              </div>
            )}
            {r.sameRequest && r.sameRequest.length > 0 && (
              <div>
                <dt>Same request</dt>
                <dd>{r.sameRequest.join(", ")}</dd>
              </div>
            )}
            <div>
              <dt>{L.requested}</dt>
              <dd>
                {new Date(r.createdAt).toLocaleString("en-IN", {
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
              <dt>
                Rental ({inr(r.pricePerDay)} × {r.quantity} × {r.days} day{r.days === 1 ? "" : "s"})
              </dt>
              <dd>{inr(r.rentalAmount)}</dd>
            </div>
            {r.delivery === "delivery" && (
              <div>
                <dt>Delivery fee</dt>
                <dd>{r.deliveryFee ? inr(r.deliveryFee) : r.feeOn ? `Charged once, on ${r.feeOn}` : "Free"}</dd>
              </div>
            )}
            <div className="sum">
              <dt>Total (paid by UPI at handover)</dt>
              <dd>{inr(r.totalAmount)}</dd>
            </div>
            <div>
              <dt>Refundable deposit</dt>
              <dd>{inr(r.depositAmount)}</dd>
            </div>
          </dl>

          <p className="fine" style={{ marginTop: 18 }}>
            Please carry a valid driving licence at handover. Two helmets are included with every booking. Nothing is charged online.
          </p>
        </article>
        {children}
      </div>
    </section>
  );
}

