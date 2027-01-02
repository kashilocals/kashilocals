"use client";

// Shown only if the root layout itself fails (other errors use app/error.tsx). It replaces the whole
// page, so it brings its own <html> and <body>, and never shows the error's details.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fbfaf7", color: "#1d1a16" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "32px 20px", textAlign: "center" }}>
          <div style={{ maxWidth: 420 }}>
            <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>Something went wrong</h1>
            <p style={{ margin: "0 0 20px", lineHeight: 1.5 }}>Please try again. If it keeps happening, message us on WhatsApp.</p>
            <button
              onClick={reset}
              style={{ padding: "10px 20px", borderRadius: 999, border: 0, background: "#1d1a16", color: "#fff", fontSize: 16, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
