import { z } from "zod";

const FORBIDDEN_SECRET_KEYS = [
  "api_key",
  "apikey",
  "token",
  "access_token",
  "refresh_token",
  "oauth_token",
  "session_cookie",
  "cookie",
  "secret",
  "password",
  "private_key",
  "credentials",
];

/**
 * Ensures no secret-like keys are ever submitted to donor_allocations or other metadata endpoints.
 */
export function assertNoSecretFields(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_SECRET_KEYS.some((forbidden) => lower.includes(forbidden))) {
      return `Forbidden credential field "${key}" rejected: platform never stores AI provider secrets.`;
    }
  }
  return null;
}

export const registerProjectSchema = z.object({
  installationId: z.number().int().positive().optional(),
  owner: z.string().min(1).max(100),
  repo: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  license: z.string().max(100).optional(),
  defaultBranch: z.string().min(1).max(100).default("main"),
  primaryLanguage: z.string().max(60).optional(),
  topics: z.array(z.string().max(50)).max(20).default([]),
  optInLabel: z.string().min(1).max(60).default("agent-ready"),
  testCommand: z.string().max(300).optional(),
  maxFiles: z.number().int().min(1).max(200).optional(),
  maxLines: z.number().int().min(10).max(10000).optional(),
  guidelinesMd: z.string().max(4000).optional(),
  syncEnabled: z.boolean().default(true),
  autoSync: z.boolean().default(true),
});

export const updateProjectSchema = z.object({
  optInLabel: z.string().min(1).max(60).optional(),
  testCommand: z.string().max(300).nullable().optional(),
  maxFiles: z.number().int().min(1).max(200).nullable().optional(),
  maxLines: z.number().int().min(10).max(10000).nullable().optional(),
  guidelinesMd: z.string().max(4000).nullable().optional(),
  syncEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const donorAllocationUpsertSchema = z
  .object({
    provider: z.enum(["claude-code", "api-credit", "custom"]),
    quotaMode: z.enum(["percentage_cap", "task_count_cap", "credit_cap"]),
    weeklyLimitValue: z.number().int().min(1).max(100000),
    resetWeekday: z.number().int().min(0).max(6).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const projectSubscriptionUpsertSchema = z.object({
  weightPercent: z.number().int().min(1).max(100).default(25),
  maxTasksPerWeek: z.number().int().min(1).max(100).optional(),
});

export const createLeaseSchema = z.object({
  issueId: z.string().uuid(),
  allocationId: z.string().uuid().optional(),
  ttlMinutes: z.number().int().min(15).max(480).optional(),
});

export const createRunSchema = z.object({
  leaseId: z.string().uuid(),
  provider: z.enum(["claude-code", "api-credit", "custom"]),
  providerSessionRef: z.string().min(1).max(200).optional(),
});

export const updateRunSchema = z.object({
  status: z.enum(["queued", "running", "completed", "failed", "aborted"]).optional(),
  providerSessionRef: z.string().min(1).max(200).optional(),
  estimatedQuotaDelta: z.number().int().min(0).max(100000).optional(),
  prUrl: z.string().url().optional(),
  errorSummary: z.string().max(2000).optional(),
});

export const deviceCodeTokenRequestSchema = z.object({
  deviceCode: z.string().min(10),
  label: z.string().min(1).max(80).default("quotapool-cli"),
});
