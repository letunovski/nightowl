package api

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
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

// postmortem renders the war room into a markdown doc;
// GET /api/v0/incidents/{id}/postmortem
func (s *Server) postmortem(w http.ResponseWriter, r *http.Request) {
	inc, err := s.St.Incident(r.PathValue("id"))
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	groups, _ := s.St.IncidentGroups(inc.ID)
	updates, _ := s.St.IncidentUpdates(inc.ID)

	cmdr := inc.Commander
	if cmdr == "" {
		cmdr = "unassigned"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "# postmortem — %s\n\n", inc.Title)
	fmt.Fprintf(&b, "- **incident**: `%s`\n- **status**: %s\n- **commander**: %s\n- **opened**: %s\n",
		inc.ID, inc.Status, cmdr, inc.CreatedAt.UTC().Format("2006-01-02 15:04 UTC"))
	resolved := "—"
	dur := "ongoing"
	if inc.ResolvedAt != nil {
		resolved = inc.ResolvedAt.UTC().Format("2006-01-02 15:04 UTC")
		dur = inc.ResolvedAt.Sub(inc.CreatedAt).Round(time.Minute).String()
	}
	fmt.Fprintf(&b, "- **resolved**: %s\n- **duration**: %s\n\n", resolved, dur)

	b.WriteString("## timeline\n\n")
	for _, u := range updates {
		fmt.Fprintf(&b, "- `%s` **%s** — %s\n", u.CreatedAt.UTC().Format("15:04"), u.Author, u.Text)
	}
	if len(updates) == 0 {
		b.WriteString("- (no updates)\n")
	}

	b.WriteString("\n## linked alerts\n\n")
	for _, g := range groups {
		fmt.Fprintf(&b, "- `%s` %s — %s (%s)\n", g.Severity, g.Title, g.Service, g.Status)
	}
	if len(groups) == 0 {
		b.WriteString("- (none linked)\n")
	}

	svcs := map[string]bool{}
	for _, g := range groups {
		if g.Service != "" {
			svcs[g.Service] = true
		}
	}
	list := []string{}
	for s := range svcs {
		list = append(list, s)
	}
	sort.Strings(list)

	b.WriteString("\n## impact\n\n")
	if len(list) > 0 {
		fmt.Fprintf(&b, "- affected services: %s\n", strings.Join(list, ", "))
	}
	b.WriteString("- duration: " + dur + "\n- <user-facing impact — fill in>\n")
	b.WriteString("\n## root cause\n\n<why it broke — fill in>\n")
	b.WriteString("\n## resolution\n\n<what fixed it — fill in>\n")
	b.WriteString("\n## action items\n\n- [ ] <prevent recurrence>\n- [ ] <detection gap>\n- [ ] <runbook/docs>\n")

	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Write([]byte(b.String()))
}


