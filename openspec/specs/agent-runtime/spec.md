# agent-runtime Specification

## Purpose
Baseline (upstream v0.7.0): the headless `edgeline-agent` process that owns the panel and serves every client over a local socket. It is recorded here so that changes can modify it explicitly.

## Requirements

### Requirement: Single agent per session
The agent SHALL refuse to start when another agent already holds the lock file beside the socket for the same runtime directory.

#### Scenario: Second agent refused
- **WHEN** an agent is running and a second `edgeline-agent` is started for the same `$XDG_RUNTIME_DIR`
- **THEN** the second process exits with status 1 and the message "another agent is already running for this session"

### Requirement: NDJSON socket protocol
The agent SHALL serve requests and events as one JSON object per line on `$XDG_RUNTIME_DIR/edgeline.sock`, created with owner-only permissions.

#### Scenario: Request and response
- **WHEN** a client sends `{"id":1,"method":"rpc.methods","params":{}}`
- **THEN** the agent replies `{"id":1,"result":{...}}` on one line

#### Scenario: Socket permissions
- **WHEN** the agent starts listening
- **THEN** the socket file mode is 0600

### Requirement: Global stream switches
The agent SHALL expose `sensors.stream` and `touch.stream` as global on/off switches that affect every connected client.

#### Scenario: Any client can stop sensors
- **WHEN** any client calls `sensors.stream` with `enabled:false`
- **THEN** sensor events stop for every client

### Requirement: Graceful signal shutdown
The agent SHALL stop listening and remove its socket on SIGINT or SIGTERM.

#### Scenario: SIGTERM
- **WHEN** the agent receives SIGTERM
- **THEN** the socket file is removed and the process exits
