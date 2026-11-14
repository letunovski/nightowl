package store

import (
	"time"
)

// AuthEnabled reports whether any user has a password set — an open
// install stays open until someone sets one, then everything locks.
func (s *Store) AuthEnabled() bool {
	var n int
	if err := s.db.QueryRow(`SELECT count(*) FROM users WHERE password_hash != ''`).Scan(&n); err != nil {
		return false
	}
	return n > 0
}

// --- sessions ---

func (s *Store) NewSession(token, userID string, ttl time.Duration) error {
	_, err := s.db.Exec(`INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)`,
		token, userID, ts(time.Now().Add(ttl)))
	return err
}

func (s *Store) SessionUser(token string) (User, error) {
	var uid, exp string
	err := s.db.QueryRow(`SELECT user_id, expires_at FROM sessions WHERE token=?`, token).Scan(&uid, &exp)
	if err != nil {
		return User{}, err
	}
	e := parseTS(exp)
	if e == nil || e.Before(time.Now()) {
		s.db.Exec(`DELETE FROM sessions WHERE token=?`, token)
		return User{}, errNotFound
	}
	return s.User(uid)
}

func (s *Store) DeleteSession(token string) error {
	_, err := s.db.Exec(`DELETE FROM sessions WHERE token=?`, token)
	return err
}

// --- integrations ---

func (s *Store) PutIntegration(i Integration) error {
	_, err := s.db.Exec(`INSERT INTO integrations(id,name,kind,token) VALUES(?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, kind=excluded.kind, token=excluded.token`,
		i.ID, i.Name, i.Kind, i.Token)
	return err
}

func (s *Store) Integrations() ([]Integration, error) {
	rows, err := s.db.Query(`SELECT id,name,kind,token,created_at FROM integrations ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Integration{}
	for rows.Next() {
		var i Integration
		var c string
		if err := rows.Scan(&i.ID, &i.Name, &i.Kind, &i.Token, &c); err != nil {
			return nil, err
		}
		i.CreatedAt = deref(parseTS(c))
		out = append(out, i)
	}
	return out, rows.Err()
}

func (s *Store) IntegrationByToken(token string) (Integration, error) {
	var i Integration
	var c string
	err := s.db.QueryRow(`SELECT id,name,kind,token,created_at FROM integrations WHERE token=?`, token).
		Scan(&i.ID, &i.Name, &i.Kind, &i.Token, &c)
	i.CreatedAt = deref(parseTS(c))
	return i, err
}

func (s *Store) DeleteIntegration(id string) error {
	_, err := s.db.Exec(`DELETE FROM integrations WHERE id=?`, id)
	return err
}

// --- teams ---

func (s *Store) PutTeam(t Team) error {
	if _, err := s.db.Exec(`INSERT INTO teams(id,name) VALUES(?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name`, t.ID, t.Name); err != nil {
		return err
	}
	if t.UserIDs != nil {
		return s.SetTeamMembers(t.ID, t.UserIDs)
	}
	return nil
}

func (s *Store) SetTeamMembers(teamID string, userIDs []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM team_members WHERE team_id=?`, teamID); err != nil {
		return err
	}
	for _, uid := range userIDs {
		if _, err := tx.Exec(`INSERT INTO team_members(team_id,user_id) VALUES(?,?)`, teamID, uid); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) Teams() ([]Team, error) {
	rows, err := s.db.Query(`SELECT t.id,t.name FROM teams t ORDER BY t.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Team{}
	for rows.Next() {
		var t Team
		if err := rows.Scan(&t.ID, &t.Name); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	for i := range out {
		out[i].UserIDs = s.teamMembers(out[i].ID)
	}
	return out, rows.Err()
}

func (s *Store) teamMembers(teamID string) []string {
	rows, err := s.db.Query(`SELECT user_id FROM team_members WHERE team_id=? ORDER BY user_id`, teamID)
	if err != nil {
		return nil
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var u string
		rows.Scan(&u)
		out = append(out, u)
	}
	return out
}

func (s *Store) DeleteTeam(id string) error {
	s.db.Exec(`DELETE FROM team_members WHERE team_id=?`, id)
	_, err := s.db.Exec(`DELETE FROM teams WHERE id=?`, id)
	return err
}

func (s *Store) TeamMembersByName(name string) ([]string, error) {
	var id string
	if err := s.db.QueryRow(`SELECT id FROM teams WHERE name=?`, name).Scan(&id); err != nil {
		return nil, err
	}
	return s.teamMembers(id), nil
}

// --- pending notifications (personal rules queue) ---

func (s *Store) EnqueueNotify(p PendingNotify) error {
	_, err := s.db.Exec(`INSERT INTO pending_notifications(id,group_id,step,user_id,channel,target,due_at)
		VALUES(?,?,?,?,?,?,?)`, p.ID, p.GroupID, p.Step, p.UserID, p.Channel, p.Target, ts(p.DueAt))
	return err
}

func (s *Store) DueNotifications(now time.Time) ([]PendingNotify, error) {
	rows, err := s.db.Query(`SELECT id,group_id,step,user_id,channel,target,due_at FROM pending_notifications
		WHERE status='pending' AND due_at<=? ORDER BY due_at LIMIT 100`, ts(now))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PendingNotify{}
	for rows.Next() {
		var p PendingNotify
		var d string
		if err := rows.Scan(&p.ID, &p.GroupID, &p.Step, &p.UserID, &p.Channel, &p.Target, &d); err != nil {
			return nil, err
		}
		p.DueAt = deref(parseTS(d))
		p.Status = "pending"
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) CompleteNotification(id, status string) error {
	_, err := s.db.Exec(`UPDATE pending_notifications SET status=? WHERE id=?`, status, id)
	return err
}

// CancelPending drops unsent personal-rule notifications when an
// alert gets acked/resolved — the point of the delay was to wake them.
func (s *Store) CancelPending(groupID string) error {
	_, err := s.db.Exec(`UPDATE pending_notifications SET status='cancelled'
		WHERE group_id=? AND status='pending'`, groupID)
	return err
}
