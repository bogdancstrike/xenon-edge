# Tasks: add-plugin-platform (M4)

## 1. Packaging and registry
- [ ] 1.1 `plugin-manifest-v1.schema.json` plus a validator (agent C++ and SDK TS share the schema)
- [ ] 1.2 `PluginRegistry`: install from folder or `.edgeplugin`, verify (schema, size, optional minisign), enable, disable, uninstall, index
- [ ] 1.3 `edgeline-plugin://` protocol handler: read-only, path traversal blocked, correct MIME types (AC-4.2)

## 2. Front-end sandbox and bridge
- [ ] 2.1 Tile iframe factory with sandbox flags and CSP headers set by the protocol handler
- [ ] 2.2 MessagePort bridge with message schema validation and per-tile rate limits (call at most 50/s)
- [ ] 2.3 Implement bridge v1 surface (see design). TypeScript types package `@edgeline/plugin-api`
- [ ] 2.4 Host-mediated `fetch` with url permission, secret injection, caps and timeout
- [ ] 2.5 `openExternal` confirmation sheet (shows the full URL). Opens through `xdg-open` via the portal OpenURI

## 3. Agent: bus, supervisor, permissions
- [ ] 3.1 `ProviderBus`: topics, ACL, last-value cache, rate classes, per-connection subscriptions
- [ ] 3.2 `ProviderSupervisor`: systemd-run scope spawn, token on fd 3, restart and backoff, give-up, watchdog (AC-4.4, AC-4.5)
- [ ] 3.3 `PermissionStore` and `PermissionBroker`: install-time approval, runtime prompts, revoke with immediate effect (AC-4.3)
- [ ] 3.4 `SecretsStore` on libsecret, schema `dev.edgeline.Secret` with attributes {plugin, tile, name} (AC-4.6)
- [ ] 3.5 `TileStorage` (SQLite, WAL) with quotas

## 4. Governance
- [ ] 4.1 Per-tile performance probe injected into each iframe: long tasks, rAF rate, `performance.memory` where available
- [ ] 4.2 Busy-plugin detection (long tasks over 200 ms for more than 5 s) leads to a banner with "Disable plugin" (AC-4.5)
- [ ] 4.3 Plugins page in the control window: permissions, logs, CPU and RSS, version, enable/disable

## 5. SDK
- [ ] 5.1 Templates: `basic`, `with-provider-python`, `with-provider-cpp`
- [ ] 5.2 `edgeline plugin new|dev|validate|pack|install|logs`. `dev` hot-reloads into the running stage (AC-4.1)
- [ ] 5.3 SDK docs: quick start, bridge reference, provider protocol, permissions, design guidelines (links DESIGN-LANGUAGE.md)

## 6. Security tests
- [ ] 6.1 Hostile fixture plugins: network escape (fetch, WebSocket, WebRTC, image beacons to remote), parent access, window.open, protocol traversal, undeclared topic and action, exec without permission (AC-4.2)
- [ ] 6.2 Fuzz the bridge message validator and the provider protocol parser
