import type { Metadata } from "next";
import { asLang, getContent } from "@/i18n/content";
import { AccountView } from "@/components/site/account/AccountView";

export async function generateMetadata({ params }: PageProps<"/[lang]/account">): Promise<Metadata> {
  const { site } = getContent(asLang((await params).lang));
  return { title: site.account.metaTitle, description: site.account.metaDescription, robots: { index: false } };
}

// /account: My bookings. The page is static; the browser asks /api/account/me who is logged in.
export default function AccountPage() {
  return (
    <main className="p-account">
      <AccountView />
    </main>
  );
}
