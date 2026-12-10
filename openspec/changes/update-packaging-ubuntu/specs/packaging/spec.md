## ADDED Requirements

### Requirement: One-step install on Ubuntu 26.04
Installing the `.deb` on Ubuntu 26.04 SHALL set up udev rules, the AppArmor profile, the agent's systemd user unit, the GNOME companion files and the first-party plugins, with no manual steps other than adding the user to the `i2c` group and logging out once.

#### Scenario: AC-6.1 Clean VM
- **WHEN** the package is installed on a fresh Ubuntu 26.04 VM and the user logs out and in
- **THEN** the UI starts with its sandbox enabled (no AppArmor denial), the agent runs as a user service, and `edgeline doctor` reports no errors other than missing hardware

### Requirement: Agent lifecycle under systemd
The agent SHALL be started by the user session through its systemd user unit, and the UI SHALL NOT spawn its own agent when the unit is installed.

#### Scenario: AC-6.2 UI closed, panel still driven
- **WHEN** the UI is quit while in Theme mode
- **THEN** the agent keeps running and touch remains owned until the mode is changed through the CLI or the UI is reopened

### Requirement: Guided first run
The first launch SHALL walk the user through permissions, the companion, hotkey approval, conflict check, Edge identification and calibration, and every step SHALL be skippable and revisitable in Settings.

#### Scenario: AC-6.3 Wizard completes
- **WHEN** a new user completes the first-run wizard on Ubuntu 26.04
- **THEN** Theme mode, the hotkey tap and hold, touch ownership and input lock all work without opening a terminal

### Requirement: Self-diagnosis
`edgeline doctor` SHALL check device access, udev tags, AppArmor, the agent unit, the companion, the portal back ends, the Edge identity and plugin health, and SHALL print a fix for each failure.

#### Scenario: AC-6.4 Missing udev tag
- **WHEN** the touch rule is not applied
- **THEN** doctor reports the event node lacks access and prints the exact command to fix it

### Requirement: Upgrade from upstream
Upgrading from upstream 0.7.x SHALL preserve settings, picture profiles, rules, calibration and dashboard preferences.

#### Scenario: AC-6.5 Profiles preserved
- **WHEN** a 0.7.0 install with three profiles and a custom User theme is upgraded
- **THEN** all three profiles apply correctly and the User theme exists as a skin
