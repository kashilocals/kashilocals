import type { Metadata } from "next";
import "@/styles/office.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Back office: login, the admin dashboard and the partner app. Never linked from the website.
export default function OfficeLayout({ children }: LayoutProps<"/">) {
  return <div className="office">{children}</div>;
}
