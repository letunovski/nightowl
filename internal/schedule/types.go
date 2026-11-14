package schedule

import "time"

type UserID string

// Window restricts a layer to a recurring weekly window, e.g. business
// hours or night shifts. Evaluated in the layer's location (taken from
// Anchor). EndMin <= StartMin means the window crosses midnight.
type Window struct {
	Weekday  time.Weekday `json:"weekday"`   // day the window starts on
	StartMin int          `json:"start_min"` // minutes from midnight, 0-1439
	EndMin   int          `json:"end_min"`   // minutes from midnight
}

// Layer is one rotation inside a Schedule. Slot k runs
// [Anchor+k*Period, Anchor+(k+1)*Period) and belongs to
// Users[k % len(Users)]. Empty Windows means 24/7 coverage;
// otherwise the layer only covers times inside a window.
type Layer struct {
	Anchor  time.Time     `json:"anchor"`
	Period  time.Duration `json:"period"` // nanoseconds; friendlier units land with config parsing
	Users   []UserID      `json:"users"`
	Windows []Window      `json:"windows,omitempty"`
}

// Override replaces whoever is on call for [Start, End).
type Override struct {
	Start time.Time `json:"start"`
	End   time.Time `json:"end"`
	User  UserID    `json:"user"`
}

// Schedule resolves to the on-call user at any instant.
// Later layers take precedence over earlier ones; Overrides beat all layers.
type Schedule struct {
	Layers    []Layer    `json:"layers"`    // later layers take precedence
	Overrides []Override `json:"overrides"` // beat all layers
}

// Shift is a concrete on-call interval produced by resolving a Schedule.
type Shift struct {
	User  UserID    `json:"user"`
	Start time.Time `json:"start"`
	End   time.Time `json:"end"`
	Layer int       `json:"layer"` // layer index, or -1 for overrides
}
