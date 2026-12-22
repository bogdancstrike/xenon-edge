## ADDED Requirements

### Requirement: Try again asks the source
A forced refresh SHALL reach the source even when a failure or an answer is stored, and requests for the same feed at the same moment SHALL share one fetch.

#### Scenario: AC-8.3.1 Try again after an error
- **WHEN** a feed failed ten seconds ago and Try again is pressed
- **THEN** the source is asked again and its answer is shown

#### Scenario: AC-8.3.2 Two tiles, one feed
- **WHEN** two tiles ask for the same feed at the same moment
- **THEN** the source is asked once

### Requirement: One place decides what is fresh
The main process SHALL decide when a feed is refreshed, and SHALL send the last good answer with its age and whether the latest attempt failed.

#### Scenario: AC-8.3.3 The source goes away
- **WHEN** a refresh fails after a good answer
- **THEN** tiles keep the good answer, marked with its age and as not refreshed

#### Scenario: AC-8.3.4 A tile's own refresh time
- **WHEN** a tile sets its own refresh time
- **THEN** that time is used for its feed and no other
