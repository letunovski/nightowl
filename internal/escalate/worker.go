package escalate

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/notify"
	"github.com/nightowl-sh/nightowl/internal/store"
)

func newID(prefix string) string {
	b := make([]byte, 8)
	rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}

// Dispatcher turns a step Target into a concrete delivery and logs
// every attempt to notification_log.
type Dispatcher struct {
	St       *store.Store
	Channels map[string]notify.Channel
}

func (d Dispatcher) Dispatch(ctx context.Context, g alerts.Group, t store.Target, n notify.Notification) error {
	switch t.Kind {
	case "schedule", "user":
		uid := t.UserID
		if t.Kind == "schedule" {
			sc, err := d.St.Schedule(t.ScheduleID)
			if err != nil {
				return fmt.Errorf("schedule %s: %w", t.ScheduleID, err)
			}
			u, ok := sc.Spec.Who(time.Now())
			if !ok {
				return fmt.Errorf("schedule %s: nobody on call", sc.Name)
			}
			uid = string(u)
		}
		return d.notifyUser(ctx, g, uid, n)
	case "team":
		ids, err := d.St.TeamMembersByName(t.To)
		if err != nil || len(ids) == 0 {
			return fmt.Errorf("team %s: no members", t.To)
		}
		for _, uid := range ids {
			if err := d.notifyUser(ctx, g, uid, n); err != nil {
				log.Printf("team notify %s: %v", uid, err)
			}
		}
		return nil
	default:
		return d.send(ctx, g, n, t.Kind, t.To)
	}
}

// notifyUser honors personal notification rules: the first rule fires
// now, delayed rules queue into pending_notifications for the worker.
func (d Dispatcher) notifyUser(ctx context.Context, g alerts.Group, uid string, n notify.Notification) error {
	u, err := d.St.User(uid)
	if err != nil {
		return fmt.Errorf("user %s: %w", uid, err)
	}
	if len(u.Rules) > 0 {
		if err := d.send(ctx, g, n, u.Rules[0].Channel, ruleTarget(u, u.Rules[0])); err != nil {
			return err
		}
		for _, r := range u.Rules[1:] {
			if err := d.St.EnqueueNotify(store.PendingNotify{
				ID: newID("pn"), GroupID: g.ID, Step: n.Step, UserID: u.ID,
				Channel: r.Channel, Target: ruleTarget(u, r),
				DueAt: time.Now().Add(time.Duration(r.DelaySeconds) * time.Second),
			}); err != nil {
				log.Printf("enqueue %s: %v", u.ID, err)
			}
		}
		return nil
	}
	if u.TelegramID != "" {
		return d.send(ctx, g, n, "telegram", u.TelegramID)
	}
	return d.send(ctx, g, n, "log", u.Name)
}

func ruleTarget(u store.User, r store.NotifyRule) string {
	if r.To != "" {
		return r.To
	}
	switch r.Channel {
	case "telegram":
		return u.TelegramID
	case "email":
		return u.Email
	case "sms", "voice":
		return u.Phone
	}
	return u.Name
}

func (d Dispatcher) send(ctx context.Context, g alerts.Group, n notify.Notification, ch, to string) error {
	c, ok := d.Channels[ch]
	if !ok {
		return fmt.Errorf("unknown channel %q", ch)
	}
	err := c.Send(ctx, n, to)
	status, msg := "ok", ""
	if err != nil {
		status, msg = "error", err.Error()
	}
	if lerr := d.St.LogNotify(g.ID, n.Step, ch, to, status, msg); lerr != nil {
		log.Printf("notification_log write failed: %v", lerr)
	}
	return err
}

// Worker advances due escalations on a ticker.
type Worker struct {
	St       *store.Store
	D        Dispatcher
	Interval time.Duration
	Now      func() time.Time
	// Fire raises an alert for a missed heartbeat; wired to app.Ingest.
	Fire func(in alerts.Incoming) (*alerts.Group, error)
}

