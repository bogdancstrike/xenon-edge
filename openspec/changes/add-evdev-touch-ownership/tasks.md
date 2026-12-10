# Tasks: add-evdev-touch-ownership (M1)

## 1. Spike (2 days, do first)
- [ ] 1.1 On Ubuntu 26.04 hardware: confirm which event node carries contacts, its axis ranges, and that `EVIOCGRAB` stops Mutter (`libinput debug-events` shows nothing)
- [ ] 1.2 Test grab while a finger is down: does Mutter cancel the touch or leave it stuck? Record the result in design.md (AC-1.8)
- [ ] 1.3 Record 30 replay fixtures per gesture plus a noise set with `edgeline touch record`

## 2. Input core
- [ ] 2.1 `UdevMonitor`: enumerate and watch for add/remove of the digitizer (capability-based selection)
- [ ] 2.2 `EvdevTouch`: open, set `EVIOCSCLOCKID`, libevdev, `QSocketNotifier`, Type-B slot decoder, `SYN_DROPPED` resync
- [ ] 2.3 `TouchFrame` and contact lifecycle (begin, update, end, cancel)
- [ ] 2.4 Grab and ungrab state machine with deferred ungrab and a 2 s timeout
- [ ] 2.5 Calibration matrix applied in the agent. Unit tests with known matrices (AC-1.6)
- [ ] 2.6 Lock zone applied before gestures and plugin delivery (AC-1.5)

## 3. Gestures
- [ ] 3.1 Gesture engine takes `tUs` from frames, never wall clock (B4)
- [ ] 3.2 Re-tune thresholds from the replay fixtures. Thresholds stay in panel pixels
- [ ] 3.3 Replay test suite: recognition at least 98%, false positives at most 1% (AC-1.1)

## 4. Desktop mapping and permissions
- [ ] 4.1 Write the GNOME touchscreen `output` mapping from the Edge identity. Verify desktop touch lands on the Edge (AC-1.9)
- [ ] 4.2 `udev/61-edgeline-touch.rules`. postinst runs `udevadm trigger --subsystem-match=input`
- [ ] 4.3 Diagnostics: `edgeline touch doctor` reports the node, its permissions, grab state, mapping and last frame

## 5. RPC and UI
- [ ] 5.1 `touch.state` gains `{owner:"agent"|"compositor", node, grabbed, contacts}`
- [ ] 5.2 Remove `TOUCH_FEATURES_LIVE`. Enable the Gestures and Lock zone cards
- [ ] 5.3 Hide the X11 touch modes on Tier 1. Show the migration note once

## 6. Verification
- [ ] 6.1 VM test with a uinput virtual touchscreen that mimics the descriptor and axis ranges (AC-1.3, AC-1.4, AC-1.5)
- [ ] 6.2 Hardware: 10-contact soak (AC-1.2), latency trace (AC-1.7), hotplug and suspend (AC-1.10)
