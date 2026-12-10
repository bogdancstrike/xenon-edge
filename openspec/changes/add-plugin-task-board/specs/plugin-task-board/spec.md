## ADDED Requirements

### Requirement: Token confined to Todoist
The Task Board provider SHALL keep the Todoist token in the Secret Service, send it only to the Todoist API host over HTTPS, and never expose it to the plugin front end or write it to logs.

#### Scenario: AC-5.6.1 Token audit
- **WHEN** network traffic, plugin front-end memory and logs are inspected during a sync session
- **THEN** the token appears only in requests to the Todoist API host

### Requirement: Task actions with undo
The plugin SHALL let the user complete tasks, complete subtasks, reschedule, change priority and quick-add from templates, and SHALL offer undo for 5 seconds after every change.

#### Scenario: AC-5.6.2 Undo completion
- **WHEN** the user taps a task's circle and then Undo within 5 seconds
- **THEN** the task is open again in Todoist and in the tile

### Requirement: Offline resilience
The plugin SHALL show the last synced tasks with their sync time when Todoist cannot be reached, offer Try again, and queue changes made offline for replay.

#### Scenario: AC-5.6.3 Offline completion
- **WHEN** the network is disconnected, the user completes a task, and the network returns
- **THEN** the task stays completed locally, the change is sent on reconnect, and the tile shows synced state

### Requirement: Views, goal and focus timer
The plugin SHALL support up to six pinned views defined by Todoist filters, a daily goal ring with streak, and a focus timer of 15, 25 or 50 minutes bound to a task, followed by a break.

#### Scenario: Focus session
- **WHEN** the user starts a 25-minute focus session on a task
- **THEN** the tile shows the countdown and a desktop notification announces the break when it ends