// checkHeartbeats flips stale checks to down and raises one alert
// per missed deadline via the wired ingest path.
func (w *Worker) checkHeartbeats(now time.Time) {
	if w.Fire == nil {
		return
	}
	hs, err := w.St.Heartbeats()
	if err != nil {
		return
	}
	for _, h := range hs {
		if h.State != "up" {
			continue
		}
		last := h.CreatedAt
		if h.LastPing != nil {
			last = *h.LastPing
		}
		deadline := last.Add(time.Duration(h.IntervalSec+h.GraceSec) * time.Second)
		if now.Before(deadline) {
			continue
		}
		g, err := w.Fire(alerts.Incoming{
			Fingerprint: "hb:" + h.ID, Status: "firing",
			Title:    "heartbeat missed: " + h.Name,
			Service:  h.Name, Severity: "critical",
			Labels: map[string]string{"heartbeat": h.Name},
		})
		h.State = "down"
		if err == nil && g != nil {
			h.GroupID = g.ID
		}
		w.St.PutHeartbeat(h)
	}
}

func (w *Worker) Run(ctx context.Context) {
	if w.Interval <= 0 {
		w.Interval = 2 * time.Second
	}
	if w.Now == nil {
		w.Now = time.Now
	}
	t := time.NewTicker(w.Interval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := w.Tick(ctx); err != nil {
				log.Printf("escalation tick: %v", err)
			}
		}
	}
}

func (w *Worker) Tick(ctx context.Context) error {
	now := w.Now()
	w.checkHeartbeats(now)
	w.drainPending(ctx, now)
	groups, err := w.St.DueGroups(now)
	if err != nil {
		return err
	}
	if len(groups) == 0 {
		return nil
	}
	policies, err := w.St.Policies()
	if err != nil {
		return err
	}
	byID := map[string]store.Policy{}
	for _, p := range policies {
		byID[p.ID] = p
	}
	silences, err := w.St.Silences()
	if err != nil {
		return err
	}
	for _, g := range groups {
		if g.Silenced(now) || silencedByMatchers(g.Labels, silences, now) {
			continue
		}
		p, ok := byID[g.PolicyID]
		if !ok || len(p.Steps) == 0 || g.StepIndex >= len(p.Steps) {
			continue
		}
		targets, waitSec, done := store.Advance(p, g.StepIndex)
		n := notify.Notification{
			GroupID: g.ID, Title: g.Title, Service: g.Service,
			Severity: g.Severity, Step: g.StepIndex,
			Body: fmt.Sprintf("%s — step %d of %d (alerts: %d)", g.Title, g.StepIndex+1, len(p.Steps), g.AlertCount),
		}
		for _, tgt := range targets {
			if err := w.D.Dispatch(ctx, g, tgt, n); err != nil {
				log.Printf("escalate %s step %d: %v", g.ID, g.StepIndex, err)
			}
		}
		if done {
			g.StepIndex = len(p.Steps) // exhausted: past-the-end index stops further dispatch
			g.StepDueAt = time.Time{}
		} else {
			g.StepIndex++
			g.StepDueAt = now.Add(time.Duration(waitSec) * time.Second)
		}
		if err := w.St.PutGroup(g); err != nil {
			return err
		}
	}
	return nil
}

// drainPending sends personal-rule notifications whose delay elapsed.
func (w *Worker) drainPending(ctx context.Context, now time.Time) {
	pend, err := w.St.DueNotifications(now)
	if err != nil {
		log.Printf("pending notifications: %v", err)
		return
	}
	for _, p := range pend {
		g, err := w.St.Group(p.GroupID)
		if err != nil || g.Status != "firing" {
			w.St.CompleteNotification(p.ID, "cancelled")
			continue
		}
		n := notify.Notification{
			GroupID: g.ID, Title: g.Title, Service: g.Service,
			Severity: g.Severity, Step: p.Step,
			Body: fmt.Sprintf("%s — personal rule (alerts: %d)", g.Title, g.AlertCount),
		}
		ch, ok := w.D.Channels[p.Channel]
		status, msg := "ok", ""
		if !ok {
			status, msg = "error", "unknown channel "+p.Channel
		} else if err := ch.Send(ctx, n, p.Target); err != nil {
			status, msg = "error", err.Error()
		}
		w.St.LogNotify(p.GroupID, p.Step, p.Channel, p.Target, status, msg)
		w.St.CompleteNotification(p.ID, status)
	}
}

func silencedByMatchers(labels map[string]string, silences []store.Silence, now time.Time) bool {
	for _, si := range silences {
		if now.Before(si.StartsAt) || !now.Before(si.EndsAt) {
			continue
		}
		match := len(si.Matchers) > 0
		for k, v := range si.Matchers {
			if labels[k] != v {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}
