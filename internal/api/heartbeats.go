package api

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/app"
	"github.com/nightowl-sh/nightowl/internal/store"
)

func (s *Server) listHeartbeats(w http.ResponseWriter, r *http.Request) {
	hs, err := s.St.Heartbeats()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, hs)
}

func (s *Server) putHeartbeat(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	var h store.Heartbeat
	if err := s.decode(r, &h); err != nil || h.Name == "" {
		writeErr(w, 400, errors.New("name required"))
		return
	}
	if h.IntervalSec < 30 {
		h.IntervalSec = 30
	}
	if h.GraceSec < 0 {
		h.GraceSec = 0
	}
	if id := r.PathValue("id"); id != "" {
		h.ID = id
	}
	if h.ID == "" {
		h.ID = app.NewID("hb")
		tok := make([]byte, 16)
		rand.Read(tok)
		h.Token = hex.EncodeToString(tok)
		h.State = "up"
	} else {
		old, err := s.St.HeartbeatByID(h.ID)
		if err != nil {
			writeErr(w, 404, err)
			return
		}
		h.Token, h.State, h.LastPing, h.GroupID, h.CreatedAt =
			old.Token, old.State, old.LastPing, old.GroupID, old.CreatedAt
	}
	if err := s.St.PutHeartbeat(h); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, h)
}

func (s *Server) getHeartbeat(w http.ResponseWriter, r *http.Request) {
	h, err := s.St.HeartbeatByID(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	writeJSON(w, h)
}

func (s *Server) deleteHeartbeat(w http.ResponseWriter, r *http.Request) {
	if !s.adminOnly(w, r) {
		return
	}
	if err := s.St.DelHeartbeat(r.PathValue("id")); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// hbPing is the unauthenticated check-in; GET|POST /api/v0/hb/{token}.
// Any hit resets the deadline and resolves the alert when recovering.
func (s *Server) hbPing(w http.ResponseWriter, r *http.Request) {
	h, err := s.St.HeartbeatByToken(r.PathValue("token"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	now := time.Now().UTC()
	h.LastPing = &now
	if h.State == "down" {
		h.State = "up"
		h.GroupID = ""
		if _, err := app.Ingest(s.St, alerts.Incoming{
			Fingerprint: "hb:" + h.ID, Status: "resolved",
			Title: "heartbeat missed: " + h.Name, Service: h.Name,
		}, now, func() string { return app.NewID("grp") }); err != nil {
			writeErr(w, 500, err)
			return
		}
	}
	if err := s.St.PutHeartbeat(h); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, map[string]any{"ok": true, "name": h.Name, "state": h.State})
}
