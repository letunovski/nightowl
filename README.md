# nightowl

self-hosted on-call: schedules, escalations, alert routing. the tool that
wakes the right person at 3am — and can prove it.

started because Grafana OnCall OSS got archived (2026-03) and Opsgenie dies
2027-04. single Go binary, no Grafana required, AGPL-3.0.

## run it

```
go run ./cmd/nightowl -demo -db :memory:    # seeded demo, console on :8080
./nightowl -db nightowl.db                 # real run, sqlite persists
docker compose up                          # same, containerized
```

console: **queue** (firing/acked, live escalation ticking) · **on-call**
(who's on, 7-day strips) · **config** (policies, schedules, delivery log).

`fire test alert` pushes a synthetic alert through the whole pipeline —
intake → dedup → policy → notification — in about two seconds.

## alert sources

```
POST /api/v0/alerts                        # generic json
POST /api/v0/integrations/alertmanager     # alertmanager webhook
```

alertmanager.yml: `webhook_configs: [{url: "http://nightowl:8080/api/v0/integrations/alertmanager"}]`

notification channels: `log` (always), `webhook`, `ntfy`, `telegram`
(`NIGHTOWL_TELEGRAM_TOKEN` env, users carry `telegram_id`).

## what's inside

- rotation engine: layered schedules, weekly windows (business hours,
  night shifts through midnight), overrides, tz-aware — with tests
- escalation: ordered policies, per-service routing, silences,
  ack/resolve, delivery log per attempt
- zero-dep stdlib http, modernc sqlite (no cgo), embedded ui, no cdn calls

## roadmap

- [ ] grafana oncall + opsgenie config importers — the migration wedge
- [ ] voice calls / sms (twilio), mobile pwa
- [ ] auth (oidc/local), teams, rest coverage of remaining entities
- [ ] repeat policies, rotation gap detection, on-call report
