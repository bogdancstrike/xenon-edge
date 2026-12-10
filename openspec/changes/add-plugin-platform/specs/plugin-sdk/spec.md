## ADDED Requirements

### Requirement: Fast authoring loop
The SDK SHALL provide `edgeline plugin new`, `dev`, `validate`, `pack`, `install` and `logs`. `dev` SHALL hot-reload a plugin into the running stage when its files change.

#### Scenario: AC-4.1 Five minutes to first tile
- **WHEN** a developer follows only the SDK quick start on Ubuntu 26.04
- **THEN** a new plugin is visible on the panel within 5 minutes, and an edit to its HTML appears within 1 second

### Requirement: Manifest validation
`edgeline plugin validate` SHALL check the manifest against the v1 schema, verify that every referenced file exists, check icon and size limits, and report undeclared bridge usage found by static scan.

#### Scenario: Missing permission flagged
- **WHEN** a plugin calls `edgeline.fetch('https://api.example.com')` without declaring that domain
- **THEN** validate reports the missing `url` permission with file and line
