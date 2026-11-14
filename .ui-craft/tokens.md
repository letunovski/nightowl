# nightowl tokens

Three layers. Dark is the only v0 theme — `:root` holds dark values; a light
remap lands later by redefining semantics only. Primitives never change.

Preset: dense-dashboard (CRAFT=7, MOTION=3, DENSITY=9). Strict 4/8 grid.

## Primitives

```css
/* Neutral ramp — cool gray, slight night-blue tint (hue 265) */
--gray-50:  oklch(98%  0.005 265);
--gray-100: oklch(95%  0.007 265);
--gray-200: oklch(90%  0.009 265);
--gray-300: oklch(82%  0.011 265);
--gray-400: oklch(70%  0.013 265);
--gray-500: oklch(58%  0.014 265);
--gray-600: oklch(46%  0.013 265);
--gray-700: oklch(36%  0.012 265);
--gray-800: oklch(26%  0.010 265);
--gray-900: oklch(20%  0.008 265);
--gray-950: oklch(14%  0.006 265);

/* Accent ramp — indigo, hue 285 */
--accent-50:  oklch(97%  0.03 285);
--accent-100: oklch(93%  0.06 285);
--accent-200: oklch(86%  0.10 285);
--accent-300: oklch(78%  0.14 285);
--accent-400: oklch(68%  0.18 285);
--accent-500: oklch(58%  0.20 285);
--accent-600: oklch(48%  0.19 285);
--accent-700: oklch(38%  0.16 285);
--accent-800: oklch(28%  0.12 285);
--accent-900: oklch(20%  0.08 285);
--accent-950: oklch(13%  0.05 285);

/* Semantic bases — subdued, per dense-dashboard preset */
--green:  oklch(60% 0.12 150);  /* ok / resolved */
--amber:  oklch(72% 0.13 75);   /* warning / acknowledged */
--red:    oklch(58% 0.15 25);   /* firing / critical */
--blue:   oklch(62% 0.12 240);  /* info */

/* Spacing — strict 4/8 */
--space-1: 0.25rem;  /* 4 */
--space-2: 0.5rem;   /* 8 */
--space-3: 0.75rem;  /* 12 */
--space-4: 1rem;     /* 16 */
--space-6: 1.5rem;   /* 24 */

/* Type — IBM Plex Sans (UI) + IBM Plex Mono (IDs, timestamps, nums) */
--font-ui:   "IBM Plex Sans", system-ui, sans-serif;
--font-mono: "IBM Plex Mono", ui-monospace, monospace;
--text-xs:   0.75rem;   /* 12 — dense tables */
--text-sm:   0.8125rem; /* 13 — body default */
--text-base: 0.875rem;  /* 14 — emphasized body */
--text-lg:   1.125rem;  /* 18 — page titles */
--text-xl:   1.25rem;   /* 20 — rare display */

/* Radius — varied, never uniform */
--radius-sm: 0.125rem; /* 2  badges, chips */
--radius-md: 0.375rem; /* 6  inputs, buttons */
--radius-lg: 0.625rem; /* 10 cards */
--radius-xl: 0.875rem; /* 14 modals */

/* Motion — micro only */
--duration-instant: 80ms;
--duration-fast:    150ms;
--ease-out: cubic-bezier(0.16, 1, 0.3, 1);

/* Z */
--z-dropdown: 10; --z-sticky: 20; --z-modal: 40; --z-toast: 50; --z-tooltip: 60;
```

## Semantics (dark, in `:root`)

```css
:root {
  color-scheme: dark;

  --surface-canvas:  var(--gray-950);              /* page bg — not pure black */
  --surface-raised:  var(--gray-900);              /* cards, panels */
  --surface-overlay: var(--gray-800);              /* modals, popovers */
  --surface-sunken:  oklch(11% 0.005 265);         /* inset, code blocks */
  --surface-inverse: var(--gray-50);               /* tooltips */

  --text-primary:    var(--gray-50);               /* not #fff — halation */
  --text-secondary:  var(--gray-400);
  --text-tertiary:   var(--gray-600);
  --text-on-accent:  var(--gray-50);
  --text-link:       var(--accent-300);

  --border-subtle:  oklch(100% 0 0 / 0.06);
  --border-default: oklch(100% 0 0 / 0.12);
  --border-strong:  oklch(100% 0 0 / 0.24);
  --border-focus:   var(--accent-400);

  /* Accent — chroma dropped ~10% vs light to prevent burn on dark */
  --accent-bg:        oklch(58% 0.18 285);
  --accent-bg-hover:  oklch(65% 0.18 285);
  --accent-bg-active: oklch(70% 0.18 285);
  --accent-tint:      oklch(58% 0.18 285 / 0.06);  /* selected row */
  --accent-border:    var(--accent-400);

  /* Status — dark-mode values; bgs stay neutral, color on dots/text only */
  --status-ok:      var(--green);
  --status-warn:    var(--amber);
  --status-firing:  oklch(65% 0.16 25);
  --status-info:    var(--blue);
}
```

## Rules

- `tabular-nums` on every numeric column, timestamp, duration. Mono for
  alert IDs, fingerprints, keys — `slashed-zero` where it exists.
- Depth via 1px `--border-default` rings + subtle top-edge highlight,
  never box-shadow (invisible on dark).
- Status = colored dot or text on neutral bg. No filled semantic pills.
- Selected row = `--accent-tint` bg + 2px accent left border.
- Accent budget: ≤5 placements per viewport (primary action, active tab,
  selected state, focus rings, one key indicator).
- Empty state = one-line hint + keyboard shortcut to create.
- Loading = skeleton rows matching column structure, never a bare spinner.
```
