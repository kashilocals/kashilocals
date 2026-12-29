import "@/styles/site/base.css";
import "@/styles/site/home.css";
import "@/styles/site/rides.css";
import "@/styles/site/ghats.css";
import "@/styles/site/explore.css";
import "@/styles/site/account.css";
import "@/styles/site/motion.css";
import { Suspense } from "react";
import { DbStatus } from "@/components/site/DbStatus";
import { Motion } from "@/components/site/Motion";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

// The public website: header, page, footer. All site styles are scoped under .kl, so they never
// reach the back office in app/(office), which shares the root layout.
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="kl">
      <Suspense fallback={null}>
        <DbStatus />
      </Suspense>
      <SiteHeader />
      {children}
      <SiteFooter />
      <Motion />
    </div>
  );
}
