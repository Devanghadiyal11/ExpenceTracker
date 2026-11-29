import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/plans",
  "/households",
  "/finance",
  "/insights",
  "/groups",
  "/friends",
  "/expenses",
  "/balances",
  "/settlements",
  "/reports",
  "/notifications",
  "/settings",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get("splitmate_session")?.value);

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  if (isProtected && !hasSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/plans/:path*",
    "/households/:path*",
    "/finance/:path*",
    "/insights/:path*",
    "/groups/:path*",
    "/friends/:path*",
    "/expenses/:path*",
    "/balances/:path*",
    "/settlements/:path*",
    "/reports/:path*",
    "/notifications/:path*",
    "/settings/:path*",
  ],
};
