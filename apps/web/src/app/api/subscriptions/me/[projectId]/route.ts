import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { projectSubscriptionUpsertSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { projectId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = projectSubscriptionUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid subscription payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [subscription] = await db
    .insert(schema.projectSubscriptions)
    .values({
      userId: user.id,
      projectId,
      weightPercent: parsed.data.weightPercent,
      maxTasksPerWeek: parsed.data.maxTasksPerWeek ?? null,
    })
    .onConflictDoUpdate({
      target: [
        schema.projectSubscriptions.userId,
        schema.projectSubscriptions.projectId,
      ],
      set: {
        weightPercent: parsed.data.weightPercent,
        maxTasksPerWeek: parsed.data.maxTasksPerWeek ?? null,
      },
    })
    .returning();

  return NextResponse.json({ subscription });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { projectId } = await context.params;
  const db = getDb();

  await db
    .delete(schema.projectSubscriptions)
    .where(
      and(
        eq(schema.projectSubscriptions.userId, user.id),
        eq(schema.projectSubscriptions.projectId, projectId)
      )
    );

  return NextResponse.json({ ok: true });
}
