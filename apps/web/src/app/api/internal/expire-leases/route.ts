import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { expireStaleLeases } from "@/lib/leases";

async function handleExpire(request: NextRequest) {
  const configuredSecret =
    process.env.INTERNAL_CRON_SECRET || process.env.CRON_SECRET;
  if (!configuredSecret) {
    console.error("[internal/expire-leases] Missing cron secret configuration");
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  const provided =
    request.headers.get("x-cron-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    "";

  const a = Buffer.from(provided);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await expireStaleLeases(getDb());
  return NextResponse.json({ ok: true, ...result });
}

// Vercel Cron invokes GET with `Authorization: Bearer <CRON_SECRET>`
export async function GET(request: NextRequest) {
  return handleExpire(request);
}

// Self-hosted cron / webhook callers can invoke POST
export async function POST(request: NextRequest) {
  return handleExpire(request);
}
