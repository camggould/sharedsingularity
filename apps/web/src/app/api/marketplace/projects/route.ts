import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, isNotNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const language = searchParams.get("language")?.trim();
  const topic = searchParams.get("topic")?.trim();
  const q = searchParams.get("q")?.trim();
  const hasTests = searchParams.get("has_tests")?.trim();
  const effort = searchParams.get("effort")?.trim();
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = 24;

  const db = getDb();
  const conditions = [eq(schema.projects.isActive, true)];

  if (language) {
    conditions.push(ilike(schema.projects.primaryLanguage, language));
  }
  if (topic) {
    conditions.push(sql`${topic} = ANY(${schema.projects.topics})`);
  }
  if (hasTests === "yes" || hasTests === "true") {
    conditions.push(isNotNull(schema.projects.testCommand));
  }
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(schema.projects.owner, pattern),
        ilike(schema.projects.repo, pattern),
        ilike(schema.projects.description, pattern)
      )!
    );
  }

  const projectRows = await db
    .select()
    .from(schema.projects)
    .where(and(...conditions))
    .orderBy(desc(schema.projects.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const issueRows = await db
    .select({
      projectId: schema.issues.projectId,
      state: schema.issues.state,
      effortTag: schema.issues.effortTag,
    })
    .from(schema.issues);

  const statsMap = new Map<
    string,
    { openCount: number; claimedCount: number; resolvedCount: number; efforts: Set<string> }
  >();
  for (const row of issueRows) {
    const entry = statsMap.get(row.projectId) ?? {
      openCount: 0,
      claimedCount: 0,
      resolvedCount: 0,
      efforts: new Set<string>(),
    };
    if (row.state === "open") {
      entry.openCount++;
      if (row.effortTag) entry.efforts.add(row.effortTag);
    } else if (row.state === "claimed" || row.state === "pr_submitted") {
      entry.claimedCount++;
    } else if (row.state === "resolved") {
      entry.resolvedCount++;
    }
    statsMap.set(row.projectId, entry);
  }

  let enriched = projectRows.map((p) => {
    const stats = statsMap.get(p.id);
    return {
      ...p,
      openIssueCount: stats?.openCount ?? 0,
      claimedIssueCount: stats?.claimedCount ?? 0,
      resolvedIssueCount: stats?.resolvedCount ?? 0,
      availableEfforts: Array.from(stats?.efforts ?? []),
      hasTestCommand: Boolean(p.testCommand && p.testCommand.trim().length > 0),
    };
  });

  if (effort) {
    enriched = enriched.filter((p) => p.availableEfforts.includes(effort));
  }

  return NextResponse.json({
    projects: enriched,
    page,
    pageSize,
  });
}
