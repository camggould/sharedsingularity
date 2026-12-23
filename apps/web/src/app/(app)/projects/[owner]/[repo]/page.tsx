"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Notice } from "@/components/dh";

interface IssueItem {
  id: string;
  githubIssueNumber: number;
  url: string;
  state: string;
  effortTag: string | null;
  snapshot: {
    id: string;
    title: string;
    sanitizedBody: string;
    baseCommitSha: string;
  } | null;
}

interface ProjectDetail {
  project: {
    id: string;
    owner: string;
    repo: string;
    description: string | null;
    license: string | null;
    primaryLanguage: string | null;
    optInLabel: string;
    testCommand: string | null;
    maxFiles: number | null;
    maxLines: number | null;
    guidelinesMd: string | null;
  };
  issues: IssueItem[];
  recentPrs: Array<{
    runId: string;
    prUrl: string;
    prState: string | null;
    provider: string;
    issueNumber: number;
    donorLogin: string;
  }>;
}

export default function ProjectDetailPage() {
  const params = useParams<{ owner: string; repo: string }>();
  const [data, setData] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimedCommand, setClaimedCommand] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/marketplace/projects/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setData(json);
      } else if (res.status === 404) {
        setData(null);
      } else {
        setData(null);
        setLoadError(json.error || `Failed to load project (HTTP ${res.status}).`);
      }
    } catch {
      setData(null);
      setLoadError("Network error while loading project.");
    } finally {
      setLoading(false);
    }
  }, [params.owner, params.repo]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleClaim(issueId: string) {
    setError(null);
    setClaimingId(issueId);
    try {
      const res = await fetch("/api/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issueId }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = `/api/auth/github?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      if (!res.ok) {
        setError(json.error || `Could not claim lease (HTTP ${res.status}).`);
        return;
      }
      setClaimedCommand(`quotapool run --lease ${json.lease.id}`);
      await load();
    } catch {
      setError("Network error while claiming lease.");
    } finally {
      setClaimingId(null);
    }
  }

  async function copyCommand(cmd: string) {
    await navigator.clipboard.writeText(cmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) return <p className="py-10 text-sm text-[var(--dh-faint)]">Loading...</p>;
  if (loadError) return <Notice kind="bad">{loadError}</Notice>;
  if (!data) return <p className="py-10 text-sm text-[var(--dh-muted)]">Project not found.</p>;

  const { project, issues, recentPrs } = data;

  return (
    <div className="space-y-8">
      <header className="dh-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-medium tracking-tight text-[var(--dh-fg)]">
            {project.owner}/{project.repo}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {project.primaryLanguage && <Badge>{project.primaryLanguage}</Badge>}
            {project.license && <Badge>{project.license}</Badge>}
            <Badge tone="blue">{project.optInLabel}</Badge>
          </div>
        </div>

        {project.description && (
          <p className="text-sm text-[var(--dh-muted)]">{project.description}</p>
        )}

        <dl className="grid gap-4 border-t border-[var(--dh-edge)]/60 pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[var(--dh-faint)]">Test command</dt>
            <dd className="mt-1 font-mono text-[var(--dh-fg)]">
              {project.testCommand || "None"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--dh-faint)]">Diff budget</dt>
            <dd className="mt-1 text-[var(--dh-fg)]">
              {project.maxFiles ? `≤ ${project.maxFiles} files` : "No file cap"},{" "}
              {project.maxLines ? `≤ ${project.maxLines} lines` : "no line cap"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--dh-faint)]">Guidelines</dt>
            <dd className="mt-1 text-[var(--dh-muted)]">
              {project.guidelinesMd || "None"}
            </dd>
          </div>
        </dl>
      </header>

      {claimedCommand && (
        <div className="space-y-2 rounded-[14px] bg-[#171717] p-5 text-xs text-white">
          <div className="flex items-center justify-between">
            <span className="text-white/60">Lease claimed. Run locally:</span>
            <button
              type="button"
              onClick={() => copyCommand(claimedCommand)}
              className="font-medium text-white hover:underline"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="overflow-x-auto font-mono">
            <code>{claimedCommand}</code>
          </pre>
        </div>
      )}

      {error && <Notice kind="bad">{error}</Notice>}

      <section className="space-y-3">
        <h2 className="text-base font-medium text-[var(--dh-fg)]">
          Issues ({issues.length})
        </h2>

        {issues.length === 0 ? (
          <div className="dh-card p-6 text-sm text-[var(--dh-muted)]">
            No issues labeled <code>{project.optInLabel}</code> yet.
          </div>
        ) : (
          <div className="dh-card divide-y divide-[var(--dh-edge)]/60">
            {issues.map((iss) => (
              <div key={iss.id} className="space-y-2.5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={iss.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-[var(--dh-fg)] hover:underline"
                      >
                        #{iss.githubIssueNumber} {iss.snapshot?.title ?? "Untitled"}
                      </a>
                      {iss.state === "quarantined" && (
                        <Badge tone="amber">quarantined</Badge>
                      )}
                      {iss.state !== "open" && iss.state !== "quarantined" && (
                        <Badge>{iss.state.replace("_", " ")}</Badge>
                      )}
                    </div>
                    {iss.snapshot && (
                      <div className="flex items-center gap-3 text-xs text-[var(--dh-faint)]">
                        <span>{iss.snapshot.baseCommitSha.slice(0, 8)}</span>
                        {iss.effortTag && <span>{iss.effortTag}</span>}
                      </div>
                    )}
                  </div>

                  {iss.state === "open" && (
                    <button
                      type="button"
                      disabled={claimingId === iss.id}
                      onClick={() => handleClaim(iss.id)}
                      className="dh-button"
                    >
                      {claimingId === iss.id ? "Claiming..." : "Claim"}
                    </button>
                  )}
                </div>

                {iss.snapshot?.sanitizedBody && (
                  <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-[var(--dh-muted)]">
                    {iss.snapshot.sanitizedBody}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {recentPrs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-medium text-[var(--dh-fg)]">Recent PRs</h2>
          <div className="dh-card overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--dh-edge)]/60 text-[var(--dh-faint)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Issue</th>
                  <th className="px-4 py-2.5 font-medium">PR</th>
                  <th className="px-4 py-2.5 font-medium">Donor</th>
                  <th className="px-4 py-2.5 font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dh-edge)]/50">
                {recentPrs.map((pr) => (
                  <tr key={pr.runId}>
                    <td className="px-4 py-3 font-medium">#{pr.issueNumber}</td>
                    <td className="px-4 py-3">
                      <a
                        href={pr.prUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--dh-accent)] hover:underline"
                      >
                        {pr.prUrl}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-[var(--dh-muted)]">@{pr.donorLogin}</td>
                    <td className="px-4 py-3 uppercase text-[var(--dh-faint)]">
                      {pr.prState ?? "draft"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
