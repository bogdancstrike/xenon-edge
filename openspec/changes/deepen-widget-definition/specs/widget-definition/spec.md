## ADDED Requirements

### Requirement: The definition is enough
The stage and detail view SHALL take a widget's row lists, chart readings and style family from its definition and SHALL NOT name single widgets.

#### Scenario: AC-8.6.1 Rows are never cut
- **WHEN** a widget declares a row list and its tile is too short for all rows
- **THEN** only whole rows are shown

#### Scenario: AC-8.6.2 A chart reading that exists
- **WHEN** every widget that declares a chart reading is checked
- **THEN** each reading is one the agent sends

### Requirement: Lists cannot drift
A test SHALL fail when a widget script is missing from a page or a test file is not run.

#### Scenario: AC-8.6.3 A forgotten script tag
- **WHEN** a widget file is added but not listed in one of the two pages
- **THEN** the test names the file and the page
