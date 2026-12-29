/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import site from "@/content/site.json";

// Sticky header. On the home page it is clear over the hero photo until the page scrolls,
// as on the static site; everywhere else it is solid white.
export function SiteHeader() {
  const pathname = usePathname();
  const onHome = pathname === "/";
  const [atTop, setAtTop] = useState(true);

  useEffect(() => {
    if (!onHome) return;
    const onScroll = () => setAtTop(window.scrollY < 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [onHome]);

  return (
    <header className={`top${onHome && atTop ? " clear" : ""}`}>
      <div className="in">
        <Link className="brand" href="/" aria-label={site.brand.homeLabel}>
          <img className="lg" src="/img/logo.png" alt="" width={78} height={46} />
          <span className="wm">
            <b>{site.brand.name}</b>
            <small>{site.brand.place}</small>
          </span>
        </Link>
        <nav className="nav" aria-label={site.nav.label}>
          {site.nav.links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <Link className="acct" href={site.nav.account.href} aria-current={pathname === site.nav.account.href ? "page" : undefined}>
          {site.nav.account.label}
        </Link>
        <Link className="btn" href={site.nav.book.href}>
          {site.nav.book.label}
        </Link>
      </div>
    </header>
  );
}