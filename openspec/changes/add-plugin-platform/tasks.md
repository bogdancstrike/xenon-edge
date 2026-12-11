# Tasks: add-plugin-platform (M4)

## 1. Packaging and registry
- [x] 1.1 `plugin-manifest-v1.schema.json` plus a validator. *Done in JS (`ui/plugin-host/manifest.js`), shared by the app and the SDK CLI; the agent does not need it while the registry lives in the UI (see design: Phase 1).*
- [x] 1.2 `PluginRegistry`: install from folder, `.edgeplugin`, `.zip` or `.icuewidget`, verify (schema, size, paths), enable, disable, uninstall, index, hot reload. *minisign signatures not yet.*
- [x] 1.3 `edgeline-plugin://` protocol handler: read-only, path traversal and symlink escapes blocked, MIME types, CSP per plugin (AC-4.2)

## 2. Front-end sandbox and bridge
- [x] 2.1 Tile iframe factory with sandbox flags and CSP headers set by the protocol handler; frames survive the stage's redraws
- [x] 2.2 MessagePort bridge with per-tile rate limit (50/s) and grant checks on both sides
- [x] 2.3 Bridge v1 surface (`ui/plugin-kit/bridge.js`). *`keyboard()` and the TypeScript types package not yet.*
- [x] 2.4 Host-mediated `fetch` with url permission, secret injection, 2 MB cap, 15 s timeout, no redirects followed
- [x] 2.5 `openExternal` confirmation (native dialog with the full URL), then `shell.openExternal`

## 3. Agent: bus, supervisor, permissions
- [ ] 3.1 `ProviderBus`: topics, ACL, last-value cache, rate classes, per-connection subscriptions
- [ ] 3.2 `ProviderSupervisor`: systemd-run scope spawn, token on fd 3, restart and backoff, give-up, watchdog (AC-4.4, AC-4.5)
- [~] 3.3 Install-time approval per permission and revoke with immediate effect (AC-4.3) in the UI registry. *Runtime prompts for undeclared requests not yet: they are refused and logged.*
- [~] 3.4 Secrets encrypted with Electron safeStorage (key held by libsecret / GNOME Keyring), set/has/clear only, injected host-side (AC-4.6). *A direct libsecret schema is for when providers need them.*
- [~] 3.5 Tile storage with quotas (1 MB, up to 50 MB with a permission), JSON per plugin in the UI's data folder. *SQLite later if needed.*

## 4. Governance
- [~] 4.1 Probe in the bridge: heartbeat and long tasks. *rAF rate and memory not yet.*
- [x] 4.2 Busy-plugin detection (no heartbeat for 5 s) shows a banner with Reload and Turn off plugin; plugin frames are out-of-process, so the stage stays responsive (AC-4.5, tested with a busy loop)
- [x] 4.3 Plugins page in the control window: import (file, folder, drop), review sheet, permissions with revoke, logs, version, enable/disable, remove. *CPU and RSS per plugin not yet.*

## 5. SDK
- [~] 5.1 Template `basic` (`edgeline-plugin new`) and the bundled System Pulse example. *Provider templates wait for providers.*
- [x] 5.2 `edgeline-plugin new|dev|validate|pack|install|list` (`/usr/bin/edgeline-plugin`). `dev` links the folder and the app hot-reloads its tiles (~0.3 s measured) (AC-4.1). *Logs are on the Plugins page.*
- [~] 5.3 SDK docs in the app (Documentation > Writing a plugin): quick start, manifest, bridge reference, permissions, sandbox rules. *Provider protocol waits for providers.*

## 6. Security tests
- [x] 6.1 Hostile fixture plugin (`ui/test/fixtures/hostile`): fetch, WebSocket, WebRTC (also from a child frame), image beacon, parent access, window.open, cross-plugin script, protocol traversal, cookies, undeclared topic and action, bridge fetch, secrets: all blocked on the real panel window (AC-4.2)
- [ ] 6.2 Fuzz the bridge message validator and the provider protocol parser
