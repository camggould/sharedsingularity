package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/sharedsingularity/quotapool/internal/adapter"
)

type Client struct {
	BaseURL    string
	Token      string
	HTTPClient *http.Client
}

func NewClient(baseURL, token string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		Token:   token,
		HTTPClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

type APIError struct {
	StatusCode int
	Message    string
}

func (e *APIError) Error() string {
	return fmt.Sprintf("API error (%d): %s", e.StatusCode, e.Message)
}

func (c *Client) doJSON(ctx context.Context, method, path string, reqBody any, out any) (int, error) {
	var bodyReader io.Reader
	if reqBody != nil {
		encoded, err := json.Marshal(reqBody)
		if err != nil {
			return 0, fmt.Errorf("marshal request: %w", err)
		}
		bodyReader = bytes.NewReader(encoded)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, bodyReader)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Accept", "application/json")
	if reqBody != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return resp.StatusCode, err
	}

	if resp.StatusCode >= 400 {
		var errPayload struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(raw, &errPayload)
		msg := errPayload.Error
		if msg == "" {
			msg = strings.TrimSpace(string(raw))
		}
		return resp.StatusCode, &APIError{StatusCode: resp.StatusCode, Message: msg}
	}

	if out != nil && len(raw) > 0 {
		if err := json.Unmarshal(raw, out); err != nil {
			return resp.StatusCode, fmt.Errorf("decode response: %w", err)
		}
	}
	return resp.StatusCode, nil
}

type DeviceCodeResponse struct {
	DeviceCode      string `json:"deviceCode"`
	UserCode        string `json:"userCode"`
	VerificationURI string `json:"verificationUri"`
	ExpiresIn       int    `json:"expiresIn"`
	Interval        int    `json:"interval"`
}

func (c *Client) RequestDeviceCode(ctx context.Context) (*DeviceCodeResponse, error) {
	var out DeviceCodeResponse
	_, err := c.doJSON(ctx, http.MethodPost, "/api/cli/device-code", map[string]any{}, &out)
	return &out, err
}

type TokenExchangeResponse struct {
	Token string `json:"token"`
	Error string `json:"error"`
	User  struct {
		ID          string `json:"id"`
		GitHubLogin string `json:"githubLogin"`
	} `json:"user"`
}

func (c *Client) PollDeviceToken(ctx context.Context, deviceCode, label string) (int, *TokenExchangeResponse, error) {
	var out TokenExchangeResponse
	status, err := c.doJSON(ctx, http.MethodPost, "/api/cli/token", map[string]any{
		"deviceCode": deviceCode,
		"label":      label,
	}, &out)
	return status, &out, err
}

type AllocationUpsert struct {
	Provider         string `json:"provider"`
	QuotaMode        string `json:"quotaMode"`
	WeeklyLimitValue int    `json:"weeklyLimitValue"`
	ResetWeekday     int    `json:"resetWeekday"`
	IsActive         bool   `json:"isActive"`
}

type AllocationRecord struct {
	ID               string `json:"id"`
	Provider         string `json:"provider"`
	QuotaMode        string `json:"quotaMode"`
	WeeklyLimitValue int    `json:"weeklyLimitValue"`
	WeeklyUsedValue  int    `json:"weeklyUsedValue"`
	ResetWeekday     int    `json:"resetWeekday"`
	IsActive         bool   `json:"isActive"`
}

func (c *Client) UpsertAllocation(ctx context.Context, req AllocationUpsert) (*AllocationRecord, error) {
	var resp struct {
		Allocation AllocationRecord `json:"allocation"`
	}
	_, err := c.doJSON(ctx, http.MethodPut, "/api/allocations/me", req, &resp)
	return &resp.Allocation, err
}

func (c *Client) ListAllocations(ctx context.Context) ([]AllocationRecord, error) {
	var resp struct {
		Allocations []AllocationRecord `json:"allocations"`
	}
	_, err := c.doJSON(ctx, http.MethodGet, "/api/allocations/me", nil, &resp)
	return resp.Allocations, err
}

type SubscriptionRecord struct {
	ID              string `json:"id"`
	ProjectID       string `json:"projectId"`
	Owner           string `json:"owner"`
	Repo            string `json:"repo"`
	PrimaryLanguage string `json:"primaryLanguage"`
	WeightPercent   int    `json:"weightPercent"`
	MaxTasksPerWeek *int   `json:"maxTasksPerWeek"`
}

