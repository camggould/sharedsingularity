package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/sharedsingularity/quotapool/internal/adapter"
	"github.com/sharedsingularity/quotapool/internal/api"
	"github.com/sharedsingularity/quotapool/internal/config"
	"github.com/sharedsingularity/quotapool/internal/safety"
)

const cliVersion = "0.1.0"

func main() {
	if err := runCLI(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func runCLI(args []string) error {
	if len(args) == 0 {
		printUsage()
		return nil
	}

	ctx := context.Background()
	cfgPath, err := config.DefaultPath()
	if err != nil {
		return err
	}

	switch args[0] {
	case "login":
		return cmdLogin(ctx, cfgPath, args[1:])
	case "provider":
		if len(args) < 2 || args[1] != "add" {
			return fmt.Errorf("usage: quotapool provider add [--provider claude-code] [--mode task_count_cap] [--limit 10]")
		}
		return cmdProviderAdd(ctx, cfgPath, args[2:])
	case "status":
		return cmdStatus(ctx, cfgPath)
	case "projects":
		return cmdProjects(ctx, cfgPath)
	case "run":
		return cmdRun(ctx, cfgPath, args[1:])
	case "release":
		return cmdRelease(ctx, cfgPath, args[1:])
	case "version", "--version", "-v":
		fmt.Printf("quotapool v%s\n", cliVersion)
		return nil
	case "help", "--help", "-h":
		printUsage()
		return nil
	default:
		printUsage()
		return fmt.Errorf("unknown command %q", args[0])
	}
}

func printUsage() {
	fmt.Print(`quotapool — local donor harness for sharedsingularity.com

Usage:
  quotapool login [--api https://sharedsingularity.com]
  quotapool provider add [--provider claude-code] [--mode task_count_cap] [--limit 10] [--reset-day 0]
  quotapool status
  quotapool projects
  quotapool run [--lease <id>] [--project <owner/repo>] [--provider <id>] [--yes] [--mock]
  quotapool release <lease_id>
  quotapool version
`)
}

func cmdLogin(ctx context.Context, cfgPath string, args []string) error {
	fs := flag.NewFlagSet("login", flag.ContinueOnError)
	apiURL := fs.String("api", "", "Marketplace API base URL")
	label := fs.String("label", "quotapool-cli", "Label for this CLI pairing token")
	if err := fs.Parse(args); err != nil {
		return err
	}

	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}
	if *apiURL != "" {
		cfg.APIBaseURL = strings.TrimRight(*apiURL, "/")
	}

	client := api.NewClient(cfg.APIBaseURL, "")
	dc, err := client.RequestDeviceCode(ctx)
	if err != nil {
		return fmt.Errorf("start device login: %w", err)
	}

	fmt.Printf("\nOpen this URL in your browser to pair quotapool:\n  %s\n\n", dc.VerificationURI)
	fmt.Printf("Verification code: %s\n", dc.UserCode)
	fmt.Println("Waiting for browser approval...")

	interval := time.Duration(dc.Interval) * time.Second
	if interval <= 0 {
		interval = 3 * time.Second
	}
	deadline := time.Now().Add(time.Duration(dc.ExpiresIn) * time.Second)

	for time.Now().Before(deadline) {
		time.Sleep(interval)
		status, tok, err := client.PollDeviceToken(ctx, dc.DeviceCode, *label)
		if err != nil {
			return fmt.Errorf("poll device token: %w", err)
		}
		if status == 202 || tok.Error == "authorization_pending" {
			continue
		}
		if tok.Token != "" {
			cfg.CLIToken = tok.Token
			cfg.GitHubLogin = tok.User.GitHubLogin
			if err := config.Save(cfgPath, cfg); err != nil {
				return err
			}
			fmt.Printf("Paired successfully as @%s (saved to %s)\n", cfg.GitHubLogin, cfgPath)
			return nil
		}
	}
	return fmt.Errorf("device code expired before approval")
}

func cmdProviderAdd(ctx context.Context, cfgPath string, args []string) error {
	fs := flag.NewFlagSet("provider add", flag.ContinueOnError)
	provider := fs.String("provider", "claude-code", "Provider adapter (claude-code | api-credit | custom)")
	quotaMode := fs.String("mode", "task_count_cap", "Quota mode (percentage_cap | task_count_cap | credit_cap)")
	weeklyLimit := fs.Int("limit", 10, "Weekly cap value")
	resetDay := fs.Int("reset-day", 0, "Weekly reset day (0=Sunday..6=Saturday)")
	prMode := fs.String("pr-mode", "draft", "Default PR mode (draft | ready)")
	mock := fs.Bool("mock", false, "Use mock availability check for local development")
	if err := fs.Parse(args); err != nil {
		return err
	}

	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}

	adp := adapter.Resolve(*provider, *mock)
	avail := adp.CheckLocalAvailability(ctx)
	fmt.Printf("Local provider check (%s): ok=%v — %s\n", *provider, avail.OK, avail.Details)
	if !avail.OK {
		fmt.Println("Warning: local provider CLI not detected yet. Saving guardrails locally; install provider CLI before non-mock runs.")
	}

	pCfg := config.ProviderConfig{
		Provider:         *provider,
		QuotaMode:        *quotaMode,
		WeeklyLimitValue: *weeklyLimit,
		WeeklyUsedValue:  0,
		PeriodStartAt:    time.Now().UTC(),
		ResetWeekday:     *resetDay,
		DefaultPRMode:    *prMode,
	}
	cfg.Providers[*provider] = pCfg
	if cfg.DefaultProvider == "" {
		cfg.DefaultProvider = *provider
	}
	if err := config.Save(cfgPath, cfg); err != nil {
		return err
	}
	fmt.Printf("Saved local provider guardrails in %s (zero credentials uploaded).\n", cfgPath)

	if cfg.CLIToken != "" {
		client := api.NewClient(cfg.APIBaseURL, cfg.CLIToken)
		_, err := client.UpsertAllocation(ctx, api.AllocationUpsert{
			Provider:         *provider,
			QuotaMode:        *quotaMode,
			WeeklyLimitValue: *weeklyLimit,
			ResetWeekday:     *resetDay,
			IsActive:         true,
		})
		if err != nil {
			fmt.Printf("Note: could not sync metadata to %s: %v\n", cfg.APIBaseURL, err)
		} else {
			fmt.Println("Synced non-sensitive quota metadata to marketplace dashboard.")
		}
	}
	return nil
}

