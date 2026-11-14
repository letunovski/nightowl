# nightowl

self-hosted on-call: schedules, escalations, alert routing. the tool that
wakes the right person at 3am — and can prove it.

started because Grafana OnCall OSS got archived (2026-03) and Opsgenie dies
2027-04. single Go binary, no Grafana required, AGPL-3.0.

## run it

```
go run ./cmd/nightowl -demo -db :memory:    # seeded demo, console on :8080
./nightowl -db nightowl.db                 # real run, sqlite persists
./nightowl -db "postgres://u:p@host/db"    # or postgres (DATABASE_URL also works)
docker compose up                          # nightowl + postgres, containerized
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

notification channels: `log` (always), `webhook`, `ntfy`, `telegram`,
`email`, `sms`, `voice`. personal rules chain them with delays —
channel 1 fires now, later channels queue and cancel on ack.

```
NIGHTOWL_TELEGRAM_TOKEN   bot api token        → users carry telegram_id
NIGHTOWL_NTFY_BASE        topic base           → default https://ntfy.sh
NIGHTOWL_SMTP_ADDR        host:port            → email
NIGHTOWL_SMTP_USER/PASS   optional auth        → email
NIGHTOWL_SMTP_FROM        envelope sender      → email
NIGHTOWL_TWILIO_SID       account sid          → sms + voice
NIGHTOWL_TWILIO_TOKEN     auth token           → sms + voice
NIGHTOWL_TWILIO_FROM      caller/mSender id    → sms + voice
DATABASE_URL              postgres://dsn       → replaces -db
```

## what's inside

- rotation engine: layered schedules, weekly windows (business hours,
  night shifts through midnight), overrides, tz-aware — with tests
- escalation: ordered policies, per-service routing, silences,
  ack/resolve, delivery log per attempt
- zero-dep stdlib http, modernc sqlite or postgres (lib/pq), embedded ui,
  no cdn calls
- auth (sessions+roles), teams, incidents/war-rooms, reports,
  grafana oncall + opsgenie config importers
- ui in en / ru / zh / es / de

## roadmap

- [x] voice calls / sms (twilio), telegram, email (smtp)
- [x] grafana oncall + opsgenie config importers — the migration wedge
- [x] auth (local), teams, incidents, on-call report
- [ ] mobile pwa, repeat policies, rotation gap detection
