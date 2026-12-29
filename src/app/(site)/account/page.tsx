import type { Metadata } from "next";
import site from "@/content/site.json";
import { AccountView } from "@/components/site/account/AccountView";

export const metadata: Metadata = {
  title: site.account.metaTitle,
  description: site.account.metaDescription,
  robots: { index: false },
};

// /account: My bookings. The page is static; the browser asks /api/account/me who is logged in.
export default function AccountPage() {
  return (
    <main className="p-account">
      <AccountView />
    </main>
  );
}
