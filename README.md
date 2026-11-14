# nightowl

self-hosted on-call: schedules, escalations, alert routing. the tool that
wakes the right person at 3am — and can prove it.

started because Grafana OnCall OSS got archived (2026-03) and Opsgenie dies
2027-04. single Go binary, no Grafana required, AGPL-3.0.

## status

early. what's here now:

- rotation engine: layered schedules, weekly windows (business hours,
  night shifts), overrides, DST-aware via time.Location — with tests
- `POST /api/v0/resolve` — debug endpoint to poke the engine

## run it

```
go run ./cmd/nightowl           # listens on :8080
# or
docker compose up
```

## roadmap

- [ ] persistence (postgres/sqlite) + real REST API
- [ ] escalation policies + notification pipeline (telegram, slack, email, ntfy)
- [ ] web UI — the whole point: on-call that doesn't need a manual
- [ ] grafana oncall / opsgenie config importers
- [ ] voice + sms via twilio
