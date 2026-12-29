import { NextResponse, type NextRequest } from "next/server";

// Back-office pages without a session cookie go straight to their login page with a real 307.
// This is only a first gate: every page and API still checks the session and role in the database.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const portal = pathname.startsWith("/vendor") ? "vendor" : "admin";
  if (pathname === `/${portal}/login` || request.cookies.has("kl_session")) return NextResponse.next();
  const url = new URL(`/${portal}/login`, request.url);
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/vendor", "/vendor/:path*"],
};
