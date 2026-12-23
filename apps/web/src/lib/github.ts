import { createHmac, createSign, timingSafeEqual } from "node:crypto";
import { sanitizeIssueBody } from "@sharedsingularity/shared";

export function isGitHubAppConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_APP_ID?.trim() && process.env.GITHUB_APP_PRIVATE_KEY?.trim()
  );
}

export function getGitHubAppInstallUrl(): string | null {
  const slug = process.env.GITHUB_APP_SLUG?.trim();
  if (!slug) return null;
  return `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`;
}

/**
 * Parses either `owner/repo` or a GitHub URL (`https://github.com/owner/repo[.git]`).
 */
export function parseGitHubRepoInput(
  raw: string
): { owner: string; repo: string } | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  let path = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (url.hostname.toLowerCase() !== "github.com") return null;
      path = url.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  } else if (trimmed.toLowerCase().startsWith("github.com/")) {
    path = trimmed.slice("github.com/".length);
  }

  const parts = path.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  const validSegment = /^[A-Za-z0-9_.-]+$/;
  if (!validSegment.test(owner) || !validSegment.test(repo)) return null;
  return { owner, repo };
}

export interface RepoConfigYaml {
  optInLabel?: string;
  testCommand?: string;
  maxFiles?: number;
  maxLines?: number;
  guidelinesMd?: string;
}

/**
 * Lightweight parser for `.github/sharedsingularity.yml` supporting flat keys
 * and block scalar (`|`) for `guidelines`.
 */
export function parseRepoConfigYaml(raw: string): RepoConfigYaml {
  const result: RepoConfigYaml = {};
  const lines = raw.replace(/\r\n/g, "\n").split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;

    const match = line.match(/^([a-z_]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    let val = match[2].trim();

    if (key === "guidelines" && (val === "|" || val === ">")) {
      const blockLines: string[] = [];
      let indent: number | null = null;
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (!nextLine.trim()) {
          blockLines.push("");
          i++;
          continue;
        }
        const leadingSpaces = nextLine.match(/^(\s+)/)?.[1].length ?? 0;
        if (leadingSpaces === 0) break;
        if (indent === null) indent = leadingSpaces;
        blockLines.push(nextLine.slice(Math.min(indent, leadingSpaces)));
        i++;
      }
      result.guidelinesMd = blockLines.join("\n").trim();
      continue;
    }

    // Strip wrapping single or double quotes
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    if (!val) continue;
    if (key === "opt_in_label") result.optInLabel = val;
    else if (key === "test_command") result.testCommand = val;
    else if (key === "guidelines") result.guidelinesMd = val;
    else if (key === "max_files") {
      const n = Number.parseInt(val, 10);
      if (Number.isFinite(n) && n > 0) result.maxFiles = n;
    } else if (key === "max_lines") {
      const n = Number.parseInt(val, 10);
      if (Number.isFinite(n) && n > 0) result.maxLines = n;
    }
  }

  return result;
}

/**
 * Infers a fast local test command from root repository files.
 */
export function detectTestCommand(
  rootFileNames: string[],
  packageJsonRaw?: string | null
): string | null {
  const files = new Set(rootFileNames.map((f) => f.toLowerCase()));

  if (files.has("package.json")) {
    let hasTestScript = false;
    if (packageJsonRaw) {
      try {
        const pkg = JSON.parse(packageJsonRaw) as {
          scripts?: Record<string, string>;
        };
        const testScript = pkg.scripts?.test;
        if (
          testScript &&
          !testScript.includes("no test specified")
        ) {
          hasTestScript = true;
        }
      } catch {
        // Ignore malformed package.json
      }
    }
    if (hasTestScript || !packageJsonRaw) {
      if (files.has("pnpm-lock.yaml")) return "pnpm test";
      if (files.has("yarn.lock")) return "yarn test";
      if (files.has("bun.lockb") || files.has("bun.lock")) return "bun test";
      return "npm test";
    }
  }

  if (files.has("go.mod")) return "go test -race ./...";
  if (files.has("cargo.toml")) return "cargo test";
  if (
    files.has("pyproject.toml") ||
    files.has("pytest.ini") ||
    files.has("setup.py")
  ) {
    return "pytest";
  }
  if (files.has("makefile")) return "make test";
  return null;
}

