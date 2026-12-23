import { NextRequest, NextResponse } from "next/server";
import { eq, ilike, or } from "drizzle-orm";
import { registerProjectSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { isDevAuthBypassEnabled } from "@/lib/env";
import {
  fetchDefaultBranchHeadSha,
  fetchLabeledOpenIssues,
  getGitHubAppInstallUrl,
  getInstallationAccessToken,
  getRepositoryInstallation,
  isGitHubAppConfigured,
  listInstallationRepositories,
  verifyRepoMaintainerAccess,
} from "@/lib/github";
import { ingestLabeledIssue } from "@/lib/snapshots";

export async function POST(request: NextRequest) {
  try {
    return await handleRegisterProject(request);
  } catch (err: unknown) {
    console.error("[projects] Unhandled POST error:", err);
    return NextResponse.json(
      { error: "Failed to register repository. Check server logs." },
      { status: 500 }
    );
  }
}

async function handleRegisterProject(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = registerProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const owner = parsed.data.owner.trim();
  const repo = parsed.data.repo.trim();
  const appConfigured = isGitHubAppConfigured();
  const requireGitHubVerification = appConfigured || !isDevAuthBypassEnabled();

  let installationUuid: string | null = null;
  let installationToken: string | null = null;

  if (appConfigured) {
    // 1. Authoritative check directly against GitHub: is the App installed on owner/repo?
    const repoInstall = await getRepositoryInstallation(owner, repo);
    if (repoInstall) {
      const [upserted] = await db
        .insert(schema.githubInstallations)
        .values({
          installationId: repoInstall.id,
          accountLogin: repoInstall.accountLogin,
          accountType: repoInstall.accountType,
          installedByUserId:
            repoInstall.accountLogin.toLowerCase() ===
            user.githubLogin.toLowerCase()
              ? user.id
              : null,
        })
        .onConflictDoUpdate({
          target: schema.githubInstallations.installationId,
          set: {
            accountLogin: repoInstall.accountLogin,
            accountType: repoInstall.accountType,
          },
        })
        .returning();

      installationUuid = upserted.id;
      installationToken = await getInstallationAccessToken(repoInstall.id);
    } else {
      // 2. Fallback to locally recorded installations (owner or user)
      const userInstalls = await db
        .select()
        .from(schema.githubInstallations)
        .where(
          or(
            eq(schema.githubInstallations.installedByUserId, user.id),
            ilike(schema.githubInstallations.accountLogin, user.githubLogin),
            ilike(schema.githubInstallations.accountLogin, owner)
          )
        );

      let matchedInstall = parsed.data.installationId
        ? userInstalls.find(
            (i) => i.installationId === parsed.data.installationId
          ) ?? null
        : null;

      if (!matchedInstall) {
        for (const inst of userInstalls) {
          const repos = await listInstallationRepositories(inst.installationId);
          if (
            repos.some(
              (r) =>
                r.owner.toLowerCase() === owner.toLowerCase() &&
                r.repo.toLowerCase() === repo.toLowerCase()
            )
          ) {
            matchedInstall = inst;
            break;
          }
        }
      }

      if (matchedInstall) {
        installationUuid = matchedInstall.id;
        installationToken = await getInstallationAccessToken(
          matchedInstall.installationId
        );
      }
    }
  } else if (parsed.data.installationId) {
    const [inst] = await db
      .select()
      .from(schema.githubInstallations)
      .where(
        eq(schema.githubInstallations.installationId, parsed.data.installationId)
      )
      .limit(1);
    installationUuid = inst?.id ?? null;
  }

  if (requireGitHubVerification) {
    if (!appConfigured) {
      console.error("[projects] Missing GitHub App credentials in production");
      return NextResponse.json(
        { error: "GitHub App integration is temporarily unavailable." },
        { status: 503 }
      );
    }

    if (!installationToken) {
      console.error(
        `[projects] Missing installation token for ${owner}/${repo} (installationUuid=${installationUuid ?? "none"})`
      );
      return NextResponse.json(
        {
          error: installationUuid
            ? `GitHub App authentication failed for ${owner}/${repo}. Re-check the GitHub App private key or re-install the app on this repository.`
            : `Install the GitHub App on ${owner}/${repo} first to verify repository ownership.`,
          appInstallUrl: getGitHubAppInstallUrl(),
        },
        { status: 403 }
      );
    }

    const access = await verifyRepoMaintainerAccess(
      owner,
      repo,
      user.githubLogin,
      installationToken
    );
    if (!access.ok) {
      return NextResponse.json(
        {
          error:
            access.reason ||
            `Maintainer permission on ${owner}/${repo} could not be verified.`,
        },
        { status: 403 }
      );
    }
  }

  try {
    const [project] = await db
      .insert(schema.projects)
      .values({
        installationId: installationUuid,
        maintainerUserId: user.id,
        owner,
        repo,
        description: parsed.data.description ?? null,
        license: parsed.data.license ?? null,
        defaultBranch: parsed.data.defaultBranch,
        primaryLanguage: parsed.data.primaryLanguage ?? null,
        topics: parsed.data.topics,
        optInLabel: parsed.data.optInLabel,
        testCommand: parsed.data.testCommand ?? null,
        maxFiles: parsed.data.maxFiles ?? null,
        maxLines: parsed.data.maxLines ?? null,
        guidelinesMd: parsed.data.guidelinesMd ?? null,
        syncEnabled: parsed.data.syncEnabled,
        isActive: true,
      })
      .returning();

    // Ensure user carries maintainer role flag
    if (!user.roleFlags.includes("maintainer")) {
      await db
        .update(schema.users)
        .set({ roleFlags: [...user.roleFlags, "maintainer"] })
        .where(eq(schema.users.id, user.id));
    }

    // Auto-backfill open labeled issues on registration (non-fatal if GitHub is unreachable)
    let initialSync: {
      synced: number;
      quarantined: number;
      baseCommitSha?: string;
      warning?: string;
    } | null = null;

    if (parsed.data.autoSync) {
      try {
        const [headSha, ghIssues] = await Promise.all([
          fetchDefaultBranchHeadSha(
            project.owner,
            project.repo,
            project.defaultBranch,
            installationToken
          ),
          fetchLabeledOpenIssues(
            project.owner,
            project.repo,
            project.optInLabel,
            installationToken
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

        initialSync = { synced, quarantined, baseCommitSha: headSha };
      } catch (syncErr: unknown) {
        initialSync = {
          synced: 0,
          quarantined: 0,
          warning:
            syncErr instanceof Error
              ? syncErr.message
              : "Initial backfill skipped; click Sync Now once ready.",
        };
      }
    }

    return NextResponse.json({ project, initialSync }, { status: 201 });
  } catch (err: unknown) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "This repository is already registered." },
        { status: 409 }
      );
    }
    console.error("[projects] POST failed:", err);
    return NextResponse.json(
      { error: "Failed to register repository. Please try again." },
      { status: 500 }
    );
  }
}