func cmdStatus(ctx context.Context, cfgPath string) error {
	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}
	fmt.Printf("API Endpoint : %s\n", cfg.APIBaseURL)
	if cfg.CLIToken == "" {
		fmt.Println("Account      : Not paired (run `quotapool login`)")
	} else {
		fmt.Printf("Account      : @%s (paired)\n", cfg.GitHubLogin)
	}

	fmt.Println("\nLocal Provider Guardrails:")
	if len(cfg.Providers) == 0 {
		fmt.Println("  (none configured — run `quotapool provider add`)")
	} else {
		now := time.Now().UTC()
		for name, p := range cfg.Providers {
			rem := p.Remaining(now)
			fmt.Printf("  - %-12s %d/%d %s used (%d remaining)\n", name, p.WeeklyUsedValue, p.WeeklyLimitValue, p.QuotaMode, rem)
		}
	}

	if cfg.CLIToken != "" {
		client := api.NewClient(cfg.APIBaseURL, cfg.CLIToken)
		leases, err := client.ListMyLeases(ctx)
		if err == nil {
			fmt.Println("\nActive Leases:")
			activeCount := 0
			for _, l := range leases {
				if l.Status == "active" {
					activeCount++
					fmt.Printf("  - %s  %s/%s#%d  expires %s\n", l.ID, l.Project.Owner, l.Project.Repo, l.Issue.GitHubIssueNumber, l.ExpiresAt.Format(time.RFC3339))
				}
			}
			if activeCount == 0 {
				fmt.Println("  (none)")
			}
		}
	}
	return nil
}

