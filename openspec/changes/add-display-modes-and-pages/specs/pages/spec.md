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

### Requirement: Page template gallery
The system SHALL ship at least ten preconfigured page templates, and the user SHALL be able to add any of them as a new page. Templates are read-only. Adding one copies it into the user's own pages, where it can be edited freely. A template whose plugin is not installed or not yet available SHALL show that tile as a placeholder naming the missing plugin, never as an empty gap. Bundled templates: Command Center (system and media overview), System Monitor, Media & Music, Gaming (stats, Discord voice, Steam), Streaming, Coding & AI (AI usage rings, agent sessions, approvals), Productivity (tasks, calendar, clock), Discord Focus, Macro Deck, Minimal Clock, Ambient (clock, weather, background art), and Night (dimmed, large clock).

#### Scenario: AC-2.13 Add a page from a template
- **WHEN** the user opens the page picker's gallery and adds "Gaming"
- **THEN** a new page named "Gaming" appears in the page list with the template's skin, grid and tiles, and becomes active

#### Scenario: AC-2.14 Templates cover at least ten layouts
- **WHEN** the gallery is opened on a fresh install
- **THEN** at least ten templates are listed, each with a live thumbnail at the current orientation

### Requirement: User-defined pages
The user SHALL be able to create a blank page, duplicate, rename, reorder and delete pages, and configure each page's skin, grid, tiles, tile settings and input-lock override. Deleting the last page SHALL be refused.

#### Scenario: AC-2.15 Create and configure a personal page
- **WHEN** the user creates a blank page named "My Desk", places a clock and a System Stats tile, sets the Ember skin and restarts the app
- **THEN** "My Desk" is restored with those tiles, sizes, settings and skin

#### Scenario: Duplicate before editing
- **WHEN** the user duplicates "Gaming" and edits the copy
- **THEN** the original "Gaming" page is unchanged
