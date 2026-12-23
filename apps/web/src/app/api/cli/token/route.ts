import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { deviceCodeTokenRequestSchema } from "@sharedsingularity/shared";
import { getDb, schema } from "@/db";
import { generateOpaqueToken, sha256Hex } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = deviceCodeTokenRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  const deviceCodeHash = sha256Hex(parsed.data.deviceCode);

  const [record] = await db
    .select()
    .from(schema.cliDeviceCodes)
    .where(eq(schema.cliDeviceCodes.deviceCodeHash, deviceCodeHash))
    .limit(1);

  if (!record) {
    return NextResponse.json({ error: "invalid_device_code" }, { status: 400 });
  }

  if (record.expiresAt.getTime() < Date.now()) {
    await db
      .update(schema.cliDeviceCodes)
      .set({ status: "expired" })
      .where(eq(schema.cliDeviceCodes.id, record.id));
    return NextResponse.json({ error: "expired_token" }, { status: 400 });
  }

  if (record.status === "pending") {
    return NextResponse.json({ error: "authorization_pending" }, { status: 202 });
  }

  if (record.status !== "approved" || !record.userId) {
    return NextResponse.json({ error: "already_consumed" }, { status: 400 });
  }

  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, record.userId))
    .limit(1);

  if (!user) {
    return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  }

  const rawCliToken = generateOpaqueToken("qp");

  await db.transaction(async (tx) => {
    await tx
      .update(schema.cliDeviceCodes)
      .set({ status: "consumed" })
      .where(eq(schema.cliDeviceCodes.id, record.id));

    await tx.insert(schema.cliTokens).values({
      userId: user.id,
      tokenHash: sha256Hex(rawCliToken),
      label: parsed.data.label,
    });
  });

  return NextResponse.json({
    token: rawCliToken,
    user: {
      id: user.id,
      githubLogin: user.githubLogin,
    },
  });
}
