// Package importer maps Grafana OnCall and Opsgenie config exports
// onto nightowl entities. Parsing is deliberately forgiving: unknown
// fields are tolerated, unmappable bits are reported in Notes so a
// dry-run preview shows exactly what will and won't survive the move.
package importer

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/nightowl-sh/nightowl/internal/schedule"
	"github.com/nightowl-sh/nightowl/internal/store"
)

type Bundle struct {
	Source    string           `json:"source"`
	Users     []store.User     `json:"users"`
	Teams     []store.Team     `json:"teams"`
	Schedules []store.Schedule `json:"schedules"`
	Policies  []store.Policy   `json:"policies"`
	Notes     []string         `json:"notes"`
}

func Apply(st *store.Store, b *Bundle, newID func() string) error {
	for _, u := range b.Users {
		if u.ID == "" {
			u.ID = newID()
		}
		if u.Role == "" {
			u.Role = "member"
		}
		if err := st.PutUser(u); err != nil {
			return fmt.Errorf("user %s: %w", u.Name, err)
		}
	}
	for _, t := range b.Teams {
		if t.ID == "" {
			t.ID = newID()
		}
		if err := st.PutTeam(t); err != nil {
			return fmt.Errorf("team %s: %w", t.Name, err)
		}
	}
	for _, sc := range b.Schedules {
		if sc.ID == "" {
			sc.ID = newID()
		}
		if err := st.PutSchedule(sc); err != nil {
			return fmt.Errorf("schedule %s: %w", sc.Name, err)
		}
	}
	for _, p := range b.Policies {
		if p.ID == "" {
			p.ID = newID()
		}
		if err := st.PutPolicy(p); err != nil {
			return fmt.Errorf("policy %s: %w", p.Name, err)
		}
	}
	return nil
}

func freqPeriod(freq string, interval int) time.Duration {
	if interval <= 0 {
		interval = 1
	}
	base := map[string]time.Duration{
		"hourly": time.Hour, "daily": 24 * time.Hour,
		"weekly": 7 * 24 * time.Hour, "monthly": 30 * 24 * time.Hour,
	}[freq]
	if base == 0 {
		base = 24 * time.Hour
	}
	return base * time.Duration(interval)
}

func userID(name string) string {
	if name == "" {
		return ""
	}
	return "usr_" + name
}

// --- grafana oncall ---
// OnCall exports (API /terraform style): users have username+email;
// schedules carry shifts of type rolling_users with frequency +
// interval + per-slot user groups; escalation chains are ordered
// notify/wait policies.

type ocExport struct {
	Users []struct {
		ID       string `json:"id"`
		Username string `json:"username"`
		Email    string `json:"email"`
	} `json:"users"`
	Schedules []struct {
		ID     string `json:"id"`
		Name   string `json:"name"`
		Shifts []struct {
			Type          string     `json:"type"`
			Frequency     string     `json:"frequency"`
			Interval      int        `json:"interval"`
			Users         [][]string `json:"users"` // per-slot user groups
			RotationStart time.Time  `json:"rotation_start"`
			Start         time.Time  `json:"start"`
			ByDay         []string   `json:"by_day"`
		} `json:"shifts"`
	} `json:"schedules"`
	EscalationChains []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
		Esc  []struct {
			Type       string   `json:"type"`
			Duration   int      `json:"duration"` // seconds, for wait steps
			ScheduleID string   `json:"notify_schedule"`
			Persons    []string `json:"persons"`
			UserGroups []string `json:"notify_user_group"`
		} `json:"escalation_policies"`
	} `json:"escalation_chains"`
}