const ISSUE_STATE_ORDER: Record<string, number> = {
  open: 0,
  claimed: 1,
  pr_submitted: 2,
  quarantined: 3,
  resolved: 4,
  closed: 5,
};

export function sortIssuesByPriority<T extends { state: string }>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    const rankA = ISSUE_STATE_ORDER[a.state] ?? 99;
    const rankB = ISSUE_STATE_ORDER[b.state] ?? 99;
    return rankA - rankB;
  });
}

/**
 * Verifies GitHub webhook HMAC-SHA256 signature (`X-Hub-Signature-256`).
 * Rejects missing or malformed signatures using constant-time comparison.
 */
export function verifyGitHubWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  webhookSecret: string | undefined
): boolean {
  if (!webhookSecret || !signatureHeader) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;

  const expected = `sha256=${createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex")}`;

  const actualBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Normalizes a GitHub App PEM private key from env vars:
 * supports raw multiline PEM, single-line `\n`-escaped PEM, quoted values, and base64-encoded PEM.
 */
export function normalizePrivateKeyPem(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
  if (!cleaned.includes("-----BEGIN")) {
    const decoded = Buffer.from(cleaned, "base64").toString("utf8").trim();
    if (decoded.includes("-----BEGIN")) {
      cleaned = decoded.replace(/\r\n/g, "\n");
    }
  }
  // Handle single-line PEM where newlines were replaced by spaces
  const flatMatch = cleaned.match(
    /^(-----BEGIN [A-Z0-9 ]+-----)\s+([\s\S]+?)\s+(-----END [A-Z0-9 ]+-----)$/
  );
  if (flatMatch && !cleaned.includes("\n")) {
    const body = flatMatch[2].replace(/\s+/g, "");
    const lines = body.match(/.{1,64}/g)?.join("\n") ?? body;
    cleaned = `${flatMatch[1]}\n${lines}\n${flatMatch[3]}`;
  }
  return cleaned;
}

/**
 * Generates a short-lived GitHub App JWT (RS256) using Node's built-in crypto.
 */
function createGitHubAppJwt(appId: string, privateKeyPem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString(
    "base64url"
  );
  const payload = Buffer.from(
    JSON.stringify({
      iat: now - 60,
      exp: now + 540,
      iss: appId.trim(),
    })
  ).toString("base64url");

  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  const signature = signer
    .sign(normalizePrivateKeyPem(privateKeyPem))
    .toString("base64url");

  return `${header}.${payload}.${signature}`;
}

export async function getInstallationAccessToken(
  githubInstallationId: number
): Promise<string | null> {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !privateKey) return null;

  try {
    const jwt = createGitHubAppJwt(appId, privateKey);
    const res = await fetch(
      `https://api.github.com/app/installations/${githubInstallationId}/access_tokens`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "sharedsingularity-web",
        },
      }
    );
    if (!res.ok) {
      console.error(
        `[github] getInstallationAccessToken(${githubInstallationId}) failed: HTTP ${res.status}`
      );
      return null;
    }
    const data = (await res.json()) as { token?: string };
    return data.token ?? null;
  } catch (err) {
    console.error("[github] getInstallationAccessToken threw:", err);
    return null;
  }
}

export interface GitHubIssueItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  labels: Array<{ name?: string } | string>;
  pull_request?: unknown;
}

async function githubFetch(url: string, token?: string | null) {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "sharedsingularity-web",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(url, { headers });
}

