package app

import (
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/schedule"
	"github.com/nightowl-sh/nightowl/internal/store"
)

// SeedDemo loads a believable ops team so the UI has something to show:
// layered schedules, routed policies, an active incident, delivery history.
func SeedDemo(st *store.Store) error {
	hash, _ := bcrypt.GenerateFromPassword([]byte("nightowl"), bcrypt.DefaultCost)
	users := []store.User{
		{ID: "usr_admin", Name: "admin", Role: "admin", PasswordHash: string(hash)},
		{ID: "usr_alice", Name: "alice", Email: "alice@example.com", TelegramID: "41200931",
			Phone: "+15550101", Role: "admin",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "telegram"},
				{DelaySeconds: 90, Channel: "voice"},
				{DelaySeconds: 180, Channel: "log"},
			}},
		{ID: "usr_bob", Name: "bob", Email: "bob@example.com", Phone: "+15550102", Role: "member",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "email"},
				{DelaySeconds: 120, Channel: "sms"},
			}},
		{ID: "usr_carol", Name: "carol", Email: "carol@example.com", TelegramID: "58820114",
			Phone: "+15550103", Role: "member",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "telegram"},
				{DelaySeconds: 150, Channel: "voice"},
			}},
		{ID: "usr_dana", Name: "dana", Email: "dana@example.com", Role: "member",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "ntfy", To: "nightowl-dana"},
				{DelaySeconds: 240, Channel: "email"},
			}},
		{ID: "usr_erin", Name: "erin", Email: "erin@example.com", Phone: "+15550105", Role: "member",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "email"},
			}},
		{ID: "usr_frank", Name: "frank", Email: "frank@example.com", TelegramID: "66712008", Role: "member"},
	}
	for _, u := range users {
		if err := st.PutUser(u); err != nil {
			return err
		}
	}
	teams := []store.Team{
		{ID: "team_backend", Name: "backend", UserIDs: []string{"usr_alice", "usr_bob", "usr_erin"}},
		{ID: "team_sre", Name: "sre", UserIDs: []string{"usr_carol", "usr_dana", "usr_frank"}},
	}
	for _, t := range teams {
		if err := st.PutTeam(t); err != nil {
			return err
		}
	}

	for _, ig := range []store.Integration{
		{ID: "int_alertmanager", Name: "alertmanager-prod", Kind: "alertmanager", Token: NewID("tok")},
		{ID: "int_grafana", Name: "grafana-us", Kind: "generic", Token: NewID("tok")},
	} {
		if err := st.PutIntegration(ig); err != nil {
			return err
		}
	}

	now := time.Now()
	monday := now.Truncate(24*time.Hour).AddDate(0, 0, -int(now.Weekday()-time.Monday+7)%7)

	primary := store.Schedule{
		ID:   "sch_primary",
		Name: "primary",
		Spec: schedule.Schedule{
			Layers: []schedule.Layer{{
				Anchor: monday, Period: 7 * 24 * time.Hour,
				Users: []schedule.UserID{"usr_alice", "usr_bob", "usr_carol", "usr_dana"},
			}},
			Overrides: []schedule.Override{
				{Start: now.Add(26 * time.Hour), End: now.Add(32 * time.Hour), User: "usr_dana"},
				{Start: now.Add(-50 * time.Hour), End: now.Add(-46 * time.Hour), User: "usr_erin"},
			},
		},
	}
	if err := st.PutSchedule(primary); err != nil {
		return err
	}

	office := schedule.Layer{
		Anchor: monday, Period: 7 * 24 * time.Hour,
		Users: []schedule.UserID{"usr_dana"},
	}
	for d := time.Monday; d <= time.Friday; d++ {
		office.Windows = append(office.Windows,
			schedule.Window{Weekday: d, StartMin: 9 * 60, EndMin: 17 * 60})
	}
	biz := store.Schedule{
		ID:   "sch_bizhours",
		Name: "business-hours",
		Spec: schedule.Schedule{Layers: []schedule.Layer{
			{Anchor: monday, Period: 7 * 24 * time.Hour,
				Users: []schedule.UserID{"usr_alice", "usr_bob"}},
			office,
		}},
	}
	if err := st.PutSchedule(biz); err != nil {
		return err
	}

	policies := []store.Policy{
		{ID: "pol_default", Name: "default escalation", Default: true,
			Steps: []store.Step{
				{WaitSeconds: 0, Targets: []store.Target{{Kind: "schedule", ScheduleID: "sch_primary"}}},
				{WaitSeconds: 45, Targets: []store.Target{{Kind: "schedule", ScheduleID: "sch_bizhours"}}},
				{WaitSeconds: 60, Targets: []store.Target{
					{Kind: "schedule", ScheduleID: "sch_primary"},
					{Kind: "team", To: "sre"},
					{Kind: "log", To: "management"},
				}},
			}},
		{ID: "pol_payments", Name: "payments oncall", Service: "payments-api",
			Steps: []store.Step{
				{WaitSeconds: 0, Targets: []store.Target{{Kind: "team", To: "backend"}}},
				{WaitSeconds: 30, Targets: []store.Target{{Kind: "schedule", ScheduleID: "sch_primary"}}},
			}},
	}
	for _, p := range policies {
		if err := st.PutPolicy(p); err != nil {
			return err
		}
	}

	if err := st.PutSilence(store.Silence{
		ID:       "sil_demo",
		Matchers: map[string]string{"service": "edge-cache"},
		Comment:  "edge-cache deploy window",
		StartsAt: now.Add(-time.Hour), EndsAt: now.Add(6 * time.Hour),
	}); err != nil {
		return err
	}

	// live + historical alerts
	seed := []struct {
		in     alerts.Incoming
		age    time.Duration
		status string // "" = as-ingested
	}{
		{alerts.Incoming{Status: "firing", Severity: "critical", Service: "payments-api",
			Title:       "payments-api: p99 latency 4.2s",
			Labels:      map[string]string{"alertname": "HighLatency", "service": "payments-api", "severity": "critical"},
			Annotations: map[string]string{"summary": "p99 latency above SLO for 10m", "runbook": "https://wiki/runbooks/payments-latency"},
			Source:      "alertmanager-prod"}, 12 * time.Minute, ""},
		{alerts.Incoming{Status: "firing", Severity: "critical", Service: "payments-api",
			Title:       "payments-api: 5xx rate 8.4%",
			Labels:      map[string]string{"alertname": "ErrorRate", "service": "payments-api", "severity": "critical"},
			Annotations: map[string]string{"summary": "error rate above 5% for 5m"},
			Source:      "alertmanager-prod"}, 9 * time.Minute, ""},
		{alerts.Incoming{Status: "firing", Severity: "critical", Service: "postgres",
			Title:  "postgres: replication lag 90s",
			Labels: map[string]string{"alertname": "ReplicationLag", "service": "postgres", "severity": "critical"},
			Source: "alertmanager-prod"}, 4 * time.Minute, ""},
		{alerts.Incoming{Status: "firing", Severity: "warning", Service: "worker",
			Title:  "worker: queue depth 12k",
			Labels: map[string]string{"alertname": "QueueDepth", "service": "worker", "severity": "warning"},
			Source: "alertmanager-prod"}, 18 * time.Minute, "acked"},
		{alerts.Incoming{Status: "firing", Severity: "warning", Service: "checkout",
			Title:  "checkout: stripe webhook retries rising",
			Labels: map[string]string{"alertname": "WebhookRetries", "service": "checkout", "severity": "warning"},
			Source: "grafana-us"}, 2 * time.Minute, ""},
		{alerts.Incoming{Status: "firing", Severity: "warning", Service: "edge-cache",
			Title:  "edge-cache: hit ratio dropped to 71%",
			Labels: map[string]string{"alertname": "CacheHitRatio", "service": "edge-cache", "severity": "warning"},
			Source: "alertmanager-prod"}, 30 * time.Minute, ""},
		{alerts.Incoming{Status: "resolved", Severity: "warning", Service: "node-42",
			Title:  "node-42: disk 91% full",
			Labels: map[string]string{"alertname": "DiskFull", "service": "node-42", "severity": "warning"},
			Source: "alertmanager-prod"}, 26 * time.Hour, "resolved"},
		{alerts.Incoming{Status: "resolved", Severity: "critical", Service: "auth",
			Title:  "auth: cert expires in 3d",
			Labels: map[string]string{"alertname": "CertExpiry", "service": "auth", "severity": "critical"},
			Source: "grafana-us"}, 30 * time.Hour, "resolved"},
	}
	var groups []*alerts.Group
	for _, s := range seed {
		g, err := Ingest(st, s.in, now.Add(-s.age), func() string { return NewID("grp") })
		if err != nil {
			return err
		}
		if g == nil {
			continue
		}
		groups = append(groups, g)
		switch s.status {
		case "acked":
			ack := now.Add(-3 * time.Minute)
			g.Status = "acked"
			g.AckedBy = "carol"
			g.AckedAt = &ack
			g.StepDueAt = time.Time{}
			st.PutGroup(*g)
		case "resolved":
			res := now.Add(-time.Hour)
			g.Status = "resolved"
			g.ResolvedAt = &res
			g.StepDueAt = time.Time{}
			st.PutGroup(*g)
		}
	}

	// believable delivery history + one enqueued personal rule
	if len(groups) >= 6 {
		log := func(i, step int, ch, to, status, msg string) {
			st.LogNotify(groups[i].ID, step, ch, to, status, msg)
		}
		log(0, 0, "telegram", "41200931", "ok", "")
		log(0, 1, "ntfy", "nightowl-dana", "ok", "")
		log(1, 0, "email", "alice@example.com", "ok", "")
		log(2, 0, "log", "management", "ok", "")
		log(3, 0, "email", "bob@example.com", "ok", "")
		log(3, 1, "sms", "+15550102", "error", "twilio: not configured")
		log(5, 0, "ntfy", "nightowl-dana", "error", "ntfy: silenced")
		st.EnqueueNotify(store.PendingNotify{
			ID: NewID("pn"), GroupID: groups[0].ID, Step: 0, UserID: "usr_alice",
			Channel: "voice", Target: "+15550101",
			DueAt: now.Add(80 * time.Second),
		})
	}

	// one live incident: payments degradation, alice commanding
	if len(groups) >= 2 {
		inc := store.Incident{
			ID: "inc_demo", Title: "payments degraded — latency + 5xx spike",
			Status: "mitigating", Commander: "alice", CreatedAt: now.Add(-10 * time.Minute),
		}
		if err := st.PutIncident(inc); err != nil {
			return err
		}
		st.LinkGroup(groups[0].ID, inc.ID)
		st.LinkGroup(groups[1].ID, inc.ID)
		ups := []struct{ text string; ago time.Duration }{
			{"paging payments team — latency and error rate both above SLO", 10 * time.Minute},
			{"traced to deploy 1f3a9c — rolling back", 6 * time.Minute},
			{"rollback done, watching error rate recover", 2 * time.Minute},
		}
		for _, u := range ups {
			st.AddUpdate(store.IncidentUpdate{
				IncidentID: inc.ID, Author: "alice", Text: u.text, CreatedAt: now.Add(-u.ago),
			})
		}
	}
	return nil
}
