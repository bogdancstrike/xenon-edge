# Tasks: add-gnome-shell-companion (M1b)

## 1. Extension skeleton
- [ ] 1.1 `metadata.json` (shell-version 48, 49, 50), ESM `extension.js` with clean enable/disable (no leaked signals or barriers)
- [ ] 1.2 D-Bus export of `dev.edgeline.Shell1`. Introspection XML in the repo
- [ ] 1.3 Handshake with the token file and sender check. Unit test with a fake caller (AC-1b.1)
- [ ] 1.4 Watch the agent's bus name and clean up when it vanishes (AC-1b.2)

## 2. Capabilities
- [ ] 2.1 Pointer barriers around the Edge, rebuilt on `monitors-changed` (AC-1b.3)
- [ ] 2.2 Clipboard watch: owner-changed signal, sensitive flag, Get and Set with size caps (AC-1b.4)
- [ ] 2.3 `PlaceStage`: move to the Edge monitor, keep above, stick, exclude from overview and alt-tab (AC-1b.5)
- [ ] 2.4 `PlaceWindow` for workspaces (used by the launcher-deck change)
- [ ] 2.5 `GetModifiers`

## 3. Agent side
- [ ] 3.1 `ShellCompanion` client: discovery, capability list, reconnect when the extension reloads
- [ ] 3.2 `shell.state` RPC and event: `{present, version, capabilities[], enabled}`
- [ ] 3.3 Settings UI: "Install and enable GNOME companion" flow. It explains each capability and runs `gnome-extensions enable`. Say plainly that a log-out may be needed on first install under Wayland

## 4. Verification
- [ ] 4.1 Nested Mutter test (`mutter --nested` or `gnome-shell --devkit`) in CI for barriers and clipboard
- [ ] 4.2 Manual: dual-monitor barrier test with the Edge above, below, left and right (AC-1b.3)
- [ ] 4.3 Leak check: enable and disable 50 times, then compare `gnome-shell` RSS and signal counts
