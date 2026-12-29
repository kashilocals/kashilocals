"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Unhandled app error:", error);
  }, [error]);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "32px 20px",
        background: "#fbfaf7",
        color: "#1d1a16",
      }}
    >
      <div
        style={{
          maxWidth: 460,
          textAlign: "center",
          background: "#ffffff",
          border: "1px solid #eadfd0",
          borderRadius: 22,
          padding: "36px 28px",
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "4px 12px",
            borderRadius: 999,
            background: "#fbe9e5",
            color: "#b4372a",
            fontSize: 13,
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          Something went wrong
        </div>
        <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: 32, margin: "0 0 10px" }}>
          We hit a small bump
        </h1>
        <p style={{ margin: "0 0 22px", color: "#5c5042", fontSize: 16, lineHeight: 1.5 }}>
          Please try again. If the problem keeps happening, head back home and retry in a moment.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
          <button
            type="button"
            onClick={reset}
            style={{
              background: "#f2a065",
              color: "#1d1a16",
              border: 0,
              font: "700 15px var(--font-body)",
              padding: "11px 22px",
              borderRadius: 999,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          <Link
            href="/"
            style={{
              background: "#fbf7f0",
              color: "#1d1a16",
              textDecoration: "none",
              fontWeight: 600,
              border: "1px solid #e3d6c4",
              padding: "10px 22px",
              borderRadius: 999,
            }}
          >
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}

