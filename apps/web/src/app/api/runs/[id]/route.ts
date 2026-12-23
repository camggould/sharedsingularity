import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { updateRunSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid run update", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const [row] = await db
    .select({
      run: schema.runs,
      lease: schema.leases,
    })
    .from(schema.runs)
    .innerJoin(schema.leases, eq(schema.runs.leaseId, schema.leases.id))
    .where(
      and(eq(schema.runs.id, id), eq(schema.leases.donorUserId, user.id))
    )
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }

  const now = new Date();
  const isTerminal =
    parsed.data.status === "completed" ||
    parsed.data.status === "failed" ||
    parsed.data.status === "aborted";

  const updated = await db.transaction(async (tx) => {
    const [updatedRun] = await tx
      .update(schema.runs)
      .set({
        status: parsed.data.status ?? row.run.status,
        providerSessionRef:
          parsed.data.providerSessionRef ?? row.run.providerSessionRef,
        estimatedQuotaDelta:
          parsed.data.estimatedQuotaDelta ?? row.run.estimatedQuotaDelta,
        prUrl: parsed.data.prUrl ?? row.run.prUrl,
        prState: parsed.data.prUrl ? "draft" : row.run.prState,
        errorSummary: parsed.data.errorSummary ?? row.run.errorSummary,
        finishedAt: isTerminal ? now : row.run.finishedAt,
      })
      .where(eq(schema.runs.id, row.run.id))
      .returning();

    // Update donor weekly consumption delta if newly reported
    const quotaIncrease =
      (parsed.data.estimatedQuotaDelta ?? row.run.estimatedQuotaDelta) -
      row.run.estimatedQuotaDelta;

    if (quotaIncrease > 0) {
      if (row.lease.allocationId) {
        await tx
          .update(schema.donorAllocations)
          .set({
            weeklyUsedValue: sql`${schema.donorAllocations.weeklyUsedValue} + ${quotaIncrease}`,
            updatedAt: now,
          })
          .where(eq(schema.donorAllocations.id, row.lease.allocationId));
      } else {
        await tx
          .update(schema.donorAllocations)
          .set({
            weeklyUsedValue: sql`${schema.donorAllocations.weeklyUsedValue} + ${quotaIncrease}`,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.donorAllocations.userId, user.id),
              eq(schema.donorAllocations.provider, row.run.provider)
            )
          );
      }
    }

    // If a PR URL was submitted, transition lease -> submitted & issue -> pr_submitted
    if (parsed.data.prUrl) {
      await tx
        .update(schema.leases)
        .set({ status: "submitted" })
        .where(eq(schema.leases.id, row.lease.id));

      await tx
        .update(schema.issues)
        .set({ state: "pr_submitted", updatedAt: now })
        .where(eq(schema.issues.id, row.lease.issueId));
    }

    return updatedRun;
  });

  return NextResponse.json({ run: updated });
}
