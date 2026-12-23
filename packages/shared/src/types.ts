export type IssueState =
  | "open"
  | "claimed"
  | "pr_submitted"
  | "resolved"
  | "quarantined"
  | "closed";

export type SafetyStatus = "pass" | "flagged" | "blocked";

export type ProviderType = "claude-code" | "api-credit" | "custom";

export type QuotaMode = "percentage_cap" | "task_count_cap" | "credit_cap";

export type LeaseStatus =
  | "active"
  | "submitted"
  | "expired"
  | "released"
  | "cancelled";

export type RunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "aborted";

export type PrState = "draft" | "open" | "merged" | "closed";

export type EffortTag = "small" | "medium" | "large";

export interface TaskSnapshot {
  leaseId: string;
  repoUrl: string;
  owner: string;
  repo: string;
  baseCommitSha: string;
  issueNumber: number;
  title: string;
  sanitizedBody: string;
  testCommand?: string;
  guidelines?: string;
  maxFiles?: number;
  maxLines?: number;
  prMode: "draft" | "ready";
  deprecated?: boolean;
}

export interface AgentSessionHandle {
  providerSessionRef: string;
  startedAt: string;
}

export interface AgentRunResult {
  status: "completed" | "failed" | "aborted";
  prUrl?: string;
  estimatedQuotaDelta: number;
  errorSummary?: string;
}

export interface ProviderAdapter {
  readonly id: string;
  checkLocalAvailability(): Promise<{ ok: boolean; details: string }>;
  launchCloudSession(task: TaskSnapshot): Promise<AgentSessionHandle>;
  pollSession(handle: AgentSessionHandle): Promise<{
    done: boolean;
    result?: AgentRunResult;
  }>;
  abortSession?(handle: AgentSessionHandle): Promise<void>;
}

export const DEFAULT_OPT_IN_LABEL = "agent-ready";
export const DEFAULT_LEASE_TTL_MINUTES = 120;
export const MAX_CONCURRENT_ACTIVE_LEASES_PER_DONOR = 2;
