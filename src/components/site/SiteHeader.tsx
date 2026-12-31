/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { isLang, LANG_COOKIE, LANGS, type Lang } from "@/i18n/langs";
import { useLang } from "./LangProvider";

// The address without a language prefix: '/hi/rides' -> '/rides' (shared links can carry one).
function bare(pathname: string) {
  const [, first, ...rest] = pathname.split("/");
  return isLang(first) ? `/${rest.join("/")}` : pathname;
}

// Sticky header. On the home page it is clear over the hero photo until the page scrolls,
// as on the static site; everywhere else it is solid white.
export function SiteHeader() {
  const { site } = useLang();
  const pathname = bare(usePathname());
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
        <LangMenu path={pathname} />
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
// The language menu: the page's language, and the ten choices written in their own script.
// Choosing one remembers it in a cookie and reloads the same page in that language (a full load,
// so every cached page is fetched again in the new language). Without JavaScript the links still
// work: /hi/rides sets the cookie too.
function LangMenu({ path }: { path: string }) {
  const { lang, ui } = useLang();
  const menu = useRef<HTMLDetailsElement>(null);
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      const el = menu.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  const choose = (code: Lang) => (e: ReactMouseEvent) => {
    e.preventDefault();
    document.cookie = `${LANG_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
    window.location.assign(`${path}${window.location.search}${window.location.hash}`);
  };

  return (
    <details className="langm" ref={menu}>
      <summary aria-label={`${ui.language.label}: ${current.name}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </svg>
        <span className="langm-name">{current.name}</span>
        <span className="langm-code">{current.code.toUpperCase()}</span>
      </summary>
      <div className="langm-pop" role="menu" aria-label={ui.language.choose}>
        <b>{ui.language.choose}</b>
        <ul>
          {LANGS.map((l) => (
            <li key={l.code}>
              <a
                role="menuitemradio"
                aria-checked={l.code === lang}
                href={`/${l.code}${path === "/" ? "" : path}`}
                hrefLang={l.code}
                lang={l.code}
                dir={l.dir}
                onClick={choose(l.code)}
              >
                {l.name}
              </a>
            </li>
          ))}
        </ul>
        <p>{ui.language.note}</p>
      </div>
    </details>
  );
}
