import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { setSessionCookie } from "@/lib/auth";
import { getAppUrl, isDevAuthBypassEnabled } from "@/lib/env";

const OAUTH_STATE_COOKIE = "ss_oauth_state";

export async function GET(request: NextRequest) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const nextPath = request.nextUrl.searchParams.get("next") || "/marketplace";

  // Local development bypass (only active when NODE_ENV !== 'production' and DEV_AUTH_BYPASS=true)
  if (!clientId && isDevAuthBypassEnabled()) {
    const login = request.nextUrl.searchParams.get("dev_login") || "demo-developer";
    const db = getDb();

    let [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.githubLogin, login))
      .limit(1);

    if (!user) {
      const [created] = await db
        .insert(schema.users)
        .values({
          githubId: 9000001,
          githubLogin: login,
          avatarUrl: "https://avatars.githubusercontent.com/u/9919?v=4",
          roleFlags: ["donor", "maintainer"],
        })
        .returning();
      user = created;
    }

    await setSessionCookie(user.id, user.githubLogin);
    return NextResponse.redirect(new URL(nextPath, getAppUrl()));
  }

  if (!clientId) {
    return NextResponse.json(
      {
        error:
          "GITHUB_CLIENT_ID is not configured. Set GitHub OAuth credentials in .env (or DEV_AUTH_BYPASS=true for local dev).",
      },
      { status: 500 }
    );
  }

  const state = randomBytes(24).toString("base64url");
  const callbackUrl = `${getAppUrl()}/api/auth/github/callback`;
  const githubAuthUrl = new URL("https://github.com/login/oauth/authorize");
  githubAuthUrl.searchParams.set("client_id", clientId);
  githubAuthUrl.searchParams.set("redirect_uri", callbackUrl);
  githubAuthUrl.searchParams.set("scope", "read:user");
  githubAuthUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(githubAuthUrl);
  response.cookies.set(OAUTH_STATE_COOKIE, `${state}:${encodeURIComponent(nextPath)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
