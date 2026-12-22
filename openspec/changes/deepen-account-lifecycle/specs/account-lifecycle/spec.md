## ADDED Requirements

### Requirement: A stuck request ends
Every account request SHALL have a time limit, and polling SHALL continue after one that failed or timed out.

#### Scenario: AC-8.7.1 A request that never answers
- **WHEN** a poll's request gets no answer
- **THEN** it ends at the time limit and the next poll runs

### Requirement: Rate limits are respected
Every account SHALL wait at least as long as the service asks after a 429.

#### Scenario: AC-8.7.2 YouTube says slow down
- **WHEN** YouTube answers 429 with a wait of 30 seconds
- **THEN** no request is sent for 30 seconds, then polling goes on

### Requirement: One sign-in at a time
Starting, cancelling or signing out SHALL end any earlier sign-in, whose late answer SHALL be ignored.

#### Scenario: AC-8.7.3 Cancelled, then approved
- **WHEN** sign-in is cancelled and the browser then approves it
- **THEN** the account stays signed out
