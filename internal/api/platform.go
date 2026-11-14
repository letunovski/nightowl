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
	"github.com/nightowl-sh/nightowl/internal/importer"
	"github.com/nightowl-sh/nightowl/internal/store"
)

const sessionCookie = "nightowl_session"

func (s *Server) sessionUser(r *http.Request) (store.User, error) {
	c, err := r.Cookie(sessionCookie)
	if err != nil {
		return store.User{}, err
	}
	return s.St.SessionUser(c.Value)
}

// requireAuth wraps the authed API tree; login + token intake are public.
func (s *Server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.St.AuthEnabled() {
			next.ServeHTTP(w, r)
			return
		}
		if _, err := s.sessionUser(r); err != nil {
			writeErr(w, 401, err)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string `json:"name"`
		Password string `json:"password"`
	}
	if err := s.decode(r, &body); err != nil {
		writeErr(w, 400, err)
		return
	}
	u, err := s.St.UserByName(body.Name)
	if err != nil || u.PasswordHash == "" ||
		bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(body.Password)) != nil {
		writeErr(w, 401, errors.New("invalid credentials"))
		return
	}
	token := app.NewID("sess")
	if err := s.St.NewSession(token, u.ID, 30*24*time.Hour); err != nil {
		writeErr(w, 500, err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/",
		HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 30 * 24 * 3600,
	})
	writeJSON(w, u)
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookie); err == nil {
		s.St.DeleteSession(c.Value)
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1})
	writeJSON(w, map[string]bool{"ok": true})
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	u, err := s.sessionUser(r)
	if err != nil {
		// open install — report a synthetic anon user
		writeJSON(w, map[string]any{"auth_required": false})
		return
	}
	writeJSON(w, map[string]any{"auth_required": true, "user": u})
}

// --- teams ---

func (s *Server) listTeams(w http.ResponseWriter, r *http.Request) {
	ts, err := s.St.Teams()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, ts)
}

func (s *Server) putTeam(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	var t store.Team
	if err := s.decode(r, &t); err != nil {
		writeErr(w, 400, err)
		return
	}
	if t.ID == "" {
		t.ID = s.id("team")
	}
	if t.Name == "" {
		writeErr(w, 400, errors.New("name required"))
		return
	}
	if err := s.St.PutTeam(t); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, t)
}

func (s *Server) deleteTeam(w http.ResponseWriter, r *http.Request) {
	if err := s.St.DeleteTeam(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

// --- integrations ---

func (s *Server) listIntegrations(w http.ResponseWriter, r *http.Request) {
	is, err := s.St.Integrations()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, is)
}

func (s *Server) putIntegration(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	var i store.Integration
	if err := s.decode(r, &i); err != nil {
		writeErr(w, 400, err)
		return
	}
	if i.ID == "" {
		i.ID = s.id("int")
	}
	if i.Token == "" {
		i.Token = app.NewID("tok") + app.NewID("")
	}
	if i.Kind == "" {
		i.Kind = "generic"
	}
	if err := s.St.PutIntegration(i); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, i)
}

func (s *Server) deleteIntegration(w http.ResponseWriter, r *http.Request) {
	if err := s.St.DeleteIntegration(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"deleted": true})
}

