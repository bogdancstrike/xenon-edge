# Change: System Stats plugin (M5.1)

## Why
Hardware monitoring is the most-used Edge widget and the best first test of the provider bus, history and alerting. The current built-in tiles cover CPU, GPU, memory, disk and network with a 48-sample history kept in the renderer, and they fork `nvidia-smi` every second.

## What Changes
- First-party plugin `dev.edgeline.system-stats` with a built-in C++ provider (in the agent process, using the bus API) publishing `sys.*` topics:
  - CPU load (total and per core) and frequency
  - GPU utilisation, VRAM, temperature, power, clocks and fan (NVIDIA through NVML, AMD through amdgpu sysfs)
  - RAM and swap
  - temperatures and fan speeds (hwmon, with user labelling)
  - disk throughput and fill, SSD health (UDisks2 SMART/NVMe)
  - network throughput and ping (an optional ICMP-less TCP connect probe)
  - package power (RAPL when readable)
- History kept in the agent as ring buffers in two tiers (1 s for 10 minutes, 10 s for 24 hours), served by `sys.history` and kept across UI restarts.
- An alert engine: threshold, direction, hysteresis, minimum duration, cooldown. Outputs are a desktop notification, a panel flash, and an optional page switch.
- Views per slot: S (one metric ring), M (metric plus sparkline), L (CPU/GPU/RAM/VRAM quad with temperatures), XL (full rig: graphs, fans, drives, network, alerts).
- Replaces the built-in CPU, GPU, memory, disk, network and power tiles.

## Impact
- Affected specs: new `plugin-system-stats`
- Code: `agent/src/providers/system/*`, `plugins/system-stats/*`
- Depends on: `harden-agent-runtime` (NVML), `add-plugin-platform`, `add-design-system`

## Starting point
The owner's own iCUE widget `plugins/icue-widgets/system-stats/` (widget + companion service) is the starting code for this plugin: port it to the plugin platform and to Ubuntu, keep its features, and make it more customisable. See `plugins/README.md`.
