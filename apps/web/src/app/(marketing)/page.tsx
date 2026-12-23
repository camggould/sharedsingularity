import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { isComingSoonMode } from "@/lib/coming-soon";
import {
  LandingInteractive,
  type PublicProjectPreview,
} from "@/components/LandingInteractive";

export default async function LandingPage() {
  const comingSoon = isComingSoonMode();
  if (comingSoon) {
    return (
      <LandingInteractive
        projects={[]}
        isSignedIn={false}
        comingSoon={true}
      />
    );
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const isSignedIn = Boolean(raw && verifySessionToken(raw));

  let previews: PublicProjectPreview[] = [];
  try {
    const db = getDb();
    const activeProjects = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.isActive, true))
      .limit(6);

    const openIssues = await db
      .select({ projectId: schema.issues.projectId })
      .from(schema.issues)
      .where(eq(schema.issues.state, "open"));

    const counts = new Map<string, number>();
    for (const row of openIssues) {
      counts.set(row.projectId, (counts.get(row.projectId) ?? 0) + 1);
    }

    previews = activeProjects.map((p) => ({
      owner: p.owner,
      repo: p.repo,
      description: p.description,
      primaryLanguage: p.primaryLanguage,
      testCommand: p.testCommand,
      openCount: counts.get(p.id) ?? 0,
    }));
  } catch {
    previews = [];
  }

  return (
    <LandingInteractive
      projects={previews}
      isSignedIn={isSignedIn}
      comingSoon={false}
    />
  );
}
