# Change: Harden the agent runtime (M0)

## Why
Every later milestone runs on top of the agent, and the agent currently blocks its own event loop. It runs `xinput`, `which`, `ddcutil --version` and `nvidia-smi` synchronously on the Qt main thread (B2, B3). Its signal handler calls functions that are not async-signal-safe (B1). Any client can switch off the panel's data streams (B8). And the Edge is found by resolution, so a secondary 3840x1080 monitor is mistaken for it (B10). Touch latency, gesture timing and the plugin bus all depend on a responsive loop, so this comes first.

## What Changes
- Self-pipe or `signalfd` shutdown instead of Qt calls inside a signal handler (B1).
- Tool paths and versions cached once at startup. No process spawn from `state.all`, `touch.config` or any per-event path (B2).
- `xinput` topology queries removed from the agent's hot paths. On X11 Tier 3 they become in-process XI2 queries cached until `XI_HierarchyChanged`. On Tier 1 they are no longer called at all (B3, B11).
- The XI2 reader drains already-queued events after setup (B6). The redundant clause in `syncTouchStreaming` is removed (B12).
- **BREAKING (protocol semantics):** `sensors.stream` and `touch.stream` become per-connection subscriptions with reference counting, released when the socket closes (B8).
- NVIDIA telemetry through NVML loaded with `dlopen`, replacing the per-second `nvidia-smi` fork.
- A new `agent.perf` RPC: event-loop lag histogram, RSS, CPU and spawn counter.
- Edge identity from the monitor's own identity: GNOME Mutter `org.gnome.Mutter.DisplayConfig.GetCurrentState` vendor/product on Tier 1, DRM EDID elsewhere (B10).
- An input replay harness (record and replay touch fixtures with original timestamps) for M1.

## Impact
- Affected specs: `agent-runtime` (MODIFIED, ADDED), `panel-dashboard` (MODIFIED detection)
- Affected code: `agent/src/agent/main.cpp`, `Api.cpp`, `core/TouchControl.*`, `core/SensorSource.*`, `x11/TouchEventSource.*`, `ipc/RpcServer.*`, `ui/edge-display.js`, `ui/main.js`
- Scripts that toggled `sensors.stream` to stop the panel will no longer stop other clients' streams. This is intended.
