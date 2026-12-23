import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const tokens = await db
    .select({
      id: schema.cliTokens.id,
      label: schema.cliTokens.label,
      lastUsedAt: schema.cliTokens.lastUsedAt,
      revokedAt: schema.cliTokens.revokedAt,
      createdAt: schema.cliTokens.createdAt,
    })
    .from(schema.cliTokens)
    .where(eq(schema.cliTokens.userId, user.id))
    .orderBy(desc(schema.cliTokens.createdAt));

  return NextResponse.json({ tokens });
}
