## ADDED Requirements

### Requirement: Theme and Desktop modes
The agent SHALL maintain a mode of either `theme` or `desktop`. Entering Theme mode SHALL show the stage, then grab touch, then apply input lock. Leaving it SHALL remove input lock, release touch, then hide the stage. The current mode SHALL be broadcast as a `mode` event.

#### Scenario: AC-2.1 Reliable toggling
- **WHEN** the mode is toggled 50 times in a row through the hotkey tap
- **THEN** every toggle completes, the stage visibility is correct after each one, the touch grab state matches the mode every time, and the change is visible within 150 ms of key release

#### Scenario: Startup mode policy
- **WHEN** the policy is "last" and the user logs in after leaving EdgeLine in Theme mode
- **THEN** EdgeLine starts in Theme mode on the last active page

### Requirement: Input lock while a theme is shown
The system SHALL provide an input-lock setting, global with a per-page override. In Theme mode with input lock on, touch SHALL be owned by the agent and the main mouse SHALL be kept out of the Edge with pointer barriers when the GNOME companion is available. Otherwise mouse clicks on the stage SHALL be ignored. The settings UI SHALL state which of the two is in effect.

#### Scenario: AC-2.7 Mouse kept out with companion
- **WHEN** input lock is on, the page is shown in Theme mode, and the companion is enabled
- **THEN** the pointer cannot enter the Edge from any adjacent monitor

#### Scenario: Degraded without companion
- **WHEN** input lock is on and the companion is not enabled
- **THEN** clicks on the stage have no effect and the settings UI reads "mouse not confined"

#### Scenario: Lock off
- **WHEN** input lock is off in Theme mode
- **THEN** the mouse can enter the Edge and click plugin controls

### Requirement: Mode toggle in the control window
The control window's Themes/Pages tab SHALL contain a Theme mode / Desktop mode toggle and an input-lock toggle that reflect and change the agent's state.

#### Scenario: AC-2.12 Toggle reflects hotkey changes
- **WHEN** the user switches to Desktop mode with the hotkey while the Themes/Pages tab is open
- **THEN** the toggle shows Desktop within 200 ms without a reload

### Requirement: Single stage window
The UI SHALL render everything shown on the Edge in one stage window, including tiles, page picker, ripple, on-screen keyboard and calibration. The stage SHALL never take keyboard focus.

#### Scenario: AC-2.9 One renderer on the Edge
- **WHEN** EdgeLine is in Theme mode with ripple enabled and calibration started
- **THEN** exactly one renderer process belongs to windows on the Edge

#### Scenario: AC-2.10 Fast re-show
- **WHEN** the mode changes from Desktop to Theme
- **THEN** the stage is fully painted within 150 ms, without reloading plugins

### Requirement: Touch delivered to plugins
The UI SHALL translate agent-owned single-contact touches on the stage into pointer input for the element under the contact (tap to click, drag to drag or scroll with momentum, long press to a host long-press event) and SHALL route multi-contact gestures to the host unless a plugin holds the `touch.raw` permission.

#### Scenario: AC-2.11 Tap reaches a plugin button
- **WHEN** the user taps a button in a plugin tile 100 times while its values update every 250 ms
- **THEN** 100 clicks are received by the plugin
