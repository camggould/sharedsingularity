import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const rows = await db
    .select({
      subscription: schema.projectSubscriptions,
      project: schema.projects,
    })
    .from(schema.projectSubscriptions)
    .innerJoin(
      schema.projects,
      eq(schema.projectSubscriptions.projectId, schema.projects.id)
    )
    .where(eq(schema.projectSubscriptions.userId, user.id))
    .orderBy(desc(schema.projectSubscriptions.createdAt));

  return NextResponse.json({
    subscriptions: rows.map(({ subscription, project }) => ({
      id: subscription.id,
      projectId: project.id,
      owner: project.owner,
      repo: project.repo,
      primaryLanguage: project.primaryLanguage,
      weightPercent: subscription.weightPercent,
      maxTasksPerWeek: subscription.maxTasksPerWeek,
      createdAt: subscription.createdAt,
    })),
  });
}
