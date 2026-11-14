package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/app"
	"github.com/nightowl-sh/nightowl/internal/store"
)

type Server struct {
	St  *store.Store
	Mux *http.ServeMux
	Now func() time.Time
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

	m.HandleFunc("GET /api/v0/users", s.listUsers)
	m.HandleFunc("POST /api/v0/users", s.putUser)
	m.HandleFunc("GET /api/v0/schedules", s.listSchedules)
	m.HandleFunc("POST /api/v0/schedules", s.putSchedule)
	m.HandleFunc("GET /api/v0/schedules/{id}", s.getSchedule)
	m.HandleFunc("GET /api/v0/schedules/{id}/who", s.scheduleWho)
	m.HandleFunc("GET /api/v0/schedules/{id}/shifts", s.scheduleShifts)
	m.HandleFunc("GET /api/v0/policies", s.listPolicies)
	m.HandleFunc("POST /api/v0/policies", s.putPolicy)
	m.HandleFunc("GET /api/v0/groups", s.listGroups)
	m.HandleFunc("GET /api/v0/groups/{id}", s.getGroup)
	m.HandleFunc("POST /api/v0/groups/{id}/ack", s.ackGroup)
	m.HandleFunc("POST /api/v0/groups/{id}/resolve", s.resolveGroup)
	m.HandleFunc("POST /api/v0/groups/{id}/silence", s.silenceGroup)
	m.HandleFunc("GET /api/v0/silences", s.listSilences)
	m.HandleFunc("POST /api/v0/silences", s.putSilence)
	m.HandleFunc("GET /api/v0/notifylog", s.notifyLog)
	m.HandleFunc("GET /api/v0/oncall", s.oncallNow)
	m.HandleFunc("POST /api/v0/alerts", s.ingestGeneric)
	m.HandleFunc("POST /api/v0/integrations/alertmanager", s.ingestAlertmanager)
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

func (s *Server) putUser(w http.ResponseWriter, r *http.Request) {
	var u store.User
	if err := s.decode(r, &u); err != nil {
		writeErr(w, 400, err)
		return
	}
	if u.ID == "" {
		u.ID = s.id("usr")
	}
	if u.Name == "" {
		writeErr(w, 400, errors.New("name required"))
		return
	}
	if err := s.St.PutUser(u); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, u)
}

// --- schedules ---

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
	var sc store.Schedule
	if err := s.decode(r, &sc); err != nil {
		writeErr(w, 400, err)
		return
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
	var p store.Policy
	if err := s.decode(r, &p); err != nil {
		writeErr(w, 400, err)
		return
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
	g, err := s.St.Group(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	writeJSON(w, g)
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
	if err := s.St.PutSilence(si); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, si)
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

// --- intake ---

func (s *Server) ingestGeneric(w http.ResponseWriter, r *http.Request) {
	var in alerts.Incoming
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeErr(w, 400, err)
		return
	}
	in.Source = "generic"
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

func (s *Server) ingestAlertmanager(w http.ResponseWriter, r *http.Request) {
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
			Source:      "alertmanager",
		}
		g, err := app.Ingest(s.St, in, s.Now(), func() string { return s.id("grp") })
		if err != nil {
			writeErr(w, 500, err)
			return
		}
		if g != nil {
			s.St.LogEvent(g.ID, a.Status, json.RawMessage(`{}`), s.id("evt"))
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
	payload := in.Raw
	if len(payload) == 0 {
		payload = json.RawMessage(`{}`)
	}
	s.St.LogEvent(g.ID, in.Status, payload, s.id("evt"))
	writeJSON(w, map[string]any{"accepted": true, "group": g})
}