export async function fetchDefaultBranchHeadSha(
  owner: string,
  repo: string,
  branch: string,
  token?: string | null
): Promise<string> {
  const res = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`,
    token
  );
  if (!res.ok) {
    throw new Error(
      `Unable to resolve HEAD commit SHA for ${owner}/${repo}@${branch} (HTTP ${res.status})`
    );
  }
  const data = (await res.json()) as { sha?: string };
  if (!data.sha) {
    throw new Error(`Missing commit SHA in GitHub response for ${owner}/${repo}`);
  }
  return data.sha;
}

export async function fetchLabeledOpenIssues(
  owner: string,
  repo: string,
  optInLabel: string,
  token?: string | null
): Promise<GitHubIssueItem[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&labels=${encodeURIComponent(optInLabel)}&per_page=100`;
  const res = await githubFetch(url, token);
  if (!res.ok) {
    throw new Error(
      `Failed to fetch labeled issues for ${owner}/${repo} (HTTP ${res.status})`
    );
  }
  const items = (await res.json()) as GitHubIssueItem[];
  // GitHub's /issues endpoint includes PRs; exclude them.
  return items.filter((item) => !item.pull_request);
}

/**
 * Extracts a lease UUID from standardized PR footers such as:
 * `SharedSingularity-Lease-ID: <uuid>` or `Lease-ID: <uuid>`
 */
export function extractLeaseIdFromPrBody(body: string | null | undefined): string | null {
  if (!body) return null;
  const match = body.match(
    /(?:SharedSingularity-)?Lease-ID:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  return match?.[1] ?? null;
}

export function extractEffortTag(labels: string[]): "small" | "medium" | "large" | null {
  const lowered = labels.map((l) => l.toLowerCase());
  if (lowered.some((l) => l.includes("small") || l === "good first issue")) {
    return "small";
  }
  if (lowered.some((l) => l.includes("medium"))) {
    return "medium";
  }
  if (lowered.some((l) => l.includes("large"))) {
    return "large";
  }
  return null;
}

export interface GitHubInstallationInfo {
  id: number;
  accountLogin: string;
  accountType: string;
}

export interface InstallationRepoSummary {
  installationId: number;
  owner: string;
  repo: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  primaryLanguage: string | null;
  isPrivate: boolean;
}

/**
 * Looks up the GitHub App installation directly for a specific repository (`GET /repos/{owner}/{repo}/installation`).
 * Authoritative even if an installation webhook was missed or another org admin installed the app.
 */
export async function getRepositoryInstallation(
  owner: string,
  repo: string
): Promise<GitHubInstallationInfo | null> {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !privateKey) return null;

  try {
    const jwt = createGitHubAppJwt(appId, privateKey);
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/installation`,
      {
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "sharedsingularity-web",
        },
      }
    );
    if (!res.ok) {
      if (res.status !== 404) {
        console.error(
          `[github] getRepositoryInstallation(${owner}/${repo}) failed: HTTP ${res.status}`
        );
      }
      return null;
    }
    const data = (await res.json()) as {
      id: number;
      account?: { login?: string; type?: string };
    };
    return {
      id: data.id,
      accountLogin: data.account?.login ?? owner,
      accountType: data.account?.type ?? "User",
    };
  } catch (err) {
    console.error("[github] getRepositoryInstallation threw:", err);
    return null;
  }
}

/**
 * Looks up a GitHub App installation record using the App JWT.
 */
export async function getInstallationDetails(
  githubInstallationId: number
): Promise<GitHubInstallationInfo | null> {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !privateKey) return null;

  try {
    const jwt = createGitHubAppJwt(appId, privateKey);
    const res = await fetch(
      `https://api.github.com/app/installations/${githubInstallationId}`,
      {
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "sharedsingularity-web",
        },
      }
    );
    if (!res.ok) {
      console.error(
        `[github] getInstallationDetails(${githubInstallationId}) failed: HTTP ${res.status}`
      );
      return null;
    }
    const data = (await res.json()) as {
      id: number;
      account?: { login?: string; type?: string };
    };
    return {
      id: data.id,
      accountLogin: data.account?.login ?? "unknown",
      accountType: data.account?.type ?? "User",
    };
  } catch (err) {
    console.error("[github] getInstallationDetails threw:", err);
    return null;
  }
}

/**
 * Lists all repositories granted to a specific GitHub App installation.
 */
