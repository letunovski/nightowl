# nightowl

Self-hosted on-call platform. Single Go binary, embedded React console, sqlite/postgres.

## commits — hard rules

- NEVER add `Generated with`, `Co-Authored-By`, or any AI/tool attribution to commits
- history is user-authored; commit subjects stay short and human
- if a tool template wants to append attribution trailers — strip them

## commands

- `go build ./...` / `go test ./...` / `go vet ./...`
- `cd web/ui && npm run build` — frontend is embedded, commit the built `web/static`
- run: `go run ./cmd/nightowl -db dev.db -admin admin:nightowl`

## conventions

- editors open in right-side drawers, not pages
- i18n: en/ru/zh/es/de, all user-visible strings through `t()`
- store migrations are additive only
- member can only edit self; admin-only mutations enforced server-side
