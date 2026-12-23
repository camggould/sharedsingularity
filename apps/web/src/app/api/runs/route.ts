import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { createRunSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid run payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const [lease] = await db
    .select()
    .from(schema.leases)
    .where(
      and(
        eq(schema.leases.id, parsed.data.leaseId),
        eq(schema.leases.donorUserId, user.id)
      )
    )
    .limit(1);

  if (!lease) {
    return NextResponse.json({ error: "Lease not found" }, { status: 404 });
  }

  if (lease.status !== "active") {
    return NextResponse.json(
      { error: `Cannot start run for lease in state "${lease.status}"` },
      { status: 409 }
    );
  }

  const [run] = await db
    .insert(schema.runs)
    .values({
      leaseId: lease.id,
      provider: parsed.data.provider,
      providerSessionRef: parsed.data.providerSessionRef ?? null,
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  return NextResponse.json({ run }, { status: 201 });
}
