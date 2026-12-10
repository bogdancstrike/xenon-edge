# Change: Theme/Desktop modes, the Alt+` tap/hold hotkey, pages and the stage (M2)

## Why
The Edge should switch instantly between a touch-first panel (Theme mode) and an ordinary monitor (Desktop mode). It should hold several pages, each with its own theme, and let the user block the mouse from the panel while a theme is on. Today the dashboard is a separate window toggled from the control app. The panel has no page switcher. Ripple and calibration open extra full-screen renderers, and there is no input lock.

## What Changes
- Mode state machine in the agent: `theme` | `desktop`, with `mode.get`, `mode.set`, `mode.toggle` and a `mode` event. Theme mode grabs touch (from M1) and, if enabled, confines the mouse (from M1b).
- Hotkey engine in the agent with **tap / hold** semantics on one combo (default `Alt+grave`, configurable):
  - tap (released before the hold threshold, default 1500 ms) toggles the mode
  - hold opens the page picker on the Edge; while the modifier stays held, each further press of the key advances the selection; releasing the modifier commits; Esc cancels; tapping a page selects it
- Hotkey back ends by tier:
  - GlobalShortcuts portal (`Activated`/`Deactivated`) on GNOME 48+ and KDE
  - companion `GetModifiers` polling if `Deactivated` is not delivered
  - `XGrabKey` on X11 Tier 3
  - CLI `edgeline hotkey down|up`, `edgeline mode toggle`, `edgeline pages menu` everywhere
- Conflict detection for GNOME's `switch-group` binding (Alt+`), with a rebind offer.
- Pages model (`pages.json`): ordered pages, each with its own theme, grid, tiles and input-lock override. Migrated from `panel-prefs.json`.
- A single **stage** window replaces the dashboard, ripple and calibration windows. It runs through Xwayland (`--ozone-platform=x11`) so it can be positioned, and the companion's `PlaceStage` is used when available.
- Touch to DOM: the agent's contacts are delivered to the stage. The host turns taps and drags into synthetic mouse and wheel input on the stage's webContents. Pinch and swipe are routed to the host (page change, picker) or to the plugin that claims them.
- Two-finger horizontal swipe changes page. Page dots are shown briefly on change.
- **BREAKING:** the `dashboard` IPC and window are replaced by `stage`. The tray "Dashboard on panel" item becomes "Theme mode".

## Impact
- Affected specs: new `display-modes`, new `hotkeys`, new `pages`. `panel-dashboard` MODIFIED.
- Affected code: agent `core/ModeController.*`, `core/Hotkeys/*` (PortalBackend, X11Backend, CompanionPollBackend), `core/Pages.*`; UI `main.js` (stage lifecycle), `renderer/stage/*`, `renderer/picker/*`; CLI subcommands
- ADR: `planning/decisions/ADR-002-modes-and-hotkey.md`
