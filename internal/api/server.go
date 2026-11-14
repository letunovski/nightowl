package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/app"
	"github.com/nightowl-sh/nightowl/internal/schedule"
	"github.com/nightowl-sh/nightowl/internal/store"
)

type Server struct {
	St       *store.Store
	Mux      *http.ServeMux
	Now      func() time.Time
	FilesDir string
}

func New(st *store.Store) *Server {
	s := &Server{St: st, Mux: http.NewServeMux(), Now: time.Now}
	s.routes()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) { s.Mux.ServeHTTP(w, r) }

func (s *Server) routes() {
	m := s.Mux
	m.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("ok")) })

	// public endpoints: login + per-integration token intake
	m.HandleFunc("POST /api/v0/login", s.login)
	m.HandleFunc("POST /api/v0/i/{token}", s.tokenIntake)
	m.HandleFunc("/api/v0/hb/{token}", s.hbPing)

	a := http.NewServeMux()
	a.HandleFunc("GET /api/v0/me", s.me)
	a.HandleFunc("POST /api/v0/logout", s.logout)
	a.HandleFunc("GET /api/v0/users", s.listUsers)
	a.HandleFunc("POST /api/v0/users", s.putUser)
	a.HandleFunc("DELETE /api/v0/users/{id}", s.deleteUser)
	a.HandleFunc("GET /api/v0/teams", s.listTeams)
	a.HandleFunc("POST /api/v0/teams", s.putTeam)
	a.HandleFunc("DELETE /api/v0/teams/{id}", s.deleteTeam)
	a.HandleFunc("GET /api/v0/schedules", s.listSchedules)
	a.HandleFunc("POST /api/v0/schedules", s.putSchedule)
	a.HandleFunc("POST /api/v0/schedules/{id}", s.putSchedule)
	a.HandleFunc("DELETE /api/v0/schedules/{id}", s.deleteSchedule)
	a.HandleFunc("GET /api/v0/schedules/{id}", s.getSchedule)
	a.HandleFunc("GET /api/v0/schedules/{id}/who", s.scheduleWho)
	a.HandleFunc("GET /api/v0/schedules/{id}/shifts", s.scheduleShifts)
	a.HandleFunc("POST /api/v0/schedules/{id}/overrides", s.addOverride)
	a.HandleFunc("GET /api/v0/policies", s.listPolicies)
	a.HandleFunc("POST /api/v0/policies", s.putPolicy)
	a.HandleFunc("GET /api/v0/policies/{id}", s.getPolicy)
	a.HandleFunc("POST /api/v0/policies/{id}", s.putPolicy)
	a.HandleFunc("DELETE /api/v0/policies/{id}", s.deletePolicy)
	a.HandleFunc("GET /api/v0/groups", s.listGroups)
	a.HandleFunc("GET /api/v0/groups/{id}", s.getGroup)
	a.HandleFunc("POST /api/v0/groups/{id}/ack", s.ackGroup)
	a.HandleFunc("POST /api/v0/groups/{id}/resolve", s.resolveGroup)
	a.HandleFunc("POST /api/v0/groups/{id}/silence", s.silenceGroup)
	a.HandleFunc("GET /api/v0/silences", s.listSilences)
	a.HandleFunc("POST /api/v0/silences", s.putSilence)
	a.HandleFunc("DELETE /api/v0/silences/{id}", s.deleteSilence)
	a.HandleFunc("DELETE /api/v0/groups/{id}", s.deleteGroup)
	a.HandleFunc("GET /api/v0/integrations", s.listIntegrations)
	a.HandleFunc("POST /api/v0/integrations", s.putIntegration)
	a.HandleFunc("DELETE /api/v0/integrations/{id}", s.deleteIntegration)
	a.HandleFunc("POST /api/v0/import/{src}", s.importConfig)
	a.HandleFunc("GET /api/v0/notifylog", s.notifyLog)
	a.HandleFunc("GET /api/v0/oncall", s.oncallNow)
	a.HandleFunc("GET /api/v0/stats", s.stats)
	a.HandleFunc("GET /api/v0/report", s.report)
	a.HandleFunc("GET /api/v0/incidents", s.listIncidents)
	a.HandleFunc("POST /api/v0/incidents", s.putIncident)
	a.HandleFunc("GET /api/v0/incidents/{id}", s.getIncident)
	a.HandleFunc("POST /api/v0/incidents/{id}", s.putIncidentStatus)
	a.HandleFunc("POST /api/v0/incidents/{id}/alerts", s.linkAlert)
	a.HandleFunc("DELETE /api/v0/incidents/{id}/alerts/{gid}", s.unlinkAlert)
	a.HandleFunc("POST /api/v0/incidents/{id}/updates", s.addUpdate)
	a.HandleFunc("GET /api/v0/incidents/{id}/postmortem", s.postmortem)
	a.HandleFunc("POST /api/v0/incidents/{id}/files", s.uploadFile)
	a.HandleFunc("GET /api/v0/heartbeats", s.listHeartbeats)
	a.HandleFunc("POST /api/v0/heartbeats", s.putHeartbeat)
	a.HandleFunc("GET /api/v0/heartbeats/{id}", s.getHeartbeat)
	a.HandleFunc("POST /api/v0/heartbeats/{id}", s.putHeartbeat)
	a.HandleFunc("DELETE /api/v0/heartbeats/{id}", s.deleteHeartbeat)
	a.HandleFunc("GET /api/v0/files/{id}", s.serveFile)
	a.HandleFunc("POST /api/v0/alerts", func(w http.ResponseWriter, r *http.Request) { s.ingestGeneric(w, r, "generic") })
	a.HandleFunc("POST /api/v0/integrations/alertmanager", func(w http.ResponseWriter, r *http.Request) { s.ingestAlertmanager(w, r, "alertmanager") })

	m.Handle("/", s.requireAuth(a))
}

