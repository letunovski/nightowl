package alerts

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"time"
)

// Incoming is a normalized alert event from any source.
type Incoming struct {
	Fingerprint string            `json:"fingerprint"`
	Status      string            `json:"status"` // firing | resolved
	Title       string            `json:"title"`
	Service     string            `json:"service"`
	Severity    string            `json:"severity"`
	Labels      map[string]string `json:"labels"`
	Annotations map[string]string `json:"annotations"`
	StartsAt    time.Time         `json:"starts_at"`
	Source      string            `json:"source"`
	Raw         json.RawMessage   `json:"-"`
}

func (in Incoming) Key() string {
	if in.Fingerprint != "" {
		return in.Fingerprint
	}
	keys := make([]string, 0, len(in.Labels))
	for k := range in.Labels {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	h := sha256.New()
	for _, k := range keys {
		h.Write([]byte(k + "=" + in.Labels[k] + "\x00"))
	}
	return "sha256:" + hex.EncodeToString(h.Sum(nil)[:16])
}

// Group is the deduplicated, stateful view of a repeating alert.
type Group struct {
	ID            string            `json:"id"`
	Fingerprint   string            `json:"fingerprint"`
	Status        string            `json:"status"` // firing | acked | resolved
	Title         string            `json:"title"`
	Service       string            `json:"service"`
	Severity      string            `json:"severity"`
	Labels        map[string]string `json:"labels"`
	Annotations   map[string]string `json:"annotations"`
	PolicyID      string            `json:"policy_id"`
	StepIndex     int               `json:"step_index"`
	StepDueAt     time.Time         `json:"step_due_at"`
	AckedBy       string            `json:"acked_by,omitempty"`
	AckedAt       *time.Time        `json:"acked_at,omitempty"`
	ResolvedAt    *time.Time        `json:"resolved_at,omitempty"`
	SilencedUntil *time.Time        `json:"silenced_until,omitempty"`
	AlertCount    int               `json:"alert_count"`
	CreatedAt     time.Time         `json:"created_at"`
	LastAlertAt   time.Time         `json:"last_alert_at"`
	IncidentID    string            `json:"incident_id,omitempty"`
}

func (g Group) Silenced(now time.Time) bool {
	return g.SilencedUntil != nil && g.SilencedUntil.After(now)
}
