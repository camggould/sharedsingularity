# Go-To-Market (GTM) Strategy — sharedsingularity.com

## Core Thesis & Positioning

**Two-sided marketplaces fail when they launch empty or flood maintainers with low-quality AI slop.**

Our positioning avoids both traps:
- **Tagline:** *"Turn unused weekly AI subscription quota into verified, opt-in open-source PRs—without sharing a single API key."*
- **Wedge:** Thousands of developers pay $20–$200/month for Claude Max / Pro / Codex / AI coding plans and leave **30–60% of their weekly rolling quota unused** right before reset day. Meanwhile, thousands of indie/mid-sized OSS maintainers have well-scoped backlog issues (`good first issue`, missing tests, typed refactors) they never have time to finish.
- **Moat / Trust Anchor:**
  1. **Strict opt-in only** (`agent-ready` label + CI test command + diff budget) → eliminates unsolicited "AI PR spam" that maintainers hate.
  2. **Zero credential custody** → donors never hand over OAuth tokens or risk ToS violation from centralized proxy pools.
  3. **Draft PRs + Attribution Footer** → transparent, reviewable, and self-marketing on every PR.

---

## Phase 0: Pre-Launch Supply Seeding (Weeks 1–2)

**Rule: Seed the harder side first (Maintainers with high-signal, test-backed repos).**
Do not launch publicly until you have **15–25 real OSS repos** and **60–100 clean, `agent-ready` issues** live on `/marketplace`.

### Playbook
1. **Target the right OSS segment (NOT mega-repos like React/Kubernetes):**
   - Sweet spot: **200–5,000 GitHub stars**, active solo or 2–5 person maintainer teams, **strong automated test suites** (`go test`, `cargo test`, `vitest`/`jest`), written in **Go, Rust, or TypeScript**.
   - Avoid repos without CI tests—unverified AI PRs burn maintainer goodwill fast.
2. **Concierge onboarding (DM/Email 40–50 maintainers personally):**
   - Offer to help them pick 3–5 ideal `agent-ready` issues (test coverage gaps, CLI flags, small bug fixes, schema validators).
   - Pitch the anti-slop guarantees explicitly: *"Only issues you label `agent-ready`. Hard diff budget. Agent must run your test command. Always opens as Draft PR."*
   - Seed the first **10–15 merged PRs** yourself using your own quota so `/marketplace` shows real merged outcomes and time-to-review badges before launch day.

---

## Phase 1: Launch Week — Developer & OSS Channels (Week 3)

**Goal:** Recruit the first **200–500 donors** and **50+ active repos**, driving real weekly PR merges.

### Launch Sequence
1. **Show HN (Hacker News) — Primary launch vehicle:**
   - Title format: `Show HN: SharedSingularity – Donate unused AI coding quota to opt-in OSS issues`
   - Lead with the **engineering architecture** (zero credential custody, frozen commit-pinned snapshots against prompt injection, single native Go binary `quotapool`). HN loves clean security boundaries and hates hype.
   - Include a 60-second terminal GIF/screencast showing: `quotapool login` → claim issue → local safety preflight → draft PR opened.
2. **Targeted Communities (Day 2–4):**
   - `r/ClaudeAI`, `r/LocalLLaMA`, `r/golang`, `r/rust`, `r/opensource`, Lobste.rs.
   - Tailor the angle per community:
     - AI coding subs → *"Stop letting your Sunday weekly quota reset go to waste—point it at OSS repos you use."*
     - Go/Rust/OSS subs → *"An opt-in, anti-slop protocol for letting contributors run agents on your test-backed issues."*
3. **X / Bluesky Launch Thread:**
   - Post a visual architecture diagram + links to the first 5 real merged PRs from Phase 0, tagging participating maintainers (with permission) so they amplify it.

---

## Phase 2: Built-In Growth Loops (Weeks 4–8)

Turn every completed task into organic distribution for both sides:

1. **The PR Attribution Loop (Zero-CAC Acquisition):**
   - Every draft PR includes a crisp footer (`SharedSingularity-Lease-ID`, provider adapter, link to the project page).
   - Other contributors and maintainers browsing GitHub see a clean, passing PR that respected the repo's diff budget and click through.
2. **The "Quota Reset Day" Ritual (Retention Hook):**
   - Weekly subscriptions reset on a predictable cadence (e.g., Sunday evening).
   - Add an optional weekly digest email / CLI reminder (`quotapool status`): *"You have 40% of your weekly cap left before reset—3 followed repos have 7 open `agent-ready` issues."*
3. **Maintainer Badge for READMEs:**
   - Give registered repos an embeddable Shields.io-style badge (`agent-ready issues | sharedsingularity.com`) linking straight to `/projects/<owner>/<repo>`.
4. **Donor Impact Profile:**
   - Shareable donor stats card ("14 merged OSS PRs across 6 Go/Rust repos donated this month") that developers naturally share on X/GitHub profiles.

---

## Phase 3: Institutional Supply Expansion (Months 3+)

Once organic individual donors prove high PR merge rates (**>50% merge rate** on completed draft PRs):

1. **Activate the `ApiCreditAdapter` Track:**
   - Approach AI labs, cloud providers, devtool startups, and VC funds with unused API credit grants ("Sponsor 500 agent runs for critical infrastructure OSS in Go/Rust").
   - Institutional sponsors get transparent, verifiable impact dashboards (PRs merged per dollar of donated credit) with zero extra schema work.
2. **Ecosystem Partnerships:**
   - Partner with OSS foundations (CNCF, Rust Foundation, OpenJS) and hackathons (Hacktoberfest-style "Quotatober" sprints targeting high-impact maintenance backlogs).

---

## Guardrails & North-Star Metrics

Track these weekly—**quality beats raw volume** at every stage:

| Metric | Target (First 60 Days) | Why It Matters |
| :--- | :--- | :--- |
| **Draft PR Merge Rate** | **≥ 45–50%** | Primary anti-slop health indicator. If < 30%, tighten issue scoping templates and require CI test commands. |
| **Time to First Claim** | **< 24 hours** | Measures donor liquidity on newly labeled issues. |
| **Maintainer 30-Day Retention** | **≥ 60%** | Do maintainers keep applying `agent-ready` after their first 3 PRs? |
| **Weekly Active Donors** | **100+ WAD** | Donors running `quotapool run` at least once per weekly reset cycle. |
| **Quarantine False-Negative Rate** | **0 security incidents** | Trust is existential—never relax snapshot isolation or local preflight checks. |

### Top 3 Mistakes to Avoid
1. **Don't allow unverified repos without test commands to dominate the homepage.** Sort `/marketplace` default ranking to prioritize repos with a configured `test_command` and active maintainer review history.
2. **Don't build unattended background daemons in v1.** User-initiated runs protect donors from accidental quota drain and keep provider relationships clean.
3. **Don't pitch "free AI labor" to maintainers.** Pitch **"strictly opt-in, diff-budgeted, test-verified draft PRs on issues YOU choose."**
