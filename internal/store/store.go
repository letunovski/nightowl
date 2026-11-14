package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	_ "github.com/lib/pq"
	_ "modernc.org/sqlite"

	"github.com/nightowl-sh/nightowl/internal/schedule"
)

type Store struct {
	db       *sql.DB
	pg       bool   // postgres dialect: $N params, no strftime
	nowExpr  string // SQL fragment yielding RFC3339-ish utc timestamp
}

// Open accepts a sqlite path, ":memory:", or a postgres:// DSN.
func Open(path string) (*Store, error) {
	s := &Store{}
	var db *sql.DB
	var err error
	switch {
	case strings.HasPrefix(path, "postgres://"), strings.HasPrefix(path, "postgresql://"):
		s.pg = true
		s.nowExpr = `to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
		db, err = sql.Open("postgres", path)
	default:
		s.nowExpr = `strftime('%Y-%m-%dT%H:%M:%fZ','now')`
		dsn := path
		if path != ":memory:" {
			dsn = "file:" + path + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)"
		}
		db, err = sql.Open("sqlite", dsn)
		// :memory: gives each pooled conn its own empty db — pin to one.
		if path == ":memory:" {
			db.SetMaxOpenConns(1)
		}
	}
	if err != nil {
		return nil, err
	}
	s.db = db
	sc := schema
	if s.pg {
		sc = strings.ReplaceAll(schema,
			"INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY")
		sc = strings.ReplaceAll(sc,
			`strftime('%Y-%m-%dT%H:%M:%fZ','now')`, s.nowExpr)
	}
	if _, err := db.Exec(sc); err != nil {
		return nil, fmt.Errorf("migrate: %w", err)
	}
	for _, c := range groupColumns {
		if err := s.ensureColumn("alert_groups", c); err != nil {
			return nil, err
		}
	}
	for _, c := range userColumns {
		if err := s.ensureColumn("users", c); err != nil {
			return nil, err
		}
	}
	if err := s.ensureColumn("incident_updates", [2]string{"attachments", "TEXT NOT NULL DEFAULT '[]'"}); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) ensureColumn(table string, c [2]string) error {
	var n int
	var q string
	var args []any
	if s.pg {
		q = `SELECT count(*) FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`
		args = []any{table, c[0]}
	} else {
		q = `SELECT count(*) FROM pragma_table_info('` + table + `') WHERE name=?`
		args = []any{c[0]}
	}
	if err := s.db.QueryRow(q, args...).Scan(&n); err != nil {
		return err
	}
	if n != 0 {
		return nil
	}
	if _, err := s.exec(`ALTER TABLE ` + table + ` ADD COLUMN ` + c[0] + ` ` + c[1]); err != nil {
		return fmt.Errorf("migrate %s.%s: %w", table, c[0], err)
	}
	return nil
}

// q rewrites ? placeholders to $N for postgres and resolves @NOW.
func (s *Store) q(query string) string {
	query = strings.ReplaceAll(query, "@NOW", s.nowExpr)
	if !s.pg {
		return query
	}
	var b strings.Builder
	b.Grow(len(query) + 8)
	n, inStr := 0, false
	for i := 0; i < len(query); i++ {
		c := query[i]
		if c == '\'' {
			inStr = !inStr
		} else if c == '?' && !inStr {
			n++
			fmt.Fprintf(&b, "$%d", n)
			continue
		}
		b.WriteByte(c)
	}
	return b.String()
}

func (s *Store) exec(query string, args ...any) (sql.Result, error) {
	return s.db.Exec(s.q(query), args...)
}

func (s *Store) query(query string, args ...any) (*sql.Rows, error) {
	return s.db.Query(s.q(query), args...)
}

func (s *Store) queryRow(query string, args ...any) *sql.Row {
	return s.db.QueryRow(s.q(query), args...)
}

func (s *Store) Close() error { return s.db.Close() }

const schema = `
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT DEFAULT '',
    telegram_id TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
    team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (team_id, user_id)
);
CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    spec TEXT NOT NULL,  -- JSON schedule.Schedule
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS policies (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',   -- route alerts by "service" label
    is_default INTEGER NOT NULL DEFAULT 0,
    repeat INTEGER NOT NULL DEFAULT 0,
    steps TEXT NOT NULL                 -- JSON []escalate.Step
);
CREATE TABLE IF NOT EXISTS alert_groups (
    id TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'firing', -- firing|acked|resolved
    title TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',
    severity TEXT NOT NULL DEFAULT 'warning',
    labels TEXT NOT NULL DEFAULT '{}',
    annotations TEXT NOT NULL DEFAULT '{}',
    policy_id TEXT REFERENCES policies(id),
    step_index INTEGER NOT NULL DEFAULT 0,
    step_due_at TEXT NOT NULL,
    acked_by TEXT DEFAULT '', acked_at TEXT,
    resolved_at TEXT,
    silenced_until TEXT,
    alert_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_alert_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_groups_fp ON alert_groups(fingerprint, status);
CREATE INDEX IF NOT EXISTS idx_groups_due ON alert_groups(status, step_due_at);
CREATE TABLE IF NOT EXISTS alert_events (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES alert_groups(id) ON DELETE CASCADE,
    status TEXT NOT NULL, payload TEXT NOT NULL,
    received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS notification_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id TEXT NOT NULL, step_index INTEGER NOT NULL,
    channel TEXT NOT NULL, target TEXT NOT NULL,
    status TEXT NOT NULL, error TEXT DEFAULT '',
    sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS silences (
    id TEXT PRIMARY KEY,
    matchers TEXT NOT NULL, -- JSON map[string]string label equality
    comment TEXT DEFAULT '',
    starts_at TEXT NOT NULL, ends_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS integrations (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'generic',  -- generic | alertmanager | grafana
    token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS pending_notifications (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES alert_groups(id) ON DELETE CASCADE,
    step INTEGER NOT NULL DEFAULT 0,
    user_id TEXT NOT NULL, channel TEXT NOT NULL, target TEXT NOT NULL,
    due_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pending_due ON pending_notifications(status, due_at);
CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'investigating', -- investigating|identified|monitoring|resolved
    commander TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS incident_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    author TEXT DEFAULT '', text TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_iupd ON incident_updates(incident_id);
CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL, mime TEXT DEFAULT '', size INTEGER DEFAULT 0,
    path TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS heartbeats (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    interval_sec INTEGER NOT NULL DEFAULT 300,
    grace_sec INTEGER NOT NULL DEFAULT 120,
    last_ping TEXT DEFAULT '',
    group_id TEXT DEFAULT '',
    state TEXT NOT NULL DEFAULT 'up',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`

// extra user columns are added via migrate() so existing dbs upgrade.
var groupColumns = [][2]string{
	{"incident_id", "TEXT NOT NULL DEFAULT ''"},
}

var userColumns = [][2]string{
	{"role", "TEXT NOT NULL DEFAULT 'member'"},
	{"password_hash", "TEXT DEFAULT ''"},
	{"rules", "TEXT NOT NULL DEFAULT '[]'"},
	{"phone", "TEXT DEFAULT ''"},
}

// --- entities ---

// NotifyRule is a personal escalation channel: after DelaySeconds
// send on Channel (target = user's channel address or To override).
type NotifyRule struct {
	DelaySeconds int    `json:"delay_seconds"`
	Channel      string `json:"channel"` // telegram | ntfy | webhook | email | sms | voice | log
	To           string `json:"to,omitempty"`
}

type User struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Email        string       `json:"email,omitempty"`
	TelegramID   string       `json:"telegram_id,omitempty"`
	Phone        string       `json:"phone,omitempty"`
	Role         string       `json:"role"`
	Rules        []NotifyRule `json:"rules"`
	PasswordHash string       `json:"-"`
}

type Team struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	UserIDs []string `json:"user_ids"`
}

type Integration struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"` // generic | alertmanager | grafana
	Token     string    `json:"token"`
	CreatedAt time.Time `json:"created_at"`
}

type PendingNotify struct {
	ID      string    `json:"id"`
	GroupID string    `json:"group_id"`
	Step    int       `json:"step"`
	UserID  string    `json:"user_id"`
	Channel string    `json:"channel"`
	Target  string    `json:"target"`
	DueAt   time.Time `json:"due_at"`
	Status  string    `json:"status"`
}

type Schedule struct {
	ID   string            `json:"id"`
	Name string            `json:"name"`
	Spec schedule.Schedule `json:"spec"`
}

type Silence struct {
	ID       string            `json:"id"`
	Matchers map[string]string `json:"matchers"`
	Comment  string            `json:"comment"`
	StartsAt time.Time         `json:"starts_at"`
	EndsAt   time.Time         `json:"ends_at"`
}

// --- users ---

func (s *Store) PutUser(u User) error {
	rules, _ := json.Marshal(u.Rules)
	_, err := s.exec(`INSERT INTO users(id,name,email,telegram_id,phone,role,password_hash,rules) VALUES(?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, email=excluded.email,
		telegram_id=excluded.telegram_id, phone=excluded.phone, role=excluded.role, rules=excluded.rules,
		password_hash=CASE WHEN excluded.password_hash='' THEN users.password_hash ELSE excluded.password_hash END`,
		u.ID, u.Name, u.Email, u.TelegramID, u.Phone, u.Role, u.PasswordHash, rules)
	return err
}

func (s *Store) Users() ([]User, error) {
	rows, err := s.query(`SELECT id,name,email,telegram_id,COALESCE(phone,''),COALESCE(role,'member'),COALESCE(rules,'[]') FROM users ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []User{}
	for rows.Next() {
		var u User
		var rules string
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.TelegramID, &u.Phone, &u.Role, &rules); err != nil {
			return nil, err
		}
		json.Unmarshal([]byte(rules), &u.Rules)
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *Store) User(id string) (User, error) {
	var u User
	var rules string
	err := s.queryRow(`SELECT id,name,email,telegram_id,COALESCE(phone,''),COALESCE(role,'member'),COALESCE(rules,'[]'),COALESCE(password_hash,'')
		FROM users WHERE id=?`, id).Scan(&u.ID, &u.Name, &u.Email, &u.TelegramID, &u.Phone, &u.Role, &rules, &u.PasswordHash)
	json.Unmarshal([]byte(rules), &u.Rules)
	return u, err
}

func (s *Store) UserByName(name string) (User, error) {
	var u User
	var rules string
	err := s.queryRow(`SELECT id,name,email,telegram_id,COALESCE(phone,''),COALESCE(role,'member'),COALESCE(rules,'[]'),COALESCE(password_hash,'')
		FROM users WHERE name=?`, name).Scan(&u.ID, &u.Name, &u.Email, &u.TelegramID, &u.Phone, &u.Role, &rules, &u.PasswordHash)
	json.Unmarshal([]byte(rules), &u.Rules)
	return u, err
}

func (s *Store) DeleteUser(id string) error {
	s.exec(`DELETE FROM team_members WHERE user_id=?`, id)
	s.exec(`DELETE FROM sessions WHERE user_id=?`, id)
	_, err := s.exec(`DELETE FROM users WHERE id=?`, id)
	return err
}

func (s *Store) DeleteSchedule(id string) error {
	_, err := s.exec(`DELETE FROM schedules WHERE id=?`, id)
	return err
}

// --- schedules ---

func (s *Store) PutSchedule(sc Schedule) error {
	spec, err := json.Marshal(sc.Spec)
	if err != nil {
		return err
	}
	_, err = s.exec(`INSERT INTO schedules(id,name,spec) VALUES(?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, spec=excluded.spec`, sc.ID, sc.Name, spec)
	return err
}

func (s *Store) Schedules() ([]Schedule, error) {
	rows, err := s.query(`SELECT id,name,spec FROM schedules ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Schedule
	for rows.Next() {
		var sc Schedule
		var spec string
		if err := rows.Scan(&sc.ID, &sc.Name, &spec); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(spec), &sc.Spec); err != nil {
			return nil, err
		}
		out = append(out, sc)
	}
	return out, rows.Err()
}

func (s *Store) Schedule(id string) (Schedule, error) {
	var sc Schedule
	var spec string
	err := s.queryRow(`SELECT id,name,spec FROM schedules WHERE id=?`, id).Scan(&sc.ID, &sc.Name, &spec)
	if err != nil {
		return sc, err
	}
	return sc, json.Unmarshal([]byte(spec), &sc.Spec)
}

// --- silences ---

func (s *Store) PutSilence(si Silence) error {
	m, err := json.Marshal(si.Matchers)
	if err != nil {
		return err
	}
	_, err = s.exec(`INSERT INTO silences(id,matchers,comment,starts_at,ends_at) VALUES(?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET matchers=excluded.matchers, comment=excluded.comment,
		starts_at=excluded.starts_at, ends_at=excluded.ends_at`,
		si.ID, m, si.Comment, si.StartsAt.UTC().Format(time.RFC3339), si.EndsAt.UTC().Format(time.RFC3339))
	return err
}

func (s *Store) Silences() ([]Silence, error) {
	rows, err := s.query(`SELECT id,matchers,comment,starts_at,ends_at FROM silences`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Silence
	for rows.Next() {
		var si Silence
		var m, st, en string
		if err := rows.Scan(&si.ID, &m, &si.Comment, &st, &en); err != nil {
			return nil, err
		}
		json.Unmarshal([]byte(m), &si.Matchers)
		si.StartsAt, _ = time.Parse(time.RFC3339, st)
		si.EndsAt, _ = time.Parse(time.RFC3339, en)
		out = append(out, si)
	}
	return out, rows.Err()
}
