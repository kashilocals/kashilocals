"use client";
import { useState } from "react";
import { api, inr } from "./api";
import type { AdminVehicle, VendorOptions } from "./types";

type Values = {
  model_id: string;
  registration_no: string;
  plate_type: "commercial" | "private";
  year: string;
  colour: string;
  condition: "good" | "very_good" | "like_new";
  net_rate_per_day: string;
  insurance_expiry: string;
  puc_expiry: string;
  permit_expiry: string;
  notes: string;
  status: "available" | "unavailable" | "retired";
};

const values = (v?: AdminVehicle | null): Values => ({
  model_id: v?.model_id ?? "",
  registration_no: v?.registration_no ?? "",
  plate_type: v?.plate_type ?? "commercial",
  year: v?.year ? String(v.year) : "",
  colour: v?.colour ?? "",
  condition: v?.condition ?? "good",
  net_rate_per_day: v ? String(v.net_rate_per_day) : "",
  insurance_expiry: v?.insurance_expiry ?? "",
  puc_expiry: v?.puc_expiry ?? "",
  permit_expiry: v?.permit_expiry ?? "",
  notes: v?.notes ?? "",
  status: v?.status ?? "available",
});

// Add or edit one of a vendor's vehicles. Only the team does this; vendors call to add one.
export default function VehicleForm({
  vendorId,
  options,
  vehicle,
  onSaved,
  onCancel,
}: {
  vendorId: number;
  options: VendorOptions;
  vehicle?: AdminVehicle | null;
  onSaved: (msg: string) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<Values>(() => values(vehicle));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Values>(k: K, v: Values[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const model = options.models.find((m) => m.id === f.model_id);
  const net = f.net_rate_per_day === "" ? null : Number(f.net_rate_per_day);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.model_id) return setErr("Choose the model.");
    if (net === null || !Number.isInteger(net) || net < 0) return setErr("Enter the net rate per day in whole rupees.");
    if (f.status === "retired" && vehicle?.status !== "retired" && !confirm(`Retire ${f.registration_no}? It will no longer be offered or shown to the vendor.`)) return;
    setBusy(true);
    setErr("");
    try {
      if (vehicle) await api(`/api/admin/vendors/${vendorId}/vehicles/${vehicle.id}`, "PATCH", f);
      else await api(`/api/admin/vendors/${vendorId}/vehicles`, "POST", f);
      onSaved(vehicle ? (f.status === "retired" && vehicle.status !== "retired" ? "Vehicle retired" : "Vehicle saved") : "Vehicle added");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="o-form o-vform" onSubmit={submit} noValidate>
      <fieldset>
        <legend>{vehicle ? `Edit ${vehicle.registration_no}` : "Add vehicle"}</legend>
        <label className="o-field">
          Model
          <select value={f.model_id} onChange={(e) => {
            const m = options.models.find((x) => x.id === e.target.value);
            setF((cur) => ({ ...cur, model_id: e.target.value, condition: !vehicle && m ? (m.condition as Values["condition"]) : cur.condition }));
          }}>
            <option value="">Choose…</option>
            {["scooter", "motorcycle"].map((type) => (
              <optgroup key={type} label={type === "scooter" ? "Scooters" : "Motorcycles"}>
                {options.models
                  .filter((m) => m.type === type)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {inr(m.price_per_day)}/day
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="o-field">
          Registration no.
          <input
            maxLength={20}
            placeholder="UP65 AB 1234"
            value={f.registration_no}
            onChange={(e) => set("registration_no", e.target.value.toUpperCase())}
            onBlur={() => set("registration_no", f.registration_no.replace(/\s+/g, " ").trim())}
          />
        </label>
        <label className="o-field">
          Plate
          <select value={f.plate_type} onChange={(e) => set("plate_type", e.target.value as Values["plate_type"])}>
            <option value="commercial">Commercial (yellow)</option>
            <option value="private">Private (white)</option>
          </select>
        </label>
        {f.plate_type === "private" && (
          <p className="o-hint full" style={{ margin: 0 }}>
            Private plate: the plan says rental vehicles should have commercial plates. Only use this vehicle if you are sure it is allowed.
          </p>
        )}
        <label className="o-field">
          Year
          <input inputMode="numeric" maxLength={4} value={f.year} onChange={(e) => set("year", e.target.value)} />
        </label>
        <label className="o-field">
          Colour
          <input maxLength={30} value={f.colour} onChange={(e) => set("colour", e.target.value)} />
        </label>
        <label className="o-field">
          Condition
          <select value={f.condition} onChange={(e) => set("condition", e.target.value as Values["condition"])}>
            <option value="good">Good</option>
            <option value="very_good">Very good</option>
            <option value="like_new">Like new</option>
          </select>
        </label>
        <label className="o-field">
          Net rate per day (vendor gets)
          <input inputMode="numeric" maxLength={6} value={f.net_rate_per_day} onChange={(e) => set("net_rate_per_day", e.target.value.replace(/\D/g, ""))} />
          <span className="o-small o-mut" style={{ fontWeight: 400 }}>
            {model ? `Visitor price ${inr(model.price_per_day)}/day` : "Choose a model to see the visitor price"}
            {model && net !== null && net < model.price_per_day ? ` · Kashi Locals keeps ${inr(model.price_per_day - net)}/day` : ""}
          </span>
        </label>
        {model && net !== null && net >= model.price_per_day && (
          <p className="o-hint bad full" style={{ margin: 0 }}>
            The net rate is not below the visitor price of {inr(model.price_per_day)}, so Kashi Locals earns nothing on this vehicle.
          </p>
        )}
        <label className="o-field">
          Insurance valid till
          <input type="date" value={f.insurance_expiry} onChange={(e) => set("insurance_expiry", e.target.value)} />
        </label>
        <label className="o-field">
          PUC valid till
          <input type="date" value={f.puc_expiry} onChange={(e) => set("puc_expiry", e.target.value)} />
        </label>
        <label className="o-field">
          Permit valid till
          <input type="date" value={f.permit_expiry} onChange={(e) => set("permit_expiry", e.target.value)} />
        </label>
        <label className="o-field">
          Status
          <select value={f.status} onChange={(e) => set("status", e.target.value as Values["status"])}>
            <option value="available">Available (can be offered)</option>
            <option value="unavailable">Not available for now</option>
            {vehicle && <option value="retired">Retired (removed for good)</option>}
          </select>
        </label>
        <label className="o-field full">
          Notes
          <textarea rows={2} maxLength={300} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </label>
      </fieldset>
      <div className="o-acts">
        <button className="o-btn pri" disabled={busy}>
          {busy ? "Saving…" : vehicle ? "Save vehicle" : "Add vehicle"}
        </button>
        <button type="button" className="o-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="o-err" role="alert">
        {err}
      </p>
    </form>
  );
}
