# Change: Codenotch plugin (M5.9)

## Why
The product owner's own GNOME extension, Codenotch for Ubuntu
(`~/workspace/dev/codenotch-ubuntu`, github.com/bogdancstrike/codenotch-ubuntu, MIT), shows
AI allowance rings (Claude, Codex, Cursor, Antigravity, GLM, Grok, OpenCode and custom
providers), running sessions, auto-continue, usage history and a set of desktop widgets
(clock, date, weather, battery, system meters and more), with its own visual identity: a
black silhouette, 44-unit rings, spring motion and hover cards. The owner wants the same
features and design on the Edge as a first-party plugin, alongside the extension.

## What Changes
- A `codenotch` plugin: the iframe UI reuses Codenotch's `render.js` (no GNOME imports;
  cairo-style drawing through a canvas adapter) for rings, widgets, dividers and cards,
  laid out along the Edge's long axis. Hover cards become tap cards.
- A provider that runs the existing Python worker (`codenotch.worker`) with its
  settings, cache and lock, and republishes its JSON snapshot on the provider bus. No
  second implementation of provider adapters: one backend for the extension and the plugin.
- Plugin permissions: `exec:codenotch-worker`, `fs:read` on the CLI credential paths the
  worker already uses, and `net` only to the provider hosts and Open-Meteo.
- Sizes S (rings only), M (rings plus clock and weather), L (plus system meters), XL (plus
  history chart and the session list with auto-continue controls).
- Settings: the worker's own settings, edited through the plugin settings panel. The
  extension and the plugin share one settings file, so a change in one appears in both.

## Impact
- Affected specs: `plugin-codenotch` (ADDED)
- Depends on M4 `add-plugin-platform`. Overlaps with M5.7 (AI and Agent Monitor): the
  Codenotch plugin covers allowances and sessions; M5.7 keeps approvals, inference metrics
  and agent activity. They can sit on one page.
- Licence: Codenotch is MIT. EdgeLine is GPL-3.0; vendoring `render.js` under MIT is compatible.
