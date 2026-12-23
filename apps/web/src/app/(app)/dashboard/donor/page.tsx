"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DitherButton, Notice, ProgressBar } from "@/components/dh";

interface Allocation {
  id: string;
  provider: string;
  quotaMode: string;
  weeklyLimitValue: number;
  weeklyUsedValue: number;
}

interface Subscription {
  id: string;
  projectId: string;
  owner: string;
  repo: string;
  primaryLanguage: string | null;
  weightPercent: number;
}

interface LeaseItem {
  id: string;
  status: string;
  expiresAt: string;
  project: { owner: string; repo: string };
  issue: { githubIssueNumber: number; title: string; url: string };
  runs: Array<{ id: string; prUrl: string | null }>;
}

interface CliTokenItem {
  id: string;
  label: string;
  revokedAt: string | null;
}

export default function DonorDashboardPage() {
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [leases, setLeases] = useState<LeaseItem[]>([]);
  const [tokens, setTokens] = useState<CliTokenItem[]>([]);
  const [unauthorized, setUnauthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingCap, setSavingCap] = useState(false);
  const [message, setMessage] = useState<{ kind: "good" | "bad"; text: string } | null>(
    null
  );

  const [provider, setProvider] = useState("claude-code");
  const [quotaMode, setQuotaMode] = useState("task_count_cap");
  const [weeklyLimitValue, setWeeklyLimitValue] = useState("10");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [allocRes, subRes, leaseRes, tokRes] = await Promise.all([
        fetch("/api/allocations/me"),
        fetch("/api/subscriptions/me"),
        fetch("/api/leases/me"),
        fetch("/api/cli/tokens"),
      ]);

      if (allocRes.status === 401) {
        setUnauthorized(true);
        return;
      }

      const failed = [allocRes, subRes, leaseRes, tokRes].find((r) => !r.ok);
      if (failed) {
        const err = await failed.json().catch(() => ({}));
        setMessage({
          kind: "bad",
          text: err.error || `Failed to load donor data (HTTP ${failed.status}).`,
        });
      }

      if (allocRes.ok) setAllocations((await allocRes.json()).allocations ?? []);
      if (subRes.ok) setSubscriptions((await subRes.json()).subscriptions ?? []);
      if (leaseRes.ok) setLeases((await leaseRes.json()).leases ?? []);
      if (tokRes.ok) setTokens((await tokRes.json()).tokens ?? []);
    } catch {
      setMessage({ kind: "bad", text: "Network error while loading donor dashboard." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveAllocation(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setSavingCap(true);
    try {
      const res = await fetch("/api/allocations/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          quotaMode,
          weeklyLimitValue: Number(weeklyLimitValue),
          resetWeekday: 0,
          isActive: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "bad", text: json.error || `Failed to save cap (HTTP ${res.status}).` });
      } else {
        setMessage({ kind: "good", text: `Saved weekly cap for ${json.allocation.provider}.` });
        await load();
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while saving weekly cap." });
    } finally {
      setSavingCap(false);
    }
  }

  async function handleRelease(leaseId: string) {
    setMessage(null);
    try {
      const res = await fetch(`/api/leases/${leaseId}/release`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessage({ kind: "good", text: `Released lease ${leaseId}.` });
        await load();
      } else {
        setMessage({ kind: "bad", text: json.error || `Failed to release lease (HTTP ${res.status}).` });
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while releasing lease." });
    }
  }

  async function handleRevokeToken(tokenId: string) {
    setMessage(null);
    try {
      const res = await fetch(`/api/cli/tokens/${tokenId}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessage({ kind: "good", text: "Token revoked." });
        await load();
      } else {
        setMessage({ kind: "bad", text: json.error || `Failed to revoke token (HTTP ${res.status}).` });
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while revoking token." });
    }
  }

  async function removeSubscription(projectId: string) {
    setMessage(null);
    try {
      const res = await fetch(`/api/subscriptions/me/${projectId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        await load();
      } else {
        setMessage({
          kind: "bad",
          text: json.error || `Failed to remove project (HTTP ${res.status}).`,
        });
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while updating followed projects." });
    }
  }

  if (unauthorized) {
    return (
      <div className="dh-card mx-auto max-w-sm space-y-4 p-8 text-center">
        <h1 className="text-lg font-medium text-[var(--dh-fg)]">Sign in to donate quota</h1>
        <p className="text-xs text-[var(--dh-muted)]">
          Pair <code>quotapool</code>, set weekly caps, and track active leases.
        </p>
        <div className="pt-1">
          <DitherButton href="/api/auth/github?next=/dashboard/donor">
            Sign in with GitHub
          </DitherButton>
        </div>
      </div>
    );
  }

  const activeLeases = leases.filter((l) => l.status === "active");
  const historicalLeases = leases.filter((l) => l.status !== "active");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-tight text-[var(--dh-fg)]">
          Quota &amp; Leases
        </h1>
        <Link href="/cli/authorize" className="dh-button" data-quiet="">
          Approve CLI Code
        </Link>
      </div>

      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {loading && <p className="text-xs text-[var(--dh-faint)]">Loading...</p>}

      {/* CLI pairing */}
      <section className="dh-card space-y-4 p-6">
        <h2 className="text-sm font-medium text-[var(--dh-fg)]">Local CLI</h2>
        <pre className="overflow-x-auto rounded-[10px] bg-[#171717] p-4 font-mono text-xs leading-relaxed text-white/90">
          <code>{`quotapool login
quotapool provider add --provider claude-code --limit 10`}</code>
        </pre>

        {tokens.length > 0 && (
          <div className="divide-y divide-[var(--dh-edge)]/60 pt-1 text-xs">
            {tokens.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-2">
                <span className="text-[var(--dh-fg)]">
                  {t.label}{" "}
                  <span className="text-[var(--dh-faint)]">
                    {t.revokedAt ? "revoked" : "active"}
                  </span>
                </span>
                {!t.revokedAt && (
                  <button
                    type="button"
                    onClick={() => handleRevokeToken(t.id)}
                    className="text-rose-600 hover:underline"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Weekly Caps */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="dh-card space-y-4 p-6">
          <h2 className="text-sm font-medium text-[var(--dh-fg)]">Weekly Usage</h2>
          {allocations.length === 0 ? (
            <p className="text-xs text-[var(--dh-faint)]">No caps configured yet.</p>
          ) : (
            <div className="space-y-4">
              {allocations.map((a) => (
                <ProgressBar
                  key={a.id}
                  label={a.provider}
                  value={(a.weeklyUsedValue / Math.max(1, a.weeklyLimitValue)) * 100}
                  detail={`${a.weeklyUsedValue} / ${a.weeklyLimitValue}`}
                />
              ))}
            </div>
          )}
        </div>

        <form onSubmit={saveAllocation} className="dh-card space-y-4 p-6">
          <div>
            <h2 className="text-sm font-medium text-[var(--dh-fg)]">Set Weekly Cap</h2>
            <p className="mt-0.5 text-xs text-[var(--dh-faint)]">
              Limits only; credentials stay local.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="dh-field">
              <span>Provider</span>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="dh-input"
              >
                <option value="claude-code">claude-code</option>
                <option value="api-credit">api-credit</option>
                <option value="custom">custom</option>
              </select>
            </label>
            <label className="dh-field">
              <span>Mode</span>
              <select
                value={quotaMode}
                onChange={(e) => setQuotaMode(e.target.value)}
                className="dh-input"
              >
                <option value="task_count_cap">Tasks / wk</option>
                <option value="percentage_cap">% quota</option>
                <option value="credit_cap">Credits</option>
              </select>
            </label>
            <label className="dh-field">
              <span>Limit</span>
              <input
                type="number"
                min={1}
                value={weeklyLimitValue}
                onChange={(e) => setWeeklyLimitValue(e.target.value)}
                className="dh-input"
              />
            </label>
          </div>
          <button type="submit" disabled={savingCap} className="dh-button">
            {savingCap ? "Saving..." : "Save Cap"}
          </button>
        </form>
      </section>

      {/* Active Leases */}
      <section className="space-y-3">
        <h2 className="text-base font-medium text-[var(--dh-fg)]">
          Active Leases ({activeLeases.length})
        </h2>
        {activeLeases.length === 0 ? (
          <div className="dh-card p-5 text-xs text-[var(--dh-muted)]">
            No active leases. Claim an issue in the{" "}
            <Link href="/marketplace" className="text-[var(--dh-accent)] underline">
              Marketplace
            </Link>{" "}
            or run <code>quotapool run --project owner/repo</code>.
          </div>
        ) : (
          <div className="dh-card divide-y divide-[var(--dh-edge)]/60">
            {activeLeases.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--dh-fg)]">
                    {l.project.owner}/{l.project.repo}#{l.issue.githubIssueNumber}{" "}
                    {l.issue.title}
                  </p>
                  <p className="font-mono text-xs text-[var(--dh-muted)]">
                    quotapool run --lease {l.id}
                  </p>
                  <p className="text-[11px] text-[var(--dh-faint)]">
                    Expires {new Date(l.expiresAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRelease(l.id)}
                  className="dh-button"
                  data-quiet=""
                >
                  Release
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Followed Projects */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-medium text-[var(--dh-fg)]">
            Followed Projects ({subscriptions.length})
          </h2>
          <Link href="/marketplace" className="text-xs text-[var(--dh-accent)] hover:underline">
            Browse Marketplace →
          </Link>
        </div>
        {subscriptions.length === 0 ? (
          <p className="text-xs text-[var(--dh-faint)]">None yet.</p>
        ) : (
          <div className="dh-card overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--dh-edge)]/60 text-[var(--dh-faint)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Language</th>
                  <th className="px-4 py-2.5 font-medium">Weight</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dh-edge)]/50">
                {subscriptions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/projects/${s.owner}/${s.repo}`}
                        className="text-[var(--dh-fg)] hover:underline"
                      >
                        {s.owner}/{s.repo}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[var(--dh-muted)]">
                      {s.primaryLanguage || "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--dh-muted)]">{s.weightPercent}%</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => removeSubscription(s.projectId)}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {historicalLeases.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-medium text-[var(--dh-fg)]">History</h2>
          <div className="dh-card overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--dh-edge)]/60 text-[var(--dh-faint)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Issue</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">PR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dh-edge)]/50">
                {historicalLeases.map((l) => {
                  const prRun = l.runs.find((r) => r.prUrl);
                  return (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-medium">
                        {l.project.owner}/{l.project.repo}#{l.issue.githubIssueNumber}
                      </td>
                      <td className="px-4 py-3 uppercase text-[var(--dh-faint)]">
                        {l.status}
                      </td>
                      <td className="px-4 py-3">
                        {prRun?.prUrl ? (
                          <a
                            href={prRun.prUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--dh-accent)] hover:underline"
                          >
                            {prRun.prUrl}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