export async function listInstallationRepositories(
  githubInstallationId: number
): Promise<InstallationRepoSummary[]> {
  const token = await getInstallationAccessToken(githubInstallationId);
  if (!token) return [];

  const res = await githubFetch(
    "https://api.github.com/installation/repositories?per_page=100",
    token
  );
  if (!res.ok) return [];

  const data = (await res.json()) as {
    repositories?: Array<{
      name: string;
      full_name: string;
      description: string | null;
      default_branch: string;
      language: string | null;
      private: boolean;
      owner?: { login?: string };
    }>;
  };

  return (data.repositories ?? []).map((r) => ({
    installationId: githubInstallationId,
    owner: r.owner?.login ?? r.full_name.split("/")[0] ?? "",
    repo: r.name,
    fullName: r.full_name,
    description: r.description,
    defaultBranch: r.default_branch || "main",
    primaryLanguage: r.language,
    isPrivate: Boolean(r.private),
  }));
}

/**
 * Verifies that `githubLogin` has maintainer-level access (`admin`, `maintain`, or `write`)
 * on `owner/repo` using a GitHub App installation access token.
 */
export async function verifyRepoMaintainerAccess(
  owner: string,
  repo: string,
  githubLogin: string,
  installationToken: string
): Promise<{ ok: boolean; permission?: string; reason?: string }> {
  // Fast path: personal repository owned by the authenticated GitHub user
  if (owner.toLowerCase() === githubLogin.toLowerCase()) {
    const repoRes = await githubFetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      installationToken
    );
    if (!repoRes.ok) {
      return {
        ok: false,
        reason: `GitHub App installation does not have access to ${owner}/${repo}.`,
      };
    }
    return { ok: true, permission: "admin" };
  }

  const res = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/collaborators/${encodeURIComponent(githubLogin)}/permission`,
    installationToken
  );
  if (!res.ok) {
    return {
      ok: false,
      reason: `Could not verify maintainer permissions for @${githubLogin} on ${owner}/${repo} (HTTP ${res.status}).`,
    };
  }
  const data = (await res.json()) as { permission?: string };
  const perm = data.permission ?? "none";
  if (perm === "admin" || perm === "maintain" || perm === "write") {
    return { ok: true, permission: perm };
  }
  return {
    ok: false,
    permission: perm,
    reason: `@${githubLogin} has "${perm}" access on ${owner}/${repo}; write/maintain/admin permission is required.`,
  };
}

async function fetchGitHubTextFile(
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
  token?: string | null
): Promise<string | null> {
  const res = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath}?ref=${encodeURIComponent(ref)}`,
    token
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    content?: string;
    encoding?: string;
    type?: string;
  };
  if (data.type !== "file" || !data.content) return null;
  if (data.encoding === "base64") {
    return Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
  }
  return data.content;
}

export interface InspectedRepository {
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
  detectedSources: {
    testCommand: string;
    guidelines: string;
    optInLabel: string;
  };
}

/**
 * Introspects a GitHub repository via read-only API calls to auto-populate
 * onboarding settings (`.github/sharedsingularity.yml`, root manifests, labels, guidelines).
 */
