# Tasks: add-evdev-touch-ownership (M1)

## 1. Spike (2 days, do first)
- [x] 1.1 On Ubuntu 26.04 hardware: confirm which event node carries contacts, its axis ranges, and that `EVIOCGRAB` stops Mutter (`libinput debug-events` shows nothing) (event4, 15 slots, X 0..16383 res 76, Y 0..9599 res 106; grab verified with tools/grabprobe)
- [ ] 1.2 Test grab while a finger is down: does Mutter cancel the touch or leave it stuck? Record the result in design.md (AC-1.8)
- [ ] 1.3 Record 30 replay fixtures per gesture plus a noise set with `edgeline touch record` (the recorder and `edgeline touch replay` are done; the fixtures need real fingers on the panel)

## 2. Input core
- [x] 2.1 `UdevMonitor`: enumerate and watch for add/remove of the digitizer (capability-based selection) (`linux/UdevMonitor`, `input/EvdevTouch::findDevice`)
- [x] 2.2 `EvdevTouch`: open, set `EVIOCSCLOCKID`, libevdev, `QSocketNotifier`, Type-B slot decoder, `SYN_DROPPED` resync (`input/EvdevTouch`, `input/MtDecoder`; slots seeded from libevdev at open)
- [x] 2.3 `TouchFrame` and contact lifecycle (begin, update, end, cancel) (MtDecoder ContactEvent begin/move/end; cancelAll on reset)
- [x] 2.4 Grab and ungrab state machine with deferred ungrab and a 2 s timeout (`input/GrabPolicy` + tests)
- [x] 2.5 Calibration matrix applied in the agent. Unit tests with known matrices (AC-1.6) (affine matrix in EvdevTouch, `touch.calibration` RPC)
- [x] 2.6 Lock zone applied before gestures and plugin delivery (AC-1.5) (Api::onTouchPoint before gestures; integration test both ways)

## 3. Gestures
- [x] 3.1 Gesture engine takes `tUs` from frames, never wall clock (B4) (kernel CLOCK_MONOTONIC tUs; a 150 ms tap during a 400 ms stall is still a tap)
- [ ] 3.2 Re-tune thresholds from the replay fixtures. Thresholds stay in panel pixels
- [ ] 3.3 Replay test suite: recognition at least 98%, false positives at most 1% (AC-1.1)

## 4. Desktop mapping and permissions
- [x] 4.1 Write the GNOME touchscreen `output` mapping from the Edge identity. Verify desktop touch lands on the Edge (AC-1.9) (gsettings path for 27c0:0859 -> CRX / XENEON EDGE / serial)
- [x] 4.2 `udev/61-edgeline-touch.rules`. postinst runs `udevadm trigger --subsystem-match=input`
- [x] 4.3 Diagnostics: `edgeline touch doctor` reports the node, its permissions, grab state, mapping and last frame (`agent/src/cli/TouchTools.cpp`; also the controller on USB, the udev rule, calibration; `--json`; exit 1 on a problem; covered by `test_m1_touch.py`)

## 5. RPC and UI
- [x] 5.1 `touch.state` gains `{owner:"agent"|"compositor", node, grabbed, contacts}`
- [x] 5.2 Remove `TOUCH_FEATURES_LIVE`. Enable the Gestures and Lock zone cards
- [x] 5.3 Hide the X11 touch modes on Tier 1. Show the migration note once (shown only on X11, at the bottom of the page)

## 6. Verification
- [x] 6.1 VM test with a uinput virtual touchscreen that mimics the descriptor and axis ranges (AC-1.3, AC-1.4, AC-1.5) (`tests/integration/test_m1_touch.py` with `tools/fake_edge_touch`, 20 checks)
- [ ] 6.2 Hardware: 10-contact soak (AC-1.2), latency trace (AC-1.7), hotplug and suspend (AC-1.10)

## 7. Display mode switching (owner request)
- [x] 7.1 `mode.get` / `mode.set` / `mode.toggle` (optional target); `edgeline mode [toggle|dashboard|desktop]`
- [x] 7.2 Alt+` as a GNOME custom keybinding installed on first run; GNOME's `<Alt>Above_Tab` switch-group freed and restored on disable; Settings toggle
- [x] 7.3 The dashboard window turns taps (agent touch.point) into clicks on the element under the finger (`ui/renderer/stage-touch.js`)
