# nightowl design brief

## 1. Product purpose

Self-hosted on-call tool: routes monitoring alerts to the right engineer and escalates until somebody acks.

## 2. Primary user

SRE/DevOps engineer on a small infra team. Reads the alert queue at 3am on a laptop, half-asleep; checks the schedule during the day. Sessions are short and stressed, not exploratory.

## 3. Principles (conflict order)

1. **State is never ambiguous.** An alert's status, owner, and next escalation step must be readable at a glance, wrong-color or hidden-state bugs included. When clarity fights aesthetics, clarity wins.
2. **3am legibility beats noon beauty.** Dark, dense, warm-neutral surfaces; mono for everything machine-shaped; no decoration that costs a photon of contrast.
3. **Keyboard is the primary interface.** Every action reachable without a mouse; shortcuts visible inline, not buried in docs.
4. **Show the data, not the design.** Chrome retreats, one accent only, color is spent on status and nothing else.
5. **Self-hosted means self-contained.** Fonts, icons, assets are bundled — no CDN calls, works airgapped.

## 4. Success metric

Responder lands on the queue, identifies the firing alert and its owner, and acks it — under 60 seconds, one screen, no scrolling, at 3am.

## 5. Out of scope

- Not a monitoring/BI tool — no chart dashboards beyond escalation/MTTR counters
- No realtime multi-cursor collab UI
- No marketing surface inside the app
- No pie/donut/3D charts, ever
- No light theme in v0 (see constraints)

## 6. Learned constraints

- **2026-11-14** — Dark theme only for v0; light remap deferred. *Why:* ship faster; semantic tokens are still mandatory so light lands cleanly later, not an inversion hack.
- **2026-11-14** — Accent is indigo (~oklch hue 285). *Why:* red/amber/green are owned by alert semantics; indigo reads "night" without colliding.
- **2026-11-14** — IBM Plex Sans + Plex Mono, bundled as woff2. *Why:* self-hosted installs must not phone home to font CDNs.
