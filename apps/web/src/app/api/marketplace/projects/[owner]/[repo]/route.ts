import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { sortIssuesByPriority } from "@/lib/github";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ owner: string; repo: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { owner, repo } = await context.params;
  const db = getDb();

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.owner, owner),
        eq(schema.projects.repo, repo),
        eq(schema.projects.isActive, true)
      )
    )
    .limit(1);

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const issueRows = await db
    .select({
      issue: schema.issues,
      snapshot: schema.issueSnapshots,
    })
    .from(schema.issues)
    .leftJoin(
      schema.issueSnapshots,
      eq(schema.issues.latestSnapshotId, schema.issueSnapshots.id)
    )
    .where(eq(schema.issues.projectId, project.id))
    .orderBy(desc(schema.issues.updatedAt));

  const recentPrs = await db
    .select({
      runId: schema.runs.id,
      prUrl: schema.runs.prUrl,
      prState: schema.runs.prState,
      provider: schema.runs.provider,
      finishedAt: schema.runs.finishedAt,
      startedAt: schema.runs.startedAt,
      issueNumber: schema.issues.githubIssueNumber,
      donorLogin: schema.users.githubLogin,
    })
    .from(schema.runs)
    .innerJoin(schema.leases, eq(schema.runs.leaseId, schema.leases.id))
    .innerJoin(schema.issues, eq(schema.leases.issueId, schema.issues.id))
    .innerJoin(schema.users, eq(schema.leases.donorUserId, schema.users.id))
    .where(eq(schema.issues.projectId, project.id))
    .orderBy(desc(schema.runs.startedAt))
    .limit(15);

  const mappedIssues = sortIssuesByPriority(
    issueRows.map(({ issue, snapshot }) => ({
      id: issue.id,
      githubIssueNumber: issue.githubIssueNumber,
      url: issue.url,
      state: issue.state,
      effortTag: issue.effortTag,
      labels: issue.labels,
      updatedAt: issue.updatedAt,
      snapshot: snapshot
        ? {
            id: snapshot.id,
            title: snapshot.title,
            sanitizedBody: snapshot.sanitizedBody,
            baseCommitSha: snapshot.baseCommitSha,
            safetyStatus: snapshot.safetyStatus,
            safetyNotes: snapshot.safetyNotes,
            contentHash: snapshot.contentHash,
            capturedAt: snapshot.capturedAt,
          }
        : null,
    }))
  );

  return NextResponse.json({
    project,
    issues: mappedIssues,
    recentPrs: recentPrs.filter((r) => Boolean(r.prUrl)),
  });
}
