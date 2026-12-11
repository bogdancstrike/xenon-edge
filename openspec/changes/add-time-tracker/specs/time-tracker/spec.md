## ADDED Requirements

### Requirement: Focused app on Wayland
The system SHALL ship a GNOME Shell extension that exports `dev.edgeline.Shell1` at `/dev/edgeline/Shell` with `GetFocus()` and a `FocusChanged` signal carrying the focused app's id, name, WM class and whether it runs under XWayland, and SHALL NOT expose window titles or contents.

#### Scenario: AC-5.14.1 A native Wayland app takes focus
- **WHEN** GNOME Calculator (a Wayland client) takes focus with the extension enabled
- **THEN** `FocusChanged` is emitted with `appId` `org.gnome.Calculator.desktop` and `xwayland` false within half a second

### Requirement: Time counted per app
The agent SHALL count, per day and per app, the seconds an app has focus while the user is present, SHALL NOT count while the screen is locked, and SHALL take back the time credited since the last input once the idle limit is reached.

#### Scenario: AC-5.14.2 Walking away
- **WHEN** an app keeps focus but no input arrives for the idle limit (5 minutes by default)
- **THEN** the app's time for the day equals the time up to the last input, within one 5 s step, and stops growing until input returns

#### Scenario: AC-5.14.3 Locked screen
- **WHEN** the screen is locked
- **THEN** no time is added and `activity.get` reports `current.locked: true`

#### Scenario: AC-5.14.4 History
- **WHEN** a client calls `activity.get {days: 7}`
- **THEN** it gets seven days oldest first, each with a total and apps sorted by time, and days older than 60 are dropped from the store

### Requirement: Time Tracker widget
The UI SHALL offer a Time Tracker widget that sorts apps into Development, Browsers, Games, Communication, Design and Other (with the user's own overrides), and shows today's split, the week, top apps, the app in focus and an optional daily goal, choosing a layout that fits the tile.

#### Scenario: AC-5.14.5 Categories
- **WHEN** the day contains VS Code, Firefox, a Steam game, Discord and GIMP
- **THEN** they are counted as Development, Browsers, Games, Communication and Design, and a line `nautilus = design` moves Files to Design

#### Scenario: AC-5.14.6 Partial view is explained
- **WHEN** the companion is not running and only the X11 watcher is used
- **THEN** the tile says only XWayland apps are seen and offers to turn the companion on
