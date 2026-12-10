# ADR-003: Sandboxed web front ends plus supervised providers, iCUE shim on top

- Status: Accepted
- Date: 2026-12-10
- Changes: `add-plugin-platform`, `add-icue-widget-compat`

## Context
- Many tiles must run cheaply, and third-party code must not get the app's privileges.
- The user wants iCUE widgets usable directly, and a core that makes new plugins easy.

## Decision
- Front ends are HTML in sandboxed iframes (opaque origin, CSP without network) inside one stage renderer, talking through MessagePorts. The host enforces declared permissions.
- Back ends are optional provider processes, supervised by the agent in systemd user scopes, publishing to an ACL'd topic bus.
- Secrets live in the Secret Service. Front ends can't read them, and the host injects them for permitted fetches.
- The iCUE compatibility shim maps iCUE globals, property meta tags and data-provider objects onto bridge v1.

## Alternatives considered
| Option | Why rejected |
|---|---|
| One BrowserWindow or WebContentsView per plugin | Strong isolation, but about 60 to 100 MB per tile; too costly on a 9-tile page |
| Plugins as Node modules in main | No isolation; one bad plugin owns the user |
| WASM-only plugins | Hostile to authors; no DOM; iCUE compatibility impossible |
| Providers inside the agent as shared libraries | A crash takes the agent down, and touch with it |

## Consequences
- Memory stays bounded. Authoring stays plain web tech. Crashes are isolated.
- Chromium's process model for sandboxed iframes must be measured (R8). If they share a process, isolation relies on the origin sandbox and CSP, which is acceptable with the permission broker.
- A shared UI kit is required for visual consistency (ADR-005).
