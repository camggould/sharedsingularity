import { NextRequest, NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const myProjects = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.maintainerUserId, user.id))
    .orderBy(desc(schema.projects.createdAt));

  if (myProjects.length === 0) {
    return NextResponse.json({ projects: [], quarantinedIssues: [], recentPrs: [] });
  }

  const projectIds = myProjects.map((p) => p.id);

  const allIssues = await db
    .select({
      issue: schema.issues,
      snapshot: schema.issueSnapshots,
    })
    .from(schema.issues)
    .leftJoin(
      schema.issueSnapshots,
      eq(schema.issues.latestSnapshotId, schema.issueSnapshots.id)
    )
    .where(inArray(schema.issues.projectId, projectIds))
    .orderBy(desc(schema.issues.updatedAt));

  const projectMap = new Map(myProjects.map((p) => [p.id, p]));

  const quarantinedIssues = allIssues
    .filter((row) => row.issue.state === "quarantined")
    .map((row) => {
      const proj = projectMap.get(row.issue.projectId);
      return {
        id: row.issue.id,
        projectId: row.issue.projectId,
        projectFullName: proj ? `${proj.owner}/${proj.repo}` : "",
        githubIssueNumber: row.issue.githubIssueNumber,
        url: row.issue.url,
        title: row.snapshot?.title ?? `Issue #${row.issue.githubIssueNumber}`,
        safetyStatus: row.snapshot?.safetyStatus ?? "flagged",
        safetyNotes: row.snapshot?.safetyNotes ?? "Edited after approval",
        capturedAt: row.snapshot?.capturedAt ?? row.issue.updatedAt,
      };
    });

  const issueIds = allIssues.map((row) => row.issue.id);
  const recentPrs =
    issueIds.length === 0
      ? []
      : await db
          .select({
            runId: schema.runs.id,
            prUrl: schema.runs.prUrl,
            prState: schema.runs.prState,
            provider: schema.runs.provider,
            startedAt: schema.runs.startedAt,
            issueNumber: schema.issues.githubIssueNumber,
            projectId: schema.issues.projectId,
            donorLogin: schema.users.githubLogin,
          })
          .from(schema.runs)
          .innerJoin(schema.leases, eq(schema.runs.leaseId, schema.leases.id))
          .innerJoin(schema.issues, eq(schema.leases.issueId, schema.issues.id))
          .innerJoin(schema.users, eq(schema.leases.donorUserId, schema.users.id))
          .where(inArray(schema.leases.issueId, issueIds))
          .orderBy(desc(schema.runs.startedAt))
          .limit(30);

  const issueCountsByProject = new Map<
    string,
    { open: number; claimed: number; quarantined: number; resolved: number }
  >();
  for (const row of allIssues) {
    const counts = issueCountsByProject.get(row.issue.projectId) ?? {
      open: 0,
      claimed: 0,
      quarantined: 0,
      resolved: 0,
    };
    if (row.issue.state === "open") counts.open++;
    else if (row.issue.state === "claimed" || row.issue.state === "pr_submitted")
      counts.claimed++;
    else if (row.issue.state === "quarantined") counts.quarantined++;
    else if (row.issue.state === "resolved") counts.resolved++;
    issueCountsByProject.set(row.issue.projectId, counts);
  }

  return NextResponse.json({
    projects: myProjects.map((p) => ({
      ...p,
      counts: issueCountsByProject.get(p.id) ?? {
        open: 0,
        claimed: 0,
        quarantined: 0,
        resolved: 0,
      },
    })),
    quarantinedIssues,
    recentPrs: recentPrs
      .filter((r) => Boolean(r.prUrl))
      .map((r) => {
        const proj = projectMap.get(r.projectId);
        return {
          ...r,
          projectFullName: proj ? `${proj.owner}/${proj.repo}` : "",
        };
      }),
  });
}
