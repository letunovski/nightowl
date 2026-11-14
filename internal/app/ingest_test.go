package app

import (
	"testing"
	"time"

	"github.com/nightowl-sh/nightowl/internal/alerts"
	"github.com/nightowl-sh/nightowl/internal/store"
)

func mem(t *testing.T) *store.Store {
	t.Helper()
	st, err := store.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	return st
}

func firing(svc string) alerts.Incoming {
	return alerts.Incoming{
		Status: "firing", Title: svc + " is down", Service: svc,
		Severity: "critical", Labels: map[string]string{"service": svc},
	}
}

func TestIngestDedupAndResolve(t *testing.T) {
	st := mem(t)
	now := time.Now()
	id := func() string { return NewID("grp") }

	g1, err := Ingest(st, firing("api"), now, id)
	if err != nil || g1 == nil {
		t.Fatalf("first ingest: g=%v err=%v", g1, err)
	}
	g2, _ := Ingest(st, firing("api"), now.Add(time.Second), id)
	if g2 == nil || g2.ID != g1.ID || g2.AlertCount != 2 {
		t.Fatalf("dedup: got %+v", g2)
	}

	res := alerts.Incoming{Status: "resolved", Service: "api",
		Labels: map[string]string{"service": "api"}}
	g3, _ := Ingest(st, res, now.Add(2*time.Second), id)
	if g3 == nil || g3.Status != "resolved" || g3.ResolvedAt == nil {
		t.Fatalf("resolve: %+v", g3)
	}

	// refire after resolve → new group
	g4, _ := Ingest(st, firing("api"), now.Add(3*time.Second), id)
	if g4 == nil || g4.ID == g1.ID || g4.AlertCount != 1 {
		t.Fatalf("refire: %+v", g4)
	}
}

func TestIngestAssignsPolicy(t *testing.T) {
	st := mem(t)
	st.PutPolicy(store.Policy{
		ID: "p1", Name: "api policy", Service: "api",
		Steps: []store.Step{{WaitSeconds: 10, Targets: []store.Target{{Kind: "log", To: "x"}}}},
	})
	now := time.Now()
	g, _ := Ingest(st, firing("api"), now, func() string { return NewID("grp") })
	if g.PolicyID != "p1" {
		t.Fatalf("policy: %q", g.PolicyID)
	}
	want := now.Add(10 * time.Second)
	if !g.StepDueAt.Equal(want) {
		t.Fatalf("due: %v want %v", g.StepDueAt, want)
	}

	// unmatched service → no policy
	g2, _ := Ingest(st, firing("other"), now, func() string { return NewID("grp") })
	if g2.PolicyID != "" {
		t.Fatalf("unexpected policy: %q", g2.PolicyID)
	}
}

func TestResolvedWithoutGroupIsNoop(t *testing.T) {
	st := mem(t)
	g, err := Ingest(st, alerts.Incoming{
		Status: "resolved", Labels: map[string]string{"service": "x"},
	}, time.Now(), func() string { return NewID("grp") })
	if err != nil || g != nil {
		t.Fatalf("expected noop, got %v %v", g, err)
	}
}