func ParseOncall(data []byte) (*Bundle, error) {
	var e ocExport
	if err := json.Unmarshal(data, &e); err != nil {
		return nil, fmt.Errorf("oncall export: %w", err)
	}
	b := &Bundle{Source: "oncall"}
	uid := map[string]string{}
	for _, u := range e.Users {
		id := userID(u.Username)
		if id == "usr_" {
			continue
		}
		uid[u.ID] = id
		b.Users = append(b.Users, store.User{ID: id, Name: u.Username, Email: u.Email, Role: "member"})
	}
	for _, sc := range e.Schedules {
		sid := "sch_" + sc.ID
		spec := schedule.Schedule{}
		for _, sh := range sc.Shifts {
			if sh.Type != "rolling_users" {
				b.Notes = append(b.Notes, fmt.Sprintf("schedule %s: shift type %q not mapped", sc.Name, sh.Type))
				continue
			}
			anchor := sh.RotationStart
			if anchor.IsZero() {
				anchor = sh.Start
			}
			if anchor.IsZero() {
				anchor = time.Now()
			}
			var users []schedule.UserID
			for _, group := range sh.Users {
				for _, u := range group {
					if id, ok := uid[u]; ok {
						users = append(users, schedule.UserID(id))
					}
				}
			}
			if len(users) == 0 {
				b.Notes = append(b.Notes, fmt.Sprintf("schedule %s: shift has no users, skipped", sc.Name))
				continue
			}
			spec.Layers = append(spec.Layers, schedule.Layer{
				Anchor: anchor, Period: freqPeriod(sh.Frequency, sh.Interval), Users: users,
			})
		}
		if len(spec.Layers) == 0 {
			b.Notes = append(b.Notes, fmt.Sprintf("schedule %s: no mappable layers, skipped", sc.Name))
			continue
		}
		b.Schedules = append(b.Schedules, store.Schedule{ID: sid, Name: sc.Name, Spec: spec})
	}
	for _, ch := range e.EscalationChains {
		p := store.Policy{ID: "pol_" + ch.ID, Name: ch.Name}
		wait := 0
		for _, st := range ch.Esc {
			if st.Type == "wait" {
				wait += st.Duration
				continue
			}
			step := store.Step{WaitSeconds: wait}
			wait = 0
			switch st.Type {
			case "notify_on_call_from_schedule", "notify_schedule":
				step.Targets = append(step.Targets, store.Target{Kind: "schedule", ScheduleID: "sch_" + st.ScheduleID})
			case "notify_persons":
				for _, u := range st.Persons {
					if id, ok := uid[u]; ok {
						step.Targets = append(step.Targets, store.Target{Kind: "user", UserID: id})
					}
				}
			default:
				b.Notes = append(b.Notes, fmt.Sprintf("chain %s: step %q not mapped", ch.Name, st.Type))
				continue
			}
			p.Steps = append(p.Steps, step)
		}
		if len(p.Steps) > 0 {
			b.Policies = append(b.Policies, p)
		}
	}
	if len(b.Policies) > 0 {
		b.Policies[0].Default = true
	}
	return b, nil
}

// --- opsgenie ---
// Opsgenie config export: users keyed by username (email), teams with
// members, schedules with rotations (type + startDate + participants),
// escalations with delay/notify rules.

type ogExport struct {
	Users []struct {
		Username string `json:"username"`
		FullName string `json:"fullName"`
	} `json:"users"`
	Teams []struct {
		Name    string `json:"name"`
		Members []struct {
			User struct {
				Username string `json:"username"`
			} `json:"user"`
		} `json:"members"`
	} `json:"teams"`
	Schedules []struct {
		Name      string `json:"name"`
		Rotations []struct {
			Name         string    `json:"name"`
			Type         string    `json:"type"` // hourly | daily | weekly
			StartDate    time.Time `json:"startDate"`
			Participants []struct {
				Type     string `json:"type"` // user | team | none
				Username string `json:"username"`
			} `json:"participants"`
		} `json:"rotations"`
	} `json:"schedules"`
	Escalations []struct {
		Name  string `json:"name"`
		Rules []struct {
			Delay struct {
				TimeAmount int    `json:"timeAmount"`
				TimeUnit   string `json:"timeUnit"` // minutes | hours | seconds
			} `json:"delay"`
			Notify struct {
				Type     string `json:"type"` // schedule | user | team | all
				Name     string `json:"name"`
				Username string `json:"username"`
			} `json:"notify"`
		} `json:"rules"`
	} `json:"escalations"`
}

