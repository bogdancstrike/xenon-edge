# Tasks: harden-agent-runtime (M0)

## 1. Shutdown and event loop
- [x] 1.1 Replace `std::signal` with `signalfd`, or a self-pipe plus `QSocketNotifier`. Quit from the event loop (B1, AC-0.1)
- [x] 1.2 Add `LoopLagProbe`: a 10 ms QTimer measuring scheduling delay into an HDR-style histogram (AC-0.2)
- [x] 1.3 Add a spawn counter that wraps every `QProcess::start` in the agent (AC-0.3)
- [x] 1.4 `agent.perf` RPC returning `{lagP50,lagP99,lagMax,rssKb,cpuPct,spawns}`, plus a CLI `edgeline perf`

## 2. Remove blocking calls
- [x] 2.1 `ToolInfo` cache: resolve `ddcutil`, `xinput` and colormgr paths and versions once, asynchronously, at startup (B2)
- [x] 2.2 `systemSnapshot()` reads only from the cache (AC-0.3)
- [x] 2.3 `SensorSource`: remove `waitForFinished` at lines 202 and 281. Replace them with async QProcess or a native API
- [x] 2.4 `NvmlGpu`: dlopen `libnvidia-ml.so.1`. Read util, memory, temperature, power, clocks and fan. Fall back to async `nvidia-smi` only if NVML is missing (AC-0.6)
- [x] 2.5 `TouchControl`: on Tier 3 replace `xinput list` parsing with `XIQueryDevice` (attachment, enabled), cached and invalidated on `XI_HierarchyChanged` (B3, B11). On Tier 1 the class reports `Unsupported` without spawning anything

## 3. Subscriptions
- [x] 3.1 `RpcServer`: per-connection subscription set. Release on disconnect (B8, AC-0.4)
- [x] 3.2 `sensors.subscribe` / `sensors.unsubscribe` and `touch.subscribe` / `touch.unsubscribe`. Keep `*.stream` as deprecated aliases mapped onto the caller's own subscription
- [x] 3.3 Sensor interval = the minimum of the subscribers' requested intervals, clamped to 250..10000 ms

## 4. XI2 reader fixes (Tier 3 only)
- [x] 4.1 Drain `XEventsQueued(QueuedAlready)` after `start()` and after each `queryDevices()` (B6) (`drainQueued()` after start; the read loop's XPending covers events queued during queryDevices)
- [x] 4.2 Key contacts by (sourceid, touchid). Ignore events whose deviceid is a master device (B5) (masters from XIQueryDevice; published ids are per (sourceid, touchid); also fixed: the reader's signal was never connected, Qt refusing UniqueConnection for a lambda)
- [x] 4.3 Remove the redundant lock-zone clause (B12) (already gone from `syncTouchStreaming`)

## 5. Edge identity
- [x] 5.1 Agent `display.edge` RPC and event: on GNOME, call `org.gnome.Mutter.DisplayConfig.GetCurrentState` and match monitors whose vendor and product identify the Edge. Otherwise parse `/sys/class/drm/*/edid` (B10, AC-0.5)
- [x] 5.2 Record the real EDID vendor, product and name strings from hardware in `docs/HARDWARE.md` and a test fixture (`docs/HARDWARE.md`; fixtures in `agent/tests/fixtures/displays`)
- [x] 5.3 `edge-display.js`: prefer the agent's identity (connector plus logical geometry) to match the Electron display. Keep the resolution heuristic only as a last resort, labelled "guessed" in the UI (`locateEdge` matches the agent's logical position to Electron's bounds; no aspect-ratio guess when the agent reports no Edge; Settings marks a guess)

## 6. Replay harness
- [x] 6.1 Fixture format `touch-replay/v1` (JSONL: `{t_us, slot, id, x, y, phase}` plus a device header with axis ranges)
- [x] 6.2 `edgeline touch record <file> --seconds N` (evdev source from M1. XI2 source for legacy fixtures) (evdev source done, kernel timestamps, refuses while the dashboard holds the grab; plus `edgeline touch replay <file>`. The XI2 source is dropped: Tier 1 is Wayland, where XI2 sees no touch)
- [x] 6.3 `touch_replay` test driver that feeds the gesture engine with the original timestamps

## 7. Verification
- [x] 7.1 CI: perf job runs the agent under Xvfb with fake ddcutil and asserts AC-0.2 and AC-0.3 (`.github/workflows/ci.yml`: agent build + ctest, AC-0.3 and AC-0.2 (30 s) and the AC-0.1 soak under xvfb-run with the fake ddcutil; UI tests; spec checker. First run green in 3 min)
- [x] 7.2 Signal soak: 100 SIGTERM cycles with 5 streaming clients (AC-0.1)
- [x] 7.3 Display table tests for AC-0.5
