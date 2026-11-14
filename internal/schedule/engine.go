package schedule

import (
	"sort"
	"time"
)

// Who returns the on-call user at instant t.
func (s Schedule) Who(t time.Time) (UserID, bool) {
	for _, o := range s.Overrides {
		if !t.Before(o.Start) && t.Before(o.End) {
			return o.User, true
		}
	}
	for i := len(s.Layers) - 1; i >= 0; i-- {
		if l := s.Layers[i]; l.covers(t) {
			return l.userAt(t), true
		}
	}
	return "", false
}

// Shifts resolves the schedule over [from, to) into concrete intervals.
func (s Schedule) Shifts(from, to time.Time) []Shift {
	var out []Shift
	for i := range s.Layers {
		out = overlay(out, s.Layers[i].shifts(i, from, to))
	}
	var ovs []Shift
	for _, o := range s.Overrides {
		ovs = append(ovs, Shift{User: o.User, Start: o.Start, End: o.End, Layer: -1})
	}
	return overlay(out, ovs)
}

func (l Layer) userAt(t time.Time) UserID {
	k := int64(t.Sub(l.Anchor) / l.Period)
	return l.Users[posMod(k, int64(len(l.Users)))]
}

// covers reports whether layer l is responsible for instant t:
// inside a slot (t >= Anchor) and inside a window if windows are set.
func (l Layer) covers(t time.Time) bool {
	if len(l.Users) == 0 || l.Period <= 0 || t.Before(l.Anchor) {
		return false
	}
	if len(l.Windows) == 0 {
		return true
	}
	for _, iv := range l.windowsBetween(t.Add(-48*time.Hour), t.Add(time.Second)) {
		if !t.Before(iv.Start) && t.Before(iv.End) {
			return true
		}
	}
	return false
}

func (l Layer) shifts(idx int, from, to time.Time) []Shift {
	if len(l.Users) == 0 || l.Period <= 0 {
		return nil
	}
	start := from
	if start.Before(l.Anchor) {
		start = l.Anchor
	}
	if !start.Before(to) {
		return nil
	}
	k0 := int64(start.Sub(l.Anchor) / l.Period)
	k1 := int64(to.Sub(l.Anchor) / l.Period)
	var out []Shift
	for k := k0; k <= k1; k++ {
		s := clip(l.Anchor.Add(time.Duration(k)*l.Period), start, to)
		e := clip(l.Anchor.Add(time.Duration(k+1)*l.Period), start, to)
		if !s.Before(e) {
			continue
		}
		u := l.Users[posMod(k, int64(len(l.Users)))]
		if len(l.Windows) == 0 {
			out = append(out, Shift{User: u, Start: s, End: e, Layer: idx})
			continue
		}
		for _, iv := range l.windowsBetween(s, e) {
			a, b := clip(iv.Start, s, e), clip(iv.End, s, e)
			if a.Before(b) {
				out = append(out, Shift{User: u, Start: a, End: b, Layer: idx})
			}
		}
	}
	return out
}

// windowsBetween expands the layer's weekly windows into concrete
// intervals overlapping [from, to). Iterating one extra day back covers
// windows that started the previous day and cross midnight.
func (l Layer) windowsBetween(from, to time.Time) []Shift {
	loc := l.Anchor.Location()
	var out []Shift
	day := midnight(from, loc).AddDate(0, 0, -1)
	for !day.After(to.AddDate(0, 0, 1)) {
		for _, w := range l.Windows {
			if day.Weekday() != w.Weekday {
				continue
			}
			s := day.Add(time.Duration(w.StartMin) * time.Minute)
			e := day.Add(time.Duration(w.EndMin) * time.Minute)
			if !e.After(s) {
				e = e.AddDate(0, 0, 1)
			}
			if e.After(from) && s.Before(to) {
				out = append(out, Shift{Start: s, End: e})
			}
		}
		day = day.AddDate(0, 0, 1)
	}
	return out
}

// overlay returns base with all of top's intervals taking precedence:
// covered parts of base are cut out, then top is spliced in.
func overlay(base, top []Shift) []Shift {
	var out []Shift
	for _, b := range base {
		segs := []Shift{b}
		for _, t := range top {
			var next []Shift
			for _, s := range segs {
				if !s.Start.Before(t.End) || !s.End.After(t.Start) {
					next = append(next, s)
					continue
				}
				if s.Start.Before(t.Start) {
					next = append(next, Shift{User: s.User, Start: s.Start, End: t.Start, Layer: s.Layer})
				}
				if s.End.After(t.End) {
					next = append(next, Shift{User: s.User, Start: t.End, End: s.End, Layer: s.Layer})
				}
			}
			segs = next
		}
		out = append(out, segs...)
	}
	out = append(out, top...)
	sort.Slice(out, func(i, j int) bool { return out[i].Start.Before(out[j].Start) })
	return out
}

func midnight(t time.Time, loc *time.Location) time.Time {
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, loc)
}

func clip(t, lo, hi time.Time) time.Time {
	if t.Before(lo) {
		return lo
	}
	if t.After(hi) {
		return hi
	}
	return t
}

func posMod(a, n int64) int64 { return (a%n + n) % n }
