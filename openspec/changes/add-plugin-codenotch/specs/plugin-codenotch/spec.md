## ADDED Requirements

### Requirement: Codenotch usage provider
The plugin SHALL obtain AI allowance and widget data only from the Codenotch worker, and SHALL publish the worker's snapshot on the provider bus without inventing values.

#### Scenario: AC-5.9.1 Snapshot published
- **WHEN** the worker produces a snapshot with Claude at 42% of its 5-hour window
- **THEN** the plugin shows a Claude ring at 42% within one poll interval

#### Scenario: AC-5.9.2 Disabled provider untouched
- **WHEN** Codex is disabled in the Codenotch settings
- **THEN** no Codex credential file is opened and no Codex request is made

#### Scenario: AC-5.9.3 Missing data stays missing
- **WHEN** a provider returns no figure, or the last request failed
- **THEN** its ring shows a dash, or the last real value with its age, and never 0%

### Requirement: Codenotch visual parity
The plugin SHALL render rings, widgets and cards with Codenotch's own drawing code, so that the Edge and the GNOME extension look the same.

#### Scenario: AC-5.9.4 Same pixels as the extension
- **WHEN** the same snapshot is rendered by the plugin and by the extension's preview harness
- **THEN** ring geometry, colour thresholds (green below 50%, yellow from 50%, orange from 70%) and glyphs match

#### Scenario: AC-5.9.5 Interrupted spring continues
- **WHEN** a card is opened and then closed mid-animation
- **THEN** the motion continues from its current position and velocity without jumping

### Requirement: Shared Codenotch settings
The plugin SHALL use the same settings store as the Codenotch extension.

#### Scenario: AC-5.9.6 Settings shared live
- **WHEN** the weather location is changed in the plugin settings panel
- **THEN** the GNOME extension shows the new location on its next refresh, and the reverse also holds

### Requirement: Codenotch layouts fit the tile
The plugin SHALL choose a layout from the tile's size (one big ring, the notch, the notch with a card, or cards only), and SHALL keep card text readable by laying a card across a short, wide tile instead of shrinking the tall card.

#### Scenario: AC-5.9.7 Short tile gets a landscape card
- **WHEN** a ring is tapped in a tile two grid rows high
- **THEN** its card opens laid across the tile, with every allowance in its own column and each session's auto-continue switch, at no less than 0.85 times the notch's scale

### Requirement: Panel actions are bounded
The plugin SHALL change Codenotch only through the worker's own commands, and SHALL refuse settings outside a fixed list, malformed session keys and provider ids, and bad coordinates before the worker runs.

#### Scenario: AC-5.9.8 Refused before the worker runs
- **WHEN** a tile asks to change `disabled`, to auto-continue the session key `claude#x; rm -rf ~`, or to enable the provider `../../etc`
- **THEN** the request is refused with a reason and the worker is not started