// --- helpers ---

func (s *Server) decode(r *http.Request, v any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}

func (s *Server) id(p string) string { return app.NewID(p) }

// --- users ---

func (s *Server) listUsers(w http.ResponseWriter, r *http.Request) {
	us, err := s.St.Users()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, us)
}

// adminOnly lets the request through when auth is off or the caller is an admin.
func (s *Server) adminOnly(w http.ResponseWriter, r *http.Request) bool {
	if !s.St.AuthEnabled() {
		return true
	}
	me, err := s.sessionUser(r)
	if err != nil || me.Role != "admin" {
		writeErr(w, 403, errors.New("admin required"))
		return false
	}
	return true
}

func (s *Server) putUser(w http.ResponseWriter, r *http.Request) {
	var in struct {
		store.User
		Password string `json:"password"`
	}
	if err := s.decode(r, &in); err != nil {
		writeErr(w, 400, err)
		return
	}
	u := in.User
	if s.St.AuthEnabled() {
		if me, err := s.sessionUser(r); err == nil && me.Role != "admin" {
			// members may only edit themselves and can never change their role
			if u.ID == "" || u.ID != me.ID {
				writeErr(w, 403, errors.New("admin required"))
				return
			}
			u.Role = me.Role
		}
	}
	if u.ID == "" {
		// derive a readable id — schedule blocks render it via uname()
		u.ID = "usr_" + strings.Map(func(r rune) rune {
			switch {
			case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-', r == '_':
				return r
			case r >= 'A' && r <= 'Z':
				return r + 32
			default:
				return -1
			}
		}, u.Name)
	}
	if u.ID == "usr_" {
		u.ID = s.id("usr")
	}
	if u.Name == "" {
		writeErr(w, 400, errors.New("name required"))
		return
	}
	if u.Role == "" {
		u.Role = "member"
	}
	if in.Password != "" {
		hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		u.PasswordHash = string(hash)
	}
	if err := s.St.PutUser(u); err != nil {
		writeErr(w, 500, err)
		return
	}
	u.PasswordHash = ""
	writeJSON(w, u)
}

