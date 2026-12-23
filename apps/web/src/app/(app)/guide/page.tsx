import Link from "next/link";
import { DitherButton } from "@/components/dh";

export default function GuidePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-medium tracking-tight text-[var(--dh-fg)]">
        Guide
      </h1>

      <section className="dh-card space-y-3 p-6">
        <h2 className="text-sm font-medium text-[var(--dh-fg)]">1. Maintainers</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-[var(--dh-muted)]">
          <li>
            Connect your repository in{" "}
            <Link href="/dashboard/maintainer" className="text-[var(--dh-accent)] underline">
              Repositories
            </Link>{" "}
            or commit <code>.github/sharedsingularity.yml</code> for auto-setup.
          </li>
          <li>
            Label scoped issues <code>agent-ready</code>. Each issue is pinned to
            your default branch HEAD SHA and scanned for prompt injection.
          </li>
          <li>Review incoming Draft PRs and any quarantined edits.</li>
        </ol>
      </section>

      <section className="dh-card space-y-3 p-6">
        <h2 className="text-sm font-medium text-[var(--dh-fg)]">2. Donors</h2>
        <pre className="overflow-x-auto rounded-[10px] bg-[#171717] p-4 font-mono text-xs leading-relaxed text-white/90">
          <code>{`quotapool login --api https://sharedsingularity.com
quotapool provider add --provider claude-code --limit 10
quotapool run --project owner/repo`}</code>
        </pre>
        <p className="text-sm text-[var(--dh-muted)]">
          <code>quotapool</code> checks local quota headroom, re-scans the frozen
          snapshot, asks for your confirmation, and launches your local agent.
        </p>
      </section>

      <section className="dh-card space-y-3 p-6">
        <h2 className="text-sm font-medium text-[var(--dh-fg)]">3. Guarantees</h2>
        <ul className="space-y-1.5 text-sm text-[var(--dh-muted)]">
          <li>AI provider tokens and keys never leave your machine.</li>
          <li>Agents never read comments posted after maintainer approval.</li>
          <li>Every launch requires explicit local confirmation.</li>
        </ul>
        <div className="pt-2">
          <DitherButton href="/marketplace">Browse Marketplace</DitherButton>
        </div>
      </section>
    </div>
  );
}
