<p align="center">
  <img src="docs/banner.png" alt="nightowl" width="100%">
</p>

**nightowl** — self-hosted on-call and incident response. One Go binary + SQLite (or Postgres), AGPL-3.0. Your alerts never leave the box.

Grafana killed OnCall OSS, Atlassian is folding Opsgenie into Jira, and PagerDuty is a subscription you don't own. nightowl is the boring, dependable alternative: schedules, escalations, war rooms, and heartbeat checks — on your own hardware.

[Russian version →](README.ru.md)

## run it

```bash
go build -o nightowl ./cmd/nightowl
./nightowl -db nightowl.db -admin admin:pick-a-password
# → http://localhost:8080  (admin / pick-a-password)
```

or docker:

```bash
docker compose up   # postgres + nightowl, DATABASE_URL is wired already
```

want to poke around first?

```bash
./nightowl -db demo.db -demo   # seeds a believable ops team + live alerts
```

## what it does

- **alert intake** — tokenized webhook per integration: Prometheus/Alertmanager, Grafana, Datadog, PagerDuty v2, Zabbix, Uptime Kuma, UptimeRobot, or generic JSON. Repeats fold into one group, no row spam.
- **escalation policies** — ordered steps with delays. Targets: who's on call right now, whole teams, users, raw webhooks. When a policy exhausts it stops quietly instead of re-paging forever.
- **notification chains** — per-user ordered rules: telegram → wait 90s → voice call → wait → log. Acked or resolved alerts cancel pending steps. Channels: telegram, ntfy, email (SMTP), sms + voice (Twilio), webhook, log.
- **schedules** — layered rotations (daily/weekly/custom period, rotation order, time-window restrictions) + overrides on top. Calendar shows exactly who's paged when.
- **war rooms** — every incident gets a deep-linkable side drawer: linked alerts, status flow (investigating → identified → mitigating → monitoring → resolved), commander, and a live chat with file attachments — drop a screenshot, paste a flamegraph, it's stored on your disk.
- **heartbeat checks** — dead-man switches for crons and workers. Services ping `/api/v0/hb/{token}`; silence past interval+grace fires a critical alert. Ping again and it resolves itself.
- **importers** — Grafana OnCall and Opsgenie JSON exports → users, teams, schedules, policies. Dry-run preview before anything writes.
- **UI** — dense ops console, five locales (en/ru/zh/es/de), zero native browser controls.

## wire your monitoring in

Create an integration (integrations → + new), get a token URL, point your tool at it:

| source | what to configure |
|---|---|
| alertmanager / prometheus | `webhook_configs: - url: <token-url>` — full payload support |
| grafana | contact point → webhook → token URL (alertmanager format) |
| datadog | webhook integration → `{"title":"$EVENT_TITLE","alert_type":"$ALERT_TYPE",…}` |
| pagerduty | events api v2 / webhook — `event.event_action` + `payload` |
| zabbix | webhook media type → `{"subject","severity","host","status","event_id"}` |
| uptime kuma / uptimerobot | notification webhook — monitor + heartbeat json |

Each integration page shows a ready-to-paste config snippet for the kind you picked.

## config

everything is a flag or env var — no config files to grow:

| flag / env | what |
|---|---|
| `-db` | sqlite path, `:memory:`, or `postgres://dsn` (also `DATABASE_URL`) |
| `-admin name:pass` | create/update an admin user (also your recovery path) |
| `-addr :8080` | listen address |
| `-files` | where war-room attachments live (default: next to the db) |
| `NIGHTOWL_SMTP_*` | `ADDR`, `USER`, `PASS`, `FROM` — email channel |
| `NIGHTOWL_TWILIO_*` | `SID`, `TOKEN`, `FROM` — sms + voice |
| `NIGHTOWL_TELEGRAM_TOKEN` | telegram bot token |
| `NIGHTOWL_NTFY_BASE` | self-hosted ntfy.sh base url |

## api sketch

authed API lives under `/api/v0` (cookie session); inbound webhooks need no login:

```
POST /api/v0/i/{token}          push an alert (any source)
GET  /api/v0/groups             alert queue
POST /api/v0/groups/{id}/ack    acknowledge
GET  /api/v0/oncall             who's paged right now
POST /api/v0/incidents/{id}/files   war-room attachment (multipart)
GET|POST /api/v0/hb/{token}     heartbeat check-in (no auth, token is the secret)
```

## honest limitations

- single node — no HA; run it behind your usual process supervisor
- no heartbeat/inbound-monitoring integrations yet
- postgres path exists but is lightly tested — report what breaks

## develop

```bash
# backend
go build ./... && go test ./...

# frontend (React + TS + vite, embedded into the binary)
cd web/ui && npm i && npm run dev     # or: tsc -b && vite build → web/static
```

```
cmd/nightowl      binary + flags
internal/api      http + auth + source adapters
internal/store    sqlite/postgres store (auto-migrates)
internal/escalate escalation worker + dispatcher
internal/notify   delivery channels
internal/schedule rotation engine
internal/importer oncall + opsgenie importers
web/ui            the console
web/ui            the console
```

## license

AGPL-3.0 — so nobody can turn this into a hosted service and not share it back, which is exactly how we ended up here.
