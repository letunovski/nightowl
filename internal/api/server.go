package api

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/nightowl-sh/nightowl/internal/schedule"
)

func NewMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("ok"))
	})
	// Debug endpoint: resolves an ad-hoc schedule. Lets early users poke at
	// the rotation engine before the real API + DB land.
	mux.HandleFunc("POST /api/v0/resolve", resolve)
	return mux
}

type resolveRequest struct {
	Schedule schedule.Schedule `json:"schedule"`
	At       time.Time         `json:"at"`
}

func resolve(w http.ResponseWriter, r *http.Request) {
	var req resolveRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	u, ok := req.Schedule.Who(req.At)
	writeJSON(w, map[string]any{"user": u, "on_call": ok})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
