<p align="center">
  <img src="docs/banner.png" alt="nightowl" width="100%">
</p>

**nightowl** — self-hosted дежурства и инцидент-менеджмент. Один Go-бинарник + SQLite (или Postgres), AGPL-3.0. Алерты не уходят с вашего хоста.

Grafana закрыла OnCall OSS, Atlassian сворачивает Opsgenie в Jira, а PagerDuty — подписка, которой вы не владеете. nightowl — скучная надёжная альтернатива: расписания, эскалации, ворумы и хартбиты на своём железе.

## запуск

```bash
go build -o nightowl ./cmd/nightowl
./nightowl -db nightowl.db -admin admin:свой-пароль
# → http://localhost:8080  (admin / свой-пароль)
```

или докер:

```bash
docker compose up   # postgres + nightowl, DATABASE_URL уже настроен
```

просто посмотреть?

```bash
./nightowl -db demo.db -demo   # засеет правдоподобную команду и живые алерты
```

## что умеет

- **приём алертов** — вебхук с токеном на каждую интеграцию: Prometheus/Alertmanager, Grafana, Datadog, PagerDuty v2, Zabbix, Uptime Kuma, UptimeRobot или generic JSON. Повторы складываются в одну группу — без спама строками.
- **политики эскалации** — упорядоченные шаги с задержками. Таргеты: текущий дежурный, вся команда, конкретный юзер, голый вебхук. Когда политика исчерпана — она тихо останавливается, а не пейджит вечно.
- **цепочки уведомлений** — у каждого юзера свои упорядоченные правила: telegram → 90 сек → звонок → log. Отложенные шаги отменяются, если алерт уже acked/resolved. Каналы: telegram, ntfy, email (SMTP), sms + voice (Twilio), webhook, log.
- **расписания** — слои ротаций (день/неделя/произвольный период, порядок, окна по часам) + оверрайды поверх. Календарь показывает, кого именно пейджат.
- **ворумы** — у каждого инцидента свой дровер с прямой ссылкой: связанные алерты, стадии (investigating → identified → mitigating → monitoring → resolved), командир и живой чат с вложениями — кидайте скриншоты, вставляйте флеймграфы, лежат на вашем диске.
- **хартбиты** — dead-man проверки для кронов и воркеров. Сервис пингует `/api/v0/hb/{token}`; тишина дольше interval+grace файрит критический алерт. Пинг вернулся — резолв сам.
- **импортеры** — JSON-экспорты Grafana OnCall и Opsgenie → юзеры, команды, расписания, политики. Preview без записи.
- **интерфейс** — плотная операционная консоль, пять локалей (en/ru/zh/es/de), ни одного нативного контрола.

## подключаем мониторинг

Создайте интеграцию (integrations → + new), получите URL с токеном, направьте на него вашу систему:

| источник | что настроить |
|---|---|
| alertmanager / prometheus | `webhook_configs: - url: <token-url>` — полный формат |
| grafana | contact point → webhook → token URL (формат alertmanager) |
| datadog | webhook-интеграция → `{"title":"$EVENT_TITLE","alert_type":"$ALERT_TYPE",…}` |
| pagerduty | events api v2 / вебхук — `event.event_action` + `payload` |
| zabbix | webhook media type → `{"subject","severity","host","status","event_id"}` |
| uptime kuma / uptimerobot | вебхук уведомлений — monitor + heartbeat json |

На странице каждой интеграции — готовый сниппет конфига под выбранный тип.

## конфигурация

всё — флаги и env-переменные, конфиг-файлов нет:

| флаг / env | что |
|---|---|
| `-db` | sqlite-путь, `:memory:` или `postgres://dsn` (также `DATABASE_URL`) |
| `-admin name:pass` | создать/обновить админа (и способ восстановить доступ) |
| `-addr :8080` | адрес прослушивания |
| `-files` | куда складывать вложения ворумов (по умолчанию рядом с базой) |
| `NIGHTOWL_SMTP_*` | `ADDR`, `USER`, `PASS`, `FROM` — email-канал |
| `NIGHTOWL_TWILIO_*` | `SID`, `TOKEN`, `FROM` — sms и звонки |
| `NIGHTOWL_TELEGRAM_TOKEN` | токен телеграм-бота |
| `NIGHTOWL_NTFY_BASE` | базовый URL self-hosted ntfy.sh |

## api вкратце

авторизованный API под `/api/v0` (сессия-кука); входящие вебхуки без логина:

```
POST /api/v0/i/{token}          приём алерта (любой источник)
GET  /api/v0/groups             очередь алертов
POST /api/v0/groups/{id}/ack    подтвердить
GET  /api/v0/oncall             кого пейджат сейчас
POST /api/v0/incidents/{id}/files   вложение в ворум (multipart)
GET|POST /api/v0/hb/{token}     чек-ин хартбита (без логина, токен — секрет)
```

## честные ограничения

- один узел — HA нет; держите под обычным супервизором процессов
- heartbeat/инбаунд-мониторинг пока не завезли
- postgres есть, но проверен слабо — пишите что сломалось

## разработка

```bash
# бэкенд
go build ./... && go test ./...

# фронтенд (React + TS + vite, встраивается в бинарь)
cd web/ui && npm i && npm run dev     # или: tsc -b && vite build → web/static
```

```
cmd/nightowl      бинарь + флаги
internal/api      http + авторизация + адаптеры источников
internal/store    sqlite/postgres (авто-миграции)
internal/escalate воркер эскалаций + диспетчер
internal/notify   каналы доставки
internal/schedule движок ротаций
internal/importer импортеры oncall + opsgenie
web/ui            консоль
web/ui            консоль
```

## лицензия

AGPL-3.0 — чтобы никто не превратил это в хостед-сервис и не поделился назад. Именно так мы сюда и попали.
