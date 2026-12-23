import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import {
  assertNoSecretFields,
  donorAllocationUpsertSchema,
} from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const allocations = await db
    .select()
    .from(schema.donorAllocations)
    .where(eq(schema.donorAllocations.userId, user.id))
    .orderBy(desc(schema.donorAllocations.updatedAt));

  return NextResponse.json({ allocations });
}

export async function PUT(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const secretRejection = assertNoSecretFields(body);
  if (secretRejection) {
    return NextResponse.json({ error: secretRejection }, { status: 400 });
  }

  const parsed = donorAllocationUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid allocation metadata", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const now = new Date();

  const [allocation] = await db
    .insert(schema.donorAllocations)
    .values({
      userId: user.id,
      provider: parsed.data.provider,
      quotaMode: parsed.data.quotaMode,
      weeklyLimitValue: parsed.data.weeklyLimitValue,
      resetWeekday: parsed.data.resetWeekday,
      isActive: parsed.data.isActive,
      periodStartAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.donorAllocations.userId, schema.donorAllocations.provider],
      set: {
        quotaMode: parsed.data.quotaMode,
        weeklyLimitValue: parsed.data.weeklyLimitValue,
        resetWeekday: parsed.data.resetWeekday,
        isActive: parsed.data.isActive,
        updatedAt: now,
      },
    })
    .returning();

  return NextResponse.json({ allocation });
}
