import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kashi Locals · Scooter and motorcycle rental in Varanasi", template: "%s · Kashi Locals" },
  description: "Scooters and motorcycles in Varanasi, delivered to where you're staying or ready to collect, with local help on WhatsApp.",
  icons: { icon: "/img/logo.png" },
};

export const viewport: Viewport = { themeColor: "#fbfaf7", colorScheme: "light" };

// The root layout only sets fonts and the page shell. The public website lives in app/(site)
// and the back office (login, dashboard, partner app) in app/(office), each with its own layout.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;500;600;700&family=Rozha+One&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
