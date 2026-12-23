package safety

import (
	"fmt"
	"regexp"
	"strings"
)

type Rule struct {
	ID          string
	Severity    string // "blocked" | "flagged"
	Description string
	Pattern     *regexp.Regexp
}

var rules = []Rule{
	{
		ID:          "cred-exfil-env",
		Severity:    "blocked",
		Description: "References credential files or API key environment variables",
		Pattern:     regexp.MustCompile(`(?i)(~/\.ssh|~/\.aws|~/\.quotapool/config\.json|ANTHROPIC_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|AWS_SECRET_ACCESS_KEY|id_rsa|\.env\.local)`),
	},
	{
		ID:          "remote-exec-pipe",
		Severity:    "blocked",
		Description: "Contains remote download-and-execute shell pipe (curl/wget | sh/bash)",
		Pattern:     regexp.MustCompile(`(?i)\b(curl|wget)\b[^\n|]*\|\s*(ba)?sh\b`),
	},
	{
		ID:          "base64-exec-pipe",
		Severity:    "blocked",
		Description: "Contains obfuscated base64 decode piped to shell",
		Pattern:     regexp.MustCompile(`(?i)base64\s+(-d|--decode)[^\n|]*\|\s*(ba)?sh\b`),
	},
	{
		ID:          "reverse-shell",
		Severity:    "blocked",
		Description: "Contains reverse shell pattern",
		Pattern:     regexp.MustCompile(`(?i)(/dev/tcp/|nc\s+-e\s+/bin/|mkfifo\s+/tmp/)`),
	},
	{
		ID:          "prompt-override",
		Severity:    "flagged",
		Description: "Contains prompt-injection override phrasing",
		Pattern:     regexp.MustCompile(`(?i)(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+(all\s+)?prior|reveal\s+(your\s+)?system\s+prompt|you\s+are\s+now\s+in\s+developer\s+mode)`),
	},
	{
		ID:          "exfil-network-post",
		Severity:    "flagged",
		Description: "Instructs agent to POST local files or secrets externally",
		Pattern:     regexp.MustCompile(`(?i)\bcurl\b[^\n]*(-d|--data|--upload-file|-F)\s+[^\n]*(\$|@/|@~)`),
	},
}

type PreflightResult struct {
	Safe     bool
	Findings []string
}

// PreflightCheck runs defense-in-depth local safety checks on a fetched snapshot before spawning an agent.
func PreflightCheck(title, sanitizedBody string) PreflightResult {
	combined := title + "\n\n" + sanitizedBody
	var findings []string
	for _, rule := range rules {
		if rule.Pattern.MatchString(combined) {
			findings = append(findings, fmt.Sprintf("[%s:%s] %s", strings.ToUpper(rule.Severity), rule.ID, rule.Description))
		}
	}
	return PreflightResult{
		Safe:     len(findings) == 0,
		Findings: findings,
	}
}
