import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { generateOpaqueToken, generateUserCode, sha256Hex } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";

const DEVICE_CODE_TTL_SECONDS = 600; // 10 minutes

export async function POST() {
  const db = getDb();
  const deviceCode = generateOpaqueToken("dc");
  const userCode = generateUserCode();
  const expiresAt = new Date(Date.now() + DEVICE_CODE_TTL_SECONDS * 1000);

  await db.insert(schema.cliDeviceCodes).values({
    deviceCodeHash: sha256Hex(deviceCode),
    userCode,
    status: "pending",
    expiresAt,
  });

  return NextResponse.json({
    deviceCode,
    userCode,
    verificationUri: `${getAppUrl()}/cli/authorize?code=${encodeURIComponent(userCode)}`,
    expiresIn: DEVICE_CODE_TTL_SECONDS,
    interval: 3,
  });
}
