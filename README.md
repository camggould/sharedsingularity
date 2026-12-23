# sharedsingularity.com

An open-source, two-sided marketplace matching opt-in GitHub issues with developers donating unused AI subscription capacity via their own local harness (`quotapool`) and provider-native cloud agents.

## Documentation

- **[Usage Guide](docs/USAGE.md)** — Maintainer onboarding, donor CLI workflow, and `quotapool` command reference
- **[Hosting & Deployment Guide](docs/HOSTING.md)** — Vercel + Neon/Supabase setup, self-hosted Docker Compose + Caddy, GitHub App setup, and Go CLI Releases
- **[Go-To-Market Playbook](docs/GO_TO_MARKET.md)** — Pre-launch supply seeding, launch-week channels, viral PR loops, and anti-slop metrics

## Core Principles

1. **Zero central credential custody** — The platform never stores, proxies, or touches donor AI subscription OAuth tokens, cookies, or API keys. Strict API validation rejects secret-like fields.
2. **Provider-native execution** — Runs execute inside the donor's own AI provider environment via the local Go CLI harness (`quotapool`), not on platform-hosted compute VMs.
3. **Opt-in, pull-based GitHub workflow** — Only issues carrying the maintainer's configured opt-in label (default: `agent-ready`) are ingested.
4. **Immutable issue snapshots** — Agents execute against sanitized, commit-SHA-pinned snapshots captured at approval time, excluding untrusted post-approval comments.
5. **User-initiated launches** — Donors explicitly approve each launch and enforce local weekly quota guardrails.

## Monorepo Layout

- `apps/web` — Next.js App Router (TypeScript), Tailwind CSS, PostgreSQL, Drizzle ORM (API + UI dashboards + `/guide`)
- `packages/cli` — Native **Go** local donor harness CLI (`quotapool`) with pluggable `ProviderAdapter` implementations (`ClaudeCodeAdapter`, `ApiCreditAdapter`, `GenericCloudAgentAdapter`, `MockProviderAdapter`) and zero external Go dependencies
- `packages/shared` — Shared TypeScript types, Zod schemas, HTML/Unicode sanitization, and static prompt-injection scanner

## Local Setup

> **Security:** Never hardcode secrets or commit `.env`. Copy `.env.example` to `.env` and populate values locally (or configure GitHub Actions / deployment secrets in production).

```bash
# 1. Copy environment template and fill in local values
cp .env.example .env

# 2. Start PostgreSQL
docker compose up -d

# 3. Install workspace dependencies
npm install

# 4. Push Drizzle schema and optionally seed demo repos
npm run db:push
npm run db:seed

# 5. Start web app
npm run dev
```

## Verification & Tests

```bash
npm run typecheck
npm test
npm run build
```

## License

This monorepo uses split licensing (see [LICENSE](LICENSE)):

| Package | License |
| :--- | :--- |
| `packages/cli` | [MIT](packages/cli/LICENSE) |
| `packages/shared` | [MIT](packages/shared/LICENSE) |
| `apps/web` | [AGPL-3.0-only](apps/web/LICENSE) |
