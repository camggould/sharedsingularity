import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { updateProjectSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const [updated] = await db
    .update(schema.projects)
    .set(parsed.data)
    .where(
      and(
        eq(schema.projects.id, id),
        eq(schema.projects.maintainerUserId, user.id)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Project not found or not owned by current user" },
      { status: 404 }
    );
  }

  return NextResponse.json({ project: updated });
}