func cmdProjects(ctx context.Context, cfgPath string) error {
	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}
	if cfg.CLIToken == "" {
		return fmt.Errorf("not logged in — run `quotapool login` first")
	}
	client := api.NewClient(cfg.APIBaseURL, cfg.CLIToken)
	subs, err := client.ListSubscriptions(ctx)
	if err != nil {
		return err
	}
	if len(subs) == 0 {
		fmt.Println("No subscribed projects yet. Follow projects in the marketplace web UI.")
		return nil
	}
	for _, s := range subs {
		fmt.Printf("\n%s/%s (weight: %d%%, lang: %s)\n", s.Owner, s.Repo, s.WeightPercent, s.PrimaryLanguage)
		detail, err := client.GetProjectDetail(ctx, s.Owner, s.Repo)
		if err != nil {
			fmt.Printf("  failed to fetch issues: %v\n", err)
			continue
		}
		openCount := 0
		for _, iss := range detail.Issues {
			if iss.State == "open" && iss.Snapshot != nil {
				openCount++
				fmt.Printf("  #%d  %s  [sha:%s]\n", iss.GitHubIssueNumber, iss.Snapshot.Title, shortSHA(iss.Snapshot.BaseCommitSha))
			}
		}
		if openCount == 0 {
			fmt.Println("  (no open agent-ready issues)")
		}
	}
	return nil
}

