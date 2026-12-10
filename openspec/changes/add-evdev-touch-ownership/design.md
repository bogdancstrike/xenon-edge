# Design: add-evdev-touch-ownership

## Context
- The panel exposes two evdev nodes, both named `wch.cn TouchScreen`. Only the `hid-multitouch` interface carries contacts (upstream `docs/TOUCH.md`).
- GNOME 50 on Ubuntu 26.04 is Wayland-only, so libinput inside Mutter reads the evdev node directly.
- `EVIOCGRAB` gives one file descriptor exclusive delivery. Other readers, Mutter's libinput included, get no events until the grab is released or the fd is closed.

## Goals / Non-goals
- Goals: exclusive ownership in Theme mode; native compositor touch in Desktop mode; kernel timestamps; lock zone in all owned states; hotplug; no root.
- Non-goals: re-injecting touch through uinput, and replacing the compositor's own gesture handling in Desktop mode.

## Decisions

### Device selection
Enumerate with libudev: `SUBSYSTEM=input`, `ID_INPUT_TOUCHSCREEN=1`, parent HID vendor `27c0`, product `0859`. Choose the node whose libevdev reports `ABS_MT_SLOT` and `ABS_MT_TRACKING_ID`. Don't compare names, because the emulation node shares the name.

### Frame model
```cpp
struct Contact { int slot; int trackingId; double nx, ny; bool active; };
struct TouchFrame {
  int64_t tUs;                      // from input_event.time (CLOCK_MONOTONIC via EVIOCSCLOCKID)
  std::array<Contact, 16> slots;    // Edge advertises up to 15 contacts
  uint16_t changedMask;             // slots changed in this frame
};
```
`EVIOCSCLOCKID(CLOCK_MONOTONIC)` is set at open, so timestamps survive wall-clock changes. A frame is committed on `SYN_REPORT`. On `SYN_DROPPED`, call `libevdev_next_event` with `LIBEVDEV_READ_FLAG_SYNC` until sync is complete, then synthesise end events for slots that disappeared.

### Grab transitions (avoid stuck contacts)
- **Grab** (to Theme): if no slot is active, grab immediately. If contacts are down (the hotkey was pressed while touching), grab immediately anyway and treat those contacts as "foreign": they are never delivered to plugins, and they are forgotten when they lift. The compositor then stops receiving events for a touch it thinks is still down. Whether Mutter's libinput cancels that touch cleanly or leaves it stuck must be verified on hardware (AC-1.8). If it sticks, fall back to deferring the grab until all slots lift, with a 1 s timeout.
- **Ungrab** (to Desktop): defer the ungrab until all slots have lifted, with a 2 s safety timeout after which we ungrab anyway. This keeps the compositor from seeing a contact begin halfway through.

### Coordinates and calibration
`nx = (x - absX.min) / (absX.max - absX.min)`, same for y. Then apply the stored 3x3 calibration matrix in the agent. The matrix is the same one the existing `Calibration` solver produces, so profiles stay compatible.

### Lock zone
Unchanged semantics: judged by where the contact started. It is applied before contacts reach the gesture engine and the stage, so any state where the agent owns touch can drop the contact.

### Desktop-mode mapping on GNOME
GNOME maps a touchscreen to a monitor through the relocatable schema `org.gnome.desktop.peripherals.touchscreen:/org/gnome/desktop/peripherals/touchscreens/<VID>:<PID>/` with key `output` = `[vendor, product, serial]`. The agent writes it from the identity found in M0, once and idempotently, and reports success.

### Permissions
`udev/61-edgeline-touch.rules`:
```
SUBSYSTEM=="input", KERNEL=="event*", ENV{ID_INPUT_TOUCHSCREEN}=="1", \
  ATTRS{idVendor}=="27c0", ATTRS{idProduct}=="0859", TAG+="uaccess"
```
This grants access only to the active seat's user, only for this controller. Keyboards and mice are never covered.

## Risks / Trade-offs
- A contact stuck in the compositor across a grab: mitigated by deferred ungrab and the AC-1.8 test.
- The panel firmware may also emit on the pointer-emulation node in some states. In Theme mode, grab that node too if it emits (detected at runtime).
- The `uaccess` rule needs a re-plug or `udevadm trigger` after install. The postinst triggers it.

## Migration
On first start of Next on Tier 1, a saved touch mode of `ripple`, `own-pointer` or `main-cursor` maps to Desktop mode. The Touch page explains the new model once.
