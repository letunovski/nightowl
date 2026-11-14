---
name: ux-audit
description: Evaluate the running UI as real user personas via browser-driving subagents. Trigger when asked to audit/review/QA the interface "as a user", find UX bugs, or run an interface self-critique. Each persona clicks through real journeys in headless Edge and returns a findings list with severities and repro.
---

# ux-audit — persona evaluators

The app runs at `http://127.0.0.1:47820`, creds `admin` / `nightowl`.
Browser: puppeteer-core + Edge at `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`.
A working runner pattern lives in `web/ui/t2.mjs` — copy it.

## how to run an audit

Launch one `subagent_general` (background) per persona. Each prompt must contain:
server URL + creds, the Chrome path, the journey steps, and the required output
format below. Give each persona its own `web/ui/audit-<persona>.mjs` script file to write.

## personas (adapt to the product)

- **sleepy-responder** — 3 AM, half awake. Journey: login → queue → find the firing critical → open the drawer → figure out who is on call → ack → silence a warning → find the incident linked to an alert. Complains about: click depth, tiny controls, unreadable state, modal dead ends, missing "what do I do next".
- **admin-builder** — sets up a team. Journey: users → create user with telegram+phone+rules → teams → add member → schedules → edit plan (layer/period/anchor) → add override via day click → policies → step targeting a schedule. Complains about: dead ends, fields that don't save, confusing labels, no feedback after actions.
- **i18n-checker** — switches language in profile to zh/de/es/ru, sweeps every page hunting: raw `t("key")` strings rendered literally, leftover English, clipped/overlapping text, misaligned columns. Also tests login page EN/RU switch.

## required output format

```
## findings — <persona>
- [high] <what's broken> — repro: <exact clicks> — evidence: <screenshot/console>
- [med]  ...
- [low]  ...
## what worked: <3-5 bullets>
## console errors: none|<list>
```

Rules for evaluators: write screenshots to `web/ui/shots/audit-<persona>-*.png`,
actually click — never judge from markup alone, re-check selectors in the real
components (`Select` = `.vsel`, options `.sel-pop .sel-it`, modal `.m-card`),
and report real defects only (no style opinions unless unreadable/broken).
