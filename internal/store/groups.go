package store

import (
	"encoding/json"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
)

// --- policies ---

func (s *Store) PutPolicy(p Policy) error {
	steps, err := json.Marshal(p.Steps)
	if err != nil {
		return err
	}
	_, err = s.exec(`INSERT INTO policies(id,name,service,is_default,repeat,steps) VALUES(?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, service=excluded.service,
		is_default=excluded.is_default, repeat=excluded.repeat, steps=excluded.steps`,
		p.ID, p.Name, p.Service, p.Default, p.Repeat, steps)
	return err
}

func (s *Store) Policies() ([]Policy, error) {
	rows, err := s.query(`SELECT id,name,service,is_default,repeat,steps FROM policies ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Policy
	for rows.Next() {
		var p Policy
		var steps string
		if err := rows.Scan(&p.ID, &p.Name, &p.Service, &p.Default, &p.Repeat, &steps); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(steps), &p.Steps); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) Policy(id string) (Policy, error) {
	var p Policy
	var steps string
	err := s.queryRow(`SELECT id,name,service,is_default,repeat,steps FROM policies WHERE id=?`, id).
		Scan(&p.ID, &p.Name, &p.Service, &p.Default, &p.Repeat, &steps)
	if err != nil {
		return p, err
	}
	return p, json.Unmarshal([]byte(steps), &p.Steps)
}

func (s *Store) DeletePolicy(id string) error {
	s.exec(`UPDATE alert_groups SET policy_id=NULL WHERE policy_id=?`, id)
	_, err := s.exec(`DELETE FROM policies WHERE id=?`, id)
	return err
}

// PolicyFor picks the policy for an alert service: exact service match
// wins, else the default policy.
func (s *Store) PolicyFor(service string) (Policy, bool, error) {
	ps, err := s.Policies()
	if err != nil {
		return Policy{}, false, err
	}
	var def *Policy
	for i := range ps {
		if ps[i].Service != "" && ps[i].Service == service {
			return ps[i], true, nil
		}
		if ps[i].Default {
			cp := ps[i]
			def = &cp
		}
	}
	if def != nil {
		return *def, true, nil
	}
	return Policy{}, false, nil
}

// --- alert groups ---

func (s *Store) putGroup(g alerts.Group) error {
	labels, _ := json.Marshal(g.Labels)
	ann, _ := json.Marshal(g.Annotations)
	_, err := s.exec(`INSERT INTO alert_groups(
		id,fingerprint,status,title,service,severity,labels,annotations,
		policy_id,step_index,step_due_at,acked_by,acked_at,resolved_at,
		silenced_until,alert_count,last_alert_at,updated_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,@NOW)
		ON CONFLICT(id) DO UPDATE SET
		status=excluded.status, title=excluded.title, service=excluded.service,
		severity=excluded.severity, labels=excluded.labels, annotations=excluded.annotations,
		policy_id=excluded.policy_id, step_index=excluded.step_index, step_due_at=excluded.step_due_at,
		acked_by=excluded.acked_by, acked_at=excluded.acked_at, resolved_at=excluded.resolved_at,
		silenced_until=excluded.silenced_until, alert_count=excluded.alert_count,
		last_alert_at=excluded.last_alert_at, updated_at=@NOW`,
		g.ID, g.Fingerprint, g.Status, g.Title, g.Service, g.Severity, labels, ann,
		g.PolicyID, g.StepIndex, ts(g.StepDueAt), g.AckedBy, tsPtr(g.AckedAt),
		tsPtr(g.ResolvedAt), tsPtr(g.SilencedUntil), g.AlertCount, ts(g.LastAlertAt))
	return err
}

func (s *Store) PutGroup(g alerts.Group) error { return s.putGroup(g) }

func (s *Store) Groups(status string) ([]alerts.Group, error) {
	q := `SELECT id,fingerprint,status,title,service,severity,labels,annotations,
		COALESCE(policy_id,''),step_index,step_due_at,acked_by,
		COALESCE(acked_at,''),COALESCE(resolved_at,''),
		COALESCE(silenced_until,''),alert_count,created_at,last_alert_at,COALESCE(incident_id,'') FROM alert_groups`
	args := []any{}
	if status != "" {
		q += ` WHERE status=?`
		args = append(args, status)
	}
	q += ` ORDER BY last_alert_at DESC`
	rows, err := s.query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanGroups(rows)
}

func (s *Store) Group(id string) (alerts.Group, error) {
	rows, err := s.query(`SELECT id,fingerprint,status,title,service,severity,labels,annotations,
		COALESCE(policy_id,''),step_index,step_due_at,acked_by,
		COALESCE(acked_at,''),COALESCE(resolved_at,''),
		COALESCE(silenced_until,''),alert_count,created_at,last_alert_at,COALESCE(incident_id,'') FROM alert_groups WHERE id=?`, id)
	if err != nil {
		return alerts.Group{}, err
	}
	defer rows.Close()
	gs, err := scanGroups(rows)
	if err != nil {
		return alerts.Group{}, err
	}
	if len(gs) == 0 {
		return alerts.Group{}, errNotFound
	}
	return gs[0], nil
}

// OpenGroupByFingerprint finds a live (non-resolved) group for a key.
func (s *Store) OpenGroupByFingerprint(fp string) (alerts.Group, error) {
	rows, err := s.query(`SELECT id,fingerprint,status,title,service,severity,labels,annotations,
		COALESCE(policy_id,''),step_index,step_due_at,acked_by,
		COALESCE(acked_at,''),COALESCE(resolved_at,''),
		COALESCE(silenced_until,''),alert_count,created_at,last_alert_at,COALESCE(incident_id,'') FROM alert_groups
		WHERE fingerprint=? AND status != 'resolved' LIMIT 1`, fp)
	if err != nil {
		return alerts.Group{}, err
	}
	defer rows.Close()
	gs, err := scanGroups(rows)
	if err != nil {
		return alerts.Group{}, err
	}
	if len(gs) == 0 {
		return alerts.Group{}, errNotFound
	}
	return gs[0], nil
}

// DueGroups returns firing groups whose next escalation step is due.
// Silenced groups are skipped by the caller after load (matchers are
// label-level, cheaper in Go).
func (s *Store) DueGroups(now time.Time) ([]alerts.Group, error) {
	rows, err := s.query(`SELECT id,fingerprint,status,title,service,severity,labels,annotations,
		COALESCE(policy_id,''),step_index,step_due_at,acked_by,
		COALESCE(acked_at,''),COALESCE(resolved_at,''),
		COALESCE(silenced_until,''),alert_count,created_at,last_alert_at,COALESCE(incident_id,'') FROM alert_groups
		WHERE status='firing' AND step_due_at <= ?`, ts(now))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanGroups(rows)
}

func (s *Store) LogEvent(groupID, status string, payload json.RawMessage, id string) error {
	_, err := s.exec(`INSERT INTO alert_events(id,group_id,status,payload) VALUES(?,?,?,?)`,
		id, groupID, status, payload)
	return err
}

// Event is one ingested alert event in a group's timeline.
type Event struct {
	ID         string          `json:"id"`
	Status     string          `json:"status"`
	Payload    json.RawMessage `json:"payload"`
	ReceivedAt time.Time       `json:"received_at"`
}

func (s *Store) Events(groupID string) ([]Event, error) {
	rows, err := s.query(`SELECT id,status,payload,received_at FROM alert_events
		WHERE group_id=? ORDER BY received_at DESC LIMIT 100`, groupID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Event{}
	for rows.Next() {
		var e Event
		var recv string
		if err := rows.Scan(&e.ID, &e.Status, &e.Payload, &recv); err != nil {
			return nil, err
		}
		e.ReceivedAt = deref(parseTS(recv))
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) DeleteGroup(id string) error {
	if _, err := s.exec(`DELETE FROM alert_events WHERE group_id=?`, id); err != nil {
		return err
	}
	_, err := s.exec(`DELETE FROM alert_groups WHERE id=?`, id)
	return err
}

func (s *Store) DeleteSilence(id string) error {
	_, err := s.exec(`DELETE FROM silences WHERE id=?`, id)
	return err
}

func (s *Store) LogNotify(groupID string, step int, channel, target, status, errMsg string) error {
	_, err := s.exec(`INSERT INTO notification_log(group_id,step_index,channel,target,status,error)
		VALUES(?,?,?,?,?,?)`, groupID, step, channel, target, status, errMsg)
	return err
}

// NotifyAttempt is one logged delivery attempt.
type NotifyAttempt struct {
	ID      int64     `json:"id"`
	GroupID string    `json:"group_id"`
	Step    int       `json:"step"`
	Channel string    `json:"channel"`
	Target  string    `json:"target"`
	Status  string    `json:"status"`
	Error   string    `json:"error,omitempty"`
	SentAt  time.Time `json:"sent_at"`
}

func (s *Store) NotifyLog(groupID string) ([]NotifyAttempt, error) {
	q := `SELECT id,group_id,step_index,channel,target,status,error,sent_at FROM notification_log`
	var args []any
	if groupID != "" {
		q += ` WHERE group_id=?`
		args = append(args, groupID)
	}
	q += ` ORDER BY id DESC LIMIT 200`
	rows, err := s.query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []NotifyAttempt{}
	for rows.Next() {
		var a NotifyAttempt
		var sent string
		if err := rows.Scan(&a.ID, &a.GroupID, &a.Step, &a.Channel, &a.Target, &a.Status, &a.Error, &sent); err != nil {
			return nil, err
		}
		a.SentAt = deref(parseTS(sent))
		out = append(out, a)
	}
	return out, rows.Err()
}

// --- helpers ---

var errNotFound = errString("not found")

type errString string

func (e errString) Error() string { return string(e) }

func ts(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}

func tsPtr(t *time.Time) any {
	if t == nil {
		return nil
	}
	return ts(*t)
}

func parseTS(s string) *time.Time {
	if s == "" {
		return nil
	}
	t, err := time.Parse("2006-01-02T15:04:05.000Z", s)
	if err != nil {
		t, _ = time.Parse(time.RFC3339, s)
	}
	if t.IsZero() {
		return nil
	}
	return &t
}

type rowScanner interface {
	Next() bool
	Scan(...any) error
	Err() error
}

func scanGroups(rows rowScanner) ([]alerts.Group, error) {
	var out []alerts.Group
	for rows.Next() {
		var g alerts.Group
		var labels, ann, due, ackAt, resAt, silUntil, created, last string
		err := rows.Scan(&g.ID, &g.Fingerprint, &g.Status, &g.Title, &g.Service, &g.Severity,
			&labels, &ann, &g.PolicyID, &g.StepIndex, &due, &g.AckedBy, &ackAt, &resAt,
			&silUntil, &g.AlertCount, &created, &last, &g.IncidentID)
		if err != nil {
			return nil, err
		}
		json.Unmarshal([]byte(labels), &g.Labels)
		json.Unmarshal([]byte(ann), &g.Annotations)
		g.StepDueAt = deref(parseTS(due))
		g.AckedAt = parseTS(ackAt)
		g.ResolvedAt = parseTS(resAt)
		g.SilencedUntil = parseTS(silUntil)
		g.CreatedAt = deref(parseTS(created))
		g.LastAlertAt = deref(parseTS(last))
		out = append(out, g)
	}
	return out, rows.Err()
}

func deref(t *time.Time) time.Time {
	if t == nil {
		return time.Time{}
	}
	return *t
}
