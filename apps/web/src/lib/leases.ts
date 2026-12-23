import { and, eq, lt, sql } from "drizzle-orm";
import {
  DEFAULT_LEASE_TTL_MINUTES,
  MAX_CONCURRENT_ACTIVE_LEASES_PER_DONOR,
} from "@sharedsingularity/shared";
import { type Database, schema } from "@/db";

export class LeaseError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "LeaseError";
  }
}

export interface ClaimLeaseParams {
  issueId: string;
  donorUserId: string;
  allocationId?: string;
  ttlMinutes?: number;
}

/**
 * Atomically claims an open issue snapshot for a donor with row-level locking
 * (`FOR UPDATE`) and a database partial unique index protecting against race conditions.
 */
export async function claimIssueLease(db: Database, params: ClaimLeaseParams) {
  const ttlMinutes = params.ttlMinutes ?? DEFAULT_LEASE_TTL_MINUTES;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  try {
    return await db.transaction(async (tx) => {
      // 1. Lock the target issue row so concurrent claims serialize cleanly
      const [issue] = await tx
        .select()
        .from(schema.issues)
        .where(eq(schema.issues.id, params.issueId))
        .for("update")
        .limit(1);

      if (!issue) {
        throw new LeaseError(404, "issue_not_found", "Issue not found.");
      }

      // 2. Expire any stale active lease on this issue inline
      const expiredOnIssue = await tx
        .update(schema.leases)
        .set({ status: "expired", releasedAt: now })
        .where(
          and(
            eq(schema.leases.issueId, issue.id),
            eq(schema.leases.status, "active"),
            lt(schema.leases.expiresAt, now)
          )
        )
        .returning();

      let currentState = issue.state;
      if (expiredOnIssue.length > 0 && currentState === "claimed") {
        currentState = "open";
      }

      if (currentState === "quarantined") {
        throw new LeaseError(
          423,
          "issue_quarantined",
          "Issue is quarantined pending maintainer safety review."
        );
      }

      if (currentState !== "open") {
        throw new LeaseError(
          409,
          "issue_already_leased",
          `Issue cannot be claimed while in state "${currentState}".`
        );
      }

      if (!issue.latestSnapshotId) {
        throw new LeaseError(
          409,
          "missing_snapshot",
          "Issue does not have an approved immutable snapshot yet."
        );
      }

      // 3. Enforce concurrent active lease cap per donor
      const activeDonorLeases = await tx
        .select({ id: schema.leases.id })
        .from(schema.leases)
        .where(
          and(
            eq(schema.leases.donorUserId, params.donorUserId),
            eq(schema.leases.status, "active")
          )
        );

      if (activeDonorLeases.length >= MAX_CONCURRENT_ACTIVE_LEASES_PER_DONOR) {
        throw new LeaseError(
          429,
          "concurrent_lease_limit",
          `You already have ${MAX_CONCURRENT_ACTIVE_LEASES_PER_DONOR} active leases. Complete or release one first.`
        );
      }

      // 4. Optional allocation validation & rolling weekly quota check
      let resolvedAllocationId: string | null = null;
      if (params.allocationId) {
        const [allocation] = await tx
          .select()
          .from(schema.donorAllocations)
          .where(
            and(
              eq(schema.donorAllocations.id, params.allocationId),
              eq(schema.donorAllocations.userId, params.donorUserId)
            )
          )
          .limit(1);

        if (!allocation || !allocation.isActive) {
          throw new LeaseError(
            400,
            "invalid_allocation",
            "Selected provider allocation is missing or inactive."
          );
        }

        const weekMs = 7 * 24 * 60 * 60 * 1000;
        let used = allocation.weeklyUsedValue;
        if (now.getTime() - allocation.periodStartAt.getTime() >= weekMs) {
          used = 0;
          await tx
            .update(schema.donorAllocations)
            .set({ weeklyUsedValue: 0, periodStartAt: now, updatedAt: now })
            .where(eq(schema.donorAllocations.id, allocation.id));
        }

        if (used >= allocation.weeklyLimitValue) {
          throw new LeaseError(
            429,
            "quota_limit_reached",
            `Weekly quota limit (${allocation.weeklyLimitValue}) reached for ${allocation.provider}.`
          );
        }

        resolvedAllocationId = allocation.id;
      }

      // 5. Insert active lease (enforced by partial unique index `leases_one_active_per_issue`)
      const [lease] = await tx
        .insert(schema.leases)
        .values({
          issueId: issue.id,
          snapshotId: issue.latestSnapshotId,
          donorUserId: params.donorUserId,
          allocationId: resolvedAllocationId,
          status: "active",
          expiresAt,
          claimedAt: now,
        })
        .returning();

      await tx
        .update(schema.issues)
        .set({ state: "claimed", updatedAt: now })
        .where(eq(schema.issues.id, issue.id));

      return lease;
    });
  } catch (err: unknown) {
    if (err instanceof LeaseError) throw err;
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      throw new LeaseError(
        409,
        "issue_already_leased",
        "Another donor just claimed this issue."
      );
    }
    throw err;
  }
}

export async function releaseLease(
  db: Database,
  leaseId: string,
  donorUserId: string
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [lease] = await tx
      .select()
      .from(schema.leases)
      .where(
        and(
          eq(schema.leases.id, leaseId),
          eq(schema.leases.donorUserId, donorUserId)
        )
      )
      .for("update")
      .limit(1);

    if (!lease) {
      throw new LeaseError(404, "lease_not_found", "Lease not found.");
    }

    if (lease.status !== "active") {
      throw new LeaseError(
        409,
        "lease_not_active",
        `Lease is already "${lease.status}".`
      );
    }

    const [updatedLease] = await tx
      .update(schema.leases)
      .set({ status: "released", releasedAt: now })
      .where(eq(schema.leases.id, lease.id))
      .returning();

    await tx
      .update(schema.issues)
      .set({ state: "open", updatedAt: now })
      .where(
        and(eq(schema.issues.id, lease.issueId), eq(schema.issues.state, "claimed"))
      );

    return updatedLease;
  });
}

export async function expireStaleLeases(db: Database, now = new Date()) {
  return db.transaction(async (tx) => {
    const expired = await tx
      .update(schema.leases)
      .set({ status: "expired", releasedAt: now })
      .where(
        and(
          eq(schema.leases.status, "active"),
          lt(schema.leases.expiresAt, now)
        )
      )
      .returning();

    if (expired.length === 0) {
      return { expiredCount: 0, reopenedIssueIds: [] as string[] };
    }

    const issueIds = Array.from(new Set(expired.map((l) => l.issueId)));
    const reopened = await tx
      .update(schema.issues)
      .set({ state: "open", updatedAt: now })
      .where(
        and(
          sql`${schema.issues.id} = ANY(${issueIds}::uuid[])`,
          eq(schema.issues.state, "claimed")
        )
      )
      .returning({ id: schema.issues.id });

    return {
      expiredCount: expired.length,
      reopenedIssueIds: reopened.map((r) => r.id),
    };
  });
}
