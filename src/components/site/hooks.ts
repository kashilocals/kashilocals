"use client";

import { useSyncExternalStore } from "react";
import { localToday } from "./format";

const noop = () => () => {};

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

// True when the visitor asked the system for less motion. False during server rendering.
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

// Today's date in the browser ('YYYY-MM-DD'), or '' while server rendering.
export function useToday() {
  return useSyncExternalStore(noop, localToday, () => "");
}

function subscribeStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

// A raw localStorage value, or null while server rendering or when storage is blocked.
export function useStored(key: string) {
  return useSyncExternalStore(
    subscribeStorage,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

export function store(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or storage blocked: the search just isn't remembered */
  }
}