func (c *Client) ListSubscriptions(ctx context.Context) ([]SubscriptionRecord, error) {
	var resp struct {
		Subscriptions []SubscriptionRecord `json:"subscriptions"`
	}
	_, err := c.doJSON(ctx, http.MethodGet, "/api/subscriptions/me", nil, &resp)
	return resp.Subscriptions, err
}

type ProjectDetailResponse struct {
	Project struct {
		ID    string `json:"id"`
		Owner string `json:"owner"`
		Repo  string `json:"repo"`
	} `json:"project"`
	Issues []struct {
		ID                string `json:"id"`
		GitHubIssueNumber int    `json:"githubIssueNumber"`
		State             string `json:"state"`
		Snapshot          *struct {
			Title         string `json:"title"`
			BaseCommitSha string `json:"baseCommitSha"`
		} `json:"snapshot"`
	} `json:"issues"`
}

func (c *Client) GetProjectDetail(ctx context.Context, owner, repo string) (*ProjectDetailResponse, error) {
	var out ProjectDetailResponse
	_, err := c.doJSON(ctx, http.MethodGet, fmt.Sprintf("/api/marketplace/projects/%s/%s", owner, repo), nil, &out)
	return &out, err
}

type LeaseRecord struct {
	ID        string    `json:"id"`
	IssueID   string    `json:"issueId"`
	Status    string    `json:"status"`
	ExpiresAt time.Time `json:"expiresAt"`
}

func (c *Client) ClaimLease(ctx context.Context, issueID, allocationID string) (*LeaseRecord, error) {
	payload := map[string]any{"issueId": issueID}
	if allocationID != "" {
		payload["allocationId"] = allocationID
	}
	var resp struct {
		Lease LeaseRecord `json:"lease"`
	}
	_, err := c.doJSON(ctx, http.MethodPost, "/api/leases", payload, &resp)
	return &resp.Lease, err
}

type LeaseSummary struct {
	ID         string    `json:"id"`
	Status     string    `json:"status"`
	Deprecated bool      `json:"deprecated"`
	ExpiresAt  time.Time `json:"expiresAt"`
	Project    struct {
		Owner string `json:"owner"`
		Repo  string `json:"repo"`
	} `json:"project"`
	Issue struct {
		GitHubIssueNumber int    `json:"githubIssueNumber"`
		Title             string `json:"title"`
	} `json:"issue"`
}

func (c *Client) ListMyLeases(ctx context.Context) ([]LeaseSummary, error) {
	var resp struct {
		Leases []LeaseSummary `json:"leases"`
	}
	_, err := c.doJSON(ctx, http.MethodGet, "/api/leases/me", nil, &resp)
	return resp.Leases, err
}

func (c *Client) GetLeaseSnapshot(ctx context.Context, leaseID string) (*adapter.TaskSnapshot, error) {
	var resp struct {
		Snapshot adapter.TaskSnapshot `json:"snapshot"`
	}
	_, err := c.doJSON(ctx, http.MethodGet, fmt.Sprintf("/api/leases/%s/snapshot", leaseID), nil, &resp)
	return &resp.Snapshot, err
}

func (c *Client) ReleaseLease(ctx context.Context, leaseID string) error {
	_, err := c.doJSON(ctx, http.MethodPost, fmt.Sprintf("/api/leases/%s/release", leaseID), map[string]any{}, nil)
	return err
}

type RunRecord struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	PRUrl  string `json:"prUrl"`
}

func (c *Client) StartRun(ctx context.Context, leaseID, provider, sessionRef string) (*RunRecord, error) {
	var resp struct {
		Run RunRecord `json:"run"`
	}
	_, err := c.doJSON(ctx, http.MethodPost, "/api/runs", map[string]any{
		"leaseId":            leaseID,
		"provider":           provider,
		"providerSessionRef": sessionRef,
	}, &resp)
	return &resp.Run, err
}

func (c *Client) UpdateRun(ctx context.Context, runID string, patch map[string]any) (*RunRecord, error) {
	var resp struct {
		Run RunRecord `json:"run"`
	}
	_, err := c.doJSON(ctx, http.MethodPatch, fmt.Sprintf("/api/runs/%s", runID), patch, &resp)
	return &resp.Run, err
}