func cmdRun(ctx context.Context, cfgPath string, args []string) error {
	fs := flag.NewFlagSet("run", flag.ContinueOnError)
	leaseID := fs.String("lease", "", "Existing active lease ID to execute")
	projectSlug := fs.String("project", "", "Claim next open issue from owner/repo")
	providerFlag := fs.String("provider", "", "Provider adapter override")
	autoYes := fs.Bool("yes", false, "Skip interactive confirmation prompt")
	useMock := fs.Bool("mock", false, "Run using MockProviderAdapter for local dev/tests")
	if err := fs.Parse(args); err != nil {
		return err
	}

	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}
	if cfg.CLIToken == "" {
		return fmt.Errorf("not logged in — run `quotapool login` first")
	}

	providerID := *providerFlag
	if providerID == "" {
		providerID = cfg.DefaultProvider
	}
	if providerID == "" {
		providerID = "claude-code"
	}

	pCfg, hasLocalGuardrail := cfg.Providers[providerID]
	now := time.Now().UTC()
	if hasLocalGuardrail {
		if err := pCfg.CheckHeadroom(now, 1); err != nil {
			return err
		}
	}

	client := api.NewClient(cfg.APIBaseURL, cfg.CLIToken)

	// Claim an issue if --project was passed instead of --lease
	targetLeaseID := *leaseID
	if targetLeaseID == "" {
		if *projectSlug == "" {
			return fmt.Errorf("provide either --lease <id> or --project <owner/repo>")
		}
		parts := strings.SplitN(*projectSlug, "/", 2)
		if len(parts) != 2 {
			return fmt.Errorf("invalid --project format, expected owner/repo")
		}
		detail, err := client.GetProjectDetail(ctx, parts[0], parts[1])
		if err != nil {
			return err
		}
		var openIssueID string
		for _, iss := range detail.Issues {
			if iss.State == "open" {
				openIssueID = iss.ID
				break
			}
		}
		if openIssueID == "" {
			return fmt.Errorf("no open agent-ready issues available in %s", *projectSlug)
		}
		claimed, err := client.ClaimLease(ctx, openIssueID, "")
		if err != nil {
			return fmt.Errorf("claim issue lease: %w", err)
		}
		targetLeaseID = claimed.ID
		fmt.Printf("Claimed atomic lease %s (expires %s)\n", claimed.ID, claimed.ExpiresAt.Format(time.RFC3339))
	}

	// Fetch frozen immutable snapshot
	snapshot, err := client.GetLeaseSnapshot(ctx, targetLeaseID)
	if err != nil {
		return fmt.Errorf("fetch immutable snapshot: %w", err)
	}
	if snapshot.Deprecated {
		return fmt.Errorf("lease snapshot has been deprecated by maintainer edit; aborting run")
	}

	// Local defense-in-depth safety preflight check
	preflight := safety.PreflightCheck(snapshot.Title, snapshot.SanitizedBody)
	if !preflight.Safe {
		return fmt.Errorf("local safety preflight blocked execution:\n  %s", strings.Join(preflight.Findings, "\n  "))
	}

	// Print confirmation summary (v1 requires explicit user initiation)
	fmt.Println("\n=== SharedSingularity Task Summary ===")
	fmt.Printf("Repo        : %s/%s (%s)\n", snapshot.Owner, snapshot.Repo, snapshot.RepoURL)
	fmt.Printf("Commit SHA  : %s\n", snapshot.BaseCommitSha)
	fmt.Printf("Issue       : #%d — %s\n", snapshot.IssueNumber, snapshot.Title)
	fmt.Printf("Provider    : %s (mock=%v)\n", providerID, *useMock)
	if snapshot.MaxFiles > 0 || snapshot.MaxLines > 0 {
		fmt.Printf("Diff Budget : max %d files / %d lines\n", snapshot.MaxFiles, snapshot.MaxLines)
	}
	if snapshot.TestCommand != "" {
		fmt.Printf("Test Cmd    : %s\n", snapshot.TestCommand)
	}
	fmt.Printf("PR Mode     : %s\n", snapshot.PRMode)
	fmt.Println("======================================")

	if !*autoYes {
		fmt.Print("Launch provider-native cloud agent session? [y/N]: ")
		reader := bufio.NewReader(os.Stdin)
		answer, _ := reader.ReadString('\n')
		answer = strings.TrimSpace(strings.ToLower(answer))
		if answer != "y" && answer != "yes" {
			fmt.Println("Launch cancelled by donor.")
			return nil
		}
	}

	adp := adapter.Resolve(providerID, *useMock)
	avail := adp.CheckLocalAvailability(ctx)
	if !avail.OK {
		return fmt.Errorf("provider preflight failed: %s", avail.Details)
	}

	handle, err := adp.LaunchCloudSession(ctx, *snapshot)
	if err != nil {
		return fmt.Errorf("launch provider session: %w", err)
	}
	fmt.Printf("Launched session %s...\n", handle.ProviderSessionRef)

	runRec, err := client.StartRun(ctx, targetLeaseID, providerID, handle.ProviderSessionRef)
	if err != nil {
		return fmt.Errorf("register run telemetry: %w", err)
	}

	for {
		poll, err := adp.PollSession(ctx, handle)
		if err != nil {
			return err
		}
		if poll.Done && poll.Result != nil {
			patch := map[string]any{
				"status":              poll.Result.Status,
				"estimatedQuotaDelta": poll.Result.EstimatedQuotaDelta,
			}
			if poll.Result.PRUrl != "" {
				patch["prUrl"] = poll.Result.PRUrl
			}
			if poll.Result.ErrorSummary != "" {
				patch["errorSummary"] = poll.Result.ErrorSummary
			}

			if _, err := client.UpdateRun(ctx, runRec.ID, patch); err != nil {
				fmt.Fprintf(os.Stderr, "warning: failed to report run completion: %v\n", err)
			}

			if hasLocalGuardrail {
				pCfg.RecordUsage(time.Now().UTC(), poll.Result.EstimatedQuotaDelta)
				cfg.Providers[providerID] = pCfg
				_ = config.Save(cfgPath, cfg)
			}

			fmt.Printf("Run finished: status=%s", poll.Result.Status)
			if poll.Result.PRUrl != "" {
				fmt.Printf(" pr=%s", poll.Result.PRUrl)
			}
			fmt.Println()
			return nil
		}
		time.Sleep(1 * time.Second)
	}
}

func cmdRelease(ctx context.Context, cfgPath string, args []string) error {
	if len(args) < 1 {
		return fmt.Errorf("usage: quotapool release <lease_id>")
	}
	cfg, err := config.Load(cfgPath)
	if err != nil {
		return err
	}
	if cfg.CLIToken == "" {
		return fmt.Errorf("not logged in — run `quotapool login` first")
	}
	client := api.NewClient(cfg.APIBaseURL, cfg.CLIToken)
	if err := client.ReleaseLease(ctx, args[0]); err != nil {
		return err
	}
	fmt.Printf("Released lease %s back to open.\n", args[0])
	return nil
}

func shortSHA(sha string) string {
	if len(sha) > 7 {
		return sha[:7]
	}
	return sha
}
