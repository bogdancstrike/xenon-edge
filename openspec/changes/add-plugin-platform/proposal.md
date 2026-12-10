# Change: Plugin platform (M4)

## Why
Adding a widget today means editing the core renderer, and anything a widget can run, it runs with the full privileges of the app. A reliable core is needed: easy to extend, safe to install third-party code into, and cheap to run with many tiles. The eight planned plugins and iCUE compatibility all build on it.

## What Changes
- **Plugin package**: a folder or `.edgeplugin` zip with `manifest.json`, a front end (HTML/JS/CSS) and an optional provider executable.
- **Front-end sandbox**: each tile is an `<iframe sandbox="allow-scripts">` with an opaque origin, served from `edgeline-plugin://<id>/`, with CSP `default-src 'self' edgeline-plugin://kit; connect-src 'none'`. It talks to the host only through a dedicated `MessagePort`.
- **Bridge API v1** (`window.edgeline` injected into the tile): `subscribe`, `call`, `props`, `theme`, `slot`, `visible`, `storage`, `fetch` (host-mediated, permission-checked), `secrets` (presence and set only, never read back), `keyboard`, `toast`, `openExternal` (with confirmation).
- **Provider bus** in the agent: topics `<namespace>.<name>`. Providers are separate processes with per-process tokens and topic ACLs. They are supervised (restart with backoff) and rate-controlled (foreground or background).
- **Permissions**: declared in the manifest and approved at install. Undeclared requests prompt at runtime. Revocable at any time. Types: `topic`, `action`, `url` (domain, optional port), `localhost` (port), `file`, `folder`, `exec` (exact command template), `input.inject`, `touch.raw`, `clipboard`, `notifications`, `secrets`.
- **Secrets**: tokens are stored in the Secret Service (libsecret / GNOME Keyring), keyed by plugin id and tile. Plugins can set and test secrets but never read them back. Providers receive them through a file descriptor at spawn.
- **Storage**: per-tile key-value store in the agent, with quotas (1 MB default, 50 MB with a permission).
- **Resource governance**: a per-tile performance probe (long tasks, frame rate, memory), a busy-plugin detector with a disable offer, and a per-provider CPU and RSS watchdog.
- **SDK CLI**: `edgeline plugin new | dev | validate | pack | install | logs`, with hot reload into the running stage.

## Impact
- Affected specs: new `plugin-platform`, new `plugin-sdk`
- New code: agent `plugins/` (Registry, Supervisor, Bus, Permissions, Secrets, Storage); UI `main/plugin-protocol.js`, `renderer/stage/host-bridge.*`; `sdk/` (templates, CLI, TypeScript types `@edgeline/plugin-api`)
- Depends on: `add-design-system` (kit and tokens), `add-display-modes-and-pages` (stage)
- ADR: `planning/decisions/ADR-003-plugin-platform.md`, `ADR-006-secrets.md`
