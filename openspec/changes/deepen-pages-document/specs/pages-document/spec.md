## ADDED Requirements

### Requirement: One module writes the pages
The interface SHALL change the pages document only through one module, which SHALL apply each change to the newest document, SHALL retry only after a revision conflict, and SHALL report every other error to the caller.

#### Scenario: AC-8.1.1 Two writers at once
- **WHEN** another writer saves between a change's read and its write
- **THEN** the change is applied again to the newer document and both edits are kept

#### Scenario: AC-8.1.2 The disk is full
- **WHEN** the agent refuses a write for any reason other than a conflict
- **THEN** it is not sent again and the person is told the reason

### Requirement: Undo in order
The module SHALL send undo and redo steps one at a time, each taken from the history when it starts.

#### Scenario: AC-8.1.3 Two quick undos
- **WHEN** undo is pressed twice before the first write is answered
- **THEN** the last two edits are undone in order and no conflict is reported

### Requirement: Showing a page is not an edit
The agent SHALL keep the page being shown apart from the saved versions, and SHALL NOT rotate them when only that changes.

#### Scenario: AC-8.1.4 Swiping through pages
- **WHEN** the page is switched five times after an edit
- **THEN** the last three saves are the ones from before, and after a restart the last page shown is shown again
