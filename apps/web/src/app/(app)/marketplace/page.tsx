"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, Notice } from "@/components/dh";

interface MarketplaceProject {
  id: string;
  owner: string;
  repo: string;
  description: string | null;
  primaryLanguage: string | null;
  testCommand: string | null;
  hasTestCommand: boolean;
  openIssueCount: number;
  resolvedIssueCount: number;
}

export default function MarketplacePage() {
  const [projects, setProjects] = useState<MarketplaceProject[]>([]);
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [language, setLanguage] = useState("");
  const [effort, setEffort] = useState("");
  const [hasTests, setHasTests] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "warn" | "bad"; text: string } | null>(
    null
  );

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (language) params.set("language", language);
    if (effort) params.set("effort", effort);
    if (hasTests) params.set("has_tests", "yes");

    try {
      const res = await fetch(`/api/marketplace/projects?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setProjects(data.projects ?? []);
      } else {
        setFeedback({
          kind: "bad",
          text: data.error || `Failed to load marketplace (HTTP ${res.status}).`,
        });
      }
    } catch {
      setFeedback({
        kind: "bad",
        text: "Network error while loading marketplace repositories.",
      });
    } finally {
      setLoading(false);
    }
  }, [q, language, effort, hasTests]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    fetch("/api/subscriptions/me")
      .then((res) => (res.ok ? res.json() : { subscriptions: [] }))
      .then((data) => {
        const ids = new Set<string>(
          (data.subscriptions ?? []).map((s: { projectId: string }) => s.projectId)
        );
        setSubscribedIds(ids);
      })
      .catch(() => {});
  }, []);

  async function toggleSubscription(projectId: string) {
    setFeedback(null);
    const isSub = subscribedIds.has(projectId);
    try {
      const res = await fetch(`/api/subscriptions/me/${projectId}`, {
        method: isSub ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: isSub ? undefined : JSON.stringify({ weightPercent: 25 }),
      });
      if (res.status === 401) {
        setFeedback({ kind: "warn", text: "Sign in with GitHub to follow projects." });
        return;
      }
      if (res.ok) {
        setSubscribedIds((prev) => {
          const next = new Set(prev);
          if (isSub) next.delete(projectId);
          else next.add(projectId);
          return next;
        });
      } else {
        const data = await res.json().catch(() => ({}));
        setFeedback({
          kind: "bad",
          text: data.error || `Failed to update subscription (HTTP ${res.status}).`,
        });
      }
    } catch {
      setFeedback({ kind: "bad", text: "Network error while updating subscription." });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-medium tracking-tight text-[var(--dh-fg)]">
          Marketplace
        </h1>
        <span className="text-xs text-[var(--dh-faint)]">
          {projects.length} active {projects.length === 1 ? "repository" : "repositories"}
        </span>
      </div>

      {/* Filters in soft wells */}
      <div className="dh-card grid gap-3 p-4 sm:grid-cols-12">
        <input
          type="text"
          placeholder="Search repositories..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="dh-input sm:col-span-5"
        />
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="dh-input sm:col-span-3"
        >
          <option value="">All languages</option>
          <option value="Go">Go</option>
          <option value="Rust">Rust</option>
          <option value="TypeScript">TypeScript</option>
          <option value="Python">Python</option>
        </select>
        <select
          value={effort}
          onChange={(e) => setEffort(e.target.value)}
          className="dh-input sm:col-span-2"
        >
          <option value="">Any effort</option>
          <option value="small">Small</option>
          <option value="medium">Medium</option>
        </select>
        <label className="flex items-center gap-2 px-1 text-xs text-[var(--dh-muted)] sm:col-span-2">
          <input
            type="checkbox"
            checked={hasTests}
            onChange={(e) => setHasTests(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--dh-accent)]"
          />
          Has tests
        </label>
      </div>

      {feedback && <Notice kind={feedback.kind}>{feedback.text}</Notice>}

      {loading ? (
        <p className="py-10 text-sm text-[var(--dh-faint)]">Loading...</p>
      ) : projects.length === 0 ? (
        <div className="dh-card p-8 text-center text-sm text-[var(--dh-muted)]">
          No matching repositories.{" "}
          <Link href="/dashboard/maintainer" className="text-[var(--dh-accent)] underline">
            Connect one
          </Link>
          .
        </div>
      ) : (
        <div className="dh-card divide-y divide-[var(--dh-edge)]/60">
          {projects.map((p) => {
            const following = subscribedIds.has(p.id);
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/projects/${p.owner}/${p.repo}`}
                      className="text-sm font-medium text-[var(--dh-fg)] hover:underline"
                    >
                      {p.owner}/{p.repo}
                    </Link>
                    {p.primaryLanguage && <Badge>{p.primaryLanguage}</Badge>}
                    <Badge tone="blue">{p.openIssueCount} open</Badge>
                    {p.resolvedIssueCount > 0 && (
                      <Badge tone="green">{p.resolvedIssueCount} merged</Badge>
                    )}
                  </div>
                  {p.description && (
                    <p className="max-w-2xl text-xs leading-relaxed text-[var(--dh-muted)]">
                      {p.description}
                    </p>
                  )}
                  {p.testCommand && (
                    <code className="inline-block font-mono text-[11px] text-[var(--dh-faint)]">
                      {p.testCommand}
                    </code>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSubscription(p.id)}
                    className="dh-button"
                    data-quiet=""
                  >
                    {following ? "Following" : "Follow"}
                  </button>
                  <Link
                    href={`/projects/${p.owner}/${p.repo}`}
                    className="dh-button"
                  >
                    Issues
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
