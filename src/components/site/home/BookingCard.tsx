"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState, type FormEvent } from "react";
import type home from "@/content/home.json";
import { ChatIcon } from "../icons";
import { parseTrip, STORE_KEY, tripQuery, type Area, type Delivery, type Trip, type VehicleType } from "../format";
import { store, useStored, useToday } from "../hooks";

type Copy = (typeof home)["booking"];

// The booking card over the foot of the hero: vehicle type (no prices), dates, delivery or collect,
// area and how many. "Check availability" opens /rides with the trip in the address.
// The last search is remembered in localStorage, as on the static site.
export function BookingCard({ copy, areas }: { copy: Copy; areas: Area[] }) {
  const router = useRouter();
  const id = useId();
  const today = useToday();
  const raw = useStored(STORE_KEY);
  const [edits, setEdits] = useState<Partial<Trip>>({});
  const [error, setError] = useState("");

  const stored = useMemo(() => {
    try {
      return parseTrip(JSON.parse(raw ?? "null"));
    } catch {
      return {};
    }
  }, [raw]);

  const trip: Trip = { type: "scooter", from: "", to: "", delivery: "delivery", area: "", qty: 1, ...stored, ...edits };
  // Remembered dates that have passed are dropped; an unknown area falls back to the first one.
  if (today && trip.from && trip.from < today && !edits.from) trip.from = "";
  if (today && trip.to && trip.to < today && !edits.to) trip.to = "";
  if (!areas.some((a) => a.id === trip.area)) trip.area = areas[0]?.id ?? "";

  const update = (patch: Partial<Trip>) => {
    const next = { ...edits, ...patch };
    setEdits(next);
    setError("");
    store(STORE_KEY, { ...trip, ...patch });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let err = "";
    if (!trip.from || !trip.to) err = copy.errorDates;
    else if (trip.to < trip.from) err = copy.errorOrder;
    else if (today && trip.from < today) err = copy.errorPast;
    else if (!trip.area) err = copy.errorArea;
    setError(err);
    if (err) return;
    store(STORE_KEY, trip);
    router.push(`/rides?${tripQuery(trip)}`);
  };

  return (
    <div className="bookwrap">
      <div className="book">
        <form noValidate aria-label={copy.formLabel} onSubmit={submit}>
          <div className="c-type">
            <div className="lab" id={`${id}-type`}>
              {copy.vehicleLabel}
            </div>
            <div className="seg" role="radiogroup" aria-labelledby={`${id}-type`}>
              {copy.vehicles.map((v) => (
                <Radio
                  key={v.value}
                  id={`${id}-t-${v.value}`}
                  name="type"
                  label={v.label}
                  checked={trip.type === v.value}
                  onChange={() => update({ type: v.value as VehicleType })}
                />
              ))}
            </div>
          </div>
          <label className="c-date">
            {copy.fromLabel}
            <input
              type="date"
              required
              min={today || undefined}
              value={trip.from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label className="c-date">
            {copy.toLabel}
            <input
              type="date"
              required
              min={trip.from || today || undefined}
              value={trip.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
          <div className="c-del">
            <div className="lab" id={`${id}-del`}>
              {copy.deliveryLabel}
            </div>
            <div className="seg" role="radiogroup" aria-labelledby={`${id}-del`}>
              {copy.deliveries.map((d) => (
                <Radio
                  key={d.value}
                  id={`${id}-d-${d.value}`}
                  name="delivery"
                  label={d.label}
                  checked={trip.delivery === d.value}
                  onChange={() => update({ delivery: d.value as Delivery })}
                />
              ))}
            </div>
          </div>
          <label className="c-area">
            {copy.areaLabel}
            <select value={trip.area} disabled={!areas.length} onChange={(e) => update({ area: e.target.value })}>
              {areas.length ? (
                areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              ) : (
                <option value="">{copy.areaLoading}</option>
              )}
            </select>
          </label>
          <label className="c-qty">
            {copy.qtyLabel}
            <select value={trip.qty} onChange={(e) => update({ qty: Number(e.target.value) })}>
              {copy.quantities.map((q) => (
                <option key={q.value} value={q.value}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>
          <div className="c-go">
            <button className="btn" type="submit">
              {copy.submit}
            </button>
          </div>
          <p className="err" role="alert">
            {error}
          </p>
        </form>
        <p className="trust">
          <ChatIcon />
          <span>{copy.trust}</span>
        </p>
      </div>
    </div>
  );
}

function Radio(props: { id: string; name: string; label: string; checked: boolean; onChange: () => void }) {
  return (
    <>
      <input type="radio" id={props.id} name={props.name} checked={props.checked} onChange={props.onChange} />
      <label htmlFor={props.id}>{props.label}</label>
    </>
  );
}
