package adapter

import (
	"context"
	"strings"
	"testing"
)

func TestMockProviderAdapterAndPromptGuardrails(t *testing.T) {
	task := TaskSnapshot{
		LeaseID:       "11111111-2222-3333-4444-555555555555",
		RepoURL:       "https://github.com/acme/widget.git",
		Owner:         "acme",
		Repo:          "widget",
		BaseCommitSha: "abc1234567890",
		IssueNumber:   42,
		Title:         "Add retry backoff to HTTP client",
		SanitizedBody: "Implement exponential backoff with jitter.",
		TestCommand:   "go test ./...",
		MaxFiles:      5,
		MaxLines:      200,
		PRMode:        "draft",
	}

	prompt := BuildAgentPrompt(task, "claude-code")
	for _, mustContain := range []string{
		"Base Commit SHA: abc1234567890",
		"SharedSingularity-Lease-ID: 11111111-2222-3333-4444-555555555555",
		"DRAFT Pull Request",
		"go test ./...",
		"within 5 files and 200 lines",
	} {
		if !strings.Contains(prompt, mustContain) {
			t.Fatalf("expected prompt to contain %q", mustContain)
		}
	}

	adp := NewMockProviderAdapter()
	ctx := context.Background()
	if avail := adp.CheckLocalAvailability(ctx); !avail.OK {
		t.Fatalf("expected mock adapter to be available")
	}

	handle, err := adp.LaunchCloudSession(ctx, task)
	if err != nil {
		t.Fatalf("launch failed: %v", err)
	}
	poll, err := adp.PollSession(ctx, handle)
	if err != nil || !poll.Done || poll.Result == nil {
		t.Fatalf("expected completed poll result, got poll=%+v err=%v", poll, err)
	}
	if poll.Result.Status != "completed" || poll.Result.PRUrl != "https://github.com/acme/widget/pull/142" {
		t.Fatalf("unexpected run result: %+v", poll.Result)
	}
}
