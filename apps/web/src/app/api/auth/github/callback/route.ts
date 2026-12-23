import { NextRequest, NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth";
import { getAppUrl, requireEnv } from "@/lib/env";

const OAUTH_STATE_COOKIE = "ss_oauth_state";

interface GitHubUserProfile {
  id: number;
  login: string;
  avatar_url?: string;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const cookieRaw = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !returnedState || !cookieRaw) {
    return NextResponse.json(
      { error: "Invalid or missing OAuth state/code" },
      { status: 400 }
    );
  }

  const [expectedState, encodedNext] = cookieRaw.split(":");
  if (returnedState !== expectedState) {
    return NextResponse.json({ error: "OAuth state mismatch" }, { status: 400 });
  }

  const nextPath = encodedNext ? decodeURIComponent(encodedNext) : "/marketplace";
  const safeNext = nextPath.startsWith("/") ? nextPath : "/marketplace";

  try {
    const clientId = requireEnv("GITHUB_CLIENT_ID");
    const clientSecret = requireEnv("GITHUB_CLIENT_SECRET");
    requireEnv("SESSION_SECRET");

    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.json(
        { error: "Failed to exchange GitHub OAuth code" },
        { status: 502 }
      );
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenJson.access_token) {
      return NextResponse.json(
        {
          error:
            tokenJson.error_description ||
            tokenJson.error ||
            "Missing GitHub access token",
        },
        { status: 400 }
      );
    }

    // Note: we use the GitHub OAuth access_token strictly once to identify the GitHub user,
    // and we NEVER persist donor AI provider tokens or OAuth credentials in our database.
    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "sharedsingularity-web",
      },
    });

    if (!userRes.ok) {
      return NextResponse.json(
        { error: "Failed to fetch GitHub user profile" },
        { status: 502 }
      );
    }

    const profile = (await userRes.json()) as GitHubUserProfile;
    const db = getDb();

    const [user] = await db
      .insert(schema.users)
      .values({
        githubId: profile.id,
        githubLogin: profile.login,
        avatarUrl: profile.avatar_url ?? null,
        roleFlags: ["donor"],
      })
      .onConflictDoUpdate({
        target: schema.users.githubId,
        set: {
          githubLogin: profile.login,
          avatarUrl: profile.avatar_url ?? null,
        },
      })
      .returning();

    const sessionToken = signSessionToken({
      userId: user.id,
      githubLogin: user.githubLogin,
    });

    const response = NextResponse.redirect(new URL(safeNext, getAppUrl()));
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    response.cookies.delete(OAUTH_STATE_COOKIE);
    return response;
  } catch (err: unknown) {
    console.error("[auth/github/callback] failed:", err);
    const message =
      err instanceof Error && err.message.startsWith("Missing required environment variable:")
        ? err.message
        : "Authentication callback failed. Check server logs.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
