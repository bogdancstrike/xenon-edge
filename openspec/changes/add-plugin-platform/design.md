# Design: add-plugin-platform

## Component view

```
Stage renderer (one process)
 ├─ Host shell (trusted): grid, overlays, gesture routing, permission prompts
 └─ Tile iframes (untrusted, opaque origin, CSP connect-src 'none')
        │ MessagePort (structured clone, schema-validated)
Electron main (trusted relay)
 ├─ edgeline-plugin:// protocol (serves package files read-only, kit, shims)
 ├─ PermissionBroker (UI prompts, decisions persisted in the agent)
 └─ socket client → agent
Agent
 ├─ PluginRegistry   (install, verify, enable/disable, index)
 ├─ ProviderSupervisor (spawn with systemd-run --user --scope, token, restart/backoff, watchdog)
 ├─ ProviderBus      (topics, ACL, last-value cache, rate classes)
 ├─ SecretsStore     (libsecret)
 └─ TileStorage      (sqlite per user, quotas)
```

## Manifest (v1)

```jsonc
{
  "$schema": "https://edgeline.dev/schemas/plugin-manifest-v1.json",
  "id": "dev.edgeline.task-board",          // reverse-DNS, [a-z0-9.-]
  "name": "Task Board", "version": "1.0.0", "api": "1", "kit": "1",
  "author": "EdgeLine", "license": "GPL-3.0-or-later",
  "category": "productivity",               // system|media|productivity|social|gaming|dev|tools
  "entry": "index.html",
  "icon": "resources/icon.svg",
  "slots": { "landscape": ["S","M","L","XL"], "portrait": ["M","L"] },
  "provider": { "exec": "provider/task-board", "args": [], "restart": "on-failure",
                "rate": { "foreground": 30000, "background": 300000 } },
  "publishes": ["tasks.*"], "subscribes": ["tasks.*"],
  "permissions": [
    { "type": "url", "domain": "api.todoist.com" },
    { "type": "secrets", "name": "todoist-token" },
    { "type": "action", "name": "tasks.complete" }
  ],
  "props": [
    { "key": "view", "type": "enum", "values": ["today","upcoming","custom"], "default": "today" },
    { "key": "refreshSec", "type": "int", "min": 30, "max": 3600, "default": 120 }
  ],
  "i18n": { "default": "en", "files": { "en": "i18n/en.json", "ro": "i18n/ro.json" } }
}
```

## Bridge v1 (TypeScript)

```ts
export interface EdgeLine {
  readonly api: '1';
  subscribe<T>(topic: string, cb: (v: T) => void): () => void;
  call<T>(action: string, params?: Record<string, unknown>): Promise<T>;
  props(): Record<string, unknown>; onProps(cb: (p: Record<string, unknown>) => void): void;
  theme(): Record<string, string>; onTheme(cb: (t: Record<string, string>) => void): void;
  slot(): { size: 'S'|'M'|'L'|'XL'; orientation: 'landscape'|'portrait'; w: number; h: number };
  onSlot(cb: (s: ReturnType<EdgeLine['slot']>) => void): void;
  visible(): boolean; onVisibility(cb: (v: boolean) => void): void;
  storage: { get<T>(k: string): Promise<T|undefined>; set(k: string, v: unknown): Promise<void>; del(k: string): Promise<void> };
  fetch(url: string, init?: { method?: string; headers?: Record<string,string>; body?: string; secret?: string }): Promise<{ status: number; headers: Record<string,string>; body: string }>;
  secrets: { has(name: string): Promise<boolean>; set(name: string, value: string): Promise<void>; clear(name: string): Promise<void> };
  keyboard(opts?: { placeholder?: string; mode?: 'text'|'numeric'; initial?: string }): Promise<string|null>;
  toast(msg: string, opts?: { undo?: () => void; timeoutMs?: number }): void;
  openExternal(url: string): Promise<boolean>;     // host shows the URL and asks
}
```

`fetch` with `secret` makes the host inject the secret (for example `Authorization: Bearer <token>`) on the host side, so the plugin never sees the token. The host enforces the `url` permission, a 2 MB response cap and a 15 s timeout.

## Provider protocol
- Spawned with an environment containing `EDGELINE_PROVIDER_SOCKET` (a dedicated socket path) and `EDGELINE_PROVIDER_TOKEN` passed as file descriptor 3. Secrets are passed on demand through `secrets.get` over the provider socket (providers, unlike front ends, may read secrets they declared).
- Messages: `publish {topic, data, ttlMs?}`, `rpc.register {action}`, `rpc.reply`, `log`. The bus rejects topics outside `publishes`.
- Rate classes: the bus tells providers `rate.set {class: foreground|background|paused}` based on tile visibility and the mode.
- Supervision: restart on exit with backoff 1, 2, 4, 8, then 30 s max; give up after 10 crashes in 10 minutes and show the error state. Watchdog: CPU over 20% of a core for 30 s, or RSS over the declared limit (default 150 MB), leads to a warning, then a kill.
- Isolation: each provider runs under `systemd-run --user --scope --property=MemoryMax=...`, so limits are enforced by cgroups. Launched apps (Launcher) likewise do not live under the agent.

## Permission UX
- At install: a sheet lists every permission in plain words with its concrete resource (for example "Connect to api.todoist.com", "Run: /usr/bin/obs").
- At runtime, for an undeclared request: a modal on the stage with Allow once, Always allow and Deny. The decision is stored in the agent.
- The control window has a Plugins page with per-plugin permissions, revoke, logs, resource usage, version and update.

## Package trust
- Unsigned packages from disk are allowed after a warning. `.edgeplugin` packages may carry a minisign signature checked against trusted publisher keys (first party ships one key).
- No code is downloaded at runtime, and the CSP forbids remote scripts.

## Phase 1 (implemented): registry in the Electron main process

The first cut keeps the registry, permissions, storage and secrets in the Electron main process (`ui/plugin-host/`), the only trusted place on the UI side, and gives plugins the agent's data through the stage that already has it. That delivers the front-end sandbox, the bridge, iCUE compatibility and the SDK without a provider bus. The agent pieces (ProviderBus, ProviderSupervisor, a libsecret SecretsStore) come with the first plugin that needs its own process (Discord RPC, Steam); the manifest and bridge stay the same, so plugins written now keep working.

- Frames: `<iframe sandbox="allow-scripts">` at `edgeline-plugin://<id>/<entry>?tile=…&p=<props>`. Chromium puts each plugin origin in its own process, so a busy plugin cannot block the stage.
- CSP per response: scripts, styles, images and fonts from the plugin and `edgeline-plugin://kit` only; `connect-src 'none'` (iCUE widgets: their granted url permissions, as in iCUE); `frame-src`, `worker-src`, `object-src`, `form-action`, `base-uri` none. Windows refuse non-proxied UDP, and the bridge removes the WebRTC constructors.
- Boot data (tile id, settings schema, the tile's stored data) is inlined into the page so iCUE's synchronous `localStorage` reads work.
- Grants are checked in the stage (fast refusal, logged) and again in main for storage, fetch, secrets and openExternal.
