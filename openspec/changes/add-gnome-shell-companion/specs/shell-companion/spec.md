## ADDED Requirements

### Requirement: Agent-only D-Bus access
The companion extension SHALL expose `dev.edgeline.Shell1` on the session bus and SHALL reject every call from any sender other than the EdgeLine agent that completed the token handshake.

#### Scenario: AC-1b.1 Foreign caller rejected
- **WHEN** a process other than the agent calls `SetClipboardWatch(true)`
- **THEN** the call fails with `AccessDenied` and clipboard watching stays off

### Requirement: Fail-open lifetime
The companion SHALL remove all pointer barriers and stop clipboard watching within 1 second of the agent's bus name disappearing.

#### Scenario: AC-1b.2 Agent crash releases the mouse
- **WHEN** input lock is active and the agent is killed with SIGKILL
- **THEN** within 1 second the mouse pointer can enter the Edge again

### Requirement: Pointer barriers around the Edge
The companion SHALL create pointer barriers along every edge of the Edge monitor that touches another monitor, so the main pointer cannot enter the Edge while barriers are enabled. It SHALL rebuild them when the monitor layout changes.

#### Scenario: AC-1b.3 Barrier in every arrangement
- **WHEN** barriers are enabled and the Edge is placed above, below, left of, or right of the main monitor
- **THEN** in each arrangement the pointer cannot cross into the Edge, and it moves freely once barriers are disabled

### Requirement: Clipboard observation with sensitivity filter
When clipboard watching is enabled, the companion SHALL signal each clipboard owner change with its MIME types and a sensitivity flag. It SHALL serve content only for non-sensitive offers and within the size limits (text 1 MB, image 20 MB).

#### Scenario: AC-1b.4 Password manager copy skipped
- **WHEN** a password manager copies a secret with the `x-kde-passwordManagerHint` MIME type
- **THEN** `ClipboardChanged` reports `sensitive=true` and `GetClipboard` refuses to return the content

### Requirement: Stage placement on the Edge
The companion SHALL move the stage window to the Edge monitor, keep it above other windows on that monitor, and exclude it from the overview, the window switcher and the dock.

#### Scenario: AC-1b.5 Stage stays put
- **WHEN** the stage is shown and the user opens the overview, alt-tabs, and maximises another window on the Edge monitor
- **THEN** the stage remains covering the Edge and never appears in the switcher

### Requirement: Capability reporting
The agent SHALL report whether the companion is installed and enabled, plus its version and capabilities, and every dependent feature SHALL show its degraded behaviour when a capability is missing.

#### Scenario: Companion absent
- **WHEN** the companion is not enabled
- **THEN** `shell.state` reports `present:false` and the input-lock setting reads "Touch blocked; mouse not confined (GNOME companion not enabled)"
