package store

// Target is one notification destination inside a step.
type Target struct {
	Kind       string `json:"kind"` // schedule | user | webhook | ntfy | telegram
	ScheduleID string `json:"schedule_id,omitempty"`
	UserID     string `json:"user_id,omitempty"`
	To         string `json:"to,omitempty"` // url / topic / chat_id
}

// Step: after WaitSeconds, fire all Targets.
type Step struct {
	WaitSeconds int      `json:"wait_seconds"`
	Targets     []Target `json:"targets"`
}

// Policy routes matching alerts through ordered escalation steps.
type Policy struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Service string `json:"service"` // match on "service" label; "" matches anything
	Default bool   `json:"default"`
	Repeat  bool   `json:"repeat"`
	Steps   []Step `json:"steps"`
}

// Advance returns the targets to fire now plus the group's next step
// state. done=true means the policy is exhausted (group keeps firing
// but nothing more is sent unless Repeat).
func Advance(p Policy, stepIndex int) (targets []Target, nextDue int, done bool) {
	if stepIndex >= len(p.Steps) {
		if !p.Repeat || len(p.Steps) == 0 {
			return nil, 0, true
		}
		stepIndex = 0
	}
	step := p.Steps[stepIndex]
	next := stepIndex + 1
	if next >= len(p.Steps) {
		if p.Repeat {
			return step.Targets, p.Steps[0].WaitSeconds, false
		}
		return step.Targets, 0, true
	}
	return step.Targets, p.Steps[next].WaitSeconds, false
}
