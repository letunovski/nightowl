package schedule

import (
	"testing"
	"time"
)

var utc = time.UTC

func at(y int, m time.Month, d, h, min int) time.Time {
	return time.Date(y, m, d, h, min, 0, 0, utc)
}

func weekly(users ...UserID) Layer {
	return Layer{
		Anchor: at(2026, 11, 9, 0, 0), // Monday
		Period: 7 * 24 * time.Hour,
		Users:  users,
	}
}

func who(t *testing.T, s Schedule, tm time.Time) UserID {
	t.Helper()
	u, ok := s.Who(tm)
	if !ok {
		return ""
	}
	return u
}

func TestWeeklyRotation(t *testing.T) {
	s := Schedule{Layers: []Layer{weekly("alice", "bob")}}
	cases := []struct {
		at   time.Time
		want UserID
	}{
		{at(2026, 11, 9, 0, 0), "alice"}, // anchor edge
		{at(2026, 11, 12, 15, 0), "alice"},
		{at(2026, 11, 15, 23, 59), "alice"},
		{at(2026, 11, 16, 0, 0), "bob"}, // handoff boundary
		{at(2026, 11, 22, 12, 0), "bob"},
		{at(2026, 11, 23, 0, 0), "alice"}, // wraps back
		{at(2026, 11, 8, 23, 59), ""},     // before anchor
	}
	for _, c := range cases {
		if got := who(t, s, c.at); got != c.want {
			t.Errorf("Who(%v) = %q, want %q", c.at, got, c.want)
		}
	}
}

func TestDailyRotation(t *testing.T) {
	l := Layer{Anchor: at(2026, 11, 9, 9, 0), Period: 24 * time.Hour, Users: []UserID{"a", "b", "c"}}
	s := Schedule{Layers: []Layer{l}}
	cases := []struct {
		at   time.Time
		want UserID
	}{
		{at(2026, 11, 9, 9, 0), "a"},
		{at(2026, 11, 9, 23, 0), "a"},
		{at(2026, 11, 10, 8, 59), "a"},
		{at(2026, 11, 10, 9, 0), "b"},
		{at(2026, 11, 11, 9, 0), "c"},
		{at(2026, 11, 12, 9, 0), "a"}, // wraps
	}
	for _, c := range cases {
		if got := who(t, s, c.at); got != c.want {
			t.Errorf("Who(%v) = %q, want %q", c.at, got, c.want)
		}
	}
}

func bizHours() []Window {
	var w []Window
	for _, d := range []time.Weekday{time.Monday, time.Tuesday, time.Wednesday, time.Thursday, time.Friday} {
		w = append(w, Window{Weekday: d, StartMin: 9 * 60, EndMin: 17 * 60})
	}
	return w
}

func TestLayeredSchedules(t *testing.T) {
	office := weekly("office")
	office.Windows = bizHours()
	s := Schedule{Layers: []Layer{
		weekly("backup"), // layer 0: 24/7 fallback
		office,           // layer 1: wins during business hours
	}}
	cases := []struct {
		at   time.Time
		want UserID
	}{
		{at(2026, 11, 10, 10, 0), "office"}, // Tue 10:00
		{at(2026, 11, 10, 8, 59), "backup"}, // before open
		{at(2026, 11, 10, 17, 0), "backup"}, // close boundary
		{at(2026, 11, 14, 12, 0), "backup"}, // Saturday
		{at(2026, 11, 16, 9, 0), "office"},  // next Monday
	}
	for _, c := range cases {
		if got := who(t, s, c.at); got != c.want {
			t.Errorf("Who(%v) = %q, want %q", c.at, got, c.want)
		}
	}
}

func TestOvernightWindow(t *testing.T) {
	night := weekly("night")
	night.Windows = []Window{
		{Weekday: time.Monday, StartMin: 22 * 60, EndMin: 6 * 60}, // Mon 22:00 → Tue 06:00
	}
	s := Schedule{Layers: []Layer{weekly("day"), night}}
	cases := []struct {
		at   time.Time
		want UserID
	}{
		{at(2026, 11, 9, 22, 0), "night"},
		{at(2026, 11, 9, 23, 30), "night"},
		{at(2026, 11, 10, 3, 0), "night"}, // spillover into Tuesday
		{at(2026, 11, 10, 6, 0), "day"},   // window ended
		{at(2026, 11, 10, 12, 0), "day"},
	}
	for _, c := range cases {
		if got := who(t, s, c.at); got != c.want {
			t.Errorf("Who(%v) = %q, want %q", c.at, got, c.want)
		}
	}
}

func TestOverride(t *testing.T) {
	s := Schedule{
		Layers: []Layer{weekly("alice", "bob")},
		Overrides: []Override{
			{Start: at(2026, 11, 11, 0, 0), End: at(2026, 11, 13, 0, 0), User: "sub"},
		},
	}
	cases := []struct {
		at   time.Time
		want UserID
	}{
		{at(2026, 11, 10, 12, 0), "alice"},
		{at(2026, 11, 11, 0, 0), "sub"}, // override edge
		{at(2026, 11, 12, 12, 0), "sub"},
		{at(2026, 11, 13, 0, 0), "alice"}, // override ends
	}
	for _, c := range cases {
		if got := who(t, s, c.at); got != c.want {
			t.Errorf("Who(%v) = %q, want %q", c.at, got, c.want)
		}
	}
}

// Sampled consistency: Who() must agree with Shifts() at every instant,
// and produced shifts must be sorted, non-overlapping and clipped to range.
func TestShiftsConsistentWithWho(t *testing.T) {
	office := weekly("u1", "u2")
	office.Windows = bizHours()
	night := weekly("u3")
	night.Windows = []Window{
		{Weekday: time.Wednesday, StartMin: 20 * 60, EndMin: 8 * 60},
		{Weekday: time.Friday, StartMin: 20 * 60, EndMin: 8 * 60},
	}
	s := Schedule{
		Layers: []Layer{weekly("base"), office, night},
		Overrides: []Override{
			{Start: at(2026, 11, 14, 10, 0), End: at(2026, 11, 15, 10, 0), User: "sub"},
		},
	}
	from, to := at(2026, 11, 9, 0, 0), at(2026, 11, 30, 0, 0)
	shifts := s.Shifts(from, to)
	for i := 1; i < len(shifts); i++ {
		if shifts[i].Start.Before(shifts[i-1].End) {
			t.Fatalf("shifts overlap: %+v then %+v", shifts[i-1], shifts[i])
		}
	}
	for tm := from; tm.Before(to); tm = tm.Add(37 * time.Minute) {
		want, _ := s.Who(tm)
		var got UserID
		for _, sh := range shifts {
			if !tm.Before(sh.Start) && tm.Before(sh.End) {
				got = sh.User
			}
		}
		if got != want {
			t.Fatalf("at %v: Who=%q but Shifts=%q", tm, want, got)
		}
	}
}
