package api

import (
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"time"

	"github.com/nightowl-sh/nightowl/internal/app"
	"github.com/nightowl-sh/nightowl/internal/store"
)

const maxFileSize = 32 << 20 // 32MB

// uploadFile stores one war-room attachment under FilesDir.
// POST /api/v0/incidents/{id}/files (multipart field "file")
func (s *Server) uploadFile(w http.ResponseWriter, r *http.Request) {
	if s.FilesDir == "" {
		writeErr(w, 500, errors.New("files dir not configured"))
		return
	}
	incID := r.PathValue("id")
	if _, err := s.St.Incident(incID); err != nil {
		writeErr(w, 404, err)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxFileSize)
	if err := r.ParseMultipartForm(maxFileSize); err != nil {
		writeErr(w, 413, err)
		return
	}
	fh, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, err)
		return
	}
	defer fh.Close()

	fid := app.NewID("file")
	path := filepath.Join(s.FilesDir, fid)
	out, err := os.Create(path)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	size, err := io.Copy(out, fh)
	out.Close()
	if err != nil {
		os.Remove(path)
		writeErr(w, 500, err)
		return
	}
	mime := hdr.Header.Get("Content-Type")
	if mime == "" {
		mime = "application/octet-stream"
	}
	f := store.File{ID: fid, IncidentID: incID, Name: filepath.Base(hdr.Filename), MIME: mime, Size: size, Path: path}
	if err := s.St.PutFile(f); err != nil {
		os.Remove(path)
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, store.Attachment{ID: f.ID, Name: f.Name, MIME: f.MIME, Size: f.Size})
}

// serveFile streams a stored attachment; GET /api/v0/files/{id}
func (s *Server) serveFile(w http.ResponseWriter, r *http.Request) {
	f, err := s.St.File(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	w.Header().Set("Content-Type", f.MIME)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	disp := "attachment"
	if len(f.MIME) > 6 && (f.MIME[:6] == "image/" || f.MIME == "application/pdf" || f.MIME[:5] == "text/") {
		disp = "inline"
	}
	w.Header().Set("Content-Disposition", disp+"; filename=\""+filepath.Base(f.Name)+"\"")
	http.ServeFile(w, r, f.Path)
}

// publicStatus powers the unauthenticated /status page:
// per-service state from firing groups + open incidents. No auth.
func (s *Server) publicStatus(w http.ResponseWriter, r *http.Request) {
	gs, err := s.St.Groups("")
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	type svc struct {
		Name     string `json:"name"`
		State    string `json:"state"` // ok | warning | critical
		Firing   int    `json:"firing"`
		Acked    int    `json:"acked"`
		Severity string `json:"severity,omitempty"`
	}
	bySvc := map[string]*svc{}
	for _, g := range gs {
		if g.Status == "resolved" {
			continue
		}
		name := g.Service
		if name == "" {
			name = "other"
		}
		sv := bySvc[name]
		if sv == nil {
			sv = &svc{Name: name, State: "ok"}
			bySvc[name] = sv
		}
		if g.Status == "firing" {
			sv.Firing++
		} else {
			sv.Acked++
		}
		if g.Severity == "critical" || (g.Severity == "warning" && sv.Severity != "critical") {
			sv.Severity = g.Severity
		}
	}
	out := []svc{}
	for _, sv := range bySvc {
		sv.State = map[string]string{"critical": "critical", "warning": "warning", "info": "warning"}[sv.Severity]
		if sv.State == "" {
			sv.State = "warning"
		}
		out = append(out, *sv)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })

	ins, err := s.St.Incidents()
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	pi := []pubInc{}
	for _, i := range ins {
		open := i.Status != "resolved"
		pi = append(pi, pubInc{ID: i.ID, Title: i.Title, Status: i.Status,
			Commander: i.Commander, Open: open, CreatedAt: i.CreatedAt})
	}
	writeJSON(w, map[string]any{
		"services":  out,
		"incidents": pi,
		"ok":        len(out) == 0 && countOpen(pi) == 0,
	})
}

type pubInc struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Status    string    `json:"status"`
	Commander string    `json:"commander,omitempty"`
	Open      bool      `json:"open"`
	CreatedAt time.Time `json:"created_at"`
}

func countOpen(pi []pubInc) int {
	n := 0
	for _, i := range pi {
		if i.Open {
			n++
		}
	}
	return n
}
