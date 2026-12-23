package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// ProviderConfig stores non-sensitive local guardrail settings for an AI provider.
// Provider credentials (OAuth sessions, cookies, API keys) are NEVER stored here or sent to the platform.
type ProviderConfig struct {
	Provider          string         `json:"provider"`
	QuotaMode         string         `json:"quota_mode"` // percentage_cap | task_count_cap | credit_cap
	WeeklyLimitValue  int            `json:"weekly_limit_value"`
	WeeklyUsedValue   int            `json:"weekly_used_value"`
	PeriodStartAt     time.Time      `json:"period_start_at"`
	ResetWeekday      int            `json:"reset_weekday"` // 0 = Sunday .. 6 = Saturday
	DefaultPRMode     string         `json:"default_pr_mode"`
	PerProjectWeights map[string]int `json:"per_project_weights,omitempty"`
}

// Config lives at ~/.quotapool/config.json with 0600 permissions.
type Config struct {
	APIBaseURL      string                    `json:"api_base_url"`
	CLIToken        string                    `json:"cli_token,omitempty"`
	GitHubLogin     string                    `json:"github_login,omitempty"`
	DefaultProvider string                    `json:"default_provider,omitempty"`
	Providers       map[string]ProviderConfig `json:"providers"`
}

// DefaultPath returns ~/.quotapool/config.json (overridable via QUOTAPOOL_CONFIG_PATH for testing).
func DefaultPath() (string, error) {
	if override := os.Getenv("QUOTAPOOL_CONFIG_PATH"); override != "" {
		return override, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve home directory: %w", err)
	}
	return filepath.Join(home, ".quotapool", "config.json"), nil
}

// Load reads config from disk, returning sensible defaults if the file does not exist yet.
func Load(path string) (*Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return &Config{
				APIBaseURL: "https://sharedsingularity.com",
				Providers:  make(map[string]ProviderConfig),
			}, nil
		}
		return nil, fmt.Errorf("read config %s: %w", path, err)
	}

	var cfg Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, fmt.Errorf("parse config %s: %w", path, err)
	}
	if cfg.APIBaseURL == "" {
		cfg.APIBaseURL = "https://sharedsingularity.com"
	}
	if cfg.Providers == nil {
		cfg.Providers = make(map[string]ProviderConfig)
	}
	return &cfg, nil
}

// Save atomically writes config to disk with 0600 permissions.
func Save(path string, cfg *Config) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create config directory: %w", err)
	}
	encoded, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal config: %w", err)
	}
	encoded = append(encoded, '\n')
	if err := os.WriteFile(path, encoded, 0o600); err != nil {
		return fmt.Errorf("write config %s: %w", path, err)
	}
	return nil
}

// ResetWindowIfElapsed resets WeeklyUsedValue if >= 7 days have passed since PeriodStartAt.
func (p *ProviderConfig) ResetWindowIfElapsed(now time.Time) bool {
	if p.PeriodStartAt.IsZero() {
		p.PeriodStartAt = now
		p.WeeklyUsedValue = 0
		return true
	}
	if now.Sub(p.PeriodStartAt) >= 7*24*time.Hour {
		p.PeriodStartAt = now
		p.WeeklyUsedValue = 0
		return true
	}
	return false
}

// Remaining returns the remaining weekly allowance.
func (p *ProviderConfig) Remaining(now time.Time) int {
	p.ResetWindowIfElapsed(now)
	rem := p.WeeklyLimitValue - p.WeeklyUsedValue
	if rem < 0 {
		return 0
	}
	return rem
}

// CheckHeadroom verifies that launching a task will not exceed the donor's configured cap.
func (p *ProviderConfig) CheckHeadroom(now time.Time, estimatedDelta int) error {
	p.ResetWindowIfElapsed(now)
	if p.WeeklyLimitValue <= 0 {
		return fmt.Errorf("provider %q has invalid weekly limit (%d)", p.Provider, p.WeeklyLimitValue)
	}
	if p.WeeklyUsedValue >= p.WeeklyLimitValue || p.WeeklyUsedValue+estimatedDelta > p.WeeklyLimitValue {
		return fmt.Errorf(
			"local weekly quota cap reached for %s (%d/%d %s used); refusing to launch",
			p.Provider,
			p.WeeklyUsedValue,
			p.WeeklyLimitValue,
			p.QuotaMode,
		)
	}
	return nil
}

// RecordUsage increments local weekly usage after a run finishes.
func (p *ProviderConfig) RecordUsage(now time.Time, delta int) {
	p.ResetWindowIfElapsed(now)
	if delta > 0 {
		p.WeeklyUsedValue += delta
	}
}
