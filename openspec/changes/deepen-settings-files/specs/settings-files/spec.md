## ADDED Requirements

### Requirement: Whole files or nothing
The interface SHALL replace a settings file in one step, readable only by its owner, and SHALL leave the previous file in place when a write fails.

#### Scenario: AC-8.2.1 A write fails half way
- **WHEN** the disk fills up while a settings file is being written
- **THEN** the previous file is unchanged, no temporary file is left and the caller gets the reason

### Requirement: Damage is kept, not overwritten
The interface SHALL set a damaged settings file aside under another name before anything is written in its place.

#### Scenario: AC-8.2.2 A damaged file
- **WHEN** a settings file does not parse and a setting is then changed
- **THEN** the damaged file is still on disk under another name and the new file is valid

#### Scenario: AC-8.2.3 A file that cannot be read
- **WHEN** a settings file exists but cannot be read
- **THEN** it is not replaced, and the change is reported as failed

### Requirement: Restore says what failed
Restoring a backup SHALL report a section as done only when its files were written.

#### Scenario: AC-8.2.4 Restore onto a read-only folder
- **WHEN** the settings folder cannot be written
- **THEN** the interface, panel and pet sections are listed as failed with the reason
