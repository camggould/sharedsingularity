import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { claimIssueLease, expireStaleLeases } from "./leases";

/**
 * Helper to create a minimal mock Drizzle transaction matching the chained query shapes
 * used in `claimIssueLease` and `expireStaleLeases`.
 */
function createMockDb(txImpl: Record<string, unknown>): Database {
  return {
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txImpl),
  } as unknown as Database;
}

describe("transactional lease engine", () => {
  it("rejects claiming a quarantined issue with 423 Locked", async () => {
    const db = createMockDb({
      select: () => ({
        from: () => ({
          where: () => ({
            for: () => ({
              limit: async () => [
                {
                  id: "issue-1",
                  state: "quarantined",
                  latestSnapshotId: "snap-1",
                },
              ],
            }),
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [],
          }),
        }),
      }),
    });

    await expect(
      claimIssueLease(db, { issueId: "issue-1", donorUserId: "user-1" })
    ).rejects.toMatchObject({
      statusCode: 423,
      code: "issue_quarantined",
    });
  });

  it("maps PostgreSQL unique index race (23505) to 409 Conflict", async () => {
    let selectCalls = 0;
    const db = createMockDb({
      select: () => ({
        from: () => ({
          where: () => {
            selectCalls++;
            if (selectCalls === 1) {
              return {
                for: () => ({
                  limit: async () => [
                    {
                      id: "issue-1",
                      state: "open",
                      latestSnapshotId: "snap-1",
                    },
                  ],
                }),
              };
            }
            // Active donor leases check returns 0 active leases
            return Promise.resolve([]);
          },
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [],
          }),
        }),
      }),
      insert: () => ({
        values: () => ({
          returning: async () => {
            const err = new Error("duplicate key value violates unique constraint");
            (err as { code?: string }).code = "23505";
            throw err;
          },
        }),
      }),
    });

    await expect(
      claimIssueLease(db, { issueId: "issue-1", donorUserId: "user-2" })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "issue_already_leased",
    });
  });

  it("enforces concurrent active lease limit (429)", async () => {
    let selectCalls = 0;
    const db = createMockDb({
      select: () => ({
        from: () => ({
          where: () => {
            selectCalls++;
            if (selectCalls === 1) {
              return {
                for: () => ({
                  limit: async () => [
                    { id: "issue-3", state: "open", latestSnapshotId: "snap-3" },
                  ],
                }),
              };
            }
            // Donor already has 2 active leases
            return Promise.resolve([{ id: "lease-a" }, { id: "lease-b" }]);
          },
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [],
          }),
        }),
      }),
    });

    await expect(
      claimIssueLease(db, { issueId: "issue-3", donorUserId: "user-1" })
    ).rejects.toMatchObject({
      statusCode: 429,
      code: "concurrent_lease_limit",
    });
  });

  it("expires stale leases and reopens claimed issues back to open", async () => {
    const updateSpy = vi
      .fn()
      .mockReturnValueOnce({
        set: () => ({
          where: () => ({
            returning: async () => [{ id: "lease-expired", issueId: "issue-9" }],
          }),
        }),
      })
      .mockReturnValueOnce({
        set: () => ({
          where: () => ({
            returning: async () => [{ id: "issue-9" }],
          }),
        }),
      });

    const db = createMockDb({ update: updateSpy });
    const res = await expireStaleLeases(db, new Date("2026-12-22T20:00:00Z"));

    expect(res.expiredCount).toBe(1);
    expect(res.reopenedIssueIds).toEqual(["issue-9"]);
    expect(updateSpy).toHaveBeenCalledTimes(2);
  });
});
