"use client";

import { useId, useRef, useState } from "react";
import type site from "@/content/site.json";
import { useLang } from "./LangProvider";
import { fill, istNow, rentalDays, rentalHours, TIMES } from "./format";

type WhenCopy = (typeof site)["when"];
const AHEAD_DAYS = 180; // the server takes requests up to six months ahead

export type When = { from: string; fromTime: string; to: string; toTime: string };
type Side = "from" | "to";

// 'YYYY-MM-DD' helpers on UTC dates, so the visitor's time zone never shifts a day.
const toDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
const monthOf = (iso: string) => iso.slice(0, 7);
const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return toIso(d).slice(0, 7);
};
const longDate = (iso: string, locale: string) =>
  toDate(iso).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = (iso: string, locale: string) =>
  toDate(iso).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthTitle = (ym: string, locale: string) =>
  toDate(`${ym}-01`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// The first half-hour slot after `time` today, or null when the day is over.
const nextSlot = (time: string) => TIMES.find((t) => t > time) ?? null;

// '2 days 3 hours · charged as 3 days'
export function durationLabel(w: When, W: WhenCopy) {
  if (!w.from || !w.to) return "";
  const hours = rentalHours(w.from, w.fromTime, w.to, w.toTime);
  if (hours <= 0) return W.orderError;
  const d = Math.floor(hours / 24);
  const h = Math.floor(hours % 24);
  const half = hours % 1 !== 0;
  const parts = [
    d ? `${d} ${plural(d, W.dayOne, W.dayMany)}` : "",
    h ? `${h} ${plural(h, W.hourOne, W.hourMany)}` : "",
    half ? W.minutes : "",
  ].filter(Boolean);
  const n = rentalDays(w.from, w.fromTime, w.to, w.toTime);
  return `${parts.join(" ")} · ${fill(W.charged, { n, days: plural(n, W.dayOne, W.dayMany) })}`;
}

// Pick-up and return, each a date and a time: two fields that open one calendar, Zoomcar style.
// Click a pick-up day, then a return day; the range is shaded between them. The times are 24-hour,
// on the half hour, round the clock. Changes apply as they're made; "Done" just closes.
// Renders two grid items (the fields) plus the dialog, so it drops into the existing form grids.
export function TripWhen({
  value,
  onChange,
  fieldClass = "",
}: {
  value: When;
  onChange: (patch: Partial<When>) => void;
  fieldClass?: string;
}) {
  const { site, locale } = useLang();
  const W = site.when;
  const uid = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [side, setSide] = useState<Side>("from");
  const [view, setView] = useState("");
  const [now, setNow] = useState({ date: "", time: "" });

  const open = (which: Side) => {
    const n = istNow();
    setNow(n);
    // Today is over once the last slot has passed: start from tomorrow.
    const first = nextSlot(n.time) ? n.date : addDays(n.date, 1);
    setSide(which === "to" && !value.from ? "from" : which);
    setView(monthOf(value[which] || value.from || first));
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();

  const minDate = now.date && !nextSlot(now.time) ? addDays(now.date, 1) : now.date;
  const maxDate = now.date ? addDays(now.date, AHEAD_DAYS) : "";

  // A pick-up today can't be at a time that has passed: move it to the next free slot.
  const fixFromTime = (from: string, fromTime: string) =>
    from === now.date && fromTime <= now.time ? (nextSlot(now.time) ?? fromTime) : fromTime;

  const pickDay = (iso: string) => {
    if (side === "from" || !value.from || iso < value.from) {
      const fromTime = fixFromTime(iso, value.fromTime);
      const keepTo = value.to && value.to >= iso ? value.to : "";
      onChange({ from: iso, fromTime, to: keepTo });
      setSide("to");
    } else {
      // Back the same day: the return has to be later than the pick-up.
      const sameDay = iso === value.from && value.toTime <= value.fromTime;
      onChange(sameDay ? { to: iso, toTime: nextSlot(value.fromTime) ?? value.toTime } : { to: iso });
    }
  };

  const days = (ym: string) => {
    const first = toDate(`${ym}-01`);
    const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
    const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return { lead, list: Array.from({ length: count }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`) };
  };

  const month = (ym: string) => {
    const { lead, list } = days(ym);
    return (
      <div className="wmonth" key={ym}>
        <h3 id={`${uid}-${ym}`}>{monthTitle(ym, locale)}</h3>
        <div className="wgrid" role="group" aria-labelledby={`${uid}-${ym}`}>
          {W.weekdays.map((d, i) => (
            <span key={i} className="wd" aria-hidden="true">
              {d}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`x${i}`} aria-hidden="true" />
          ))}
          {list.map((iso) => {
            const off = !now.date || iso < minDate || iso > maxDate;
            const start = iso === value.from;
            const end = iso === value.to;
            const inside = !!value.from && !!value.to && iso > value.from && iso < value.to;
            const cls = ["wday", start && "start", end && "end", inside && "in", iso === now.date && "today"]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={iso}
                type="button"
                className={cls}
                disabled={off}
                aria-pressed={start || end}
                aria-label={`${fullDate(iso, locale)}${start ? ` · ${W.pickup}` : ""}${end ? ` · ${W.return}` : ""}`}
                onClick={() => pickDay(iso)}
              >
                {Number(iso.slice(8))}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const field = (which: Side) => {
    const date = value[which];
    const time = which === "from" ? value.fromTime : value.toTime;
    return (
      <div className={`wfield ${fieldClass}`}>
        <div className="lab" id={`${uid}-${which}-l`}>
          {which === "from" ? W.pickup : W.return}
        </div>
        <button
          type="button"
          className={`wbtn${date ? "" : " empty"}`}
          aria-labelledby={`${uid}-${which}-l ${uid}-${which}-v`}
          aria-haspopup="dialog"
          onClick={() => open(which)}
        >
          <span id={`${uid}-${which}-v`}>
            <b>{date ? longDate(date, locale) : W.addDate}</b>
            {date && <small>{time}</small>}
          </span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="15" rx="3" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
        </button>
      </div>
    );
  };

  const duration = durationLabel(value, W);
  const bad = duration === W.orderError;
  const prevOff = !now.date || view <= monthOf(now.date);
  const nextOff = !maxDate || addMonths(view, 1) > monthOf(maxDate);

  return (
    <>
      {field("from")}
      {field("to")}
      <dialog
        ref={dialog}
        className="wpick"
        aria-labelledby={`${uid}-t`}
        onClick={(e) => {
          if (e.target === e.currentTarget) close(); // a click on the backdrop
        }}
      >
        <div className="wpin">
          <header className="whead">
            <div>
              <h2 id={`${uid}-t`}>{W.title}</h2>
              <p className="fine">{W.open24}</p>
            </div>
            <button type="button" className="wx" aria-label={W.close} onClick={close}>
              ×
            </button>
          </header>

          <div className="wsum">
            {(["from", "to"] as const).map((s) => {
              const date = value[s];
              return (
                <button key={s} type="button" className={side === s ? "on" : ""} aria-pressed={side === s} onClick={() => setSide(s)}>
                  <span className="lab">{s === "from" ? W.pickup : W.return}</span>
                  <b>{date ? longDate(date, locale) : W.addDate}</b>
                  {date && <small>{s === "from" ? value.fromTime : value.toTime}</small>}
                </button>
              );
            })}
          </div>
          <p className="wstep" aria-live="polite">
            {side === "from" ? W.chooseStart : W.chooseEnd}
          </p>

          {view && (
            <div className="wcal">
              <button type="button" className="wnav prev" aria-label={W.prev} disabled={prevOff} onClick={() => setView(addMonths(view, -1))}>
                ‹
              </button>
              <button type="button" className="wnav next" aria-label={W.next} disabled={nextOff} onClick={() => setView(addMonths(view, 1))}>
                ›
              </button>
              <div className="wmonths">
                {month(view)}
                {month(addMonths(view, 1))}
              </div>
            </div>
          )}

          <div className="wtimes">
            <label>
              {W.pickupTime}
              <select value={value.fromTime} disabled={!value.from} onChange={(e) => onChange({ fromTime: e.target.value })}>
                {TIMES.map((t) => (
                  <option key={t} value={t} disabled={value.from === now.date && t <= now.time}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {W.returnTime}
              <select value={value.toTime} disabled={!value.to} onChange={(e) => onChange({ toTime: e.target.value })}>
                {TIMES.map((t) => (
                  <option key={t} value={t} disabled={value.to === value.from && t <= value.fromTime}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <footer className="wfoot">
            <div>
              {duration && <b className={bad ? "err" : "wdur"}>{duration}</b>}
              <p className="fine">{W.dayRule}</p>
            </div>
            <div className="wacts">
              <button type="button" className="btn ghost" onClick={() => onChange({ from: "", to: "" })} disabled={!value.from && !value.to}>
                {W.clear}
              </button>
              <button type="button" className="btn" onClick={close}>
                {W.done}
              </button>
            </div>
          </footer>
        </div>
      </dialog>
    </>
  );
}
