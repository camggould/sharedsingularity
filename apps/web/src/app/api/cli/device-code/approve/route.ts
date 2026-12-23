import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

const approveSchema = z.object({
  userCode: z.string().min(4).max(20),
});

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user || user.authMethod !== "session") {
    return NextResponse.json(
      { error: "Sign in via GitHub in the web app to approve a CLI device code." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid user code", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const normalized = parsed.data.userCode.trim().toUpperCase();
  const db = getDb();

  const [updated] = await db
    .update(schema.cliDeviceCodes)
    .set({
      status: "approved",
      userId: user.id,
    })
    .where(
      and(
        eq(schema.cliDeviceCodes.userCode, normalized),
        eq(schema.cliDeviceCodes.status, "pending"),
        gt(schema.cliDeviceCodes.expiresAt, new Date())
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Code not found, already used, or expired." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    userCode: updated.userCode,
    approvedFor: user.githubLogin,
  });
}