// opsgenie exports sometimes nest under {"data": {...}} — unwrap.
func (o *ogExport) UnmarshalJSON(data []byte) error {
	type raw ogExport
	var wrap struct {
		Data raw `json:"data"`
	}
	if err := json.Unmarshal(data, &wrap); err == nil && (len(wrap.Data.Users) > 0 || len(wrap.Data.Schedules) > 0) {
		*o = ogExport(wrap.Data)
		return nil
	}
	var r raw
	if err := json.Unmarshal(data, &r); err != nil {
		return err
	}
	*o = ogExport(r)
	return nil
}

func ParseOpsgenie(data []byte) (*Bundle, error) {
	var e ogExport
	if err := json.Unmarshal(data, &e); err != nil {
		return nil, fmt.Errorf("opsgenie export: %w", err)
	}
	b := &Bundle{Source: "opsgenie"}
	for _, u := range e.Users {
		id := userID(u.Username)
		name := u.FullName
		if name == "" {
			name = u.Username
		}
		b.Users = append(b.Users, store.User{ID: id, Name: name, Email: u.Username, Role: "member"})
	}
	for _, t := range e.Teams {
		tm := store.Team{ID: "team_" + t.Name, Name: t.Name}
		for _, m := range t.Members {
			tm.UserIDs = append(tm.UserIDs, userID(m.User.Username))
		}
		b.Teams = append(b.Teams, tm)
	}
	schedID := map[string]string{}
	for _, sc := range e.Schedules {
		sid := "sch_" + sc.Name
		schedID[sc.Name] = sid
		spec := schedule.Schedule{}
		for _, ro := range sc.Rotations {
			anchor := ro.StartDate
			if anchor.IsZero() {
				anchor = time.Now()
			}
			var users []schedule.UserID
			for _, p := range ro.Participants {
				if p.Type == "user" {
					users = append(users, schedule.UserID(userID(p.Username)))
				}
			}
			if len(users) == 0 {
				b.Notes = append(b.Notes, fmt.Sprintf("schedule %s/%s: no user participants", sc.Name, ro.Name))
				continue
			}
			spec.Layers = append(spec.Layers, schedule.Layer{
				Anchor: anchor, Period: freqPeriod(ro.Type, 1), Users: users,
			})
		}
		if len(spec.Layers) > 0 {
			b.Schedules = append(b.Schedules, store.Schedule{ID: sid, Name: sc.Name, Spec: spec})
		}
	}
	for _, esc := range e.Escalations {
		p := store.Policy{ID: "pol_" + esc.Name, Name: esc.Name}
		for _, r := range esc.Rules {
			mult := map[string]int{"seconds": 1, "minutes": 60, "hours": 3600}[r.Delay.TimeUnit]
			if mult == 0 {
				mult = 60
			}
			step := store.Step{WaitSeconds: r.Delay.TimeAmount * mult}
			switch r.Notify.Type {
			case "schedule":
				step.Targets = append(step.Targets, store.Target{Kind: "schedule", ScheduleID: schedID[r.Notify.Name]})
			case "user":
				step.Targets = append(step.Targets, store.Target{Kind: "user", UserID: userID(r.Notify.Username)})
			case "team":
				step.Targets = append(step.Targets, store.Target{Kind: "team", To: r.Notify.Name})
			case "all":
				b.Notes = append(b.Notes, fmt.Sprintf("escalation %s: 'all' notify not mapped", esc.Name))
				continue
			default:
				b.Notes = append(b.Notes, fmt.Sprintf("escalation %s: notify %q not mapped", esc.Name, r.Notify.Type))
				continue
			}
			p.Steps = append(p.Steps, step)
		}
		if len(p.Steps) > 0 {
			b.Policies = append(b.Policies, p)
		}
	}
	if len(b.Policies) > 0 {
		b.Policies[0].Default = true
	}
	return b, nil
}
