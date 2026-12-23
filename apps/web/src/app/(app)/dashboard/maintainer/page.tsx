"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, DitherButton, Notice } from "@/components/dh";

interface MaintainerProject {
  id: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  primaryLanguage: string | null;
  optInLabel: string;
  testCommand: string | null;
  maxFiles: number | null;
  maxLines: number | null;
  syncEnabled: boolean;
  counts: { open: number; claimed: number; quarantined: number; resolved: number };
}

interface QuarantinedIssue {
  id: string;
  projectFullName: string;
  githubIssueNumber: number;
  url: string;
  title: string;
  safetyStatus: string;
  safetyNotes: string;
}

interface IncomingPr {
  runId: string;
  projectFullName: string;
  issueNumber: number;
  prUrl: string;
  prState: string | null;
  donorLogin: string;
  provider: string;
}

interface InstalledRepo {
  installationId: number;
  owner: string;
  repo: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  primaryLanguage: string | null;
  isPrivate: boolean;
  alreadyRegistered: boolean;
}

interface InspectionResult {
  owner: string;
  repo: string;
  description: string | null;
  license: string | null;
  defaultBranch: string;
  primaryLanguage: string | null;
  topics: string[];
  optInLabel: string;
  hasOptInLabel: boolean;
  existingLabels: string[];
  testCommand: string | null;
  maxFiles: number;
  maxLines: number;
  guidelinesMd: string | null;
  hasConfigFile: boolean;
}

