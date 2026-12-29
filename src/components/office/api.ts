"use client";

// Small fetch helper for the back office: JSON in, JSON out, the API's error message on failure.
export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  // 401: the session ended. 403 on a read: someone signed in with another role in another tab.
  // A full reload to the login page clears everything held in memory and sends them to the right app.
  if (res.status === 401 || (res.status === 403 && method === "GET")) {
    const portal = window.location.pathname.startsWith("/vendor") ? "vendor" : "admin";
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/${portal}/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Error ${res.status}`);
  return data as T;
}

export const inr = (n: number | null | undefined) => `₹${(n ?? 0).toLocaleString("en-IN")}`;

export function shortDate(d: string, locale = "en-IN") {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
}

export function dayName(d: string, locale = "en-IN") {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
}

export function timeAgo(iso: string) {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function minutesLeft(iso: string, now: number) {
  const ms = Math.max(0, Date.parse(iso) - now);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}
