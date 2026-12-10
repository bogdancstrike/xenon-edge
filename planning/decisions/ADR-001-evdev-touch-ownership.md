# ADR-001: The agent owns touch through evdev with an exclusive grab

- Status: Accepted (pending spike S1 validation)
- Date: 2026-12-10
- Change: `add-evdev-touch-ownership`

## Context
- Upstream reads touch with XI2 raw events and controls it with `xinput`. On Ubuntu 26.04 (GNOME 50, Wayland-only), both only see Xwayland's virtual devices, so neither reaches the real digitizer.
- Even on X11, raw events can be observed but not consumed, so the lock zone works only when the device is floated, and "block touch while a theme is shown" can't be built.
- Gesture timing uses processing time, which agent stalls distort.

## Decision
- Read the `hid-multitouch` digitizer node directly with libevdev, selected by capability.
- Hold `EVIOCGRAB` in Theme mode and release it in Desktop mode.
- Use kernel monotonic timestamps, and apply calibration in the agent.
- Grant access with a udev `uaccess` rule scoped to `27c0:0859`.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Keep XI2 and xinput | Doesn't work on Tier 1 at all; can't consume events |
| uinput re-injection (grab, then re-emit to a virtual device) | Needs write access to `/dev/uinput`, a global injection capability; extra latency; unnecessary because the compositor can read the device natively in Desktop mode |
| libinput in the agent | Duplicates the compositor; its gesture handling isn't what the panel needs; device ownership semantics are unchanged |
| Compositor-specific APIs | None on GNOME for exclusive touch ownership by a client |

## Consequences
- Positive: works on every compositor; true blocking; lock zone in all owned states; accurate timing; fails open on crash (the kernel drops the grab when the fd closes).
- Negative: a new udev rule; the Desktop-mode output mapping must be set in GNOME settings; the transition edge cases (R1) need careful handling.
- Follow-ups: spike S1; AC-1.3, AC-1.4, AC-1.8.
