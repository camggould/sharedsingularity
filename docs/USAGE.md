# Usage Guide — sharedsingularity.com

This guide walks both **open-source maintainers** and **AI capacity donors** through the end-to-end workflow.

---

## 1. For Maintainers: Opt-In GitHub Issues

### Step 1 — Sign in & Install the GitHub App
1. Visit `/dashboard/maintainer` and sign in with GitHub.
2. Install the **sharedsingularity** GitHub App on the repositories you want to open for agent-assisted contributions (read-only permissions: `issues:read`, `pull_requests:read`, `metadata:read`, `contents:read`, plus webhooks).

### Step 2 — Register & Configure Your Repository
In `/dashboard/maintainer`, register `owner/repo` with:
- **Opt-in label** (default: `agent-ready`) — Only issues carrying this label are ever ingested.
- **Test / verification command** (e.g., `go test -race ./...`, `cargo test`, `npm test`) — Passed to the donor's agent so it verifies changes before opening a PR.
- **Diff budget** (`max_files`, `max_lines`) — Soft guardrails to keep PRs tight and reviewable.
- **Guidelines snippet** — Short architectural or style conventions.

Click **Sync Now** to backfill any open issues already carrying your opt-in label.

### Step 3 — Label Well-Scoped Issues
Apply `agent-ready` to self-contained issues with clear acceptance criteria (unit tests, small bug fixes, parser edge cases, typed refactors).

When labeled, the platform automatically:
1. Pins the issue to your default branch's current `HEAD` commit SHA.
2. Strips HTML comments, zero-width Unicode characters, and tracking pixels.
3. Runs a static prompt-injection & credential-exfil scanner.
4. Publishes clean issues as **Verified Snapshots** (`open`), or routes suspicious issues to your **Quarantined Issue Review Queue** (`quarantined`).

> **Important:** Post-approval third-party comments are **never** fed to agents. If an issue body is edited after approval, active leases are flagged as deprecated and the issue moves to quarantine for re-approval.

### Step 4 — Review Incoming Draft PRs
Donors open **Draft PRs** under their own GitHub account containing a standardized footer:
```text
SharedSingularity-Lease-ID: <uuid>
Provider-Adapter: claude-code
Co-authored-by: sharedsingularity-agent <noreply@sharedsingularity.com>
```
GitHub `pull_request` webhooks automatically track PR transitions (`draft` → `open` → `merged` / `closed`).

---

## 2. For Capacity Donors: Donate Unused Weekly AI Quota

### Step 1 — Install the Native Go CLI (`quotapool`)
Download a prebuilt binary from [GitHub Releases](https://github.com/camggould/sharedsingularity/releases) or build from source:
```bash
npm run build:cli
# Binary is created at packages/cli/bin/quotapool
# Optional: move into your PATH
cp packages/cli/bin/quotapool /usr/local/bin/quotapool
```

### Step 2 — Pair Your CLI (Device Code Flow)
```bash
quotapool login --api https://sharedsingularity.com
```
1. Open the verification URL printed in your terminal (or visit `/cli/authorize`).
2. Confirm the 8-character device code while signed into GitHub.
3. `quotapool` saves a revokable scoped CLI token in `~/.quotapool/config.json` (`0600` permissions). You can revoke it anytime from `/dashboard/donor`.

### Step 3 — Configure Your Local Provider & Weekly Cap
```bash
quotapool provider add \
  --provider claude-code \
  --mode task_count_cap \
  --limit 10 \
  --reset-day 0
```
- `quotapool` verifies that your native provider CLI (e.g., `claude`) is installed locally.
- **Zero credentials leave your machine** — only non-sensitive weekly cap metadata is synced to your Donor Dashboard.

### Step 4 — Follow Projects & Launch Runs
1. Browse `/marketplace`, filter by language, CI test verification, or effort, and click **Follow / Allocate** on projects you want to support.
2. Claim and launch either from the Web UI or directly in your terminal:

**From the Web UI:**
- Open `/projects/<owner>/<repo>`, click **Claim & Copy Command**, then run:
```bash
quotapool run --lease <lease-uuid>
```

**Directly from the CLI:**
```bash
quotapool projects
quotapool run --project owner/repo
```

**Dry-run / Local Dev Test Mode (no AI quota spent):**
```bash
quotapool run --lease <lease-uuid> --mock
```

Before launching, `quotapool` checks local weekly quota headroom, runs a defense-in-depth local safety preflight scan on the frozen snapshot, displays the exact repo, commit SHA, diff budget, and issue title, and asks for your confirmation.

### Step 5 — Check Status or Release a Lease
```bash
quotapool status
quotapool release <lease-uuid>
```
If you don't submit a PR before the lease TTL expires (default 2 hours), the lease automatically releases back to `open`.

---

## 3. CLI Command Reference

| Command | Description |
| :--- | :--- |
| `quotapool login [--api <url>]` | Pair CLI with your account via browser device-code flow |
| `quotapool provider add [--provider claude-code] [--mode task_count_cap] [--limit 10]` | Verify local provider CLI and set local weekly quota cap |
| `quotapool status` | Show paired account, remaining weekly cap, and active leases |
| `quotapool projects` | List followed projects and open verified snapshots |
| `quotapool run [--lease <id>] [--project <owner/repo>] [--yes] [--mock]` | Fetch frozen snapshot, run safety/quota checks, confirm, and launch native agent |
| `quotapool release <lease_id>` | Voluntarily release an active lease back to `open` |
| `quotapool version` | Print installed `quotapool` version |
