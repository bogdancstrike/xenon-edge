# Tasks: add-gnome-shell-companion (M1b)

## 1. Extension skeleton
- [ ] 1.1 `metadata.json` (shell-version 48, 49, 50), ESM `extension.js` with clean enable/disable (no leaked signals or barriers)
- [ ] 1.2 D-Bus export of `dev.edgeline.Shell1`. Introspection XML in the repo
- [ ] 1.3 Handshake with the token file and sender check. Unit test with a fake caller (AC-1b.1)
- [x] 1.4 Watch the agent's bus name and clean up when it vanishes (AC-1b.2) (the fence and the cursor guard go with their owner's connection; checked live by `tools/shell-test`)

## 2. Capabilities
- [x] 2.1 Pointer barriers around the Edge, rebuilt on `monitors-changed` (AC-1b.3) (`fence.js`: one barrier per shared stretch of border, on all four sides; `ui/test/shell-fence.test.js`)
- [x] 2.1b Barriers one pixel inside the Edge so a dock or hot edge on the border is hit first; a caught pointer is returned to the neighbour; a pointer on the Edge is moved out when the fence goes up (AC-1b.6, AC-1b.7)
- [x] 2.1c Cursor guard: near the Edge the system cursor is hidden and drawn clipped to its own screen (`cursorGuard.js`) (AC-1b.8)
- [x] 2.1d Dock repair: a dock part that keeps a cached picture is redrawn when its scale changes, so a dock hidden on the Edge's side comes back whole (`dockRepair.js`; `tools/shell-test/run.sh --scenario dock-picture`) (AC-1b.10)
- [ ] 2.2 Clipboard watch: owner-changed signal, sensitive flag, Get and Set with size caps (AC-1b.4)
- [ ] 2.3 `PlaceStage`: move to the Edge monitor, keep above, stick, exclude from overview and alt-tab (AC-1b.5)
- [ ] 2.4 `PlaceWindow` for workspaces (used by the launcher-deck change)
- [ ] 2.5 `GetModifiers`

## 3. Agent side
- [ ] 3.1 `ShellCompanion` client: discovery, capability list, reconnect when the extension reloads
- [ ] 3.2 `shell.state` RPC and event: `{present, version, capabilities[], enabled}`
- [x] 3.2b The agent reads the companion's interface version and does not ask one older than 4 for a fence; `pointer.fence` reports `shellVersion` and `outdated`; Settings and `install.sh` ask for one log out (AC-1b.9)
- [ ] 3.3 Settings UI: "Install and enable GNOME companion" flow. It explains each capability and runs `gnome-extensions enable`. Say plainly that a log-out may be needed on first install under Wayland

## 4. Verification
- [ ] 4.1 Nested Mutter test (`mutter --nested` or `gnome-shell --devkit`) in CI for barriers and clipboard (barriers: `tools/shell-test/run.sh` runs the extension beside the real Ubuntu dock in a headless shell with its own HOME, bus and settings, 15 checks with a virtual pointer; run by hand and before a release, not yet a CI job; clipboard not started)
- [ ] 4.2 Manual: dual-monitor barrier test with the Edge above, below, left and right (AC-1b.3)
- [ ] 4.3 Leak check: enable and disable 50 times, then compare `gnome-shell` RSS and signal counts
