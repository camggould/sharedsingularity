package config

import (
	"path/filepath"
	"testing"
	"time"
)

func TestQuotaHeadroomAndWeeklyReset(t *testing.T) {
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	p := ProviderConfig{
		Provider:         "claude-code",
		QuotaMode:        "task_count_cap",
		WeeklyLimitValue: 3,
		WeeklyUsedValue:  2,
		PeriodStartAt:    now.Add(-24 * time.Hour),
	}

	if err := p.CheckHeadroom(now, 1); err != nil {
		t.Fatalf("expected headroom for 1 more task, got error: %v", err)
	}

	p.RecordUsage(now, 1)
	if p.WeeklyUsedValue != 3 {
		t.Fatalf("expected WeeklyUsedValue=3, got %d", p.WeeklyUsedValue)
	}

	if err := p.CheckHeadroom(now, 1); err == nil {
		t.Fatalf("expected quota cap rejection when 3/3 used")
	}

	// Advance 8 days -> weekly window resets cleanly
	nextWeek := now.Add(8 * 24 * time.Hour)
	if err := p.CheckHeadroom(nextWeek, 1); err != nil {
		t.Fatalf("expected weekly reset to restore headroom, got: %v", err)
	}
	if p.WeeklyUsedValue != 0 {
		t.Fatalf("expected WeeklyUsedValue reset to 0, got %d", p.WeeklyUsedValue)
	}
}

func TestConfigSaveAndLoadPermissions(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")

	cfg := &Config{
		APIBaseURL:      "https://sharedsingularity.com",
		CLIToken:        "qp_test_token_only_local",
		GitHubLogin:     "alice",
		DefaultProvider: "claude-code",
		Providers: map[string]ProviderConfig{
			"claude-code": {
				Provider:         "claude-code",
				QuotaMode:        "percentage_cap",
				WeeklyLimitValue: 50,
				PeriodStartAt:    time.Now().UTC(),
				DefaultPRMode:    "draft",
			},
		},
	}

	if err := Save(path, cfg); err != nil {
		t.Fatalf("Save failed: %v", err)
	}

	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("Load failed: %v", err)
	}
	if loaded.GitHubLogin != "alice" || loaded.Providers["claude-code"].WeeklyLimitValue != 50 {
		t.Fatalf("unexpected loaded config: %+v", loaded)
	}
}
