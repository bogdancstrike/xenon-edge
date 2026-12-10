## ADDED Requirements

### Requirement: One-touch app launch
The deck SHALL launch XDG desktop applications with one tap, each in its own systemd user scope so the application is not a child of the agent.

#### Scenario: AC-5.3.1 App outlives the agent
- **WHEN** an app is launched from the deck and the agent is restarted
- **THEN** the app keeps running and the key's running-state ring is restored after the agent returns

### Requirement: Confirmed macros only
Every script, shortcut and workspace key SHALL store a content hash. A key whose content was imported, or changed outside the deck editor, SHALL NOT run until the user confirms it on a sheet that shows the exact command and arguments.

#### Scenario: AC-5.3.2 Tampered key refused
- **WHEN** `deck.json` is edited externally to change a script key's command
- **THEN** tapping the key shows the confirmation sheet with the new command instead of running it

### Requirement: Keyboard shortcuts on Wayland
The deck SHALL send keyboard shortcuts through the RemoteDesktop portal with libei, keep the portal's restore token so the user approves once, and mark shortcut keys unavailable, with the reason, where the portal is missing.

#### Scenario: AC-5.3.3 Shortcut after one approval
- **WHEN** the user approves the remote-desktop prompt once and later taps a Ctrl+Shift+T key on GNOME 50
- **THEN** the focused application receives Ctrl+Shift+T and no further prompt appears after a reboot

### Requirement: Script execution limits
Scripts SHALL run with an argument list (no shell interpolation of user strings), an environment allowlist, a working directory, a timeout that terminates the whole process group, and captured output viewable on the panel.

#### Scenario: AC-5.3.4 Timeout kills children
- **WHEN** a script that spawns a background child exceeds its 5 s timeout
- **THEN** both the script and its child are terminated and the key shows a timeout state with the last output

### Requirement: Workspaces
A workspace key SHALL run an ordered list of launch and script steps, wait for each declared window, and place it on the configured monitor, workspace and rectangle through the GNOME companion. Without the companion, placement SHALL be skipped and reported.

#### Scenario: AC-5.3.5 Dev workspace
- **WHEN** the user taps a workspace that opens an editor, a terminal and a browser on specified monitors
- **THEN** all three open and are placed as configured within 10 seconds
