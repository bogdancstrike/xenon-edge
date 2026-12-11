## ADDED Requirements

### Requirement: Token-driven styling
Every host surface and every plugin SHALL be styled exclusively through the design-token CSS custom properties. First-party plugin and kit stylesheets MUST NOT contain literal colour values.

#### Scenario: AC-3.2 Three-seed skin renders everything
- **WHEN** a user skin is created from only background, surface and text seeds plus an accent
- **THEN** every built-in tile and kit component renders with derived colours, and a CI scan finds no literal colours in first-party CSS

### Requirement: Accessible palettes
Every bundled skin SHALL meet text contrast of at least 4.5:1 (3:1 for text of 28 px or larger) against all surface roles, and its eight data-series colours SHALL be pairwise distinguishable (ΔE2000 at least 10) under simulated deuteranopia and protanopia. Imported skins that fail SHALL be auto-corrected, with a report to the user.

#### Scenario: AC-3.1 CI palette gate
- **WHEN** the build runs the validator over all bundled skins
- **THEN** every skin passes, or the build fails and names the role pair that failed

### Requirement: Skin presets and appearance controls
The system SHALL ship at least 24 skin presets, at least 8 of them light, including the five legacy themes. It SHALL provide controls for accent hue and lightness, card style (solid, glass, outline, elevated, neon, flat), corner style (sharp, rounded, pill), font (7 bundled), text size (85 to 130%), density and spacing. These SHALL apply live to every plugin on the page.

#### Scenario: AC-3.7 Live accent change
- **WHEN** the user drags the accent hue slider on a page with six plugins
- **THEN** all six plugins update within one frame of the slider settling, without reloading

### Requirement: Animated backgrounds within budget
Skins SHALL support gradient, shader, image, GIF and muted looping video backgrounds. Shader backgrounds SHALL be capped at 30 fps. All animation SHALL pause when the stage is hidden, the panel is blanked, Low power mode is on, or the machine runs on battery.

#### Scenario: AC-3.8 Video background budget
- **WHEN** a 2560x720 video background plays for 10 minutes on the reference machine
- **THEN** the stage renderer stays within the budget in `planning/PERFORMANCE-BUDGETS.md` and hardware video decode is used

#### Scenario: AC-3.6 Quiet when idle
- **WHEN** Low power mode is on and nothing changes on the page except the clock
- **THEN** the stage repaints at most once per second

### Requirement: Touch-sized components
Every interactive kit component SHALL present a hit area of at least 80 x 80 px at native panel resolution, with at least 12 px between adjacent targets.

#### Scenario: AC-3.3 Automated target audit
- **WHEN** the audit script scans every component in every slot size
- **THEN** no interactive element has a hit area smaller than 80 x 80 px

### Requirement: Slot sizes and orientation
Plugins SHALL declare the slot sizes (S, M, L, XL) they support for landscape and portrait. The host SHALL tell each tile its current slot and orientation and SHALL only allow placements the plugin supports.

#### Scenario: AC-3.10 Portrait page
- **WHEN** the Edge is turned to portrait (Settings › Displays › Orientation) while the dashboard shows
- **THEN** within two seconds the panel window takes the turned shape and every tile of the page re-flows into the turned grid (16 x 6 becomes 6 x 16), in reading order, none left out, and stays operable by touch

### Requirement: Portrait orientation
The system SHALL detect the panel's orientation from its screen (or a setting: Automatic, Landscape, Portrait), SHALL lay every page out for it without the user editing anything, SHALL let a page keep its own portrait layout, and SHALL turn touch with the screen.

#### Scenario: AC-3.15 Touch turns with the screen
- **WHEN** the Edge is turned a quarter turn and a finger taps a button
- **THEN** the agent maps the contact through the same transform Mutter uses, and the button under the finger is pressed

#### Scenario: AC-3.16 Own portrait layout
- **WHEN** the user moves a tile in the editor's Portrait view
- **THEN** the page keeps that portrait place (page.portrait) while its landscape layout is unchanged, and Automatic forgets it again

#### Scenario: AC-3.17 Widgets fit turned shapes
- **WHEN** any built-in widget is drawn at the strip, half, big and tall shapes a turned panel produces
- **THEN** nothing in it is cut off by its card (scrolling text excepted)

### Requirement: On-screen keyboard
The host SHALL provide an on-screen keyboard overlay for text entry in plugins. It SHALL support Romanian diacritics, and the entered text SHALL be delivered to the plugin only when submitted.

#### Scenario: AC-3.9 Search with on-screen keyboard
- **WHEN** a plugin's search field is tapped in Theme mode
- **THEN** the keyboard overlay opens, keystrokes are not visible to the plugin until Enter, and the plugin receives the submitted text

### Requirement: Settings editable on the tile and in the host
Each plugin's settings SHALL be editable from the tile (long-press, then settings) and from the control window, using the same schema-driven form. The last change SHALL win, and both views SHALL update live.

#### Scenario: AC-3.11 Two places, one value
- **WHEN** the user changes a plugin's accent on the tile and then a different value in the control window
- **THEN** the tile shows the control window's value and both forms display it
