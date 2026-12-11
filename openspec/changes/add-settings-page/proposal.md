# Change: a rich Settings page (M3.4)

## Why
The owner asked for a Settings page with "lots of configurable settings, toggles,
sliders". The old page held a start-on-login switch, the update check, the theme and
three read-only rows.

## What Changes
- Interface settings stored by the UI in `app-prefs.json` (`ui/app-prefs.js` checks every
  value), applied live in every window.
- Appearance: theme, accent colour (eight presets, custom, or the theme's own), interface
  size, compact sidebar, reduce motion.
- Dashboard on the panel: page cycling, dim when idle, night dimming, burn-in shift,
  hide the pointer, tap sound.
- Startup and window: start on login, start in the tray, open the dashboard at start,
  first page, close button (hide or quit).
- Keyboard and monitor, updates, and a backup card: export and import of settings,
  pet, pages and profiles in one JSON file; reset to defaults; open the folder.

## Impact
- `ui/main.js`, `ui/preload.js`, `ui/app-prefs.js`, `ui/renderer/page-settings.js`,
  `app.js`, `dashboard.js`, `styles.css`, `dashboard.css`, `page-docs.js`.