export default function MaintainerDashboardPage() {
  const [projects, setProjects] = useState<MaintainerProject[]>([]);
  const [quarantined, setQuarantined] = useState<QuarantinedIssue[]>([]);
  const [recentPrs, setRecentPrs] = useState<IncomingPr[]>([]);
  const [unauthorized, setUnauthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: "good" | "warn" | "bad"; text: string } | null>(
    null
  );

  const [appInstallUrl, setAppInstallUrl] = useState<string | null>(null);
  const [installedRepos, setInstalledRepos] = useState<InstalledRepo[]>([]);

  const [repoQuery, setRepoQuery] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<InspectionResult | null>(null);
  const [selectedInstallationId, setSelectedInstallationId] = useState<number | null>(
    null
  );
  const [copiedLabelCmd, setCopiedLabelCmd] = useState(false);

  const [owner, setOwner] = useState("");
  const [repo, setRepo] = useState("");
  const [description, setDescription] = useState("");
  const [license, setLicense] = useState("");
  const [defaultBranch, setDefaultBranch] = useState("main");
  const [topics, setTopics] = useState<string[]>([]);
  const [primaryLanguage, setPrimaryLanguage] = useState("TypeScript");
  const [optInLabel, setOptInLabel] = useState("agent-ready");
  const [testCommand, setTestCommand] = useState("npm test");
  const [maxFiles, setMaxFiles] = useState("8");
  const [maxLines, setMaxLines] = useState("300");
  const [guidelinesMd, setGuidelinesMd] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const searchParams =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      const callbackInstallId = searchParams?.get("installation_id");
      const installQuery = callbackInstallId
        ? `?installation_id=${encodeURIComponent(callbackInstallId)}`
        : "";

      const [mineRes, instRes] = await Promise.all([
        fetch("/api/projects/mine"),
        fetch(`/api/github/installations${installQuery}`),
      ]);

      if (mineRes.status === 401) {
        setUnauthorized(true);
        return;
      }
      if (mineRes.ok) {
        const data = await mineRes.json();
        setProjects(data.projects ?? []);
        setQuarantined(data.quarantinedIssues ?? []);
        setRecentPrs(data.recentPrs ?? []);
      } else {
        const err = await mineRes.json().catch(() => ({}));
        setMessage({
          kind: "bad",
          text: err.error || `Failed to load repositories (HTTP ${mineRes.status}).`,
        });
      }
      if (instRes.ok) {
        const instData = await instRes.json();
        setAppInstallUrl(instData.appInstallUrl ?? null);
        setInstalledRepos(instData.repositories ?? []);
        if (callbackInstallId) {
          setMessage({
            kind: "good",
            text: "GitHub App connected. Select a repository below.",
          });
        }
      } else if (instRes.status !== 401) {
        const err = await instRes.json().catch(() => ({}));
        setMessage({
          kind: "bad",
          text: err.error || `Failed to load GitHub App installations (HTTP ${instRes.status}).`,
        });
      }
    } catch {
      setMessage({
        kind: "bad",
        text: "Network error while loading maintainer dashboard.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function inspectRepo(target: string, installationId?: number | null) {
    if (!target.trim()) return;
    setInspecting(true);
    setMessage(null);
    setFormError(null);
    try {
      const params = new URLSearchParams({ repo: target.trim() });
      if (installationId) params.set("installationId", String(installationId));
      const res = await fetch(`/api/projects/inspect?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errText = json.error || `Failed to inspect repository (HTTP ${res.status}).`;
        setFormError(errText);
        setMessage({ kind: "bad", text: errText });
        return;
      }

      const info = json.inspection as InspectionResult;
      setInspection(info);
      setSelectedInstallationId(json.installationId ?? installationId ?? null);
      setOwner(info.owner);
      setRepo(info.repo);
      setDescription(info.description ?? "");
      setLicense(info.license ?? "");
      setDefaultBranch(info.defaultBranch || "main");
      setTopics(info.topics ?? []);
      setPrimaryLanguage(info.primaryLanguage ?? "");
      setOptInLabel(info.optInLabel || "agent-ready");
      setTestCommand(info.testCommand ?? "");
      setMaxFiles(String(info.maxFiles ?? 8));
      setMaxLines(String(info.maxLines ?? 300));
      setGuidelinesMd(info.guidelinesMd ?? "");

      setMessage({
        kind: "good",
        text: info.hasConfigFile
          ? "Loaded settings from .github/sharedsingularity.yml."
          : "Auto-detected settings from GitHub.",
      });
    } catch {
      const errText = "Network error while inspecting repository.";
      setFormError(errText);
      setMessage({ kind: "bad", text: errText });
    } finally {
      setInspecting(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          installationId: selectedInstallationId ?? undefined,
          owner,
          repo,
          description: description || undefined,
          license: license || undefined,
          defaultBranch: defaultBranch || "main",
          primaryLanguage: primaryLanguage || undefined,
          topics,
          optInLabel,
          testCommand: testCommand || undefined,
          maxFiles: maxFiles ? Number(maxFiles) : undefined,
          maxLines: maxLines ? Number(maxLines) : undefined,
          guidelinesMd: guidelinesMd || undefined,
          syncEnabled: true,
          autoSync: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fieldErrors = json.details?.fieldErrors
          ? Object.entries(json.details.fieldErrors as Record<string, string[]>)
              .map(([k, v]) => `${k}: ${(v ?? []).join(", ")}`)
              .filter(Boolean)
              .join("; ")
          : "";
        const errText = fieldErrors
          ? `${json.error || "Validation failed"} (${fieldErrors})`
          : json.error || `Failed to register repository (HTTP ${res.status}).`;
        setFormError(errText);
        setMessage({ kind: "bad", text: errText });
        return;
      }

      const syncSummary = json.initialSync
        ? json.initialSync.warning
          ? ` Sync skipped: ${json.initialSync.warning}`
          : ` Backfilled ${json.initialSync.synced} issues (${json.initialSync.quarantined} quarantined).`
        : "";
      setOwner("");
      setRepo("");
      setRepoQuery("");
      setDescription("");
      setLicense("");
      setGuidelinesMd("");
      setInspection(null);
      setSelectedInstallationId(null);
      setMessage({
        kind: "good",
        text: `Enabled ${json.project.owner}/${json.project.repo}.${syncSummary}`,
      });
      await load();
    } catch {
      const errText = "Network error while enabling repository. Please try again.";
      setFormError(errText);
      setMessage({ kind: "bad", text: errText });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSync(projectId: string) {
    setMessage(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/sync`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "bad", text: json.error || `Sync failed (HTTP ${res.status}).` });
      } else {
        setMessage({
          kind: "good",
          text: `Synced ${json.synced} issues (${json.quarantined} quarantined) at ${json.baseCommitSha.slice(0, 8)}.`,
        });
        await load();
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while syncing repository." });
    }
  }

  async function handleApprove(issueId: string) {
    setMessage(null);
    try {
      const res = await fetch(`/api/issues/${issueId}/approve`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessage({ kind: "good", text: "Approved snapshot and moved issue to open." });
        await load();
      } else {
        setMessage({
          kind: "bad",
          text: json.error || `Failed to approve snapshot (HTTP ${res.status}).`,
        });
      }
    } catch {
      setMessage({ kind: "bad", text: "Network error while approving snapshot." });
    }
  }

  function copyLabelCommand() {
    const cmd = `gh label create ${optInLabel || "agent-ready"} --repo ${owner}/${repo} --color 2563ff --description "Opt-in for sharedsingularity agent PRs"`;
    navigator.clipboard?.writeText(cmd);
    setCopiedLabelCmd(true);
    setTimeout(() => setCopiedLabelCmd(false), 2000);
  }

  if (unauthorized) {
    return (
      <div className="dh-card mx-auto max-w-sm space-y-4 p-8 text-center">
        <h1 className="text-lg font-medium text-[var(--dh-fg)]">Sign in to manage repos</h1>
        <p className="text-xs text-[var(--dh-muted)]">
          Connect repositories, configure diff budgets, and review quarantined issues.
        </p>
        <div className="pt-1">
          <DitherButton href="/api/auth/github?next=/dashboard/maintainer">
            Sign in with GitHub
          </DitherButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-tight text-[var(--dh-fg)]">
          Repositories
        </h1>
        {appInstallUrl && (
          <DitherButton href={appInstallUrl}>Install GitHub App</DitherButton>
        )}
      </div>

      {message && <Notice kind={message.kind}>{message.text}</Notice>}

      {installedRepos.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-medium text-[var(--dh-fg)]">
            GitHub App Access ({installedRepos.length})
          </h2>
          <div className="dh-card divide-y divide-[var(--dh-edge)]/60">
            {installedRepos.map((r) => (
              <div
                key={r.fullName}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-medium text-[var(--dh-fg)]">
                    {r.fullName}
                  </span>
                  {r.primaryLanguage && <Badge>{r.primaryLanguage}</Badge>}
                </div>
                {r.alreadyRegistered ? (
                  <Badge tone="green">Connected</Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRepoQuery(r.fullName);
                      inspectRepo(r.fullName, r.installationId);
                    }}
                    className="dh-button"
                    data-quiet=""
                  >
                    Auto-Detect
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Connect & Auto-Detect */}
      <section className="dh-card space-y-5 p-6">
        <h2 className="text-sm font-medium text-[var(--dh-fg)]">Connect Repository</h2>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            placeholder="owner/repo or https://github.com/owner/repo"
            value={repoQuery}
            onChange={(e) => setRepoQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                inspectRepo(repoQuery);
              }
            }}
            className="dh-input flex-1"
          />
          <button
            type="button"
            disabled={inspecting || !repoQuery.trim()}
            onClick={() => inspectRepo(repoQuery)}
            className="dh-button shrink-0"
            data-quiet=""
          >
            {inspecting ? "Detecting..." : "Auto-Detect"}
          </button>
        </div>

        {inspection && !inspection.hasOptInLabel && (
          <Notice kind="warn" title={`Label "${optInLabel}" not found.`}>
            <button
              type="button"
              onClick={copyLabelCommand}
              className="mr-3 font-medium text-[var(--dh-fg)] underline"
            >
              {copiedLabelCmd ? "Copied gh command" : "Copy gh label create"}
            </button>
            <a
              href={`https://github.com/${inspection.owner}/${inspection.repo}/labels`}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              GitHub Labels
            </a>
          </Notice>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="dh-field">
              <span>Owner</span>
              <input
                required
                placeholder="camggould"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="dh-input"
              />
            </label>
            <label className="dh-field">
              <span>Repository</span>
              <input
                required
                placeholder="sharedsingularity"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                className="dh-input"
              />
            </label>
            <label className="dh-field">
              <span>Language</span>
              <input
                placeholder="TypeScript"
                value={primaryLanguage}
                onChange={(e) => setPrimaryLanguage(e.target.value)}
                className="dh-input"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="dh-field">
              <span>Opt-in label</span>
              <input
                required
                list="existing-github-labels"
                placeholder="agent-ready"
                value={optInLabel}
                onChange={(e) => setOptInLabel(e.target.value)}
                className="dh-input"
              />
              <datalist id="existing-github-labels">
                {(inspection?.existingLabels ?? []).map((lbl) => (
                  <option key={lbl} value={lbl} />
                ))}
              </datalist>
            </label>
            <label className="dh-field">
              <span>Test command</span>
              <input
                placeholder="npm test"
                value={testCommand}
                onChange={(e) => setTestCommand(e.target.value)}
                className="dh-input"
              />
            </label>
            <label className="dh-field">
              <span>Max files</span>
              <input
                type="number"
                min={1}
                placeholder="8"
                value={maxFiles}
                onChange={(e) => setMaxFiles(e.target.value)}
                className="dh-input"
              />
            </label>
            <label className="dh-field">
              <span>Max lines</span>
              <input
                type="number"
                min={10}
                placeholder="300"
                value={maxLines}
                onChange={(e) => setMaxLines(e.target.value)}
                className="dh-input"
              />
            </label>
          </div>

          <label className="dh-field">
            <span>Guidelines (optional)</span>
            <textarea
              rows={2}
              value={guidelinesMd}
              onChange={(e) => setGuidelinesMd(e.target.value)}
              className="dh-input"
            />
          </label>

          {formError && <Notice kind="bad">{formError}</Notice>}

          <button type="submit" disabled={submitting} className="dh-button">
            {submitting ? "Enabling..." : "Enable & Sync"}
          </button>
        </form>
      </section>

      {/* Connected Repos */}
      <section className="space-y-3">
        <h2 className="text-base font-medium text-[var(--dh-fg)]">
          Connected ({projects.length})
        </h2>
        {loading ? (
          <p className="text-xs text-[var(--dh-faint)]">Loading...</p>
        ) : projects.length === 0 ? (
          <p className="text-xs text-[var(--dh-faint)]">None yet.</p>
        ) : (
          <div className="dh-card overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--dh-edge)]/60 text-[var(--dh-faint)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Repository</th>
                  <th className="px-4 py-2.5 font-medium">Label</th>
                  <th className="px-4 py-2.5 font-medium">Tests</th>
                  <th className="px-4 py-2.5 font-medium">Open</th>
                  <th className="px-4 py-2.5 font-medium">Quarantined</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dh-edge)]/50">
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/projects/${p.owner}/${p.repo}`}
                        className="text-[var(--dh-fg)] hover:underline"
                      >
                        {p.owner}/{p.repo}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[var(--dh-muted)]">
                      {p.optInLabel}
                    </td>
                    <td className="px-4 py-3 font-mono text-[var(--dh-muted)]">
                      {p.testCommand || "—"}
                    </td>
                    <td className="px-4 py-3">{p.counts.open}</td>
                    <td className="px-4 py-3">{p.counts.quarantined}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSync(p.id)}
                        className="font-medium text-[var(--dh-accent)] hover:underline"
                      >
                        Sync
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quarantined */}
      <section className="space-y-3">
        <h2 className="text-base font-medium text-[var(--dh-fg)]">
          Quarantined ({quarantined.length})
        </h2>
        {quarantined.length === 0 ? (
          <p className="text-xs text-[var(--dh-faint)]">None.</p>
        ) : (
          <div className="dh-card divide-y divide-[var(--dh-edge)]/60">
            {quarantined.map((q) => (
              <div
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="space-y-1">
                  <a
                    href={q.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-medium text-[var(--dh-fg)] hover:underline"
                  >
                    {q.projectFullName}#{q.githubIssueNumber} {q.title}
                  </a>
                  <p className="text-xs text-amber-800">{q.safetyNotes}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleApprove(q.id)}
                  className="dh-button"
                >
                  Approve
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Incoming PRs */}
      <section className="space-y-3">
        <h2 className="text-base font-medium text-[var(--dh-fg)]">
          Incoming PRs ({recentPrs.length})
        </h2>
        {recentPrs.length === 0 ? (
          <p className="text-xs text-[var(--dh-faint)]">None yet.</p>
        ) : (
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
                    <td className="px-4 py-3 font-medium">
                      {pr.projectFullName}#{pr.issueNumber}
                    </td>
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
        )}
      </section>
    </div>
  );
}
