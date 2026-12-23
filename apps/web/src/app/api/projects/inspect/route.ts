import { NextRequest, NextResponse } from "next/server";
import { eq, ilike, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  getGitHubAppInstallUrl,
  getInstallationAccessToken,
  getRepositoryInstallation,
  inspectGitHubRepository,
  isGitHubAppConfigured,
  listInstallationRepositories,
  parseGitHubRepoInput,
} from "@/lib/github";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawRepo = request.nextUrl.searchParams.get("repo") ?? "";
  const parsed = parseGitHubRepoInput(rawRepo);
  if (!parsed) {
    return NextResponse.json(
      {
        error:
          "Enter a valid GitHub repository slug (owner/repo) or URL (https://github.com/owner/repo).",
      },
      { status: 400 }
    );
  }

  const db = getDb();
  const appConfigured = isGitHubAppConfigured();
  let matchedInstallationId: number | null = null;
  let token: string | null = null;

  const requestedInstallId = Number.parseInt(
    request.nextUrl.searchParams.get("installationId") ?? "",
    10
  );

  if (appConfigured) {
    try {
      const repoInstall = await getRepositoryInstallation(
        parsed.owner,
        parsed.repo
      );
      if (repoInstall) {
        matchedInstallationId = repoInstall.id;
        token = await getInstallationAccessToken(repoInstall.id);
      } else {
        const userInstalls = await db
          .select()
          .from(schema.githubInstallations)
          .where(
            or(
              eq(schema.githubInstallations.installedByUserId, user.id),
              ilike(schema.githubInstallations.accountLogin, user.githubLogin),
              ilike(schema.githubInstallations.accountLogin, parsed.owner)
            )
          );

        if (
          Number.isFinite(requestedInstallId) &&
          userInstalls.some((i) => i.installationId === requestedInstallId)
        ) {
          matchedInstallationId = requestedInstallId;
          token = await getInstallationAccessToken(requestedInstallId);
        } else {
          for (const inst of userInstalls) {
            const repos = await listInstallationRepositories(inst.installationId);
            const match = repos.find(
              (r) =>
                r.owner.toLowerCase() === parsed.owner.toLowerCase() &&
                r.repo.toLowerCase() === parsed.repo.toLowerCase()
            );
            if (match) {
              matchedInstallationId = inst.installationId;
              token = await getInstallationAccessToken(inst.installationId);
              break;
            }
          }
        }
      }
    } catch (err) {
      console.error("[projects/inspect] installation lookup failed:", err);
    }
  }

  try {
    const inspection = await inspectGitHubRepository(
      parsed.owner,
      parsed.repo,
      token
    );
    return NextResponse.json({
      inspection,
      installationId: matchedInstallationId,
      appInstalled: Boolean(matchedInstallationId),
      githubAppConfigured: appConfigured,
      appInstallUrl: getGitHubAppInstallUrl(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to inspect repository on GitHub.",
      },
      { status: 502 }
    );
  }
}
