# Change: Docker Monitor plugin (M5.15)

## Why
The owner asked for a Docker Monitor widget covering ten features (overview, container management, resource monitoring, live logs, Compose, images, volumes and networks, events and notifications, health and security, historical statistics), "as sections of one Docker Monitor widget, with Overview, Containers, Compose, Storage and Diagnostics as the primary navigation tabs", plus a page for it with CPU, RAM and GPU widgets.

## What Changes
- UI provider `ui/providers/docker.js`: talks to the local daemon over its Unix socket (`DOCKER_HOST=unix://…`, `/var/run/docker.sock`, or the rootless socket). Polls containers and per-container stats every 3 s (CPU from its own samples, memory without page cache, network and block I/O rates), images, volumes and networks every 30 s, `system/df` every 2 min; follows `/events` for crashes, OOM kills, health changes and restarts; keeps an hour of history (host and containers) and per-container sparklines; checks each container (privileged, root user, Docker socket mounted, host network or PID, risky capabilities, ports on all interfaces, no memory or CPU limit, no health check, unhealthy, restarts, OOM); raises alerts for crashes, OOM, unhealthy, and CPU or memory above the tile's thresholds, also as panel notifications. Polling stops 90 s after the last tile asked.
- Topic `docker` (`docker.state`, `docker.logs`, `docker.inspect`) and action `docker.control` (`docker.container` start/stop/restart/pause/resume, `docker.project`, `docker.pull`, `docker.pruneImages`, `docker.saveLogs`, `docker.setThresholds`, `docker.clearAlerts`) in the plugin permission tables.
- Bundled plugin `dev.edgeline.docker`: five tabs (Overview, Containers, Compose, Storage, Diagnostics); container sheet with actions (stop and restart need a second tap), gauges, inspect details (environment names only, never values) and checks; logs sheet (live follow, level chips, search with highlights, save to Downloads); a small-tile summary; portrait layout; three backgrounds, accent, text size, sample data.
- Page templates *Docker Host* (Docker Monitor with CPU, memory, GPU, RAM history and VRAM tiles) and *Docker Ops* (three Docker tiles with CPU, RAM and GPU graphs); Docker Host joins the Developer profile.

## Impact
- Affected specs: new capability `plugin-docker`
- UI: `providers/docker.js`, `main.js` (service), `plugin-host/manifest.js` (permissions), `renderer/plugin-frames.js` (topic), `bundled-plugins/dev.edgeline.docker/`, `renderer/stage.js`, `renderer/profile-presets.js`, `test/docker-provider.test.js`
