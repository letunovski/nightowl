package notify

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"
)

type Notification struct {
	GroupID  string `json:"group_id"`
	Title    string `json:"title"`
	Service  string `json:"service"`
	Severity string `json:"severity"`
	Step     int    `json:"step"`
	Body     string `json:"body"`
}

// Channel delivers one notification to `to` (url, topic, chat id…).
type Channel interface {
	Name() string
	Send(ctx context.Context, n Notification, to string) error
}

// Log always succeeds; it is the audit trail and demo channel.
type Log struct{ L *log.Logger }

func (l Log) Name() string { return "log" }
func (l Log) Send(_ context.Context, n Notification, to string) error {
	l.L.Printf("notify: step=%d %s [%s] %s → %s", n.Step, n.Severity, n.Service, n.Title, to)
	return nil
}

type Webhook struct{ C *http.Client }

func (w Webhook) Name() string { return "webhook" }
func (w Webhook) Send(ctx context.Context, n Notification, to string) error {
	body, _ := json.Marshal(n)
	req, err := http.NewRequestWithContext(ctx, "POST", to, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client(w.C).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("webhook %s: %s", to, resp.Status)
	}
	return nil
}

// Ntfy posts to {base}/{topic}; empty base defaults to ntfy.sh.
type Ntfy struct {
	C    *http.Client
	Base string
}

func (n Ntfy) Name() string { return "ntfy" }
func (n Ntfy) Send(ctx context.Context, nt Notification, to string) error {
	base := n.Base
	if base == "" {
		base = "https://ntfy.sh"
	}
	req, err := http.NewRequestWithContext(ctx, "POST", base+"/"+to, bytes.NewReader([]byte(nt.Body)))
	if err != nil {
		return err
	}
	req.Header.Set("Title", nt.Title)
	req.Header.Set("Priority", severityPriority(nt.Severity))
	resp, err := client(n.C).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("ntfy %s: %s", to, resp.Status)
	}
	return nil
}

// Telegram talks to the Bot API directly. to = chat id.
type Telegram struct {
	C     *http.Client
	Token string
}

func (t Telegram) Name() string { return "telegram" }
func (t Telegram) Send(ctx context.Context, n Notification, to string) error {
	if t.Token == "" {
		return fmt.Errorf("telegram: no bot token configured")
	}
	payload, _ := json.Marshal(map[string]any{
		"chat_id":    to,
		"text":       fmt.Sprintf("*%s* [%s]\n%s", n.Title, n.Severity, n.Body),
		"parse_mode": "Markdown",
	})
	url := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", t.Token)
	req, err := http.NewRequestWithContext(ctx, "POST", url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client(t.C).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("telegram: %s", resp.Status)
	}
	return nil
}

func severityPriority(s string) string {
	switch s {
	case "critical":
		return "5"
	case "warning":
		return "3"
	default:
		return "2"
	}
}

func client(c *http.Client) *http.Client {
	if c != nil {
		return c
	}
	return &http.Client{Timeout: 10 * time.Second}
}
