## ADDED Requirements

### Requirement: Interface settings
The system SHALL keep interface settings (accent colour, interface size, compact sidebar, reduced motion, startup and close behaviour, first page) in one file, SHALL reject unknown keys and out-of-range values, and SHALL apply a change in every open window without a restart.

#### Scenario: AC-3.4.1 Accent colour
- **WHEN** the user picks the violet accent on the Settings page
- **THEN** switches, chips, the active sidebar item and highlights turn violet at once, and the choice is still there after a restart

#### Scenario: AC-3.4.2 Bad values
- **WHEN** a settings file or an import holds an accent that is not a #rrggbb colour, a zoom of 999 or an unknown key
- **THEN** the accent keeps its previous value, the zoom is clamped to 160 % and the unknown key is dropped

### Requirement: Dashboard comfort settings
The dashboard SHALL cycle through the running profile's pages at a chosen interval (pausing for a minute after a touch), dim after a chosen idle time until touched, dim between two chosen times at night, shift by a pixel or two every few minutes when burn-in protection is on, hide the pointer when asked and click softly on each tap when asked.

#### Scenario: AC-3.4.3 Dim when idle
- **WHEN** "Dim when idle" is set to 1 minute at 30 % and nothing touches the dashboard for a minute
- **THEN** the dashboard darkens to about 30 %, and a touch brings it back to full brightness

#### Scenario: AC-3.4.4 Page cycling
- **WHEN** "Cycle pages" is set to 5 s
- **THEN** the panel moves to the next page of the running profile every five seconds until it is turned off

### Requirement: Settings backup
The system SHALL export the interface settings, the pet and every page and profile to one JSON file and import such a file back, and SHALL leave plugin data and sign-ins out of the export.

#### Scenario: AC-3.4.5 Export and import
- **WHEN** the user exports settings, changes the accent and a page, then imports the file
- **THEN** the accent and the page are back as they were exported, and no Discord secret is in the file
