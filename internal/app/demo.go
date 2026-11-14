package app

import (
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/schedule"
	"github.com/nightowl-sh/nightowl/internal/store"
)

// SeedDemo loads a believable ops team so the UI has something to show:
// two layered schedules, an escalation policy, and a few live alerts.
func SeedDemo(st *store.Store) error {
	hash, _ := bcrypt.GenerateFromPassword([]byte("nightowl"), bcrypt.DefaultCost)
	users := []store.User{
		{ID: "usr_admin", Name: "admin", Role: "admin", PasswordHash: string(hash)},
		{ID: "usr_alice", Name: "alice", Email: "alice@example.com", Role: "member",
			Rules: []store.NotifyRule{
				{DelaySeconds: 0, Channel: "log"},
				{DelaySeconds: 75, Channel: "ntfy", To: "nightowl-alice"},
			}},
		{ID: "usr_bob", Name: "bob", Email: "bob@example.com", Role: "member"},
		{ID: "usr_carol", Name: "carol", Email: "carol@example.com", Role: "member"},
		{ID: "usr_dana", Name: "dana", Email: "dana@example.com", Role: "member"},
	}
	for _, u := range users {
		if err := st.PutUser(u); err != nil {
			return err
		}
	}
	if err := st.PutTeam(store.Team{
		ID: "team_backend", Name: "backend", UserIDs: []string{"usr_alice", "usr_bob"},
	}); err != nil {
		return err
	}

	now := time.Now()
	monday := now.Truncate(24*time.Hour).AddDate(0, 0, -int(now.Weekday()-time.Monday+7)%7)

	// 24/7 weekly rotation as the base layer
	primary := store.Schedule{
		ID:   "sch_primary",
		Name: "primary",
		Spec: schedule.Schedule{
			Layers: []schedule.Layer{{
				Anchor: monday, Period: 7 * 24 * time.Hour,
				Users: []schedule.UserID{"usr_alice", "usr_bob", "usr_carol"},
			}},
			Overrides: []schedule.Override{{
				Start: now.Add(26 * time.Hour), End: now.Add(32 * time.Hour),
				User: "usr_dana",
			}},
		},
	}
	if err := st.PutSchedule(primary); err != nil {
		return err
	}

	// business-hours layer on top of a 24/7 backup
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

	pol := store.Policy{
		ID: "pol_default", Name: "default escalation", Default: true,
		Steps: []store.Step{
			{WaitSeconds: 0, Targets: []store.Target{{Kind: "schedule", ScheduleID: "sch_primary"}}},
			{WaitSeconds: 45, Targets: []store.Target{{Kind: "schedule", ScheduleID: "sch_bizhours"}}},
			{WaitSeconds: 60, Targets: []store.Target{
				{Kind: "schedule", ScheduleID: "sch_primary"},
				{Kind: "log", To: "management"},
			}},
		},
	}
	if err := st.PutPolicy(pol); err != nil {
		return err
	}

	if err := st.PutSilence(store.Silence{
		ID:       "sil_demo",
		Matchers: map[string]string{"service": "edge-cache"},
		Comment:  "edge-cache deploy window",
		StartsAt: now.Add(-time.Hour), EndsAt: now.Add(6 * time.Hour),
	}); err != nil {
		return err
	}

	// live alerts at different ages — the demo ticks visibly
	seed := []alerts.Incoming{
		{
			Status: "firing", Severity: "critical", Service: "payments-api",
			Title:       "payments-api: p99 latency 4.2s",
			Labels:      map[string]string{"alertname": "HighLatency", "service": "payments-api", "severity": "critical"},
			Annotations: map[string]string{"summary": "p99 latency above SLO for 10m"},
			Source:      "demo",
		},
		{
			Status: "firing", Severity: "warning", Service: "worker",
			Title:  "worker: queue depth 12k",
			Labels: map[string]string{"alertname": "QueueDepth", "service": "worker", "severity": "warning"},
			Source: "demo",
		},
		{
			Status: "firing", Severity: "critical", Service: "postgres",
			Title:  "postgres: replication lag 90s",
			Labels: map[string]string{"alertname": "ReplicationLag", "service": "postgres", "severity": "critical"},
			Source: "demo",
		},
	}
	ages := []time.Duration{90 * time.Second, 5 * time.Minute, 0}
	for i, in := range seed {
		g, err := Ingest(st, in, now.Add(-ages[i]), func() string { return NewID("grp") })
		if err != nil {
			return err
		}
		if g != nil && i == 1 { // one alert already acked for realism
			ack := now.Add(-2 * time.Minute)
			g.Status = "acked"
			g.AckedBy = "alice"
			g.AckedAt = &ack
			g.StepDueAt = time.Time{}
			if err := st.PutGroup(*g); err != nil {
				return err
			}
		}
	}
	return nil
}
