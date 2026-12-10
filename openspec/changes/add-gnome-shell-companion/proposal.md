# Change: EdgeLine Shell Companion GNOME extension (M1b)

## Why
GNOME 50 on Ubuntu 26.04 is Wayland-only. Several things EdgeLine needs are reserved for the compositor and can't be done by an ordinary client:
- confining the main mouse pointer away from the Edge (input lock)
- watching the clipboard in the background (Clipboard plugin)
- placing and stacking windows on a chosen monitor (stage placement, Launcher workspaces)
- seeing modifier-key state for a reliable hold fallback (hotkey)

GNOME Shell extensions run inside the compositor and can use `Meta.Barrier`, `Meta.Selection` and the window-management APIs. A small, auditable extension that exposes a narrow D-Bus API is the least-privilege way to get these.

## What Changes
- New GNOME Shell extension `edgeline-companion@edgeline.dev` (GJS, ESM, GNOME 48 to 50).
- D-Bus service `dev.edgeline.Shell1` on the session bus, callable **only** by the EdgeLine agent. The sender is checked against the agent's unique bus name, which the agent registers through a handshake.
- Capabilities:
  - pointer barriers around the Edge monitor
  - clipboard owner-change notifications plus content fetch and set (opt-in, with the password-hint filter)
  - placement of the stage window on the Edge monitor, kept above and hidden from the overview and dock on that monitor
  - window placement for Launcher workspaces
  - modifier-state polling for the hotkey hold fallback
- The agent detects whether the companion is present and reports each capability as available or unavailable. Every feature has a stated degraded behaviour without it.
- Barriers and clipboard watching end when the agent's bus name disappears (fail open).

## Impact
- Affected specs: new capability `shell-companion`
- New code: `shell-extension/` (`extension.js`, `dbus.js`, `barriers.js`, `clipboard.js`, `windows.js`, `metadata.json`, `schemas/`)
- Agent: `core/ShellCompanion.*` (D-Bus client, capability discovery)
- Packaging: the extension ships in the `.deb` under `/usr/share/gnome-shell/extensions/`. The user enables it from the app (via `gnome-extensions enable`) after an explanation screen.
- ADR: `planning/decisions/ADR-004-gnome-shell-companion.md`
