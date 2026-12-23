import { NextRequest, NextResponse } from "next/server";
import { eq, ilike, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  getGitHubAppInstallUrl,
  getInstallationAccessToken,
  getInstallationDetails,
  isGitHubAppConfigured,
  listInstallationRepositories,
  verifyRepoMaintainerAccess,
  type InstallationRepoSummary,
} from "@/lib/github";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const appConfigured = isGitHubAppConfigured();
  const appInstallUrl = getGitHubAppInstallUrl();

  // If returning from GitHub App setup callback (?installation_id=12345), verify and link it.
  const rawInstallId = request.nextUrl.searchParams.get("installation_id");
  if (rawInstallId && appConfigured) {
    const parsedInstallId = Number.parseInt(rawInstallId, 10);
    if (Number.isFinite(parsedInstallId) && parsedInstallId > 0) {
      const details = await getInstallationDetails(parsedInstallId);
      if (details) {
        let canLink =
          details.accountLogin.toLowerCase() === user.githubLogin.toLowerCase();

        // For Org installations, confirm the user has maintainer access on at least one granted repo
        if (!canLink) {
          const token = await getInstallationAccessToken(parsedInstallId);
          if (token) {
            const repos = await listInstallationRepositories(parsedInstallId);
            for (const r of repos.slice(0, 10)) {
              const check = await verifyRepoMaintainerAccess(
                r.owner,
                r.repo,
                user.githubLogin,
                token
              );
              if (check.ok) {
                canLink = true;
                break;
              }
            }
          }
        }

        if (canLink) {
          await db
            .insert(schema.githubInstallations)
            .values({
              installationId: details.id,
              accountLogin: details.accountLogin,
              accountType: details.accountType,
              installedByUserId: user.id,
            })
            .onConflictDoUpdate({
              target: schema.githubInstallations.installationId,
              set: {
                accountLogin: details.accountLogin,
                accountType: details.accountType,
                installedByUserId: user.id,
              },
            });
        }
      }
    }
  }

  const installations = await db
    .select()
    .from(schema.githubInstallations)
    .where(
      or(
        eq(schema.githubInstallations.installedByUserId, user.id),
        ilike(schema.githubInstallations.accountLogin, user.githubLogin)
      )
    );

  const existingProjects = await db
    .select({ owner: schema.projects.owner, repo: schema.projects.repo })
    .from(schema.projects);
  const registeredSet = new Set(
    existingProjects.map((p) => `${p.owner.toLowerCase()}/${p.repo.toLowerCase()}`)
  );

  const repositories: Array<
    InstallationRepoSummary & { alreadyRegistered: boolean }
  > = [];

  if (appConfigured) {
    const repoLists = await Promise.all(
      installations.map((inst) =>
        listInstallationRepositories(inst.installationId)
      )
    );
    for (const list of repoLists) {
      for (const r of list) {
        repositories.push({
          ...r,
          alreadyRegistered: registeredSet.has(r.fullName.toLowerCase()),
        });
      }
    }
  }

  return NextResponse.json({
    githubAppConfigured: appConfigured,
    appInstallUrl,
    installations: installations.map((i) => ({
      id: i.id,
      installationId: i.installationId,
      accountLogin: i.accountLogin,
      accountType: i.accountType,
    })),
    repositories,
  });
}
