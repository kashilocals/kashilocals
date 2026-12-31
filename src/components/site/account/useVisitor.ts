"use client";

import { useCallback, useEffect, useState } from "react";

export type VisitorCustomer = { name: string | null; phone: string | null; email: string | null };
export type VisitorBooking = {
  code: string;
  model_name: string;
  vehicle_type: "scooter" | "motorcycle";
  quantity: number;
  pickup_date: string;
  return_date: string;
  pickup_time: string;
  return_time: string;
  days: number;
  delivery: "delivery" | "pickup";
  area_name: string;
  address: string | null;
  stage: "checking" | "waiting" | "confirmed" | "riding" | "done" | "cancelled";
  status: string;
  total: number;
  deposit: number;
  requested_at: string;
  cancellable: boolean;
};
type State = { status: "loading" | "ready" | "error"; customer: VisitorCustomer | null; bookings: VisitorBooking[] };

// The logged-in visitor (GET /api/account/me), read in the browser so pages stay prerendered.
// `enabled` is false for loading shells, which never ask.
export function useVisitor(enabled = true) {
  const [state, setState] = useState<State>({ status: "loading", customer: null, bookings: [] });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch("/api/account/me", { signal: ctrl.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { customer: VisitorCustomer | null; bookings: VisitorBooking[] };
        setState({ status: "ready", customer: body.customer, bookings: body.bookings ?? [] });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name !== "AbortError") setState((s) => ({ ...s, status: "error" }));
      });
    return () => ctrl.abort();
  }, [enabled, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const setCustomer = useCallback((customer: VisitorCustomer | null) => {
    setState((s) => ({ ...s, status: "ready", customer, bookings: customer ? s.bookings : [] }));
  }, []);
  const logout = useCallback(async () => {
    await fetch("/api/account/logout", { method: "POST" }).catch(() => { });
    setState({ status: "ready", customer: null, bookings: [] });
  }, []);

  return { ...state, reload, setCustomer, logout };
}
