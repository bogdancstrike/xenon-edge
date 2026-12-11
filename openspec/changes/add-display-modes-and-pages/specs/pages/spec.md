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

#### Scenario: AC-2.20 The page follows the fingers
- **WHEN** the user drags two or three fingers sideways on the panel and lets go before an eighth of the width without a flick
- **THEN** the page moves with the fingers while they move and springs back to its place, and the active page does not change
- **AND** past that distance (or with a flick) the page slides out, the next page slides in, and the change is animated rather than instant (not animated with Reduce motion)

### Requirement: Edge gestures and quick settings
In Theme mode, a one-finger swipe in from the left edge SHALL go back to the previously shown page and one from the right edge forward again. A swipe down from anywhere along the top edge SHALL open a quick settings sheet that follows the finger; it SHALL have Controls, Media, Dashboards and Xenon-Edge tabs, switching tabs SHALL NOT close it, and a swipe up, a tap outside, the chevron or Escape SHALL close it. Settings SHALL offer a quick settings button in the panel's top-right corner, off by default. A gesture the user bound on the Touch page SHALL take precedence over its built-in meaning.

#### Scenario: AC-2.21 Back from the edge
- **WHEN** the user moves from page A to page B and then swipes in from the left edge
- **THEN** page A is shown again

#### Scenario: AC-2.22 Quick settings from the top
- **WHEN** the user swipes down from the top edge, taps the Xenon-Edge tab and then a switch on it
- **THEN** the sheet opens, the tab changes without closing the sheet, and the switch acts (for example the pet appears on the panel)

#### Scenario: AC-2.23 Quick settings button
- **WHEN** the user turns on Settings › Quick settings button
- **THEN** the dashboard keeps rendering normally and shows a button in its top-right corner that opens the same sheet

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

### Requirement: Canvas pages
A page SHALL have a `layout` of `grid` (default) or `canvas`. A canvas page SHALL place tiles on
an 8 px lattice over the 2560 x 720 panel (`grid` fixed at 320 x 90), SHALL allow tiles to
overlap with later tiles drawn on top, and SHALL still keep every tile inside the panel.
Converting a page between layouts SHALL keep each tile where it was on the glass as nearly as the
target allows, and SHALL report tiles that cannot fit a grid before removing any.

#### Scenario: Overlap allowed on a canvas only
- **GIVEN** two tiles whose rectangles intersect
- **WHEN** they are saved on a canvas page
- **THEN** `pages.set` accepts the document
- **AND** the same tiles on a grid page are refused with "tile b overlaps a"

#### Scenario: Canvas bounds
- **WHEN** a canvas tile would extend past 320 x 90 units
- **THEN** `pages.set` is refused with "does not fit"

### Requirement: Editing is separate from deploying
The layout editor SHALL edit any page without changing which page the panel shows, and SHALL
offer an explicit "Show on panel" action that makes the edited page active.

#### Scenario: Edit without deploying
- **GIVEN** the panel shows page System
- **WHEN** the user selects page Media in the editor and moves a tile
- **THEN** the panel still shows System
- **AND** after "Show on panel" the panel shows Media

### Requirement: Profiles are collections of pages
The pages document SHALL hold `profiles` (at most 16; each `{id, name, enabled, pages[], icon,
color, picture}`) and `profile`, the running one. Paging (`pages.activate {step}`, gestures, the
page menu) SHALL stay inside the running profile; with no running profile that is switched on and
has pages, it SHALL use every page. Unknown and repeated page ids SHALL be dropped on save, and a
switched-off running profile SHALL give way to the first one that is on. Deleting a profile SHALL
NOT delete its pages. First use SHALL add five starter profiles (Everyday with the user's existing
pages, Gaming, Work, Streaming, Night) built from the template gallery, and SHALL offer further
ready-made profiles (Music, Focus, Developer, Team, Home) one by one. A ready-made profile SHALL be
added whole or not at all: if its new pages would pass the 69-page limit (or there are already 32
profiles), nothing is added and the user is told why. A profile MAY name a picture snapshot that is
applied when it starts running.

#### Scenario: AC-2.17 Paging inside a profile
- **GIVEN** profile Gaming with pages gaming, discord, system-monitor is running
- **WHEN** next page is requested three times from discord
- **THEN** the panel shows system-monitor, gaming, discord in turn and no page outside Gaming

#### Scenario: AC-2.18 Starter profiles
- **GIVEN** a pages document with pages system and media and no profiles
- **WHEN** the Profiles page opens
- **THEN** five profiles exist, Everyday holds system and media, and the pages they use were added once

#### Scenario: AC-2.19 Ready-made profile
- **GIVEN** the five starter profiles and 13 pages
- **WHEN** the user adds the Music profile from Ready-made profiles
- **THEN** a Music profile exists with its four pages (Music Lounge, YouTube Music, DJ Booth, Listening Party), the document has 17 pages, and Music is no longer offered
