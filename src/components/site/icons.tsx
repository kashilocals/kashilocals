// Line icons and illustrations from the static site, as components.
import type { ReactNode } from "react";

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
      <path d="M21 12a8 8 0 01-11.8 7L4 20l1.1-4.6A8 8 0 1121 12z" />
      <path d="M9 11h6M9 14h4" />
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16.5v.5" />
    </svg>
  );
}

export const SOCIAL_ICONS: Record<string, ReactNode> = {
  instagram: (
    <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r=".8" fill="currentColor" />
    </svg>
  ),
  facebook: (
    <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
      <path d="M15 3h-2.5A3.5 3.5 0 009 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 011-1H15z" />
    </svg>
  ),
  email: (
    <svg viewBox="0 0 24 24" {...line} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </svg>
  ),
};

// The three booking steps on the home page.
export const STEP_ICONS: Record<string, ReactNode> = {
  calendar: (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="7" y="10" width="34" height="31" rx="6" fill="#fff" stroke="#1d1712" strokeWidth="2.4" />
      <path d="M7 19h34" stroke="#1d1712" strokeWidth="2.4" />
      <path d="M16 6v8M32 6v8" stroke="#1d1712" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="14" y="25" width="7" height="6" rx="1.5" fill="#f5a524" />
      <rect x="27" y="25" width="7" height="6" rx="1.5" fill="#ecd3b4" />
    </svg>
  ),
  scooter: (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="12" cy="34" r="6" fill="#fff" stroke="#1d1712" strokeWidth="2.4" />
      <circle cx="37" cy="34" r="6" fill="#fff" stroke="#1d1712" strokeWidth="2.4" />
      <path d="M18 34h13l3-10h-8l-4 6h-9" fill="#f5a524" stroke="#1d1712" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M29 14h5l3 10" fill="none" stroke="#1d1712" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  chat: (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M41 23a16 16 0 01-23.6 14L8 40l2.6-8.6A16 16 0 1141 23z"
        fill="#fff"
        stroke="#1d1712"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M17 23l5 5 9-10" fill="none" stroke="#2f9e5f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

// Motifs for "Things to do" on the Explore page.
const ORANGE = "#f08a24";
export const MOTIFS: Record<string, ReactNode> = {
  boat: (
    <>
      <path d="M6 40h52l-8 10H14z" fill="currentColor" />
      <path d="M20 40V24h20v16" fill="none" stroke="currentColor" strokeWidth="3" />
    </>
  ),
  lamp: (
    <>
      <path d="M32 10c6 8 8 14 0 22-8-8-6-14 0-22z" fill={ORANGE} />
      <path d="M14 38h36c-2 10-10 14-18 14s-16-4-18-14z" fill="currentColor" />
    </>
  ),
  sun: (
    <>
      <circle cx="32" cy="38" r="12" fill={ORANGE} />
      <path d="M8 50h48" stroke="currentColor" strokeWidth="4" />
      <path d="M32 14v8M14 22l6 6M50 22l-6 6" stroke="currentColor" strokeWidth="3" />
    </>
  ),
  arch: <path d="M12 54V30a20 20 0 0140 0v24h-10V32a10 10 0 00-20 0v22z" fill="currentColor" />,
  bowl: (
    <>
      <path d="M8 32h48c0 12-10 20-24 20S8 44 8 32z" fill="currentColor" />
      <circle cx="24" cy="26" r="5" fill={ORANGE} />
      <circle cx="36" cy="24" r="6" fill={ORANGE} opacity=".7" />
    </>
  ),
  stupa: (
    <>
      <path d="M14 52h36v-4H14zM18 48a14 16 0 0128 0z" fill="currentColor" />
      <path d="M30 18h4v14h-4z" fill="currentColor" />
      <circle cx="32" cy="14" r="4" fill={ORANGE} />
    </>
  ),
  loom: (
    <>
      <path d="M10 12h44M10 52h44" stroke="currentColor" strokeWidth="4" />
      <path d="M16 12v40M24 12v40M32 12v40M40 12v40M48 12v40" stroke="currentColor" strokeWidth="2" />
      <path d="M10 30h44" stroke={ORANGE} strokeWidth="6" />
    </>
  ),
  fort: (
    <>
      <path d="M8 54V26h8v6h6v-6h8v6h4v-6h8v6h6v-6h8v28z" fill="currentColor" />
      <path d="M28 54V42a4 4 0 018 0v12z" fill={ORANGE} />
    </>
  ),
  tabla: (
    <>
      <ellipse cx="22" cy="24" rx="12" ry="5" fill={ORANGE} />
      <path d="M10 24l4 26h16l4-26" fill="currentColor" />
      <ellipse cx="44" cy="30" rx="11" ry="5" fill={ORANGE} />
      <path d="M33 30c0 16 4 20 11 20s11-4 11-20" fill="currentColor" />
    </>
  ),
};
