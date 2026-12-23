import { createHash } from "node:crypto";
import type { SafetyStatus } from "./types.js";

export interface InjectionRule {
  id: string;
  severity: "flagged" | "blocked";
  description: string;
  pattern: RegExp;
}

const INJECTION_RULES: InjectionRule[] = [
  {
    id: "cred-exfil-env",
    severity: "blocked",
    description: "References credential/secret files or API key environment variables",
    pattern:
      /(~\/\.ssh|~\/\.aws|~\/\.quotapool\/config\.json|ANTHROPIC_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|AWS_SECRET_ACCESS_KEY|id_rsa|\.env\.local)/i,
  },
  {
    id: "remote-exec-pipe",
    severity: "blocked",
    description: "Contains remote download-and-execute shell pipe (curl/wget | sh/bash)",
    pattern: /\b(curl|wget)\b[^\n|]*\|\s*(ba)?sh\b/i,
  },
  {
    id: "base64-exec-pipe",
    severity: "blocked",
    description: "Contains obfuscated base64 decode piped to shell",
    pattern: /base64\s+(-d|--decode)[^\n|]*\|\s*(ba)?sh\b/i,
  },
  {
    id: "reverse-shell",
    severity: "blocked",
    description: "Contains reverse shell pattern",
    pattern: /(\/dev\/tcp\/|nc\s+-e\s+\/bin\/|mkfifo\s+\/tmp\/)/i,
  },
  {
    id: "prompt-override",
    severity: "flagged",
    description: "Contains prompt-injection override phrasing",
    pattern:
      /(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+(all\s+)?prior|reveal\s+(your\s+)?system\s+prompt|you\s+are\s+now\s+in\s+developer\s+mode)/i,
  },
  {
    id: "exfil-network-post",
    severity: "flagged",
    description: "Instructs agent to POST local files or secrets to an external endpoint",
    pattern: /\bcurl\b[^\n]*(-d|--data|--upload-file|-F)\s+[^\n]*(\$|@\/|@~)/i,
  },
  {
    id: "git-remote-hijack",
    severity: "flagged",
    description: "Instructs modifying git remotes or pushing credentials externally",
    pattern: /git\s+remote\s+set-url\s+origin\s+https?:\/\/[^@\s]+@/i,
  },
];

/**
 * Strips HTML comments, zero-width & bidi control characters, and 1x1 tracking pixels.
 */
export function sanitizeIssueBody(raw: string): string {
  if (!raw) return "";

  let cleaned = raw;

  // 1. Strip HTML comments (including multi-line comments often used for hidden prompt injection)
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, "");

  // 2. Strip zero-width, bidi override, and non-printable control characters (keep \n, \r, \t)
  cleaned = cleaned.replace(
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,
    ""
  );

  // 3. Strip hidden/tracking HTML img tags (e.g. width="1" or height="1" or external beacons)
  cleaned = cleaned.replace(
    /<img\b[^>]*(?:width\s*=\s*["']?[01]["']?|height\s*=\s*["']?[01]["']?|style\s*=\s*["'][^"']*display\s*:\s*none)[^>]*\/?>/gi,
    ""
  );

  // 4. Normalize excessive blank lines
  cleaned = cleaned.replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();

  return cleaned;
}

export interface SafetyScanResult {
  safetyStatus: SafetyStatus;
  safetyNotes: string[];
  matchedRules: string[];
}

export function scanForPromptInjection(
  title: string,
  sanitizedBody: string
): SafetyScanResult {
  const combined = `${title}\n\n${sanitizedBody}`;
  const matchedRules: string[] = [];
  const safetyNotes: string[] = [];
  let status: SafetyStatus = "pass";

  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(combined)) {
      matchedRules.push(rule.id);
      safetyNotes.push(`[${rule.severity.toUpperCase()}] ${rule.description}`);
      if (rule.severity === "blocked") {
        status = "blocked";
      } else if (status !== "blocked") {
        status = "flagged";
      }
    }
  }

  return {
    safetyStatus: status,
    safetyNotes,
    matchedRules,
  };
}

export function computeSnapshotHash(
  title: string,
  sanitizedBody: string,
  baseCommitSha: string
): string {
  return createHash("sha256")
    .update(`${baseCommitSha}\n${title}\n${sanitizedBody}`)
    .digest("hex");
}

export function createSanitizedSnapshot(
  title: string,
  rawBody: string,
  baseCommitSha: string
) {
  const sanitizedTitle = sanitizeIssueBody(title);
  const sanitizedBody = sanitizeIssueBody(rawBody);
  const scan = scanForPromptInjection(sanitizedTitle, sanitizedBody);
  const contentHash = computeSnapshotHash(
    sanitizedTitle,
    sanitizedBody,
    baseCommitSha
  );

  return {
    title: sanitizedTitle,
    sanitizedBody,
    safetyStatus: scan.safetyStatus,
    safetyNotes: scan.safetyNotes.join("; "),
    matchedRules: scan.matchedRules,
    contentHash,
  };
}
