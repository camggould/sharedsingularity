import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(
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
      lease: schema.leases,
      issue: schema.issues,
      project: schema.projects,
      snapshot: schema.issueSnapshots,
    })
    .from(schema.leases)
    .innerJoin(schema.issues, eq(schema.leases.issueId, schema.issues.id))
    .innerJoin(schema.projects, eq(schema.issues.projectId, schema.projects.id))
    .innerJoin(
      schema.issueSnapshots,
      eq(schema.leases.snapshotId, schema.issueSnapshots.id)
    )
    .where(
      and(eq(schema.leases.id, id), eq(schema.leases.donorUserId, user.id))
    )
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "Lease not found or unauthorized" },
      { status: 404 }
    );
  }

  if (row.lease.status !== "active") {
    return NextResponse.json(
      { error: `Lease is no longer active (status: ${row.lease.status})` },
      { status: 409 }
    );
  }

  if (row.lease.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "Lease has expired" }, { status: 410 });
  }

  return NextResponse.json({
    snapshot: {
      leaseId: row.lease.id,
      repoUrl: `https://github.com/${row.project.owner}/${row.project.repo}.git`,
      owner: row.project.owner,
      repo: row.project.repo,
      baseCommitSha: row.snapshot.baseCommitSha,
      issueNumber: row.issue.githubIssueNumber,
      title: row.snapshot.title,
      sanitizedBody: row.snapshot.sanitizedBody,
      testCommand: row.project.testCommand ?? undefined,
      guidelines: row.project.guidelinesMd ?? undefined,
      maxFiles: row.project.maxFiles ?? undefined,
      maxLines: row.project.maxLines ?? undefined,
      prMode: "draft" as const,
      deprecated: row.lease.deprecated,
      contentHash: row.snapshot.contentHash,
      expiresAt: row.lease.expiresAt,
    },
  });
}
