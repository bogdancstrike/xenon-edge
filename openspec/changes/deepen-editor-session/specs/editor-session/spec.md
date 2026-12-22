## ADDED Requirements

### Requirement: Actions, not fields
The editor SHALL change its page, selection, draft and orientation through one module that has no DOM and tells its listeners once per action.

#### Scenario: AC-8.5.1 The selected tile disappears
- **WHEN** the selected tile is deleted by another window
- **THEN** the selection is cleared and listeners are told once

#### Scenario: AC-8.5.2 A widget not yet added
- **WHEN** settings are changed on a draft
- **THEN** nothing is saved, and adding the widget carries those settings

### Requirement: Reconnect resets one thing
A lost agent SHALL reset the session in one action that also drops answers still on their way.

#### Scenario: AC-8.5.3 An answer from before the reconnect
- **WHEN** the agent restarts while a load is on its way
- **THEN** the old answer is ignored and the pages are loaded again
