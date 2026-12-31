import { NextResponse, type NextRequest } from "next/server";
import { fromAcceptLanguage, isLang, LANG_COOKIE } from "./i18n/langs";

const YEAR = 60 * 60 * 24 * 365;

// Two jobs:
// 1. Back-office pages without a session cookie go straight to their login page with a real 307.
//    This is only a first gate: every page and API still checks the session and role in the database.
// 2. The website in the visitor's language. Pages live under app/(site)/[lang]; an address without a
//    language (/rides) is served from the visitor's language: the one they chose (cookie), else the
//    best match for their browser, else English. The address bar keeps /rides, so every link on the
//    site works in every language. /hi/rides also works and remembers Hindi.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/vendor" || pathname.startsWith("/vendor/")) {
    const portal = pathname.startsWith("/vendor") ? "vendor" : "admin";
    if (pathname === `/${portal}/login` || request.cookies.has("kl_session")) return NextResponse.next();
    const url = new URL(`/${portal}/login`, request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  const first = pathname.split("/")[1];
  if (isLang(first)) {
    const res = NextResponse.next();
    if (request.cookies.get(LANG_COOKIE)?.value !== first) {
      res.cookies.set(LANG_COOKIE, first, { path: "/", maxAge: YEAR, sameSite: "lax" });
    }
    return res;
  }

  const chosen = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(chosen) ? chosen : fromAcceptLanguage(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${lang}${pathname === "/" ? "" : pathname}`;
  const res = NextResponse.rewrite(url);
  // The same address can hold different languages: caches must keep them apart.
  res.headers.set("Vary", "Cookie, Accept-Language");
  return res;
}

export const config = {
  // Everything except the API, Next's own files, the back office's static assets and files with an
  // extension (images, favicon, robots.txt, sitemap.xml).
  matcher: ["/admin", "/admin/:path*", "/vendor", "/vendor/:path*", "/((?!api/|_next/|.*\\..*).*)"],
};
