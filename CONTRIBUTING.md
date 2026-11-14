# contributing

issues and PRs welcome. the bar: it has to work at 3am, not just look good.

## setup

```bash
# backend — one binary, sqlite by default
go build -o nightowl ./cmd/nightowl
./nightowl -db dev.db -demo -admin admin:dev

# frontend (hot reload)
cd web/ui && npm i && npm run dev
```

the vite dev server proxies `/api` to :8080 by default — run the backend on 8080 or edit `web/ui/vite.config.ts`.

## checks before a PR

```bash
go vet ./... && go test ./...
cd web/ui && npx tsc -b && npx vite build
```

vite build writes to `web/static/` — those files are committed on purpose (the binary embeds them, so `go build` alone produces a fully self-contained nightowl). if your change touches the UI, commit the rebuilt bundle too.

## conventions

- **no new deps without a reason** — the binary is small and the frontend uses no component library. ask in the issue first.
- **all UI text goes through i18n** — five locales live in `web/ui/src/i18n{,.ts,d.json,a-c.json}`; add keys for en/ru/zh/es/de or the i18n check fails review.
- **no native browser controls** — custom `Select`, `DateTime`, `Modal`, `Confirm` exist; dropdowns portal to body so drawers can't clip them.
- **drawers, not pages** — create/edit flows open as right-side drawers (`EditDrawer`), never a full route for one field.
- **destructive actions** — custom `Confirm` dialog, and a server-side guard too (see `deleteUser`).
- **migrations** — additive only: `ensureColumn` in `internal/store/migrate`, never edit shipped DDL.

## backend layout

`internal/api` http + auth + per-source webhook adapters · `internal/store` sqlite/postgres (rebind layer, no ORM) · `internal/escalate` worker + dispatcher · `internal/notify` delivery channels · `internal/schedule` rotation engine · `internal/importer` oncall/opsgenie.

## reporting bugs

repro steps, `nightowl.log` excerpt, and what you expected. security reports — don't file public issues, email the maintainer.

## license

AGPL-3.0 — contributions are AGPL-3.0.

## commits

- short human subjects, lower-case is fine
- no tool/AI attribution, no `Co-Authored-By` bots, no generated footers
