"use client";
import { useState } from "react";
import { api } from "./api";
import type { VendorFull, VendorOptions } from "./types";

export type VendorFormValues = {
  business_name: string;
  owner_name: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  base_area_id: string;
  delivery_areas: string[];
  rental_licence_no: string;
  rental_licence_expiry: string;
  upi_id: string;
  notes: string;
  status: "onboarding" | "live";
};

export function vendorValues(v?: VendorFull | null): VendorFormValues {
  return {
    business_name: v?.business_name ?? "",
    owner_name: v?.owner_name ?? "",
    phone: v?.phone ?? "",
    // Stored with the country code; shown as the 10-digit number when it's Indian.
    whatsapp: v?.whatsapp ? (v.whatsapp.startsWith("91") && v.whatsapp.length === 12 ? v.whatsapp.slice(2) : v.whatsapp) : "",
    email: v?.email ?? "",
    address: v?.address ?? "",
    base_area_id: v?.base_area_id ?? "",
    delivery_areas: v?.delivery_areas ?? [],
    rental_licence_no: v?.rental_licence_no ?? "",
    rental_licence_expiry: v?.rental_licence_expiry ?? "",
    upi_id: v?.upi_id ?? "",
    notes: v?.notes ?? "",
    status: "onboarding",
  };
}

// Register a vendor (with a status) or edit one (status is changed separately on the vendor page).
export default function VendorForm({
  options,
  vendor,
  onSaved,
  onCancel,
}: {
  options: VendorOptions;
  vendor?: VendorFull | null;
  onSaved: (result: { id: number; code?: string; phone?: string; pin?: string }, values: VendorFormValues) => void;
  onCancel?: () => void;
}) {
  const editing = !!vendor;
  const [f, setF] = useState<VendorFormValues>(() => vendorValues(vendor));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof VendorFormValues>(k: K, v: VendorFormValues[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const toggleArea = (id: string) =>
    set("delivery_areas", f.delivery_areas.includes(id) ? f.delivery_areas.filter((a) => a !== id) : [...f.delivery_areas, id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const digits = f.phone.replace(/\D/g, "");
    if (digits.length !== 10) return setErr("Enter the vendor's 10-digit mobile number.");
    if (!f.base_area_id) return setErr("Choose the base area.");
    setBusy(true);
    setErr("");
    try {
      const body = editing ? { ...f, status: undefined } : f;
      const res = editing
        ? await api<{ ok: true }>(`/api/admin/vendors/${vendor!.id}`, "PATCH", body)
        : await api<{ id: number; code: string; phone: string; pin: string }>("/api/admin/vendors", "POST", body);
      onSaved({ id: vendor?.id ?? 0, ...res }, f);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="o-form" onSubmit={submit} noValidate>
      <fieldset>
        <legend>Business</legend>
        <label className="o-field">
          Business name
          <input required maxLength={80} value={f.business_name} onChange={(e) => set("business_name", e.target.value)} />
        </label>
        <label className="o-field">
          Owner name
          <input required maxLength={80} value={f.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
        </label>
        <label className="o-field">
          Mobile (their login)
          <input required inputMode="numeric" autoComplete="off" maxLength={14} placeholder="10 digits" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </label>
        <label className="o-field">
          WhatsApp <span className="o-mut o-small">optional, if not the mobile</span>
          <input inputMode="tel" maxLength={18} value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} />
        </label>
        <label className="o-field">
          Email <span className="o-mut o-small">optional</span>
          <input type="email" maxLength={120} value={f.email} onChange={(e) => set("email", e.target.value)} />
        </label>
        <label className="o-field">
          Base area
          <select required value={f.base_area_id} onChange={(e) => set("base_area_id", e.target.value)}>
            <option value="">Choose…</option>
            {options.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="o-field full">
          Shop address
          <textarea rows={2} maxLength={300} value={f.address} onChange={(e) => set("address", e.target.value)} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Delivers to</legend>
        <p className="o-mut o-small full" style={{ margin: 0 }}>
          Areas where they bring the vehicle to the visitor. Leave all empty if visitors only collect from the shop.
        </p>
        <div className="o-checks full">
          {options.areas.map((a) => (
            <label key={a.id}>
              <input type="checkbox" checked={f.delivery_areas.includes(a.id)} onChange={() => toggleArea(a.id)} />
              {a.name}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Licence and payouts</legend>
        <label className="o-field">
          Rent-a-Motor-Cycle licence no.
          <input maxLength={40} value={f.rental_licence_no} onChange={(e) => set("rental_licence_no", e.target.value)} />
        </label>
        <label className="o-field">
          Licence valid till
          <input type="date" value={f.rental_licence_expiry} onChange={(e) => set("rental_licence_expiry", e.target.value)} />
        </label>
        <label className="o-field">
          UPI ID for payouts
          <input maxLength={60} placeholder="name@bank" value={f.upi_id} onChange={(e) => set("upi_id", e.target.value)} />
        </label>
        {!editing && (
          <label className="o-field">
            Status
            <select value={f.status} onChange={(e) => set("status", e.target.value as VendorFormValues["status"])}>
              <option value="onboarding">Onboarding (no requests yet)</option>
              <option value="live">Live (gets requests)</option>
            </select>
          </label>
        )}
        <label className="o-field full">
          Notes <span className="o-mut o-small">only the team sees these</span>
          <textarea rows={2} maxLength={500} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </label>
      </fieldset>

      <div className="o-acts">
        <button className="o-btn pri" disabled={busy}>
          {busy ? "Saving…" : editing ? "Save changes" : "Register vendor"}
        </button>
        {onCancel && (
          <button type="button" className="o-btn" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <p className="o-err" role="alert">
        {err}
      </p>
    </form>
  );
}
