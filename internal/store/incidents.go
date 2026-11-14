package store

import (
	"encoding/json"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
)

type Incident struct {
	ID         string     `json:"id"`
	Title      string     `json:"title"`
	Status     string     `json:"status"` // investigating | identified | monitoring | resolved
	Commander  string     `json:"commander"`
	CreatedAt  time.Time  `json:"created_at"`
	ResolvedAt *time.Time `json:"resolved_at,omitempty"`
}

type Attachment struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	MIME string `json:"mime"`
	Size int64  `json:"size"`
}

type IncidentUpdate struct {
	ID          int64        `json:"id"`
	IncidentID  string       `json:"incident_id"`
	Author      string       `json:"author"`
	Text        string       `json:"text"`
	Attachments []Attachment `json:"attachments,omitempty"`
	CreatedAt   time.Time    `json:"created_at"`
}

// File is a war-room attachment stored under Server.FilesDir.
type File struct {
	ID         string    `json:"id"`
	IncidentID string    `json:"incident_id"`
	Name       string    `json:"name"`
	MIME       string    `json:"mime"`
	Size       int64     `json:"size"`
	Path       string    `json:"-"`
	CreatedAt  time.Time `json:"created_at"`
}

func (s *Store) PutIncident(i Incident) error {
	_, err := s.exec(`INSERT INTO incidents(id,title,status,commander,resolved_at) VALUES(?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET title=excluded.title, status=excluded.status,
		commander=excluded.commander, resolved_at=excluded.resolved_at`,
		i.ID, i.Title, i.Status, i.Commander, tsPtr(i.ResolvedAt))
	return err
}

func (s *Store) Incidents() ([]Incident, error) {
	rows, err := s.query(`SELECT id,title,status,commander,created_at,COALESCE(resolved_at,'') FROM incidents ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanIncidents(rows)
}

func (s *Store) Incident(id string) (Incident, error) {
	rows, err := s.query(`SELECT id,title,status,commander,created_at,COALESCE(resolved_at,'') FROM incidents WHERE id=?`, id)
	if err != nil {
		return Incident{}, err
	}
	defer rows.Close()
	is, err := scanIncidents(rows)
	if err != nil {
		return Incident{}, err
	}
	if len(is) == 0 {
		return Incident{}, errNotFound
	}
	return is[0], nil
}

func (s *Store) LinkGroup(groupID, incidentID string) error {
	_, err := s.exec(`UPDATE alert_groups SET incident_id=? WHERE id=?`, incidentID, groupID)
	return err
}

func (s *Store) IncidentGroups(incidentID string) ([]alerts.Group, error) {
	rows, err := s.query(`SELECT id,fingerprint,status,title,service,severity,labels,annotations,
		COALESCE(policy_id,''),step_index,step_due_at,acked_by,
		COALESCE(acked_at,''),COALESCE(resolved_at,''),
		COALESCE(silenced_until,''),alert_count,created_at,last_alert_at,COALESCE(incident_id,'')
		FROM alert_groups WHERE incident_id=? ORDER BY last_alert_at DESC`, incidentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanGroups(rows)
}

func (s *Store) AddUpdate(u IncidentUpdate) error {
	at, _ := json.Marshal(u.Attachments)
	_, err := s.exec(`INSERT INTO incident_updates(incident_id,author,text,attachments) VALUES(?,?,?,?)`,
		u.IncidentID, u.Author, u.Text, string(at))
	return err
}

func (s *Store) IncidentUpdates(incidentID string) ([]IncidentUpdate, error) {
	rows, err := s.query(`SELECT id,incident_id,author,text,COALESCE(attachments,'[]'),created_at FROM incident_updates WHERE incident_id=? ORDER BY id`, incidentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []IncidentUpdate{}
	for rows.Next() {
		var u IncidentUpdate
		var c, at string
		if err := rows.Scan(&u.ID, &u.IncidentID, &u.Author, &u.Text, &at, &c); err != nil {
			return nil, err
		}
		u.CreatedAt = deref(parseTS(c))
		json.Unmarshal([]byte(at), &u.Attachments)
		out = append(out, u)
	}
	return out, rows.Err()
}

func scanIncidents(rows rowScanner) ([]Incident, error) {
	var out []Incident
	for rows.Next() {
		var i Incident
		var c, r string
		if err := rows.Scan(&i.ID, &i.Title, &i.Status, &i.Commander, &c, &r); err != nil {
			return nil, err
		}
		i.CreatedAt = deref(parseTS(c))
		i.ResolvedAt = parseTS(r)
		out = append(out, i)
	}
	return out, rows.Err()
}

func (s *Store) PutFile(f File) error {
	_, err := s.exec(`INSERT INTO files(id,incident_id,name,mime,size,path) VALUES(?,?,?,?,?,?)`,
		f.ID, f.IncidentID, f.Name, f.MIME, f.Size, f.Path)
	return err
}

func (s *Store) File(id string) (File, error) {
	var f File
	err := s.queryRow(`SELECT id,incident_id,name,mime,size,path FROM files WHERE id=?`, id).
		Scan(&f.ID, &f.IncidentID, &f.Name, &f.MIME, &f.Size, &f.Path)
	return f, err
}
