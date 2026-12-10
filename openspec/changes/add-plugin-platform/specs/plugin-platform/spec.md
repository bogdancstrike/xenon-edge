## ADDED Requirements

### Requirement: Sandboxed plugin front ends
Each plugin tile SHALL run in a sandboxed iframe with an opaque origin and a content security policy that forbids all network connections, and SHALL communicate with the host only through its own message port.

#### Scenario: AC-4.2 Hostile plugin contained
- **WHEN** a test plugin attempts `fetch` to a remote host, a WebSocket, a WebRTC connection, a remote image beacon, `window.top` access, `window.open`, a protocol path traversal, an undeclared topic subscription, and an undeclared action
- **THEN** every attempt fails, nothing leaves the machine, and each violation is logged against the plugin

### Requirement: Declared and revocable permissions
Plugins SHALL declare their permissions in the manifest. The user SHALL approve them at install with each concrete resource named. Undeclared requests SHALL prompt at runtime with allow once, always allow and deny. Any permission SHALL be revocable at any time, with effect on the next request.

#### Scenario: AC-4.3 Revoke while running
- **WHEN** the user revokes `url api.todoist.com` from a running Task Board tile
- **THEN** its next fetch is rejected and the tile shows its error state with the reason

### Requirement: Supervised providers
Plugin providers SHALL run as separate processes in their own systemd user scope with memory limits, publish only to their declared topics, and be restarted with exponential backoff (at most 30 s) after a crash. The supervisor SHALL give up after 10 crashes in 10 minutes and surface an error.

#### Scenario: AC-4.4 Crash isolation
- **WHEN** a provider crashes repeatedly while four other plugins are animating
- **THEN** the affected tile shows "reconnecting", restarts follow the backoff schedule, and the other tiles keep their frame rate within 5%

### Requirement: Busy plugin protection
The host SHALL detect a plugin front end that blocks its thread (long tasks over 200 ms sustained for 5 s) and SHALL offer to disable it, while the rest of the stage stays responsive.

#### Scenario: AC-4.5 Infinite loop
- **WHEN** a test plugin enters a busy loop
- **THEN** within 6 seconds a banner offers to disable it, and taps on other tiles keep working

### Requirement: Secrets kept out of plugins
Plugin credentials SHALL be stored in the Secret Service. Front ends SHALL be able to set, test and clear their declared secrets but SHALL NOT be able to read them back. Host-mediated requests SHALL inject the secret on the host side.

#### Scenario: AC-4.6 Token not readable
- **WHEN** a plugin stores a token and later tries to read it through every bridge method
- **THEN** no bridge method returns the token, and an authorised host-mediated request to the declared domain succeeds

### Requirement: Visibility-driven resource use
The host SHALL tell every tile and provider whether it is visible. Providers SHALL be moved to their background rate when their tiles are hidden or in Desktop mode, and paused when no tile uses them.

#### Scenario: Background rate in Desktop mode
- **WHEN** EdgeLine switches to Desktop mode
- **THEN** within 2 seconds every provider receives `rate.set background` or `paused`, and stage renderer CPU falls below 0.2% of a core