// tokenIntake is the public inbound endpoint: /api/v0/i/{token}
func (s *Server) tokenIntake(w http.ResponseWriter, r *http.Request) {
	i, err := s.St.IntegrationByToken(r.PathValue("token"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	switch i.Kind {
	case "alertmanager", "grafana", "prometheus":
		s.ingestAlertmanager(w, r, i.Name)
	case "datadog":
		s.ingestDatadog(w, r, i.Name)
	case "pagerduty":
		s.ingestPagerDuty(w, r, i.Name)
	case "zabbix":
		s.ingestZabbix(w, r, i.Name)
	case "uptimekuma", "uptimerobot":
		s.ingestUptimeKuma(w, r, i.Name)
	default:
		s.ingestGeneric(w, r, i.Name)
	}
}

// --- source adapters: each maps a vendor webhook payload to alerts.Incoming ---

// Datadog monitor webhook.
func (s *Server) ingestDatadog(w http.ResponseWriter, r *http.Request, source string) {
	var p struct {
		Title      string `json:"title"`
		Body       string `json:"body"`
		Tags       string `json:"tags"`
		AlertType  string `json:"alert_type"`   // error|warning|success|info
		AlertID    string `json:"alert_id"`
		EventID    string `json:"event_id"`
		EventTitle string `json:"event_title"`
		OrgName    string `json:"org_name"`
		Hostname   string `json:"hostname"`
		Transition string `json:"alert_transition"` // Triggered|Recovered|No Data|Re-Triggered
	}
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, 400, err)
		return
	}
	sev := map[string]string{"error": "critical", "warning": "warning", "info": "info", "success": "info"}[p.AlertType]
	status := "firing"
	if p.AlertType == "success" || p.Transition == "Recovered" {
		status = "resolved"
	}
	title := p.Title
	if title == "" {
		title = p.EventTitle
	}
	svc := ""
	for _, tag := range strings.Split(p.Tags, ",") {
		if k, v, ok := strings.Cut(tag, ":"); ok && k == "service" {
			svc = v
		}
	}
	if svc == "" {
		svc = p.Hostname
	}
	fp := p.AlertID
	if fp == "" {
		fp = p.EventID
	}
	in := alerts.Incoming{
		Fingerprint: fp, Status: status, Title: title, Service: svc,
		Severity: sev, Source: source,
		Annotations: map[string]string{"body": p.Body},
	}
	s.ingest(w, in)
}

// PagerDuty Events API v2 / generic webhook.
func (s *Server) ingestPagerDuty(w http.ResponseWriter, r *http.Request, source string) {
	var p struct {
		Event struct {
			Action   string `json:"event_action"` // trigger|acknowledge|resolve
			DedupKey string `json:"dedup_key"`
			Payload  struct {
				Summary       string            `json:"summary"`
				Source        string            `json:"source"`
				Severity      string            `json:"severity"` // critical|error|warning|info
				Component     string            `json:"component"`
				Group         string            `json:"group"`
				CustomDetails map[string]any    `json:"custom_details"`
			} `json:"payload"`
		} `json:"event"`
	}
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, 400, err)
		return
	}
	status := map[string]string{"resolve": "resolved", "acknowledge": "firing", "trigger": "firing"}[p.Event.Action]
	if status == "" {
		status = "firing"
	}
	sev := map[string]string{"error": "critical", "critical": "critical", "warning": "warning", "info": "info"}[p.Event.Payload.Severity]
	svc := p.Event.Payload.Component
	if svc == "" {
		svc = p.Event.Payload.Group
	}
	if svc == "" {
		svc = p.Event.Payload.Source
	}
	details, _ := json.Marshal(p.Event.Payload.CustomDetails)
	in := alerts.Incoming{
		Fingerprint: p.Event.DedupKey, Status: status,
		Title: p.Event.Payload.Summary, Service: svc, Severity: sev, Source: source,
		Annotations: map[string]string{"details": string(details)},
	}
	s.ingest(w, in)
}

// Zabbix problem webhook (JSON media type).
func (s *Server) ingestZabbix(w http.ResponseWriter, r *http.Request, source string) {
	var p map[string]any
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, 400, err)
		return
	}
	str := func(keys ...string) string {
		for _, k := range keys {
			if v, ok := p[k].(string); ok && v != "" {
				return v
			}
		}
		return ""
	}
	rawSev := strings.ToLower(str("severity", "event_severity", "trigger_severity"))
	sev := map[string]string{"disaster": "critical", "high": "critical", "average": "warning", "warning": "warning", "information": "info", "info": "info", "not classified": "info"}[rawSev]
	if sev == "" {
		sev = "warning"
	}
	rawStatus := strings.ToUpper(str("status", "event_value", "event_status"))
	status := "firing"
	if rawStatus == "OK" || rawStatus == "RESOLVED" || rawStatus == "0" {
		status = "resolved"
	}
	title := str("subject", "name", "event_name", "title", "alert_subject")
	in := alerts.Incoming{
		Fingerprint: str("event_id", "trigger_id", "problem_id"),
		Status:      status, Title: title,
		Service:  str("host", "host_name", "hostid"),
		Severity: sev, Source: source,
		Annotations: map[string]string{"message": str("message", "alert_message", "description")},
	}
	s.ingest(w, in)
}

