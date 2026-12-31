/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
import Link from "next/link";
import { Suspense } from "react";
import credits from "@/content/credits.json";
import explore from "@/content/explore.json";
import ghats from "@/content/ghats.json";
import home from "@/content/home.json";
import { getContent } from "@/i18n/content";
import type { Lang } from "@/i18n/langs";
import { CreditsList } from "./Credits";
import { getContact } from "./data";
import { allCredits, EMPTY_CONTACT } from "./format";
import { SocialIcons } from "./Social";

// Every photo the site shows that needs a credit: the content photos plus the vehicle photos
// (v-*), which the database names.
function usedCredits() {
  const used = new Set<string>([
    ...home.slides.map((s) => s.image),
    ...home.explore.tiles.map((t) => t.image),
    ...home.follow.mosaic,
    explore.intro.banner.image,
    ...ghats.ghats.map((g) => g.image),
  ]);
  return Object.entries(allCredits())
    .filter(([key]) => used.has(key) || key.startsWith("v-"))
    .map(([, c]) => c);
}

async function LiveSocialIcons({ social }: { social: Social }) {
  return <SocialIcons contact={await getContact()} social={social} />;
}
type Social = Parameters<typeof SocialIcons>[0]["social"];

export function SiteFooter({ lang }: { lang: Lang }) {
  const { site } = getContent(lang);
  return (
    <footer>
      <div className="in">
        <div>
          <Link className="brand" href="/">
            <img className="lg" src="/img/logo.png" alt="" width={78} height={46} />
            <span className="wm">
              <b>{site.brand.name}</b>
              <small>{site.brand.place}</small>
            </span>
          </Link>
          <p className="fine">{site.footer.text}</p>
          <Suspense fallback={<SocialIcons contact={EMPTY_CONTACT} social={site.social} />}>
            <LiveSocialIcons social={site.social} />
          </Suspense>
        </div>
        {site.footer.columns.map((col) => (
          <div className="links" key={col.title}>
            <b>{col.title}</b>
            {col.links.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
          </div>
        ))}
        <details>
          <summary>{site.footer.creditsTitle}</summary>
          <CreditsList credits={usedCredits()} />
          <p className="fine">{credits.note}</p>
        </details>
      </div>
    </footer>
  );
}