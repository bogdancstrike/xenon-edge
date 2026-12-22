## ADDED Requirements

### Requirement: Every preview is answered
Each window that shows page previews SHALL answer their requests for feeds, weather and icons through one shared module.

#### Scenario: AC-8.4.1 The panel's page menu
- **WHEN** the page menu opens on a page with a feed tile
- **THEN** the preview's request is answered and the tile shows data

#### Scenario: AC-8.4.2 A stranger asks
- **WHEN** a message arrives from a frame the module did not create
- **THEN** it is ignored

### Requirement: Frames are kept
The module SHALL keep a frame across redraws while its page is unchanged, and SHALL send state only to frames that are ready.

#### Scenario: AC-8.4.3 Redraw
- **WHEN** the window redraws ten times with nothing changed
- **THEN** no frame is created or loaded again

#### Scenario: AC-8.4.4 State before ready
- **WHEN** state is set before a frame has loaded
- **THEN** the frame gets the latest state once, when it is ready
