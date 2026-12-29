import type { NextConfig } from "next";

// Security headers on every page and API answer.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // `next build` also writes a self-contained server to .next/standalone (run with: node server.js),
  // used by the Dockerfile and the publish zip. `npm start` keeps working as usual.
  output: "standalone",
  poweredByHeader: false,
  // Keep nodemailer external so Next.js uses Node's native module resolution cleanly.
  serverExternalPackages: ["nodemailer"],
  // The site uses plain <img> tags, so the image optimiser (and its per-OS binary) is not needed.
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Old back-office addresses: the team logs in at /admin/login, vendors at /vendor/login.
  async redirects() {
    return [
      { source: "/login", destination: "/admin/login", permanent: false },
      { source: "/partner", destination: "/vendor", permanent: false },
    ];
  },
};

export default nextConfig;
