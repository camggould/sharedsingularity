import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE_NAME = "ss_session";

export function middleware(request: NextRequest) {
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
    "/marketplace/:path*",
    "/projects/:path*",
    "/dashboard/:path*",
    "/cli/:path*",
    "/guide/:path*",
  ],
};
