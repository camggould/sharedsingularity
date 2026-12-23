import { NextRequest, NextResponse } from "next/server";
import { isComingSoonMode } from "@/lib/coming-soon";

const SESSION_COOKIE_NAME = "ss_session";

export function middleware(request: NextRequest) {
  if (isComingSoonMode()) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (request.nextUrl.pathname === "/login") {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    const nextPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    loginUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/marketplace/:path*",
    "/projects/:path*",
    "/dashboard/:path*",
    "/cli/:path*",
    "/guide/:path*",
  ],
};
