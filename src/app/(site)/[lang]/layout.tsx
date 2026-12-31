import "@/styles/site/base.css";
import "@/styles/site/home.css";
import "@/styles/site/rides.css";
import "@/styles/site/ghats.css";
import "@/styles/site/explore.css";
import "@/styles/site/account.css";
import "@/styles/site/trip.css";
import "@/styles/site/motion.css";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DbStatus } from "@/components/site/DbStatus";
import { LangProvider } from "@/components/site/LangProvider";
import { Motion } from "@/components/site/Motion";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { clientContent } from "@/i18n/content";
import { dateLocale, isLang, langInfo, LANGS } from "@/i18n/langs";

// Every page of the website exists once per language. The address never needs the language: the
// proxy (src/proxy.ts) serves /rides as /hi/rides when the visitor chose Hindi, and /hi/rides also
// works directly, e.g. in a shared link.
export function generateStaticParams() {
  return LANGS.map((l) => ({ lang: l.code }));
}

// The public website: header, page, footer. All site styles are scoped under .kl, so they never
// reach the back office in app/(office), which shares the root layout. lang and dir sit on .kl so
// screen readers and right-to-left languages (Hebrew) get the page right.
export default async function SiteLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const info = langInfo(lang);
  return (
    <div className="kl" lang={lang} dir={info.dir}>
      <LangProvider value={{ lang, dir: info.dir, locale: dateLocale(lang), ...clientContent(lang) }}>
        <Suspense fallback={null}>
          <DbStatus />
        </Suspense>
        <SiteHeader />
        {children}
        <SiteFooter lang={lang} />
        <Motion />
      </LangProvider>
    </div>
  );
}
