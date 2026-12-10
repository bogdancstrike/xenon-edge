# Analysis of upstream EdgeLine v0.7.0

Source: https://github.com/aabdelghani/corsair-xeneon-edge-linux at commit `ad6cb82`.

## Architecture today

```
                 $XDG_RUNTIME_DIR/edgeline.sock (NDJSON, 0600)
 ┌──────────────┐      ┌─────────────────────────────────────────────┐
 │ Electron UI  │◄────►│ edgeline-agent (C++17, Qt Core/Network/DBus)│
 │ main.js      │      │  DdcClient ─ ddcutil (QProcess queue)       │
 │  ├ control   │      │  HidTransport ─ hidraw (Bragi, brightness)  │
 │  ├ dashboard │      │  TouchControl ─ xinput CLI (fork per query) │
 │  ├ ripple    │      │  TouchEventSource ─ XI2 raw touch on root   │
 │  └ calibrate │      │  SensorSource ─ /proc, sysfs, nvidia-smi    │
 └──────────────┘      │  Mpris/NotificationWatcher ─ D-Bus          │
 edgeline CLI ────────►│  Gestures (pure), Profiles, Rules, Focus    │
                       └─────────────────────────────────────────────┘
```

Strengths to keep:
- one process owns the hardware and the UI owns none
- a socket API scriptable from a shell
- controls built from what the device reports over DDC/CI
- a pure-logic library with real tests (the `CHECK` macro)
- a strict renderer CSP
- honest "not supported" states in the UI

## Bugs

| ID | Sev | Location | Finding | Status | Fixed in |
|---|---|---|---|---|---|
| B1 | High | `agent/src/agent/main.cpp` | Signal handler calls `RpcServer::stop()` and `QCoreApplication::quit()`, which are not async-signal-safe | Confirmed in code | harden-agent-runtime |
| B2 | High | `TouchControl.cpp`, `Api::toolPath/toolVersion`, `SensorSource.cpp:202,281` | Synchronous `QProcess::waitForFinished` (up to 3 s) on the only thread. `state.all` spawns `which` and `--version` for several tools | Confirmed | harden-agent-runtime |
| B3 | High | `TouchControl::mode()` | Spawns `xinput` 2+2N times per call, from `state.all`, `touchConfigSnapshot` and `syncTouchStreaming` | Confirmed | harden-agent-runtime |
| B4 | High | `Api::onTouchPoint` | Gesture timestamps from `QDateTime::currentMSecsSinceEpoch()` at processing time. Loop stalls (B2, B3) distort tap and swipe timing | Code confirmed; effect is a strong hypothesis | add-evdev-touch-ownership |
| B5 | Med | `TouchEventSource::processRawTouch` | Contacts keyed by touch id only. Matching `deviceid` or `sourceid` with an `XIAllDevices` selection may duplicate contacts in attached modes | Hypothesis | harden-agent-runtime (X11), superseded by evdev |
| B6 | Low | `TouchEventSource::start` | Events queued by Xlib during `XIQueryDevice` aren't drained, so the notifier doesn't fire for them | Confirmed path | harden-agent-runtime |
| B7 | High (touch) | `ui/renderer/dashboard.js render()` | `replaceChildren` rebuilds every tile on each `sensors` event and again every 1 s. Buttons replaced between pointerdown and pointerup lose the tap. Two full DOM rebuilds per second | Confirmed | add-design-system |
| B8 | Med | `sensors.stream`, `touch.stream` | Global switches: any client can stop the panel's streams | Confirmed (documented) | harden-agent-runtime |
| B9 | Med | `normalizeXY` | Uses `raw_values` from before the transformation matrix, so ripple, lock zone and gestures ignore calibration | Confirmed | add-evdev-touch-ownership |
| B10 | Med | `ui/edge-display.js` | Detection by resolution: a secondary 3840x1080 is taken for the Edge | Confirmed (documented) | harden-agent-runtime |
| B11 | Low | `TouchControl::deviceMovesPointer/deviceMasterId` | `contains("id=%d")` substring match (`id=2` matches `id=22`) | Confirmed | harden-agent-runtime |
| B12 | Low | `Api::syncTouchStreaming` | Redundant `(lockZone.enabled && ripple)` clause | Confirmed | harden-agent-runtime |

## Resource efficiency

| Area | Today | Target |
|---|---|---|
| GPU telemetry | `nvidia-smi` fork every second | NVML through dlopen |
| Dashboard renderer | Full DOM rebuild about twice a second | Patch values only; pause when hidden or blanked |
| Windows on the Edge | Up to 3 renderers (dashboard, ripple, calibration) | 1 stage |
| Agent hot paths | Forks on queries | Zero spawns, measured by counter |
| History | In the renderer, lost on reload | In the agent, two tiers |
| Sensor files | Opened per tick | Persistent fds with pread |

## Platform finding (critical for the user)

Ubuntu 26.04 LTS ships GNOME 50, which is Wayland-only (there's no Xorg session). The upstream touch stack (`xinput`, XI2) only sees Xwayland's virtual devices there, so touch modes, raw touch, gestures and the lock zone cannot work on the user's machine as built. This makes `add-evdev-touch-ownership` mandatory and drives `add-gnome-shell-companion`. See `PLATFORM-UBUNTU-26.04.md`.

## Reference projects reviewed

| Project | Platform | Takeaways |
|---|---|---|
| marcimastro98/Xenon | Win, macOS, Linux | Semantic theme roles with derived palettes; glass material and panel opacity; sandboxed SDK widgets with a message bridge and per-widget perf probe; Claude Code approvals with hold-to-allow for dangerous requests; layout mode with pages |
| inerthel-agi/icue-edge-widgets | Windows (iCUE) plus Tauri companion | Companion feeds widgets local data; per-widget storage namespaced by `uniqueId`; capped JSON reads; AI usage, agent activity and audio mixer widgets |
| scottreed/iCue-Extensions-for-Xeneon-Edge | Windows (iCUE) | Real iCUE manifest (`interactive`, `min_app_version`); property meta tags and settings groups |
| SilverFuel/xeneon-widgets | Windows host | Trusted extension publishers list; hosted dashboard model |
| chadvegas/kira-edge | macOS (Swift) | Edge drawer hot zone; privacy mask; widget catalogue and editor |
| Elgato marketplace: Clipboard, Steam Hub, Music Widget, My Discord Widget, Task Board Edge | Windows (iCUE) | The customisation vocabulary (themes, accent sliders, card, corner and font styles, skins, animated backgrounds, S to XL in both orientations, on-widget plus host settings); companion-app pairing; offline caching with Try again; undo everywhere |
