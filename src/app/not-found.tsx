import Link from "next/link";

export default function NotFound() {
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
            background: "#ffe7d1",
            color: "#8c4617",
            fontSize: 13,
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          404 · Page not found
        </div>
        <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: 34, margin: "0 0 10px" }}>
          This lane doesn&apos;t lead anywhere
        </h1>
        <p style={{ margin: "0 0 22px", color: "#5c5042", fontSize: 16, lineHeight: 1.5 }}>
          The page you were looking for isn&apos;t here. Head back home or pick your ride in Varanasi.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
          <Link
            href="/"
            style={{
              background: "#f2a065",
              color: "#1d1a16",
              textDecoration: "none",
              fontWeight: 700,
              padding: "10px 22px",
              borderRadius: 999,
            }}
          >
            Go home
          </Link>
          <Link
            href="/rides"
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
            Choose a ride
          </Link>
        </div>
      </div>
    </main>
  );
}