func (s *Server) deleteUser(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	id := r.PathValue("id")
	target, err := s.St.User(id)
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	if me, err := s.sessionUser(r); err == nil && me.ID == id {
		writeErr(w, 400, errors.New("cannot delete yourself"))
		return
	}
	if target.Role == "admin" {
		users, err := s.St.Users()
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		admins := 0
		for _, u := range users {
			if u.Role == "admin" {
				admins++
			}
		}
		if admins <= 1 {
			writeErr(w, 400, errors.New("cannot delete the last admin"))
			return
		}
	}
	if err := s.St.DeleteUser(id); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

// --- schedules ---

func (s *Server) deleteSchedule(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	if err := s.St.DeleteSchedule(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

func (s *Server) listSchedules(w http.ResponseWriter, r *http.Request) {
	scs, err := s.St.Schedules()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, scs)
}

func (s *Server) getSchedule(w http.ResponseWriter, r *http.Request) {
	sc, err := s.St.Schedule(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	writeJSON(w, sc)
}

func (s *Server) putSchedule(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	var sc store.Schedule
	if err := s.decode(r, &sc); err != nil {
		writeErr(w, 400, err)
		return
	}
	if sc.ID == "" {
		sc.ID = r.PathValue("id")
	}
	if sc.ID == "" {
		sc.ID = s.id("sch")
	}
	if sc.Name == "" || len(sc.Spec.Layers) == 0 {
		writeErr(w, 400, errors.New("name and at least one layer required"))
		return
	}
	if err := s.St.PutSchedule(sc); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, sc)
}

// addOverride appends a one-off coverage override to the schedule spec.
func (s *Server) addOverride(w http.ResponseWriter, r *http.Request) {
	sc, err := s.St.Schedule(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	var ov struct {
		User  string    `json:"user"`
		Start time.Time `json:"start"`
		End   time.Time `json:"end"`
	}
	if err := s.decode(r, &ov); err != nil {
		writeErr(w, 400, err)
		return
	}
	if ov.User == "" || !ov.End.After(ov.Start) {
		writeErr(w, 400, errors.New("user and end > start required"))
		return
	}
	sc.Spec.Overrides = append(sc.Spec.Overrides, schedule.Override{
		Start: ov.Start, End: ov.End, User: schedule.UserID(ov.User),
	})
	if err := s.St.PutSchedule(sc); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, sc)
}

func (s *Server) scheduleWho(w http.ResponseWriter, r *http.Request) {
	sc, err := s.St.Schedule(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	at := s.Now()
	if q := r.URL.Query().Get("at"); q != "" {
		at, _ = time.Parse(time.RFC3339, q)
	}
	u, ok := sc.Spec.Who(at)
	writeJSON(w, map[string]any{"schedule": sc.Name, "at": at, "user": u, "on_call": ok})
}

func (s *Server) scheduleShifts(w http.ResponseWriter, r *http.Request) {
	sc, err := s.St.Schedule(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	from, to := s.Now().Add(-24*time.Hour), s.Now().Add(7*24*time.Hour)
	if q := r.URL.Query().Get("from"); q != "" {
		from, _ = time.Parse(time.RFC3339, q)
	}
	if q := r.URL.Query().Get("to"); q != "" {
		to, _ = time.Parse(time.RFC3339, q)
	}
	writeJSON(w, sc.Spec.Shifts(from, to))
}

// --- policies ---

func (s *Server) listPolicies(w http.ResponseWriter, r *http.Request) {
	ps, err := s.St.Policies()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, ps)
}

func (s *Server) putPolicy(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	var p store.Policy
	if err := s.decode(r, &p); err != nil {
		writeErr(w, 400, err)
		return
	}
	if p.ID == "" {
		p.ID = r.PathValue("id")
	}
	if p.ID == "" {
		p.ID = s.id("pol")
	}
	if err := s.St.PutPolicy(p); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, p)
}

func (s *Server) getPolicy(w http.ResponseWriter, r *http.Request) {
	p, err := s.St.Policy(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	writeJSON(w, p)
}

func (s *Server) deletePolicy(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	if err := s.St.DeletePolicy(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

// --- groups ---

func (s *Server) listGroups(w http.ResponseWriter, r *http.Request) {
	gs, err := s.St.Groups(r.URL.Query().Get("status"))
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, gs)
}

func (s *Server) getGroup(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	g, err := s.St.Group(id)
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	events, err := s.St.Events(id)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	attempts, err := s.St.NotifyLog(id)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]any{"group": g, "events": events, "notifications": attempts})
}

func (s *Server) deleteGroup(w http.ResponseWriter, r *http.Request) {
	if err := s.St.DeleteGroup(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

func (s *Server) ackGroup(w http.ResponseWriter, r *http.Request) {
	s.transition(w, r, func(g *alerts.Group, body struct {
		By string `json:"by"`
	}) error {
		if g.Status == "resolved" {
			return errors.New("already resolved")
		}
		now := s.Now()
		g.Status = "acked"
		g.AckedBy = body.By
		g.AckedAt = &now
		return nil
	})
}

func (s *Server) resolveGroup(w http.ResponseWriter, r *http.Request) {
	s.transition(w, r, func(g *alerts.Group, _ struct {
		By string `json:"by"`
	}) error {
		now := s.Now()
		g.Status = "resolved"
		g.ResolvedAt = &now
		g.StepDueAt = time.Time{}
		return nil
	})
}

func (s *Server) silenceGroup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Minutes int    `json:"minutes"` // 0 = 24h
		By      string `json:"by"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	mins := body.Minutes
	if mins <= 0 {
		mins = 24 * 60
	}
	g, err := s.St.Group(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	until := s.Now().Add(time.Duration(mins) * time.Minute)
	g.SilencedUntil = &until
	if err := s.St.PutGroup(g); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, g)
}

func (s *Server) transition(w http.ResponseWriter, r *http.Request,
	fn func(*alerts.Group, struct {
		By string `json:"by"`
	}) error) {
	var body struct {
		By string `json:"by"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	g, err := s.St.Group(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	if err := fn(&g, body); err != nil {
		writeErr(w, 400, err)
		return
	}
	if err := s.St.PutGroup(g); err != nil {
		writeErr(w, 500, err)
		return
	}
	s.St.CancelPending(g.ID)
	writeJSON(w, g)
}

// --- silences ---

func (s *Server) listSilences(w http.ResponseWriter, r *http.Request) {
	si, err := s.St.Silences()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, si)
}

func (s *Server) putSilence(w http.ResponseWriter, r *http.Request) {
	var si store.Silence
	if err := s.decode(r, &si); err != nil {
		writeErr(w, 400, err)
		return
	}
	if si.ID == "" {
		si.ID = s.id("sil")
	}
	if si.StartsAt.IsZero() {
		si.StartsAt = s.Now()
	}
	if si.EndsAt.IsZero() {
		si.EndsAt = si.StartsAt.Add(24 * time.Hour)
	}
	if err := s.St.PutSilence(si); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, si)
}

func (s *Server) deleteSilence(w http.ResponseWriter, r *http.Request) {
	if err := s.St.DeleteSilence(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

// --- misc ---

func (s *Server) notifyLog(w http.ResponseWriter, r *http.Request) {
	log, err := s.St.NotifyLog(r.URL.Query().Get("group"))
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, log)
}

// oncallNow: who's on call for every schedule, for the dashboard.
func (s *Server) oncallNow(w http.ResponseWriter, r *http.Request) {
	scs, err := s.St.Schedules()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	now := s.Now()
	type entry struct {
		ScheduleID   string    `json:"schedule_id"`
		ScheduleName string    `json:"schedule_name"`
		User         string    `json:"user"`
		NextHandoff  time.Time `json:"next_handoff"`
	}
	out := []entry{}
	for _, sc := range scs {
		e := entry{ScheduleID: sc.ID, ScheduleName: sc.Name}
		if u, ok := sc.Spec.Who(now); ok {
			e.User = string(u)
		}
		// next boundary: first shift start genuinely after now
		// (shifts get clipped to the range start, so skip ~now)
		for _, sh := range sc.Spec.Shifts(now.Add(time.Second), now.Add(14*24*time.Hour)) {
			if sh.Start.After(now.Add(2 * time.Second)) {
				e.NextHandoff = sh.Start
				break
			}
		}
		out = append(out, e)
	}
	writeJSON(w, out)
}

// stats: queue counts + MTTA/MTTR for the header strip.
func (s *Server) stats(w http.ResponseWriter, r *http.Request) {
	gs, err := s.St.Groups("")
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	now := s.Now()
	out := map[string]any{"firing": 0, "acked": 0, "resolved": 0, "silenced": 0}
	var ackedSum, resSum float64
	var ackedN, resN int
	for _, g := range gs {
		switch g.Status {
		case "firing":
			out["firing"] = out["firing"].(int) + 1
		case "acked":
			out["acked"] = out["acked"].(int) + 1
		case "resolved":
			out["resolved"] = out["resolved"].(int) + 1
		}
		if g.Silenced(now) {
			out["silenced"] = out["silenced"].(int) + 1
		}
		if g.AckedAt != nil {
			if d := g.AckedAt.Sub(g.CreatedAt).Seconds(); d > 0 {
				ackedSum += d
				ackedN++
			}
		}
		if g.ResolvedAt != nil {
			if d := g.ResolvedAt.Sub(g.CreatedAt).Seconds(); d > 0 {
				resSum += d
				resN++
			}
		}
	}
	if ackedN > 0 {
		out["mtta_seconds"] = ackedSum / float64(ackedN)
	}
	if resN > 0 {
		out["mttr_seconds"] = resSum / float64(resN)
	}
	writeJSON(w, out)
}

// --- intake ---

func (s *Server) ingestGeneric(w http.ResponseWriter, r *http.Request, source string) {
	var in alerts.Incoming
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, 400, err)
		return
	}
	in.Source = source
	s.ingest(w, in)
}

// Alertmanager webhook format.
type amPayload struct {
	Status string `json:"status"`
	Alerts []struct {
		Status      string            `json:"status"`
		Labels      map[string]string `json:"labels"`
		Annotations map[string]string `json:"annotations"`
		StartsAt    time.Time         `json:"startsAt"`
		Fingerprint string            `json:"fingerprint"`
	} `json:"alerts"`
}

func (s *Server) ingestAlertmanager(w http.ResponseWriter, r *http.Request, source string) {
	var p amPayload
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, 400, err)
		return
	}
	seen := []map[string]any{}
	for _, a := range p.Alerts {
		title := a.Labels["alertname"]
		if t := a.Annotations["summary"]; t != "" {
			title = t
		}
		in := alerts.Incoming{
			Fingerprint: a.Fingerprint,
			Status:      a.Status,
			Title:       title,
			Service:     a.Labels["service"],
			Severity:    a.Labels["severity"],
			Labels:      a.Labels,
			Annotations: a.Annotations,
			StartsAt:    a.StartsAt,
			Source:      source,
		}
		g, err := app.Ingest(s.St, in, s.Now(), func() string { return s.id("grp") })
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		if g != nil {
			seen = append(seen, map[string]any{"group_id": g.ID, "status": g.Status})
		}
	}
	writeJSON(w, map[string]any{"accepted": len(seen), "groups": seen})
}

func (s *Server) ingest(w http.ResponseWriter, in alerts.Incoming) {
	g, err := app.Ingest(s.St, in, s.Now(), func() string { return s.id("grp") })
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	if g == nil {
		writeJSON(w, map[string]any{"accepted": false, "reason": "no-op"})
		return
	}
	writeJSON(w, map[string]any{"accepted": true, "group": g})
}
