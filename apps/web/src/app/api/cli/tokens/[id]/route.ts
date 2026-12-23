import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();

  const [revoked] = await db
    .update(schema.cliTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.cliTokens.id, id), eq(schema.cliTokens.userId, user.id)))
    .returning();

  if (!revoked) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: revoked.id, revokedAt: revoked.revokedAt });
}
