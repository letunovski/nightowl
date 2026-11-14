package store

import "testing"

func pol(repeat bool, waits ...int) Policy {
	steps := make([]Step, len(waits))
	for i, w := range waits {
		steps[i] = Step{WaitSeconds: w, Targets: []Target{{Kind: "log", To: "x"}}}
	}
	return Policy{Steps: steps, Repeat: repeat}
}

func TestAdvanceSequence(t *testing.T) {
	p := pol(false, 0, 300, 600)
	tg, wait, done := Advance(p, 0)
	if done || wait != 300 || len(tg) != 1 {
		t.Fatalf("step0: targets=%v wait=%d done=%v", tg, wait, done)
	}
	_, wait, done = Advance(p, 1)
	if done || wait != 600 {
		t.Fatalf("step1: wait=%d done=%v", wait, done)
	}
	_, _, done = Advance(p, 2)
	if !done {
		t.Fatal("last step should be done without repeat")
	}
	_, _, done = Advance(p, 3)
	if !done {
		t.Fatal("past-end should stay done")
	}
}

func TestAdvanceRepeat(t *testing.T) {
	p := pol(true, 0, 120)
	_, wait, done := Advance(p, 1)
	if done || wait != 0 { // wraps → wait of step0
		t.Fatalf("wrap: wait=%d done=%v", wait, done)
	}
	_, wait, done = Advance(p, 5) // stale index past end → wraps
	if done || wait != 120 {
		t.Fatalf("stale wrap: wait=%d done=%v", wait, done)
	}
}
