import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  bigint,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  githubId: bigint("github_id", { mode: "number" }).notNull().unique(),
  githubLogin: text("github_login").notNull(),
  avatarUrl: text("avatar_url"),
  roleFlags: text("role_flags").array().notNull().default(sql`ARRAY['donor']::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cliTokens = pgTable(
  "cli_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label").notNull().default("quotapool-cli"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("cli_tokens_user_idx").on(table.userId)]
);

export const cliDeviceCodes = pgTable(
  "cli_device_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deviceCodeHash: text("device_code_hash").notNull().unique(),
    userCode: text("user_code").notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | approved | consumed | expired
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("cli_device_codes_status_idx").on(table.status)]
);

export const githubInstallations = pgTable("github_installations", {
  id: uuid("id").defaultRandom().primaryKey(),
  installationId: bigint("installation_id", { mode: "number" }).notNull().unique(),
  accountLogin: text("account_login").notNull(),
  accountType: text("account_type").notNull(), // User | Organization
  installedByUserId: uuid("installed_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    installationId: uuid("installation_id").references(() => githubInstallations.id, {
      onDelete: "set null",
    }),
    maintainerUserId: uuid("maintainer_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    description: text("description"),
    license: text("license"),
    defaultBranch: text("default_branch").notNull().default("main"),
    primaryLanguage: text("primary_language"),
    topics: text("topics").array().notNull().default(sql`ARRAY[]::text[]`),
    optInLabel: text("opt_in_label").notNull().default("agent-ready"),
    testCommand: text("test_command"),
    maxFiles: integer("max_files"),
    maxLines: integer("max_lines"),
    guidelinesMd: text("guidelines_md"),
    syncEnabled: boolean("sync_enabled").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("projects_owner_repo_unique").on(table.owner, table.repo),
    index("projects_language_idx").on(table.primaryLanguage),
  ]
);

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    githubIssueNumber: integer("github_issue_number").notNull(),
    githubIssueId: bigint("github_issue_id", { mode: "number" }).notNull(),
    url: text("url").notNull(),
    state: text("state").notNull().default("open"), // open | claimed | pr_submitted | resolved | quarantined | closed
    effortTag: text("effort_tag"), // small | medium | large
    labels: text("labels").array().notNull().default(sql`ARRAY[]::text[]`),
    approvedByGithubId: bigint("approved_by_github_id", { mode: "number" }),
    latestSnapshotId: uuid("latest_snapshot_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("issues_project_number_unique").on(
      table.projectId,
      table.githubIssueNumber
    ),
    index("issues_state_idx").on(table.state),
  ]
);

export const issueSnapshots = pgTable(
  "issue_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sanitizedBody: text("sanitized_body").notNull(),
    baseCommitSha: text("base_commit_sha").notNull(),
    safetyStatus: text("safety_status").notNull().default("pass"), // pass | flagged | blocked
    safetyNotes: text("safety_notes"),
    contentHash: text("content_hash").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("issue_snapshots_issue_idx").on(table.issueId)]
);

export const donorAllocations = pgTable(
  "donor_allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // claude-code | api-credit | custom
    quotaMode: text("quota_mode").notNull(), // percentage_cap | task_count_cap | credit_cap
    weeklyLimitValue: integer("weekly_limit_value").notNull(),
    weeklyUsedValue: integer("weekly_used_value").notNull().default(0),
    periodStartAt: timestamp("period_start_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resetWeekday: integer("reset_weekday").notNull().default(0), // 0 = Sunday .. 6 = Saturday
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("donor_allocations_user_provider_unique").on(
      table.userId,
      table.provider
    ),
  ]
);

export const projectSubscriptions = pgTable(
  "project_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    weightPercent: integer("weight_percent").notNull().default(25),
    maxTasksPerWeek: integer("max_tasks_per_week"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_subscriptions_user_project_unique").on(
      table.userId,
      table.projectId
    ),
  ]
);

export const leases = pgTable(
  "leases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => issueSnapshots.id, { onDelete: "restrict" }),
    donorUserId: uuid("donor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    allocationId: uuid("allocation_id").references(() => donorAllocations.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("active"), // active | submitted | expired | released | cancelled
    deprecated: boolean("deprecated").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
  },
  (table) => [
    // Partial unique index guaranteeing at most 1 active lease per issue
    uniqueIndex("leases_one_active_per_issue")
      .on(table.issueId)
      .where(sql`${table.status} = 'active'`),
    index("leases_donor_status_idx").on(table.donorUserId, table.status),
    index("leases_expires_idx").on(table.expiresAt),
  ]
);

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leaseId: uuid("lease_id")
      .notNull()
      .references(() => leases.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerSessionRef: text("provider_session_ref"),
    status: text("status").notNull().default("queued"), // queued | running | completed | failed | aborted
    estimatedQuotaDelta: integer("estimated_quota_delta").notNull().default(0),
    prUrl: text("pr_url"),
    prState: text("pr_state"), // draft | open | merged | closed
    errorSummary: text("error_summary"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("runs_lease_idx").on(table.leaseId),
    index("runs_pr_url_idx").on(table.prUrl),
  ]
);
