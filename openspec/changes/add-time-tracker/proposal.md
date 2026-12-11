# Change: Time Tracker (M5.14)

## Why
The owner asked for a widget that "automatically detects the active application and tracks how much time you spend in development tools, browsers, games, communication applications, design software", with daily and weekly statistics in attractive graphs. On GNOME Wayland an ordinary client cannot see which window has focus (`org.gnome.Shell.Introspect` is restricted), so the agent needs help from inside the shell.

## What Changes
- New GNOME Shell extension `edgeline-companion@edgeline.dev` (`shell-extension/`), shipped in the `.deb`: exports `dev.edgeline.Shell1` (`GetFocus`, `FocusChanged`) with the focused app's desktop id, name, WM class and whether it is XWayland. Never window titles. It changes nothing on the desktop.
- Agent `core/ActivityTracker`: counts seconds per app per day from the companion (or the X11 focus watcher for XWayland apps when the companion is off); stops counting when the screen is locked or after the idle limit (Mutter's IdleMonitor), taking back the stretch since the last input; keeps 60 days in `~/.local/share/edgeline/activity.json`. RPCs `activity.get {days}`, `activity.reset`, `activity.config {idleMinutes}`, `companion.status`, `companion.enable`; event `activity`.
- UI: Time Tracker widget (`widgets-activity.js`): categories (Development, Browsers, Games, Communication, Design, Other) from built-in rules plus the user's own `app = category` lines; today as a donut with a legend, the week as stacked bars, top apps, the app in focus now, a daily goal per category; layouts chosen by tile size (ring, today, stacked, split, full) or fixed (today, week, top apps). A Screen Time page template.

## Impact
- Affected specs: new capability `time-tracker`
- Agent: `src/core/ActivityTracker.*`, `tests/test_activity.cpp`
- UI: `renderer/widgets-activity.js`, `dashboard.js` (`activity` data), `test/activity.test.js`
- Packaging: `/usr/share/gnome-shell/extensions/edgeline-companion@edgeline.dev/`
