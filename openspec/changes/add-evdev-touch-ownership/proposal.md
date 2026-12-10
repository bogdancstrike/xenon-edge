# Change: Agent owns touch through evdev (M1)

## Why
On Ubuntu 26.04 (GNOME 50, Wayland-only) the current touch stack cannot reach the hardware. `xinput` and XI2 only see Xwayland's virtual devices. Even on X11, raw XI2 events can be observed but never consumed, which is why the lock zone works only in Ripple mode and why "block touch while a theme is shown" can't be built. The gesture engine is also timestamped with processing time, which stalls distort (B4). Owning the kernel input device fixes all three, works the same on every compositor, and fails open when the agent dies.

## What Changes
- New `EvdevTouch` source: it opens the digitizer interface (`hid-multitouch` on `27c0:0859`, the interface that exposes `ABS_MT_SLOT`) chosen by capability, never by name. It decodes multitouch protocol Type B with libevdev, including `SYN_DROPPED` resync.
- Exclusive ownership through `EVIOCGRAB` (libevdev grab) whenever EdgeLine is in Theme mode. Released in Desktop mode.
- Kernel event timestamps feed the gesture engine (fixes B4).
- The calibration matrix is applied in the agent to every contact (fixes B9).
- The lock zone applies in every mode where the agent owns touch.
- Hotplug through a udev monitor (unplug and replug, suspend and resume).
- Desktop-mode output mapping on GNOME: write the touchscreen-to-monitor mapping (`org.gnome.desktop.peripherals.touchscreen` relocatable schema `output` key) so desktop touch lands on the Edge.
- **BREAKING:** on Tier 1 the touch modes `main-cursor`, `own-pointer` and `ripple` are replaced by Theme ownership plus compositor-native Desktop touch. They remain only on Tier 3 X11 sessions.
- New udev rule granting the seat user (`uaccess`) access to the digitizer's event node only.
- Touch page: the Gestures and Lock zone cards are enabled (removes `TOUCH_FEATURES_LIVE`).

## Impact
- Affected specs: `touch-input` (MODIFIED, ADDED)
- Affected code: new `agent/src/input/EvdevTouch.*`, `input/TouchFrame.h`, `input/UdevMonitor.*`, `core/Gestures.*` (timestamps), `agent/Api.cpp`, `ui/renderer/page-touch.js`, `udev/61-edgeline-touch.rules`
- New dependencies: libevdev, libudev
- ADR: `planning/decisions/ADR-001-evdev-touch-ownership.md`
