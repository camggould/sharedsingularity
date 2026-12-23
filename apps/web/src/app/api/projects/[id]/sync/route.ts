import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  fetchDefaultBranchHeadSha,
  fetchLabeledOpenIssues,
  getInstallationAccessToken,
} from "@/lib/github";
import { ingestLabeledIssue } from "@/lib/snapshots";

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

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, id),
        eq(schema.projects.maintainerUserId, user.id)
      )
    )
    .limit(1);

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let token: string | null = null;
  if (project.installationId) {
    const [inst] = await db
      .select()
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.id, project.installationId))
      .limit(1);
    if (inst) {
      token = await getInstallationAccessToken(inst.installationId);
    }
  }

  try {
    const [headSha, ghIssues] = await Promise.all([
      fetchDefaultBranchHeadSha(
        project.owner,
        project.repo,
        project.defaultBranch,
        token
      ),
      fetchLabeledOpenIssues(
        project.owner,
        project.repo,
        project.optInLabel,
        token
      ),
    ]);

    let synced = 0;
    let quarantined = 0;

    for (const ghIssue of ghIssues) {
      const labelNames = ghIssue.labels
        .map((l) => (typeof l === "string" ? l : l.name || ""))
        .filter(Boolean);

      const res = await ingestLabeledIssue(db, {
        projectId: project.id,
        githubIssueId: ghIssue.id,
        githubIssueNumber: ghIssue.number,
        url: ghIssue.html_url,
        title: ghIssue.title,
        rawBody: ghIssue.body ?? "",
        labels: labelNames,
        baseCommitSha: headSha,
        approvedByGithubId: user.githubId,
      });

      synced++;
      if (res.issue.state === "quarantined") quarantined++;
    }

    return NextResponse.json({
      ok: true,
      baseCommitSha: headSha,
      synced,
      quarantined,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "GitHub backfill sync failed",
      },
      { status: 502 }
    );
  }
}
