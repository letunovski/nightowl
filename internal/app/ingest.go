package app

import (
	"encoding/json"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/store"
)

// Ingest folds an incoming alert into its group: dedupes repeats,
// resolves on resolved status, opens a new group + escalation
// otherwise. Returns the affected group (nil when the event is a
// no-op, e.g. resolved for something never firing).
func Ingest(st *store.Store, in alerts.Incoming, now time.Time, newID func() string) (*alerts.Group, error) {
	fp := in.Key()
	existing, err := st.OpenGroupByFingerprint(fp)
	found := err == nil

	log := func(g *alerts.Group) error {
		payload := in.Raw
		if len(payload) == 0 {
			payload, _ = json.Marshal(in)
		}
		return st.LogEvent(g.ID, in.Status, payload, NewID("evt"))
	}

	if in.Status == "resolved" {
		if !found {
			return nil, nil // nothing firing — drop
		}
		res := now
		existing.Status = "resolved"
		existing.ResolvedAt = &res
		existing.StepDueAt = time.Time{}
		if err := st.PutGroup(existing); err != nil {
			return nil, err
		}
		return &existing, log(&existing)
	}

	if found {
		existing.AlertCount++
		existing.LastAlertAt = now
		if len(in.Labels) > 0 {
			existing.Labels = in.Labels
		}
		if err := st.PutGroup(existing); err != nil {
			return nil, err
		}
		return &existing, log(&existing)
	}

	g := alerts.Group{
		ID:          newID(),
		Fingerprint: fp,
		Status:      "firing",
		Title:       orDefault(in.Title, "alert"),
		Service:     in.Service,
		Severity:    orDefault(in.Severity, "warning"),
		Labels:      in.Labels,
		Annotations: in.Annotations,
		AlertCount:  1,
		LastAlertAt: now,
	}
	if g.Labels == nil {
		g.Labels = map[string]string{}
	}
	if p, ok, err := st.PolicyFor(g.Service); err == nil && ok {
		g.PolicyID = p.ID
		if len(p.Steps) > 0 {
			g.StepDueAt = now.Add(time.Duration(p.Steps[0].WaitSeconds) * time.Second)
		}
	}
	if err := st.PutGroup(g); err != nil {
		return nil, err
	}
	return &g, log(&g)
}

func orDefault(v, def string) string {
	if v == "" {
		return def
	}
	return v
}
