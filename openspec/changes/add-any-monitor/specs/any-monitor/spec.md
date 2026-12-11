## ADDED Requirements

### Requirement: Picture control on any DDC/CI monitor
The system SHALL list every monitor that answers DDC/CI and SHALL let the user choose the one the Picture controls, auto brightness and profiles act on; Automatic SHALL mean the XENEON EDGE when connected, else the first monitor found.

#### Scenario: AC-2b.1 Choosing another monitor
- **WHEN** the user picks a second monitor in the Picture page's Monitor card
- **THEN** within ten seconds the sliders, presets and input list show that monitor's own values, and a change is written to it and not to the Edge

#### Scenario: AC-2b.2 The choice survives a reboot
- **WHEN** the agent restarts and the chosen monitor is on a different i2c bus
- **THEN** the same monitor is driven, found by maker, model and serial

### Requirement: Dashboard on any screen
The system SHALL show the dashboard on the Edge when it is connected and, without one, in a window on the main screen; the user SHALL be able to choose any screen and use it whole, as a 32:9 strip at its top or bottom, or as a normal window.

#### Scenario: AC-2b.3 No Edge
- **WHEN** no XENEON EDGE is connected and the user presses Alt+`
- **THEN** the dashboard opens as a 32:9 window centred on the main screen, the touch stream is not taken, and Home says where the dashboard is

#### Scenario: AC-2b.4 Strip on an ordinary monitor
- **WHEN** the user chooses a 16:9 monitor and "Strip at the bottom"
- **THEN** the dashboard covers the full width of that monitor, above the taskbar, at 32:9 proportions

#### Scenario: AC-2b.5 Other proportions
- **WHEN** the dashboard window is resized to a shape that is not 32:9
- **THEN** tiles keep their proportions and the board is centred with bars around it

### Requirement: Pet on any screen
The pet SHALL be able to live on the dashboard's screen, the main screen or any screen the user picks.

#### Scenario: AC-2b.6 Pet screen
- **WHEN** the user picks a screen for the pet on the Pet page
- **THEN** the pet moves to that screen within two seconds
