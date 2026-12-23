import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  fetchDefaultBranchHeadSha,
  getInstallationAccessToken,
  verifyGitHubWebhookSignature,
} from "@/lib/github";
import {
  handlePullRequestWebhook,
  ingestLabeledIssue,
  invalidateIssueAvailability,
} from "@/lib/snapshots";

interface WebhookRepository {
  name: string;
  default_branch?: string;
  owner?: { login?: string };
}

interface WebhookIssue {
  id: number;
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  labels?: Array<{ name: string }>;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const event = request.headers.get("x-github-event");

  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[webhooks/github] Missing webhook secret configuration");
    return NextResponse.json(
      { error: "Webhook endpoint unavailable" },
      { status: 503 }
    );
  }

  if (!verifyGitHubWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 401 }
    );
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const db = getDb();

  // 1. GitHub App installation events
  if (event === "installation") {
    const action = payload.action as string | undefined;
    const inst = payload.installation as
      | { id: number; account?: { login?: string; type?: string } }
      | undefined;
    const sender = payload.sender as { id?: number } | undefined;

    if (inst?.id && action === "created") {
      let installedByUserId: string | null = null;
      if (sender?.id) {
        const [u] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.githubId, sender.id))
          .limit(1);
        installedByUserId = u?.id ?? null;
      }

      await db
        .insert(schema.githubInstallations)
        .values({
          installationId: inst.id,
          accountLogin: inst.account?.login ?? "unknown",
          accountType: inst.account?.type ?? "User",
          installedByUserId,
        })
        .onConflictDoUpdate({
          target: schema.githubInstallations.installationId,
          set: {
            accountLogin: inst.account?.login ?? "unknown",
            accountType: inst.account?.type ?? "User",
            ...(installedByUserId ? { installedByUserId } : {}),
          },
        });
    } else if (inst?.id && action === "deleted") {
      await db
        .delete(schema.githubInstallations)
        .where(eq(schema.githubInstallations.installationId, inst.id));
    }

    return NextResponse.json({ ok: true, event, action });
  }

  // 1b. GitHub App repository grant changes
  if (event === "installation_repositories") {
    const action = payload.action as string | undefined;
    const removed = (payload.repositories_removed as
      | Array<{ full_name?: string }>
      | undefined) ?? [];

    if (action === "removed" && removed.length > 0) {
      for (const r of removed) {
        const [owner, repoName] = (r.full_name ?? "").split("/");
        if (!owner || !repoName) continue;
        await db
          .update(schema.projects)
          .set({ syncEnabled: false })
          .where(
            and(
              eq(schema.projects.owner, owner),
              eq(schema.projects.repo, repoName)
            )
          );
      }
    }

    return NextResponse.json({ ok: true, event, action });
  }

  // 2. Pull request lifecycle events
  if (event === "pull_request") {
    const result = await handlePullRequestWebhook(
      db,
      payload as unknown as Parameters<typeof handlePullRequestWebhook>[1]
    );
    return NextResponse.json({ ok: true, event, ...result });
  }

  // 3. Issue opt-in labeling, editing, unlabeling, closing
  if (event === "issues") {
    const action = payload.action as string;
    const repo = payload.repository as WebhookRepository | undefined;
    const issue = payload.issue as WebhookIssue | undefined;
    const label = payload.label as { name?: string } | undefined;
    const sender = payload.sender as { id?: number } | undefined;
    const installation = payload.installation as { id?: number } | undefined;

    const owner = repo?.owner?.login;
    const repoName = repo?.name;
    if (!owner || !repoName || !issue) {
      return NextResponse.json({ ok: true, ignored: "incomplete_payload" });
    }

    const [project] = await db
      .select()
      .from(schema.projects)
      .where(
        and(eq(schema.projects.owner, owner), eq(schema.projects.repo, repoName))
      )
      .limit(1);

    if (!project || !project.syncEnabled || !project.isActive) {
      return NextResponse.json({ ok: true, ignored: "untracked_or_disabled_project" });
    }

    if (action === "labeled" && label?.name === project.optInLabel) {
      let baseCommitSha = (payload.base_commit_sha as string | undefined) ?? "";
      if (!baseCommitSha) {
        const token = installation?.id
          ? await getInstallationAccessToken(installation.id)
          : null;
        try {
          baseCommitSha = await fetchDefaultBranchHeadSha(
            project.owner,
            project.repo,
            project.defaultBranch,
            token
          );
        } catch {
          baseCommitSha = `unverified-${project.defaultBranch}`;
        }
      }

      const labels = (issue.labels ?? []).map((l) => l.name);
      const ingested = await ingestLabeledIssue(db, {
        projectId: project.id,
        githubIssueId: issue.id,
        githubIssueNumber: issue.number,
        url: issue.html_url,
        title: issue.title,
        rawBody: issue.body ?? "",
        labels,
        baseCommitSha,
        approvedByGithubId: sender?.id ?? null,
      });

      return NextResponse.json({
        ok: true,
        event,
        action,
        issueId: ingested.issue.id,
        state: ingested.issue.state,
        safetyStatus: ingested.snapshot.safetyStatus,
      });
    }

    if (action === "unlabeled" && label?.name === project.optInLabel) {
      await invalidateIssueAvailability(db, project.id, issue.number, "closed");
      return NextResponse.json({ ok: true, event, action, invalidated: true });
    }

    if (action === "edited") {
      // Any post-approval edit requires re-verification and deprecates active leases
      await invalidateIssueAvailability(db, project.id, issue.number, "quarantined");
      return NextResponse.json({ ok: true, event, action, deprecatedActiveLeases: true });
    }

    if (action === "closed") {
      await invalidateIssueAvailability(db, project.id, issue.number, "closed");
      return NextResponse.json({ ok: true, event, action, closed: true });
    }
  }

  return NextResponse.json({ ok: true, event, ignored: true });
}
