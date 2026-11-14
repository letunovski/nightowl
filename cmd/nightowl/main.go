package main

import (
	"path/filepath"
	"context"
	"flag"
	"log"
	"net/http"
	"net/smtp"
	"os"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/api"
	"github.com/nightowl-sh/nightowl/internal/app"
	"github.com/nightowl-sh/nightowl/internal/escalate"
	"github.com/nightowl-sh/nightowl/internal/notify"
	"github.com/nightowl-sh/nightowl/internal/store"
	"github.com/nightowl-sh/nightowl/web"
)

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	dbDefault := "nightowl.db"
	if v := os.Getenv("DATABASE_URL"); v != "" {
		dbDefault = v
	} else if v := os.Getenv("NIGHTOWL_DB"); v != "" {
		dbDefault = v
	}
	dbPath := flag.String("db", dbDefault, "sqlite path, :memory:, or postgres://dsn")
	demo := flag.Bool("demo", false, "seed demo data (users, schedule, policy, live alerts)")
	filesDir := flag.String("files", "", "war-room attachment dir (default: <db dir>/files)")
	admin := flag.String("admin", "", "create/update admin user as name:password")
	flag.Parse()

	st, err := store.Open(*dbPath)
	if err != nil {
		log.Fatalf("open db: %v", err)
	}
	defer st.Close()

	logger := log.New(os.Stdout, "nightowl ", log.LstdFlags)

	if *admin != "" {
		name, pass, _ := strings.Cut(*admin, ":")
		hash, _ := bcrypt.GenerateFromPassword([]byte(pass), bcrypt.DefaultCost)
		if err := st.PutUser(store.User{
			ID: "usr_" + name, Name: name, Role: "admin", PasswordHash: string(hash),
		}); err != nil {
			log.Fatalf("admin user: %v", err)
		}
		logger.Printf("admin user %q ready", name)
	}
	if !st.AuthEnabled() {
		logger.Println("no passwords set — API is open. run with -admin name:pass to lock it")
	}
	var smtpAuth smtp.Auth
	if u := os.Getenv("NIGHTOWL_SMTP_USER"); u != "" {
		host := os.Getenv("NIGHTOWL_SMTP_ADDR")
		if i := strings.Index(host, ":"); i > 0 {
			host = host[:i]
		}
		smtpAuth = smtp.PlainAuth("", u, os.Getenv("NIGHTOWL_SMTP_PASS"), host)
	}
	channels := map[string]notify.Channel{
		"log":      notify.Log{L: logger},
		"webhook":  notify.Webhook{},
		"ntfy":     notify.Ntfy{Base: os.Getenv("NIGHTOWL_NTFY_BASE")},
		"telegram": notify.Telegram{Token: os.Getenv("NIGHTOWL_TELEGRAM_TOKEN")},
		"email": notify.Email{
			Addr: os.Getenv("NIGHTOWL_SMTP_ADDR"),
			Auth: smtpAuth,
			From: os.Getenv("NIGHTOWL_SMTP_FROM"),
		},
		"sms": notify.Twilio{
			SID: os.Getenv("NIGHTOWL_TWILIO_SID"), Auth: os.Getenv("NIGHTOWL_TWILIO_TOKEN"),
			From: os.Getenv("NIGHTOWL_TWILIO_FROM"), Kind: "sms",
		},
		"voice": notify.Twilio{
			SID: os.Getenv("NIGHTOWL_TWILIO_SID"), Auth: os.Getenv("NIGHTOWL_TWILIO_TOKEN"),
			From: os.Getenv("NIGHTOWL_TWILIO_FROM"), Kind: "voice",
		},
	}
	worker := &escalate.Worker{St: st, D: escalate.Dispatcher{St: st, Channels: channels},
		Fire: func(in alerts.Incoming) (*alerts.Group, error) {
			return app.Ingest(st, in, time.Now().UTC(), func() string { return app.NewID("grp") })
		}}
	go worker.Run(context.Background())

	if *demo {
		if err := app.SeedDemo(st); err != nil {
			log.Fatalf("demo seed: %v", err)
		}
		logger.Println("demo data loaded")
	}

	srv := api.New(st)
	dir := *filesDir
	if dir == "" {
		if strings.HasPrefix(*dbPath, "postgres://") || *dbPath == ":memory:" {
			dir = "files"
		} else {
			dir = filepath.Join(filepath.Dir(*dbPath), "files")
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatalf("files dir: %v", err)
	}
	srv.FilesDir = dir
	mux := http.NewServeMux()
	mux.Handle("/api/", srv)
	mux.Handle("/healthz", srv)
	mux.Handle("/", web.Handler())

	logger.Printf("listening on %s (db=%s)", *addr, *dbPath)
	log.Fatal(http.ListenAndServe(*addr, mux))
}
