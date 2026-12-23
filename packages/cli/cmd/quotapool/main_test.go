package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/sharedsingularity/quotapool/internal/config"
)

func TestCLIEndToEndMockRunAndQuotaEnforcement(t *testing.T) {
	var runUpdated bool
	var reportedPR string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer qp_test_tok" {
			http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/leases/lease-1/snapshot":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"snapshot": map[string]any{
					"leaseId":       "lease-1",
					"repoUrl":       "https://github.com/oss/demo.git",
					"owner":         "oss",
					"repo":          "demo",
					"baseCommitSha": "deadbeef1234",
					"issueNumber":   7,
					"title":         "Add unit tests for parser",
					"sanitizedBody": "Please add table-driven tests for edge cases.",
					"testCommand":   "go test ./...",
					"maxFiles":      4,
					"maxLines":      150,
					"prMode":        "draft",
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/runs":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"run": map[string]any{"id": "run-1", "status": "running"},
			})
		case r.Method == http.MethodPatch && r.URL.Path == "/api/runs/run-1":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			runUpdated = true
			if pr, ok := body["prUrl"].(string); ok {
				reportedPR = pr
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"run": map[string]any{"id": "run-1", "status": "completed", "prUrl": reportedPR},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	cfgPath := filepath.Join(t.TempDir(), "config.json")
	t.Setenv("QUOTAPOOL_CONFIG_PATH", cfgPath)

	cfg := &config.Config{
		APIBaseURL:      srv.URL,
		CLIToken:        "qp_test_tok",
		GitHubLogin:     "donor-dev",
		DefaultProvider: "claude-code",
		Providers: map[string]config.ProviderConfig{
			"claude-code": {
				Provider:         "claude-code",
				QuotaMode:        "task_count_cap",
				WeeklyLimitValue: 1,
				WeeklyUsedValue:  0,
				PeriodStartAt:    time.Now().UTC(),
				DefaultPRMode:    "draft",
			},
		},
	}
	if err := config.Save(cfgPath, cfg); err != nil {
		t.Fatalf("save config: %v", err)
	}

	// First run succeeds and consumes 1/1 weekly quota
	if err := runCLI([]string{"run", "--lease", "lease-1", "--yes", "--mock"}); err != nil {
		t.Fatalf("expected mock run to succeed, got: %v", err)
	}
	if !runUpdated || reportedPR != "https://github.com/oss/demo/pull/107" {
		t.Fatalf("expected PR telemetry to be reported, updated=%v pr=%q", runUpdated, reportedPR)
	}

	// Second run is blocked locally by weekly quota cap (1/1 used)
	if err := runCLI([]string{"run", "--lease", "lease-1", "--yes", "--mock"}); err == nil {
		t.Fatalf("expected second run to be blocked by local weekly quota cap")
	}
}
