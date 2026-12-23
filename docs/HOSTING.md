# Hosting & Deployment Guide — sharedsingularity.com

Because **sharedsingularity.com** never runs user-submitted code or AI agent sandboxes on platform servers, hosting costs are minimal: you only host the Next.js web/API app, a PostgreSQL database, and a lightweight 15-minute lease-expiry cron.

> **Security Rule:** Never hardcode or commit secrets. All secrets must live in your hosting provider's environment variables, local `.env` (gitignored), or GitHub Actions Secrets.

---

## 1. Prerequisites: Create GitHub OAuth App & GitHub App

### A. GitHub OAuth App (User Sign-In)
Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**:
- **Homepage URL**: `https://sharedsingularity.com`
- **Authorization callback URL**: `https://sharedsingularity.com/api/auth/github/callback`
- Save `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in your hosting provider's secret manager.

### B. GitHub App (Repo Sync & Webhooks)
Go to **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**:
- **Setup URL**: `https://sharedsingularity.com/dashboard/maintainer` (enables automatic post-install repo discovery)
- **Webhook URL**: `https://sharedsingularity.com/api/webhooks/github`
- **Webhook Secret**: Generate with `openssl rand -hex 32` → store as `GITHUB_WEBHOOK_SECRET`
- **Repository Permissions**:
  - `Issues`: Read-only
  - `Pull requests`: Read-only
  - `Contents`: Read-only
  - `Metadata`: Read-only
- **Subscribe to events**:
  - `Issues`
  - `Pull request`
  - `Installation`
  - `Installation repositories`
- Generate a **Private Key (`.pem`)** → store as `GITHUB_APP_PRIVATE_KEY` (newlines escaped as `\n` if single-line env var), plus `GITHUB_APP_ID` and `GITHUB_APP_SLUG`.

---

## 2. Required Production Environment Variables

| Variable | How to Generate / Obtain |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL 16 connection string (`postgresql://user:pass@host:5432/db?sslmode=require`) |
| `NEXT_PUBLIC_APP_URL` | Public URL, e.g. `https://sharedsingularity.com` |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `INTERNAL_CRON_SECRET` | `openssl rand -hex 32` (also set `CRON_SECRET` to the same value on Vercel) |
| `GITHUB_CLIENT_ID` | From GitHub OAuth App |
| `GITHUB_CLIENT_SECRET` | From GitHub OAuth App |
| `GITHUB_APP_ID` | From GitHub App |
| `GITHUB_APP_SLUG` | URL slug of your GitHub App |
| `GITHUB_APP_PRIVATE_KEY` | PEM key from GitHub App |
| `GITHUB_WEBHOOK_SECRET` | `openssl rand -hex 32` (must match GitHub App webhook secret) |
| `DEV_AUTH_BYPASS` | Always `false` in production |

---

## 3. Option A (Recommended for v1): Vercel + Neon PostgreSQL

This is the fastest, lowest-latency $0/mo path:

1. **Provision PostgreSQL on [Neon](https://neon.tech)** in **US East (`us-east-1` / `aws-us-east-1`)** to match Vercel's `iad1` region:
   - Copy the **Pooled** connection string (`-pooler` hostname) for Vercel's `DATABASE_URL`.
   - Copy the **Direct** (unpooled) connection string for running schema migrations.
2. **Push Drizzle schema** against Neon once from your machine:
   ```bash
   DATABASE_URL="<neon-direct-postgres-url>" npm run db:push
   ```
3. **Import repo in Vercel**:
   - Set **Root Directory** to `apps/web` (`apps/web/vercel.json` handles the monorepo install, shared package build, and `iad1` region automatically).
   - Add all environment variables from Section 2 (use the **Pooled** Neon URL for `DATABASE_URL`).
   - Attach your custom domain `sharedsingularity.com`.
4. **Enable the free 15-minute Lease Expiry Cron (works on Vercel Hobby):**
   - In GitHub → Repo **Settings → Secrets and variables → Actions**:
     - Add Variable `APP_URL` = `https://sharedsingularity.com`
     - Add Secret `INTERNAL_CRON_SECRET` = same value set in Vercel
   - [.github/workflows/expire-leases.yml](../.github/workflows/expire-leases.yml) will call `POST /api/internal/expire-leases` every 15 minutes automatically.
5. **Verify health**:
   ```bash
   curl -fsS https://sharedsingularity.com/api/health
   # {"ok":true,"db":"connected"}
   ```

---

## 4. Option B: Self-Hosted Docker / VPS / Railway / Fly.io

Use the included multi-stage [Dockerfile](../Dockerfile) and [docker-compose.prod.yml](../docker-compose.prod.yml) (includes Postgres 16, Next.js standalone server, and an Alpine `lease-reaper` sidecar calling `/api/internal/expire-leases` every 15 minutes):

```bash
# On your VPS (Ubuntu/Debian with Docker + Caddy/Nginx TLS reverse proxy)
git clone https://github.com/camggould/sharedsingularity.git
cd sharedsingularity
cp .env.example .env
# Edit .env with strong generated secrets and POSTGRES_PASSWORD

docker compose -f docker-compose.prod.yml up -d --build

# Push schema into the running Postgres container
docker compose -f docker-compose.prod.yml exec web sh -c 'echo "Run npm run db:push from a build host with DATABASE_URL"'
```

Put **Caddy** in front of port `3000` for automatic Let's Encrypt HTTPS:
```caddyfile
sharedsingularity.com {
    reverse_proxy 127.0.0.1:3000
}
```

---

## 5. Distributing the Go `quotapool` CLI

A GitHub Actions release workflow is preconfigured in [.github/workflows/release-cli.yml](../.github/workflows/release-cli.yml).

To publish cross-compiled binaries (`darwin/arm64`, `darwin/amd64`, `linux/amd64`, `linux/arm64`, `windows/amd64`) + `checksums.txt` to GitHub Releases:

```bash
git tag cli-v0.1.0
git push origin cli-v0.1.0
```

Users can then download the binary for their OS directly from GitHub Releases or install via Go:
```bash
go install github.com/sharedsingularity/quotapool/cmd/quotapool@latest
```
