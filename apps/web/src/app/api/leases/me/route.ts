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
  const leaseRows = await db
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
    .where(eq(schema.leases.donorUserId, user.id))
    .orderBy(desc(schema.leases.claimedAt))
    .limit(50);

  const runRows = await db
    .select()
    .from(schema.runs)
    .innerJoin(schema.leases, eq(schema.runs.leaseId, schema.leases.id))
    .where(eq(schema.leases.donorUserId, user.id))
    .orderBy(desc(schema.runs.startedAt))
    .limit(50);

  const runsByLease = new Map<string, (typeof runRows)[number]["runs"][]>();
  for (const r of runRows) {
    const list = runsByLease.get(r.runs.leaseId) ?? [];
    list.push(r.runs);
    runsByLease.set(r.runs.leaseId, list);
  }

  return NextResponse.json({
    leases: leaseRows.map(({ lease, issue, project, snapshot }) => ({
      id: lease.id,
      status: lease.status,
      deprecated: lease.deprecated,
      expiresAt: lease.expiresAt,
      claimedAt: lease.claimedAt,
      releasedAt: lease.releasedAt,
      project: {
        id: project.id,
        owner: project.owner,
        repo: project.repo,
      },
      issue: {
        id: issue.id,
        githubIssueNumber: issue.githubIssueNumber,
        url: issue.url,
        title: snapshot.title,
        baseCommitSha: snapshot.baseCommitSha,
      },
      runs: runsByLease.get(lease.id) ?? [],
    })),
  });
}
