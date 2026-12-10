# EdgeLine Next: live task board

Kept up to date while work happens. States: `pending` · `doing` · `done` · `blocked`.
Specs live in `openspec/changes/<change>/tasks.md`; this file is the running log of where
work stands.

## Where things stand

- **Now:** M0 `harden-agent-runtime`, remaining items: `edgeline perf` CLI, edge-display.js using the
  agent identity, MPRIS async, XI2 reader fixes, CI workflow, HARDWARE.md, .deb build and install.
- **Last done:** agent hardening core landed and tested on the real machine (AC-0.1 to AC-0.4
  pass; NVML matches nvidia-smi; the Edge is identified by EDID through Mutter).
- **Next:** finish M0, then look at the owner's Elgato widgets in `~/workspace/dev/plugins-xenon-envato`.

## Open questions for the product owner

| # | Question | State |
|---|---|---|
| U1 | "Plugins compatible with envato plugins" | resolved: Elgato marketplace (iCUE) widgets, so M4b `add-icue-widget-compat` |
| U4 | Owner's Elgato/iCUE widgets (`~/workspace/dev/plugins-xenon-envato`): test with them, refactor, add to `plugins/`, more customisation and features, work well on Ubuntu | imported into `plugins/icue-widgets/` (no secrets, no Corsair SDK files); mapped to M4b fixtures and M5.1/5.2/5.3/5.7/5.8 starting code |
| U5 | About 10 preconfigured pages (dashboards) to choose from, plus personal pages the user creates and configures | specified in M2 `add-display-modes-and-pages` (pages spec: template gallery with 12 templates, user-defined pages; AC-2.13 to AC-2.15; tasks T.1 to T.4) |
| U3 | Codenotch plugin (port of `codenotch-ubuntu`, same features and design) | planned as M5.9 `openspec/changes/add-plugin-codenotch` |
| U2 | Discord plugin must look at least as good as "Sidekick for Discord" | recorded in `openspec/changes/add-plugin-discord/REFERENCE-sidekick.md` (M5.8) |

## Setup

| Task | State | Notes |
|---|---|---|
| Fork upstream (GPL-3.0) with its history, add `openspec/`, `planning/`, `tools/`, `SPEC.md` | done | `upstream` remote kept |
| Private GitHub repo `bogdancstrike/xenon-edge` | done | |
| Build deps installed (qt6-base-dev, hidapi, evdev, udev, secret, x11/xi, dbus) | done | |
| Baseline build + tests green | done | 14/14 ctest, UI node tests |

## M0: harden-agent-runtime

| Task | State | Notes |
|---|---|---|
| 1.1 Async-signal-safe shutdown (B1, AC-0.1) | done | self-pipe (`core/UnixSignals`) rather than signalfd, because a blocked mask is inherited by children; soak 100x5: worst exit 79 ms |
| 1.2 LoopLagProbe + histogram (AC-0.2) | done | `core/PerfProbe`: 1 s idle tick, 10 ms for 5 min after any `agent.perf` (wakeup budget); 60 s at 10 Hz passes |
| 1.3 Spawn counter around every QProcess start (AC-0.3) | done | `core/Spawn`; 1200 hot-path calls, +0 spawns |
| 1.4 `agent.perf` RPC + `edgeline perf` | doing | RPC done; CLI pending |
| 2.1 ToolInfo cache (async, once) (B2) | done | paths from an in-process PATH lookup, versions asked once |
| 2.2 `systemSnapshot()` reads only the cache | done | colord state is cached too; `color.setProfile` replies later (deferred) |
| 2.3 SensorSource: no `waitForFinished` | done | async lspci; failed units over systemd D-Bus every 30 s (was `systemctl` every tick) |
| 2.4 NVML via dlopen (AC-0.6) | done | matches nvidia-smi to the unit (memory v2 API); 10-min soak still to run |
| 2.5 TouchControl: Tier 1 Unsupported, no spawns; Tier 3 XIQueryDevice | done | `x11/XiTopology`, cached and invalidated on XI_HierarchyChanged; Tier 3 writes still use xinput |
| 3.1 RpcServer per-connection ids, release on disconnect (B8, AC-0.4) | done | plus deferred replies |
| 3.2 `sensors.subscribe/unsubscribe`, `touch.subscribe/unsubscribe`; `*.stream` aliases | done | |
| 3.3 Interval = min of subscribers, clamped 250..10000 | done | |
| 4.1 to 4.3 XI2 reader fixes (B5, B6, B12) | pending | Tier 3 only |
| 5.1 `display.edge` RPC (Mutter DisplayConfig, DRM EDID fallback) (B10, AC-0.5) | done | finds the Edge on DP-2 through Mutter; `display.edge` event on MonitorsChanged |
| 5.2 Record real EDID in `docs/HARDWARE.md` + fixtures | doing | fixtures saved in `agent/tests/fixtures/displays`; HARDWARE.md pending |
| 5.3 `edge-display.js` prefers agent identity; "guessed" label | pending | |
| 6.1 `touch-replay/v1` format | done | `core/TouchReplay` |
| 6.2 `edgeline touch record` | pending | needs the evdev source from M1 |
| 6.3 `touch_replay` test driver | done | synthetic fixture; real recordings come with M1 |
| 7.1 CI perf job | pending | |
| 7.2 Signal soak test (100 x SIGTERM, 5 clients) | done | `ctest -L slow` |
| 7.3 Display table tests | done | real EDIDs |
| 2.6 (extra) MprisWatcher: blocking D-Bus reads on every sensor tick | pending | found during M0; move to async |
| Build `.deb` into `build/`, install, test on hardware | done | `bash packaging/deb/build.sh` → `build/edgeline_0.8.0~alpha.1_amd64.deb`; installed and tested on the Edge |
| (extra) EdgeDevice HID poll blocked the loop ~55 ms every 2 s | done | found on hardware with `agent.perf`; now a udev hotplug monitor (`linux/UdevMonitor`): lagMax 54.7 → 0.26 ms, CPU 0.56 → 0.09% |

## Plugins (owner's widgets)

| Task | State | Notes |
|---|---|---|
| Import widget sources into `plugins/icue-widgets/` | done | config.json (Discord secret), token, built packages, .exe and Corsair SDK wrappers excluded |
| Use them as iCUE compatibility fixtures | pending | M4b |
| Port system-stats → M5.1 | pending | |
| Port media-audio → M5.2 | pending | |
| Port launcher → M5.3 | pending | |
| Port ai-agents → M5.7 | pending | |
| Port discord → M5.8 (Sidekick-level visuals) | pending | |

## Later milestones

| Milestone | State |
|---|---|
| M1 add-evdev-touch-ownership | pending |
| M1b add-gnome-shell-companion | pending |
| M2 add-display-modes-and-pages | pending |
| M3 add-design-system | pending |
| M4 add-plugin-platform | pending |
| M4b add-icue-widget-compat | pending |
| M5.1 to M5.8 plugins | pending |
| M5.9 add-plugin-codenotch (new, owner request) | pending |
| M6 update-packaging-ubuntu | pending |
