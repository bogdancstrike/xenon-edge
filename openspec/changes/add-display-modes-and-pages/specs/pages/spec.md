## ADDED Requirements

### Requirement: Multiple pages with their own skin
The system SHALL store an ordered list of pages, each with an id, name, skin, orientation, grid, tiles and an optional input-lock override, and SHALL render the active page with its own skin.

#### Scenario: AC-2.8 Pages persist and migrate
- **WHEN** a user with an existing `panel-prefs.json` (Sage theme, Media page, two hidden tiles) upgrades and restarts twice
- **THEN** the pages "System" and "Media" exist with equivalent skin and visible tiles, and every later edit survives agent and UI restarts

### Requirement: Single writer for page data
The agent SHALL be the only writer of `pages.json`, SHALL write it atomically, and SHALL broadcast a `pages` event after each change.

#### Scenario: Concurrent edits
- **WHEN** the control window renames a page while the stage reorders tiles
- **THEN** both changes are applied in order and the file is never left partially written

### Requirement: Swipe between pages
In Theme mode, a two-finger horizontal swipe on the stage SHALL change to the next or previous page and briefly show page indicator dots.

#### Scenario: Swipe right
- **WHEN** the user swipes right with two fingers on page 2 of 3
- **THEN** page 1 becomes active within 200 ms
