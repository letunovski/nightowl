package store

import "time"

// Heartbeat is a dead-man's switch: the service must ping its token
// URL every IntervalSec (+GraceSec) or an alert group fires.
type Heartbeat struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Token       string     `json:"token"`
	IntervalSec int        `json:"interval_sec"`
	GraceSec    int        `json:"grace_sec"`
	LastPing    *time.Time `json:"last_ping,omitempty"`
	GroupID     string     `json:"group_id,omitempty"`
	State       string     `json:"state"` // up | down
	CreatedAt   time.Time  `json:"created_at"`
}

func (s *Store) Heartbeats() ([]Heartbeat, error) {
	rows, err := s.query(`SELECT id,name,token,interval_sec,grace_sec,
		COALESCE(last_ping,''),group_id,state,created_at FROM heartbeats ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Heartbeat{}
	for rows.Next() {
		var h Heartbeat
		var lp, c string
		if err := rows.Scan(&h.ID, &h.Name, &h.Token, &h.IntervalSec, &h.GraceSec,
			&lp, &h.GroupID, &h.State, &c); err != nil {
			return nil, err
		}
		h.LastPing = parseTS(lp)
		h.CreatedAt = deref(parseTS(c))
		out = append(out, h)
	}
	return out, rows.Err()
}

func (s *Store) HeartbeatByID(id string) (Heartbeat, error) {
	return s.heartbeatBy(`SELECT id,name,token,interval_sec,grace_sec,
		COALESCE(last_ping,''),group_id,state,created_at FROM heartbeats WHERE id=?`, id)
}

func (s *Store) HeartbeatByToken(token string) (Heartbeat, error) {
	return s.heartbeatBy(`SELECT id,name,token,interval_sec,grace_sec,
		COALESCE(last_ping,''),group_id,state,created_at FROM heartbeats WHERE token=?`, token)
}

func (s *Store) heartbeatBy(q string, arg string) (Heartbeat, error) {
	rows, err := s.query(q, arg)
	if err != nil {
		return Heartbeat{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var h Heartbeat
		var lp, c string
		if err := rows.Scan(&h.ID, &h.Name, &h.Token, &h.IntervalSec, &h.GraceSec,
			&lp, &h.GroupID, &h.State, &c); err != nil {
			return Heartbeat{}, err
		}
		h.LastPing = parseTS(lp)
		h.CreatedAt = deref(parseTS(c))
		return h, nil
	}
	return Heartbeat{}, errNotFound
}

func (s *Store) PutHeartbeat(h Heartbeat) error {
	_, err := s.exec(`INSERT INTO heartbeats(id,name,token,interval_sec,grace_sec,last_ping,group_id,state)
		VALUES(?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, interval_sec=excluded.interval_sec,
		grace_sec=excluded.grace_sec, last_ping=excluded.last_ping,
		group_id=excluded.group_id, state=excluded.state`,
		h.ID, h.Name, h.Token, h.IntervalSec, h.GraceSec, tsPtr(h.LastPing), h.GroupID, h.State)
	return err
}

func (s *Store) DelHeartbeat(id string) error {
	_, err := s.exec(`DELETE FROM heartbeats WHERE id=?`, id)
	return err
}
