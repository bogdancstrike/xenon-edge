## ADDED Requirements

### Requirement: Touch-only layout editing
The stage SHALL provide an edit mode, entered by long press, in which tiles can be added from a palette, moved by drag, resized by handles that snap to the plugin's supported slots, and removed. All of this SHALL be possible by touch alone.

#### Scenario: AC-3.5 Edit without overlap
- **WHEN** the user adds, moves, resizes and deletes tiles using only touch
- **THEN** no two tiles ever overlap, no tile leaves the grid, and the result is saved to the page

### Requirement: Undo in the editor
The editor SHALL keep at least 20 undo steps per edit session and SHALL offer redo.

#### Scenario: Undo a delete
- **WHEN** the user deletes a tile and taps Undo
- **THEN** the tile returns to its previous position with its settings intact

### Requirement: Visual regression baselines
The project SHALL keep screenshot baselines of every bundled skin for the default pages in both orientations. An unintended difference over 0.5% of pixels SHALL fail CI.

#### Scenario: AC-3.4 Baseline diff
- **WHEN** a change alters the card radius token by mistake
- **THEN** the visual test fails and shows the affected skins
