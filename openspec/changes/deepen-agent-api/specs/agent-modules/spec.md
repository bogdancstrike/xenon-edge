## ADDED Requirements

### Requirement: Rules without a socket
The agent's page, touch ownership and profile rules SHALL live in modules that a unit test can build without a socket, a display or a touch device.

#### Scenario: AC-8.8.1 Stepping inside a profile
- **WHEN** the page is stepped past the last page of the running profile
- **THEN** the profile's first page is shown and the revision rises by one

#### Scenario: AC-8.8.2 The panel closes
- **WHEN** the client that owns touch disconnects
- **THEN** touch goes back to the desktop

#### Scenario: AC-8.8.3 Leaving an app with a rule
- **WHEN** an app with a picture rule loses focus to one without
- **THEN** the picture from before the rule comes back