// Uptime Kuma / UptimeRobot style monitor webhook.
func (s *Server) ingestUptimeKuma(w http.ResponseWriter, r *http.Request, source string) {
	var p struct {
		Heartbeat *struct {
			Status int    `json:"status"` // 0=down 1=up
			Msg    string `json:"msg"`
		} `json:"heartbeat"`
		Monitor *struct {
			Name string `json:"name"`
			URL  string `json:"url"`
		} `json:"monitor"`
		Msg       string `json:"msg"`
		Title     string `json:"title"`
		Status    string `json:"status"`    // uptimerobot sends up/down strings sometimes
		MonitorID string `json:"monitorID"`
	}
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeErr(w, 400, err)
		return
	}
	down := true
	if p.Heartbeat != nil {
		down = p.Heartbeat.Status != 1
	} else if strings.EqualFold(p.Status, "up") {
		down = false
	}
	name, url := "", ""
	if p.Monitor != nil {
		name, url = p.Monitor.Name, p.Monitor.URL
	}
	if name == "" {
		name = p.Title
	}
	status := "firing"
	if !down {
		status = "resolved"
	}
	msg := p.Msg
	if p.Heartbeat != nil && p.Heartbeat.Msg != "" {
		msg = p.Heartbeat.Msg
	}
	fp := p.MonitorID
	if fp == "" {
		fp = name
	}
	in := alerts.Incoming{
		Fingerprint: "monitor:" + fp, Status: status,
		Title: name + " is " + map[bool]string{true: "down", false: "up"}[down],
		Service: url, Severity: "critical", Source: source,
		Annotations: map[string]string{"message": msg},
	}
	s.ingest(w, in)
}

// --- import ---

func (s *Server) importConfig(w http.ResponseWriter, r *http.Request) {
	src := r.PathValue("src")
	body := json.RawMessage{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, err)
		return
	}
	var b *importer.Bundle
	var err error
	switch src {
	case "oncall":
		b, err = importer.ParseOncall(body)
	case "opsgenie":
		b, err = importer.ParseOpsgenie(body)
	default:
		writeErr(w, 404, errors.New("unknown import source"))
		return
	}
	if err != nil {
		writeErr(w, 400, err)
		return
	}
	if r.URL.Query().Get("dry") == "1" {
		writeJSON(w, map[string]any{"dry": true, "bundle": b})
		return
	}
	if err := importer.Apply(s.St, b, func() string { return s.id("imp") }); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]any{"applied": true, "bundle": b})
}

// --- report ---

func (s *Server) report(w http.ResponseWriter, r *http.Request) {
	gs, err := s.St.Groups("")
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	svc := map[string]map[string]int{}
	days := map[string]int{}
	var ackSum, resSum float64
	var ackN, resN int
	for _, g := range gs {
		key := g.Service
		if key == "" {
			key = "(unlabeled)"
		}
		if svc[key] == nil {
			svc[key] = map[string]int{"total": 0, "firing": 0, "acked": 0, "resolved": 0}
		}
		svc[key]["total"]++
		svc[key][g.Status]++
		days[g.CreatedAt.UTC().Format("2006-01-02")]++
		if g.AckedAt != nil {
			if d := g.AckedAt.Sub(g.CreatedAt).Seconds(); d > 0 {
				ackSum += d
				ackN++
			}
		}
		if g.ResolvedAt != nil {
			if d := g.ResolvedAt.Sub(g.CreatedAt).Seconds(); d > 0 {
				resSum += d
				resN++
			}
		}
	}
	out := map[string]any{"services": svc, "days": days, "groups_total": len(gs)}
	if ackN > 0 {
		out["mtta_seconds"] = ackSum / float64(ackN)
	}
	if resN > 0 {
		out["mttr_seconds"] = resSum / float64(resN)
	}
	writeJSON(w, out)
}

