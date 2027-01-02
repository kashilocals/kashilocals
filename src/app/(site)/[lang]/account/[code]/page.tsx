import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BookingReceipt } from "@/components/site/account/BookingReceipt";
import { CancelBooking } from "@/components/site/account/CancelBooking";
import { DocumentsPanel } from "@/components/site/account/DocumentsPanel";
import type site from "@/content/site.json";
import { asLang, getContent } from "@/i18n/content";
import { one, q } from "@/lib/db";
import { requestDocuments } from "@/lib/documents";
import { currentVisitor } from "@/lib/visitor-auth";

export async function generateMetadata({ params }: PageProps<"/[lang]/account/[code]">): Promise<Metadata> {
  const { ui } = getContent(asLang((await params).lang));
  return { title: ui.receipt.metaTitle, robots: { index: false } };
}
export const instant = false;

const STAGE_MAP: Record<string, keyof typeof site.account.statuses> = {
  requested: "checking",
  offered: "checking",
  accepted: "checking",
  waitlisted: "waiting",
  confirmed: "confirmed",
  handed_over: "riding",
  returned: "done",
  settled: "done",
  cancelled: "cancelled",
};

// Same rule as the cancel API: a visitor can cancel until the vehicle is handed over.
const CANCELLABLE = new Set(["requested", "waitlisted", "offered", "accepted", "confirmed"]);

export default async function BookingReceiptPage({ params }: PageProps<"/[lang]/account/[code]">) {
  const visitor = await currentVisitor();
  if (!visitor) redirect("/account");
  const { code, lang } = await params;
  const { site, rules } = getContent(asLang(lang));

  const row = await one<{
    code: string;
    status: string;
    model_name: string;
    quantity: number;
    pickup_date: string;
    return_date: string;
    pickup_time: string;
    return_time: string;
    days: number;
    delivery: "delivery" | "pickup";
    area_name: string;
    address: string | null;
    notes: string | null;
    price_per_day: number;
    rental_amount: number;
    delivery_fee: number;
    total_amount: number;
    deposit_amount: number;
    created_at: string;
    request_id: number | null;
    documents_required: boolean;
  }>(
    `select b.code, b.status::text as status, m.name as model_name, b.quantity, b.pickup_date, b.return_date,
            b.days, b.delivery, a.name as area_name, b.address, b.notes, b.price_per_day, b.rental_amount,
            b.delivery_fee, b.total_amount, b.deposit_amount, b.created_at, b.request_id, b.documents_required,
            to_char(b.pickup_time, 'HH24:MI') as pickup_time, to_char(b.return_time, 'HH24:MI') as return_time
       from bookings b
       join vehicle_models m on m.id = b.model_id
       join areas a on a.id = b.area_id
      where upper(b.code) = upper($1) and b.customer_id = $2`,
    [code.trim(), visitor.id],
  );
  if (!row) notFound();

  // Several vehicles in one request: the other booking codes, and the ID documents they share.
  const siblings = row.request_id
    ? await q<{ code: string }>("select code from bookings where request_id = $1 and code <> $2 order by id", [
        row.request_id,
        row.code,
      ])
    : [];
  const documents = row.documents_required ? await requestDocuments(row.request_id) : [];

  const stage = STAGE_MAP[row.status] ?? "checking";
  return (
    <main className="p-account">
      <BookingReceipt
        r={{
          code: row.code,
          stage,
          statusLabel: site.account.statuses[stage],
          modelName: row.model_name,
          quantity: row.quantity,
          pickupDate: row.pickup_date,
          returnDate: row.return_date,
          pickupTime: row.pickup_time,
          returnTime: row.return_time,
          days: row.days,
          delivery: row.delivery,
          areaName: row.area_name,
          address: row.address,
          notes: row.notes,
          pricePerDay: row.price_per_day,
          rentalAmount: row.rental_amount,
          deliveryFee: row.delivery_fee,
          totalAmount: row.total_amount,
          depositAmount: row.deposit_amount,
          createdAt: row.created_at,
          customerName: visitor.name,
          customerPhone: visitor.whatsapp,
          customerEmail: visitor.email,
          sameRequest: siblings.map((s) => s.code),
        }}
      >
        {row.documents_required && (
          <DocumentsPanel
            code={row.code}
            initial={documents.map((d) => ({
              kind: d.kind,
              file_name: d.file_name,
              status: d.status,
              reject_reason: d.reject_reason,
              uploaded_at: String(d.uploaded_at),
              purged_at: d.purged_at ? String(d.purged_at) : null,
            }))}
            closed={["returned", "settled", "cancelled"].includes(row.status)}
          />
        )}
        {row.status !== "cancelled" && (
          <details className="rules acc-rules">
            <summary>{rules.customer.title}</summary>
            <ol>
              {rules.customer.items.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ol>
          </details>
        )}
        {CANCELLABLE.has(row.status) && <CancelBooking code={row.code} />}
      </BookingReceipt>
    </main>
  );
}