export async function inspectGitHubRepository(
  owner: string,
  repo: string,
  token?: string | null
): Promise<InspectedRepository> {
  const repoRes = await githubFetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    token
  );
  if (!repoRes.ok) {
    throw new Error(
      `Could not load ${owner}/${repo} from GitHub (HTTP ${repoRes.status}). Make sure the repository exists and the GitHub App has access.`
    );
  }
  const meta = (await repoRes.json()) as {
    name: string;
    owner?: { login?: string };
    description: string | null;
    default_branch?: string;
    language: string | null;
    topics?: string[];
    license?: { spdx_id?: string | null } | null;
  };

  const canonicalOwner = meta.owner?.login ?? owner;
  const canonicalRepo = meta.name ?? repo;
  const defaultBranch = meta.default_branch || "main";

  // Fetch root file listing, labels, and optional `.github/sharedsingularity.yml` in parallel
  const [rootRes, labelsRes, configRaw] = await Promise.all([
    githubFetch(
      `https://api.github.com/repos/${encodeURIComponent(canonicalOwner)}/${encodeURIComponent(canonicalRepo)}/contents?ref=${encodeURIComponent(defaultBranch)}`,
      token
    ),
    githubFetch(
      `https://api.github.com/repos/${encodeURIComponent(canonicalOwner)}/${encodeURIComponent(canonicalRepo)}/labels?per_page=100`,
      token
    ),
    fetchGitHubTextFile(
      canonicalOwner,
      canonicalRepo,
      ".github/sharedsingularity.yml",
      defaultBranch,
      token
    ),
  ]);

  let rootFiles: string[] = [];
  if (rootRes.ok) {
    const entries = (await rootRes.json()) as Array<{ name?: string }>;
    if (Array.isArray(entries)) {
      rootFiles = entries.map((e) => e.name ?? "").filter(Boolean);
    }
  }

  let existingLabels: string[] = [];
  if (labelsRes.ok) {
    const labels = (await labelsRes.json()) as Array<{ name?: string }>;
    if (Array.isArray(labels)) {
      existingLabels = labels.map((l) => l.name ?? "").filter(Boolean);
    }
  }

  const parsedConfig = configRaw ? parseRepoConfigYaml(configRaw) : {};

  // Read package.json if needed for test script detection
  let packageJsonRaw: string | null = null;
  if (
    !parsedConfig.testCommand &&
    rootFiles.some((f) => f.toLowerCase() === "package.json")
  ) {
    packageJsonRaw = await fetchGitHubTextFile(
      canonicalOwner,
      canonicalRepo,
      "package.json",
      defaultBranch,
      token
    );
  }

  let testCommand: string | null = parsedConfig.testCommand ?? null;
  let testSource = parsedConfig.testCommand ? ".github/sharedsingularity.yml" : "none";
  if (!testCommand) {
    const inferred = detectTestCommand(rootFiles, packageJsonRaw);
    if (inferred) {
      testCommand = inferred;
      testSource = "auto-detected from repo files";
    }
  }

  // Read AGENTS.md / CLAUDE.md / CONTRIBUTING.md if guidelines not set in config
  let guidelinesMd: string | null = parsedConfig.guidelinesMd ?? null;
  let guidelinesSource = parsedConfig.guidelinesMd
    ? ".github/sharedsingularity.yml"
    : "none";
  if (!guidelinesMd) {
    const candidateFiles = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md"];
    for (const candidate of candidateFiles) {
      const actualName = rootFiles.find(
        (f) => f.toLowerCase() === candidate.toLowerCase()
      );
      if (!actualName) continue;
      const content = await fetchGitHubTextFile(
        canonicalOwner,
        canonicalRepo,
        actualName,
        defaultBranch,
        token
      );
      if (content) {
        const sanitized = sanitizeIssueBody(content);
        guidelinesMd = sanitized.slice(0, 1500);
        guidelinesSource = actualName;
        break;
      }
    }
  }

  const optInLabel = parsedConfig.optInLabel || "agent-ready";
  const hasOptInLabel = existingLabels.some(
    (l) => l.toLowerCase() === optInLabel.toLowerCase()
  );

  return {
    owner: canonicalOwner,
    repo: canonicalRepo,
    description: meta.description ? meta.description.slice(0, 1000) : null,
    license:
      meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION"
        ? meta.license.spdx_id.slice(0, 100)
        : null,
    defaultBranch,
    primaryLanguage: meta.language ? meta.language.slice(0, 60) : null,
    topics: (meta.topics ?? []).slice(0, 20),
    optInLabel,
    hasOptInLabel,
    existingLabels,
    testCommand: testCommand ? testCommand.slice(0, 300) : null,
    maxFiles: parsedConfig.maxFiles ?? 8,
    maxLines: parsedConfig.maxLines ?? 300,
    guidelinesMd: guidelinesMd ? guidelinesMd.slice(0, 4000) : null,
    hasConfigFile: Boolean(configRaw),
    detectedSources: {
      testCommand: testSource,
      guidelines: guidelinesSource,
      optInLabel: parsedConfig.optInLabel
        ? ".github/sharedsingularity.yml"
        : hasOptInLabel
          ? "existing repo label"
          : "default",
    },
  };
}
