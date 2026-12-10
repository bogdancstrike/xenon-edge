## MODIFIED Requirements

### Requirement: Global stream switches
The agent SHALL treat sensor and touch event streams as per-connection subscriptions. A stream SHALL run while at least one connection is subscribed, SHALL stop when the last subscriber unsubscribes or disconnects, and one client SHALL NOT be able to stop another client's subscription. The legacy `sensors.stream` and `touch.stream` methods SHALL act only on the calling connection's own subscription.

#### Scenario: AC-0.4 One client cannot stop another
- **WHEN** the stage is subscribed to sensors and a CLI client calls `sensors.stream` with `enabled:false`
- **THEN** the stage keeps receiving `sensors` events at its requested interval

#### Scenario: Subscription released on disconnect
- **WHEN** the only subscribed client closes its socket
- **THEN** the agent stops sampling within one interval and agent CPU returns to idle

### Requirement: Graceful signal shutdown
The agent SHALL handle SIGINT and SIGTERM without calling non-async-signal-safe functions inside the signal handler. It SHALL quit from its event loop, remove its socket, and terminate any child processes it started.

#### Scenario: AC-0.1 Clean shutdown under load
- **WHEN** the agent receives SIGTERM while 5 clients are streaming events, repeated 100 times
- **THEN** each run exits within 500 ms, removes the socket, and leaves no orphaned `ddcutil` or provider processes

## ADDED Requirements

### Requirement: Non-blocking event loop
The agent MUST NOT block its event loop on child processes or synchronous I/O in any method handler or event path. Tool discovery results SHALL be cached at startup.

#### Scenario: AC-0.2 Loop lag under load
- **WHEN** `state.all` is called at 10 Hz for 60 seconds
- **THEN** `agent.perf` reports event-loop lag p99 below 20 ms

#### Scenario: AC-0.3 No spawns on hot paths
- **WHEN** `state.all`, `touch.config` and 1000 touch frames are processed
- **THEN** the agent's spawn counter does not increase

### Requirement: Native GPU telemetry
The agent SHALL read NVIDIA telemetry through NVML loaded at runtime with dlopen, and SHALL fall back to an asynchronous `nvidia-smi` only when NVML is unavailable.

#### Scenario: AC-0.6 NVML without forks
- **WHEN** an NVIDIA GPU is present and sensors stream at 1 Hz for 10 minutes
- **THEN** no `nvidia-smi` process is started and GPU values match `nvidia-smi` within one unit

### Requirement: Performance introspection
The agent SHALL expose an `agent.perf` method that reports event-loop lag percentiles, resident memory, CPU usage and the number of processes spawned since start.

#### Scenario: Perf snapshot
- **WHEN** a client calls `agent.perf`
- **THEN** the result contains `lagP50`, `lagP99`, `lagMax`, `rssKb`, `cpuPct` and `spawns`
