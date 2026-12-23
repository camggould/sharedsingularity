import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  detectTestCommand,
  extractEffortTag,
  extractLeaseIdFromPrBody,
  normalizePrivateKeyPem,
  parseGitHubRepoInput,
  parseRepoConfigYaml,
  sortIssuesByPriority,
  verifyGitHubWebhookSignature,
} from "./github";

describe("GitHub webhook signature & PR footer helpers", () => {
  it("verifies valid HMAC-SHA256 signatures and rejects invalid ones", () => {
    const body = JSON.stringify({ action: "labeled", issue: { number: 42 } });
    const testSecret = "ephemeral-unit-test-secret";
    const validSig = `sha256=${createHmac("sha256", testSecret).update(body).digest("hex")}`;

    expect(verifyGitHubWebhookSignature(body, validSig, testSecret)).toBe(true);
    expect(verifyGitHubWebhookSignature(body, "sha256=deadbeef", testSecret)).toBe(false);
    expect(verifyGitHubWebhookSignature(body, null, testSecret)).toBe(false);
    expect(verifyGitHubWebhookSignature(body, validSig, undefined)).toBe(false);
  });

  it("extracts Lease-ID UUID from standardized PR footer", () => {
    const uuid = "11111111-2222-3333-4444-555555555555";
    const prBody = `Fixes #42\n\n---\nSharedSingularity-Lease-ID: ${uuid}\nProvider-Adapter: claude-code`;
    expect(extractLeaseIdFromPrBody(prBody)).toBe(uuid);
    expect(extractLeaseIdFromPrBody("No lease footer here")).toBeNull();
  });

  it("extracts effort tags from GitHub labels", () => {
    expect(extractEffortTag(["agent-ready", "good first issue"])).toBe("small");
    expect(extractEffortTag(["effort: medium"])).toBe("medium");
    expect(extractEffortTag(["bug"])).toBeNull();
  });
});

describe("GitHub repo auto-setup helpers", () => {
  it("parses owner/repo slugs and GitHub URLs", () => {
    expect(parseGitHubRepoInput("camggould/sharedsingularity")).toEqual({
      owner: "camggould",
      repo: "sharedsingularity",
    });
    expect(
      parseGitHubRepoInput("https://github.com/camggould/sharedsingularity.git/")
    ).toEqual({
      owner: "camggould",
      repo: "sharedsingularity",
    });
    expect(parseGitHubRepoInput("https://gitlab.com/org/repo")).toBeNull();
    expect(parseGitHubRepoInput("not-a-repo")).toBeNull();
  });

  it("parses .github/sharedsingularity.yml including multiline guidelines", () => {
    const yaml = `
# comment
opt_in_label: "agent-ready"
test_command: npm run typecheck && npm test
max_files: 6
max_lines: 250
guidelines: |
  Keep PRs small.
  Never accept secret fields.
`;
    expect(parseRepoConfigYaml(yaml)).toEqual({
      optInLabel: "agent-ready",
      testCommand: "npm run typecheck && npm test",
      maxFiles: 6,
      maxLines: 250,
      guidelinesMd: "Keep PRs small.\nNever accept secret fields.",
    });
  });

  it("detects test commands from root manifests", () => {
    expect(detectTestCommand(["go.mod", "README.md"])).toBe("go test -race ./...");
    expect(detectTestCommand(["Cargo.toml", "src"])).toBe("cargo test");
    expect(
      detectTestCommand(
        ["package.json", "pnpm-lock.yaml"],
        JSON.stringify({ scripts: { test: "vitest run" } })
      )
    ).toBe("pnpm test");
    expect(
      detectTestCommand(
        ["package.json"],
        JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } })
      )
    ).toBeNull();
    expect(detectTestCommand(["pyproject.toml"])).toBe("pytest");
  });

  it("sorts open verified snapshots above quarantined and resolved issues", () => {
    const sorted = sortIssuesByPriority([
      { id: "a", state: "quarantined" },
      { id: "b", state: "resolved" },
      { id: "c", state: "open" },
      { id: "d", state: "claimed" },
    ]);
    expect(sorted.map((x) => x.id)).toEqual(["c", "d", "a", "b"]);
  });

  it("normalizes quoted, escaped, and base64 GitHub App PEM keys", () => {
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nABC123\n-----END RSA PRIVATE KEY-----";
    expect(normalizePrivateKeyPem(`"${pem.replace(/\n/g, "\\n")}"`)).toBe(pem);
    expect(normalizePrivateKeyPem(Buffer.from(pem, "utf8").toString("base64"))).toBe(pem);
  });
});
