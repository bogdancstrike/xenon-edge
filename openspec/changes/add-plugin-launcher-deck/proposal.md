# Change: Smart Launcher & Macro Deck plugin (M5.3)

## Why
A touch deck that launches apps, runs scripts, sends shortcuts and opens whole workspaces is the main productivity reason to own a touchscreen strip. On Ubuntu 26.04 (Wayland) the usual X11 tricks (`xdotool`, `wmctrl`) don't work, so this has to be built on portals and the companion.

## What Changes
- Plugin `dev.edgeline.launcher-deck` with a provider in the agent (`deck.*`).
- Key types:
  - **App**: launches an XDG `.desktop` entry
  - **Script**: bash, python3, or pwsh if installed; argv list, working directory, timeout, captured output
  - **Shortcut**: synthetic key combo through the RemoteDesktop portal with libei
  - **URL**: through the OpenURI portal, with confirmation for new domains
  - **Workspace**: an ordered sequence of App and Script steps, each with an optional wait-for-window and placement (monitor, workspace, rectangle) through the companion
  - **Multi-action**: a sequence with delays
  - **Toggle**: two states with an icon swap, for example mic mute through the audio provider
- Apps are launched in their own systemd user scope (`systemd-run --user --scope --unit=app-edgeline-<id>`), so they are never children of the agent.
- Security: macros live in `~/.config/edgeline/deck.json` (0600). Each key stores a content hash. An imported or externally edited key must be confirmed (showing the exact command) before it runs. Third-party plugins cannot create deck keys.
- Layouts: S (1 key), M (2x2), L (4x2 or 3x3), XL (8x3 with folders and pages). Keys use icons from the icon theme or uploaded images, with a label, a colour and a running-state ring.

## Impact
- Affected specs: new `plugin-launcher-deck`
- Code: `agent/src/providers/deck/*` (DesktopEntries, Runner, PortalInput, Workspaces), `plugins/launcher-deck/*`
- Depends on: `add-plugin-platform`, `add-gnome-shell-companion` (placement), `add-design-system`

## Starting point
The owner's own iCUE widget `plugins/icue-widgets/launcher/` (widget + companion service) is the starting code for this plugin: port it to the plugin platform and to Ubuntu, keep its features, and make it more customisable. See `plugins/README.md`.