// --- incidents (war room) ---

func (s *Server) listIncidents(w http.ResponseWriter, r *http.Request) {
	is, err := s.St.Incidents()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	if is == nil {
		is = []store.Incident{}
	}
	writeJSON(w, is)
}

func (s *Server) putIncident(w http.ResponseWriter, r *http.Request) {
	var i store.Incident
	if err := s.decode(r, &i); err != nil {
		writeErr(w, 400, err)
		return
	}
	if i.Title == "" {
		writeErr(w, 400, errors.New("title required"))
		return
	}
	if i.ID == "" {
		i.ID = app.NewID("inc")
	}
	if i.Status == "" {
		i.Status = "investigating"
	}
	if err := s.St.PutIncident(i); err != nil {
		writeErr(w, 500, err)
		return
	}
	got, _ := s.St.Incident(i.ID)
	writeJSON(w, got)
}

func (s *Server) getIncident(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	inc, err := s.St.Incident(id)
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	groups, _ := s.St.IncidentGroups(id)
	updates, _ := s.St.IncidentUpdates(id)
	if groups == nil {
		groups = []alerts.Group{}
	}
	if updates == nil {
		updates = []store.IncidentUpdate{}
	}
	writeJSON(w, map[string]any{"incident": inc, "groups": groups, "updates": updates})
}

func (s *Server) putIncidentStatus(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	inc, err := s.St.Incident(id)
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	var body struct {
		Status    string `json:"status"`
		Commander string `json:"commander"`
		Title     string `json:"title"`
	}
	if err := s.decode(r, &body); err != nil {
		writeErr(w, 400, err)
		return
	}
	if body.Status != "" {
		inc.Status = body.Status
		if body.Status == "resolved" && inc.ResolvedAt == nil {
			now := time.Now().UTC()
			inc.ResolvedAt = &now
		}
		if body.Status != "resolved" {
			inc.ResolvedAt = nil
		}
	}
	if body.Commander != "" {
		inc.Commander = body.Commander
	}
	if body.Title != "" {
		inc.Title = body.Title
	}
	if err := s.St.PutIncident(inc); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, inc)
}

func (s *Server) linkAlert(w http.ResponseWriter, r *http.Request) {
	var body struct {
		GroupID string `json:"group_id"`
	}
	if err := s.decode(r, &body); err != nil || body.GroupID == "" {
		writeErr(w, 400, errors.New("group_id required"))
		return
	}
	id := r.PathValue("id")
	if g, err := s.St.Group(body.GroupID); err == nil &&
		g.IncidentID != "" && g.IncidentID != id {
		writeErr(w, 409, errors.New("alert already linked to another incident"))
		return
	}
	if err := s.St.LinkGroup(body.GroupID, id); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"linked": true})
}

func (s *Server) unlinkAlert(w http.ResponseWriter, r *http.Request) {
	if err := s.St.LinkGroup(r.PathValue("gid"), ""); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"unlinked": true})
}

func (s *Server) addUpdate(w http.ResponseWriter, r *http.Request) {
	var u store.IncidentUpdate
	if err := s.decode(r, &u); err != nil || u.Text == "" {
		writeErr(w, 400, errors.New("text required"))
		return
	}
	u.IncidentID = r.PathValue("id")
	if u.Author == "" {
		u.Author = "you"
	}
	u.CreatedAt = time.Now().UTC()
	if err := s.St.AddUpdate(u); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, u)
}
