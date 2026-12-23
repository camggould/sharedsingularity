import { NextRequest, NextResponse } from "next/server";
import { createLeaseSchema } from "@sharedsingularity/shared";
import { getDb } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { claimIssueLease, LeaseError } from "@/lib/leases";

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createLeaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lease request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const lease = await claimIssueLease(getDb(), {
      issueId: parsed.data.issueId,
      donorUserId: user.id,
      allocationId: parsed.data.allocationId,
      ttlMinutes: parsed.data.ttlMinutes,
    });
    return NextResponse.json({ lease }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof LeaseError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    throw err;
  }
}
