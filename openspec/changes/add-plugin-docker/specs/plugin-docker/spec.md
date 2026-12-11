## ADDED Requirements

### Requirement: Docker state
The system SHALL read the local Docker daemon over its Unix socket and publish, on the `docker` topic, the daemon, host CPU and memory, every container with its state, health, Compose project, ports, limits and live CPU, memory, network and disk rates, the Compose projects, images, volumes, networks, disk usage, recent events, alerts, findings and an hour of history, and SHALL say plainly when the daemon cannot be reached.

#### Scenario: AC-5.15.1 Live usage
- **WHEN** a container is running and two stats samples three seconds apart are read
- **THEN** its CPU is the share of the machine used between the samples, its memory excludes page cache, and its network rate is bytes per second over the interval

### Requirement: Container and project control
The plugin SHALL start, stop, restart, pause and resume containers and start, stop and restart Compose projects, SHALL ask for a second tap within four seconds before stop, restart and removing images, and SHALL refuse unknown verbs, unknown containers and image names that are not image references.

#### Scenario: AC-5.15.2 Stop needs a second tap
- **WHEN** the user taps Stop once on a running container
- **THEN** the button reads "Tap again" and nothing is sent; a second tap within four seconds stops the container and the list shows it exited within a few seconds

### Requirement: Logs
The plugin SHALL show a container's or a Compose project's logs with timestamps, the stream, a level (error, warning, info), live follow, level filters, search with highlights and a save to `~/Downloads`, and `docker.inspect` SHALL return environment variable names only.

#### Scenario: AC-5.15.3 Secrets stay out
- **WHEN** a container has `SECRET=hunter2` in its environment
- **THEN** `docker.inspect` lists `SECRET` and the value appears nowhere in the reply

### Requirement: Events and alerts
The provider SHALL record daemon events, raise an alert (and, when enabled, a panel notification) for a crash, an out-of-memory kill, a failing health check, and CPU or memory above the tile's thresholds, at most once per container and cause in ten minutes, and SHALL NOT treat an ordinary stop (exit 143 or 130, or 137 right after a kill event) as a crash.

#### Scenario: AC-5.15.4 Crash versus stop
- **WHEN** one container dies with exit code 1 and another is removed with `docker rm -f`
- **THEN** only the first raises a "crashed" alert

### Requirement: Health and security
The provider SHALL check each container for privileged mode, running as root, the Docker socket mounted, host network or PID namespace, risky added capabilities, ports published on all interfaces, no memory or CPU limit, no health check, a failing health check, repeated restarts and out-of-memory kills, and the plugin SHALL summarise the running containers' findings as a score out of 100.

#### Scenario: AC-5.15.5 Findings
- **WHEN** a container runs as root with the Docker socket mounted and port 80 published on 0.0.0.0
- **THEN** its findings include root, docker-sock and exposed, and a port bound to 127.0.0.1 is not reported

### Requirement: Light on the machine
The provider SHALL poll only while a Docker tile is shown and SHALL stop within 90 seconds after the last tile asked.

#### Scenario: AC-5.15.6 Nobody watching
- **WHEN** no tile has asked for the Docker state for 90 seconds
- **THEN** the provider stops polling and following events
