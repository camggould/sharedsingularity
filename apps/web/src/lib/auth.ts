import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireEnv } from "./env";

export const SESSION_COOKIE_NAME = "ss_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export interface SessionPayload {
  userId: string;
  githubLogin: string;
  exp: number;
}

export interface AuthenticatedUser {
  id: string;
  githubId: number;
  githubLogin: string;
  avatarUrl: string | null;
  roleFlags: string[];
  authMethod: "session" | "cli_token";
}

function getSessionSecret(): string {
  return requireEnv("SESSION_SECRET");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function generateOpaqueToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export function generateUserCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  let expectedSig: string;
  try {
    expectedSig = createHmac("sha256", getSessionSecret())
      .update(encoded)
      .digest("base64url");
  } catch {
    return null;
  }

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string, githubLogin: string) {
  const token = signSessionToken({ userId, githubLogin });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Resolves the authenticated user from either:
 * 1. `Authorization: Bearer qp_...` (scoped CLI token)
 * 2. `ss_session` signed HTTP-only cookie
 */
export async function getAuthenticatedUser(
  request?: NextRequest
): Promise<AuthenticatedUser | null> {
  // 1. Check Bearer CLI token first (before initializing DB pool)
  const authHeader = request?.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) return null;
    const db = getDb();
    const tokenHash = sha256Hex(rawToken);
    const [row] = await db
      .select({
        tokenId: schema.cliTokens.id,
        user: schema.users,
      })
      .from(schema.cliTokens)
      .innerJoin(schema.users, eq(schema.cliTokens.userId, schema.users.id))
      .where(
        and(
          eq(schema.cliTokens.tokenHash, tokenHash),
          isNull(schema.cliTokens.revokedAt)
        )
      )
      .limit(1);

    if (!row) return null;

    await db
      .update(schema.cliTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(schema.cliTokens.id, row.tokenId));

    return {
      id: row.user.id,
      githubId: row.user.githubId,
      githubLogin: row.user.githubLogin,
      avatarUrl: row.user.avatarUrl,
      roleFlags: row.user.roleFlags,
      authMethod: "cli_token",
    };
  }

  // 2. Fall back to HTTP-only session cookie
  let sessionCookieValue: string | undefined;
  if (request) {
    sessionCookieValue = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  } else {
    const cookieStore = await cookies();
    sessionCookieValue = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!sessionCookieValue) return null;
  const payload = verifySessionToken(sessionCookieValue);
  if (!payload) return null;

  const db = getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, payload.userId))
    .limit(1);

  if (!user) return null;

  return {
    id: user.id,
    githubId: user.githubId,
    githubLogin: user.githubLogin,
    avatarUrl: user.avatarUrl,
    roleFlags: user.roleFlags,
    authMethod: "session",
  };
}
