import { and, eq } from "drizzle-orm";
import { createSanitizedSnapshot } from "@sharedsingularity/shared";
import { type Database, schema } from "@/db";
import { extractEffortTag, extractLeaseIdFromPrBody } from "./github";

export interface IngestIssueInput {
  projectId: string;
  githubIssueId: number;
  githubIssueNumber: number;
  url: string;
  title: string;
  rawBody: string;
  labels: string[];
  baseCommitSha: string;
  approvedByGithubId?: number | null;
}

/**
 * Captures an immutable, sanitized, commit-pinned snapshot of an opt-in GitHub issue.
 * Issues flagged or blocked by the prompt-injection scanner move into `quarantined`.
 */
export async function ingestLabeledIssue(db: Database, input: IngestIssueInput) {
  const snapshotData = createSanitizedSnapshot(
    input.title,
    input.rawBody,
    input.baseCommitSha
  );
  const nextState = snapshotData.safetyStatus === "pass" ? "open" : "quarantined";
  const effortTag = extractEffortTag(input.labels);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.issues)
      .where(
        and(
          eq(schema.issues.projectId, input.projectId),
          eq(schema.issues.githubIssueNumber, input.githubIssueNumber)
        )
      )
      .limit(1);

    let issueRow = existing;
    if (!issueRow) {
      const [inserted] = await tx
        .insert(schema.issues)
        .values({
          projectId: input.projectId,
          githubIssueNumber: input.githubIssueNumber,
          githubIssueId: input.githubIssueId,
          url: input.url,
          state: nextState,
          effortTag,
          labels: input.labels,
          approvedByGithubId: input.approvedByGithubId ?? null,
          updatedAt: new Date(),
        })
        .returning();
      issueRow = inserted;
    }

    const [snapshot] = await tx
      .insert(schema.issueSnapshots)
      .values({
        issueId: issueRow.id,
        title: snapshotData.title,
        sanitizedBody: snapshotData.sanitizedBody,
        baseCommitSha: input.baseCommitSha,
        safetyStatus: snapshotData.safetyStatus,
        safetyNotes: snapshotData.safetyNotes || null,
        contentHash: snapshotData.contentHash,
      })
      .returning();

    // Preserve claimed/pr_submitted only if not quarantined; otherwise update to open/quarantined
    const resolvedState =
      nextState === "quarantined"
        ? "quarantined"
        : existing?.state === "claimed" || existing?.state === "pr_submitted"
          ? existing.state
          : "open";

    const [updatedIssue] = await tx
      .update(schema.issues)
      .set({
        state: resolvedState,
        effortTag,
        labels: input.labels,
        approvedByGithubId: input.approvedByGithubId ?? issueRow.approvedByGithubId,
        latestSnapshotId: snapshot.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.issues.id, issueRow.id))
      .returning();

    return { issue: updatedIssue, snapshot };
  });
}

/**
 * Called when an issue is edited after approval, unlabeled, or closed.
 * Invalidates open availability and flags any active leases as deprecated.
 */
export async function invalidateIssueAvailability(
  db: Database,
  projectId: string,
  githubIssueNumber: number,
  targetState: "closed" | "quarantined"
) {
  return db.transaction(async (tx) => {
    const [issue] = await tx
      .select()
      .from(schema.issues)
      .where(
        and(
          eq(schema.issues.projectId, projectId),
          eq(schema.issues.githubIssueNumber, githubIssueNumber)
        )
      )
      .limit(1);

    if (!issue) return null;

    await tx
      .update(schema.leases)
      .set({ deprecated: true })
      .where(
        and(eq(schema.leases.issueId, issue.id), eq(schema.leases.status, "active"))
      );

    const [updated] = await tx
      .update(schema.issues)
      .set({
        state: targetState,
        updatedAt: new Date(),
      })
      .where(eq(schema.issues.id, issue.id))
      .returning();

    return updated;
  });
}

export interface PullRequestWebhookPayload {
  action: string;
  pull_request: {
    html_url: string;
    body?: string | null;
    draft?: boolean;
    merged?: boolean;
    state: string;
  };
}

/**
 * Matches incoming GitHub pull_request webhooks to runs & leases via PR URL or Lease-ID footer.
 */
export async function handlePullRequestWebhook(
  db: Database,
  payload: PullRequestWebhookPayload
) {
  const pr = payload.pull_request;
  const leaseIdFromBody = extractLeaseIdFromPrBody(pr.body);

  let prState: "draft" | "open" | "merged" | "closed" = "open";
  if (pr.merged) {
    prState = "merged";
  } else if (pr.state === "closed") {
    prState = "closed";
  } else if (pr.draft) {
    prState = "draft";
  }

  return db.transaction(async (tx) => {
    let matchedRun = null;

    const [byUrl] = await tx
      .select()
      .from(schema.runs)
      .where(eq(schema.runs.prUrl, pr.html_url))
      .limit(1);
    matchedRun = byUrl ?? null;

    if (!matchedRun && leaseIdFromBody) {
      const [byLease] = await tx
        .select()
        .from(schema.runs)
        .where(eq(schema.runs.leaseId, leaseIdFromBody))
        .limit(1);
      matchedRun = byLease ?? null;
    }

    const leaseId = matchedRun?.leaseId ?? leaseIdFromBody;
    if (!leaseId) return { matched: false as const };

    if (matchedRun) {
      await tx
        .update(schema.runs)
        .set({
          prUrl: pr.html_url,
          prState,
          status: prState === "merged" ? "completed" : matchedRun.status,
          finishedAt:
            prState === "merged" || prState === "closed"
              ? matchedRun.finishedAt ?? new Date()
              : matchedRun.finishedAt,
        })
        .where(eq(schema.runs.id, matchedRun.id));
    }

    const [lease] = await tx
      .select()
      .from(schema.leases)
      .where(eq(schema.leases.id, leaseId))
      .limit(1);

    if (!lease) return { matched: false as const };

    if (lease.status === "active") {
      await tx
        .update(schema.leases)
        .set({ status: "submitted" })
        .where(eq(schema.leases.id, lease.id));
    }

    const nextIssueState =
      prState === "merged"
        ? "resolved"
        : prState === "closed"
          ? "open"
          : "pr_submitted";

    await tx
      .update(schema.issues)
      .set({ state: nextIssueState, updatedAt: new Date() })
      .where(eq(schema.issues.id, lease.issueId));

    return { matched: true as const, leaseId: lease.id, prState };
  });
}
