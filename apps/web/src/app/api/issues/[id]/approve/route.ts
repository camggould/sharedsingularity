import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();

  const [row] = await db
    .select({
      issue: schema.issues,
      project: schema.projects,
    })
    .from(schema.issues)
    .innerJoin(schema.projects, eq(schema.issues.projectId, schema.projects.id))
    .where(
      and(
        eq(schema.issues.id, id),
        eq(schema.projects.maintainerUserId, user.id)
      )
    )
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "Issue not found or you are not the project maintainer" },
      { status: 404 }
    );
  }

  const [updated] = await db
    .update(schema.issues)
    .set({
      state: "open",
      approvedByGithubId: user.githubId,
      updatedAt: new Date(),
    })
    .where(eq(schema.issues.id, row.issue.id))
    .returning();

  if (row.issue.latestSnapshotId) {
    await db
      .update(schema.issueSnapshots)
      .set({
        safetyStatus: "pass",
        safetyNotes: `Manually reviewed and approved by @${user.githubLogin}`,
      })
      .where(eq(schema.issueSnapshots.id, row.issue.latestSnapshotId));
  }

  return NextResponse.json({ ok: true, issue: updated });
}
