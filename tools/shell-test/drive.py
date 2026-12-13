#!/usr/bin/env python3
"""Drives the headless shell started by run.sh and checks the pointer fence.

The layout mirrors the reference desk: a wide screen with the "Edge" centred
below it, and the Ubuntu dock hiding at the bottom of the wide screen, to be
revealed by pushing the pointer against that border. That border is exactly
where the Edge begins, which is what used to break:

  - the fence's barrier stood on the same line as the dock's own, and only
    one barrier on a line is ever hit, so the dock stopped feeling the push;
  - a pointer stopped by a barrier rests ON its line, which was the Edge's
    first row.

SPDX-License-Identifier: GPL-3.0-or-later
"""
import json
import sys
import time

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

MAIN = (1920, 1080)
EDGE = (1280, 720)
EDGE_X = 320
BORDER = MAIN[1]            # y of the Edge's first row

failures = []
notes = []


def check(ok, what, detail=""):
    line = f"{'ok  ' if ok else 'FAIL'} {what}{(' - ' + detail) if detail else ''}"
    print(line, flush=True)
    if not ok:
        failures.append(what)


class Shell:
    def __init__(self):
        self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)

    def call(self, name, path, iface, method, args=None, conn=None, timeout=5000):
        return (conn or self.bus).call_sync(name, path, iface, method, args, None,
                                            Gio.DBusCallFlags.NONE, timeout, None)

    def has_name(self, name):
        r = self.call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus",
                      "NameHasOwner", GLib.Variant("(s)", (name,)))
        return r.unpack()[0]

    def eval(self, js):
        ok, out = self.call("org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "Eval",
                            GLib.Variant("(s)", (js,))).unpack()
        if not ok:
            raise RuntimeError(f"Eval failed: {out}\n{js}")
        return json.loads(out) if out else None

    def wait(self, what, fn, seconds=30.0, step=0.1):
        end = time.monotonic() + seconds
        last = None
        while time.monotonic() < end:
            try:
                last = fn()
                if last:
                    return last
            except Exception as e:  # the shell is still coming up
                last = e
            time.sleep(step)
        raise RuntimeError(f"timed out waiting for {what}: {last}")


def close_overview(sh):
    """Closes the overview and waits until it has stayed closed for a second."""
    quiet = 0
    for _ in range(100):
        if sh.eval("Main.overview.visible || Main.overview.animationInProgress"):
            sh.eval("(Main.overview.hide(), true)")
            quiet = 0
        else:
            quiet += 1
            if quiet >= 5:
                return
        time.sleep(0.2)
    raise RuntimeError("the overview would not stay closed")


def arrange(sh):
    """Puts the second screen centred below the first."""
    serial, monitors, _logical, _props = sh.call(
        "org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig",
        "org.gnome.Mutter.DisplayConfig", "GetCurrentState").unpack()
    found = {}
    for (connector, _v, _p, _s), modes, _mprops in monitors:
        for mode_id, w, h, _rate, _pref, _scales, _props2 in modes:
            if (w, h) in (MAIN, EDGE):
                found[(w, h)] = (connector, mode_id)
    if MAIN not in found or EDGE not in found:
        raise RuntimeError(f"virtual monitors not found: {found}")
    logical = [
        (0, 0, 1.0, 0, True, [(found[MAIN][0], found[MAIN][1], {})]),
        (EDGE_X, BORDER, 1.0, 0, False, [(found[EDGE][0], found[EDGE][1], {})]),
    ]
    sh.call("org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig",
            "org.gnome.Mutter.DisplayConfig", "ApplyMonitorsConfig",
            GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", (serial, 1, logical, {})))
    return found[EDGE][0]


POINTER_SETUP = """
(() => {
  const Clutter = imports.gi.Clutter;
  const seat = global.stage.get_context().get_backend().get_default_seat();
  globalThis.__vp = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
  return true;
})()
"""


def pointer(sh):
    return tuple(sh.eval("global.get_pointer().slice(0, 2)"))


def move_to(sh, x, y):
    """Absolute motion, checked: a device that was just made drops its first events."""
    for _ in range(40):
        sh.eval(f"(globalThis.__vp.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), {x}, {y}), true)")
        time.sleep(0.08)
        if pointer(sh) == (x, y):
            return
    raise RuntimeError(f"the virtual pointer did not reach {x},{y}: it is at {pointer(sh)}")


def push(sh, dx, dy, steps, pause=0.012):
    """Relative motion in small steps, as a mouse sends it. Returns every position seen."""
    seen = []
    for _ in range(steps):
        sh.eval(f"(globalThis.__vp.notify_relative_motion(imports.gi.GLib.get_monotonic_time(), {dx}, {dy}), true)")
        time.sleep(pause)
        seen.append(pointer(sh))
    return seen


DOCK = """
(() => {
  const d = Main.uiGroup.get_children().find((a) => a.name === 'dashtodockContainer');
  if (!d) return null;
  return {state: d._dockState, barrier: !!d._barrier, pressure: !!d._pressureBarrier};
})()
"""


DOCK_DEBUG = """
(() => {
  const d = Main.uiGroup.get_children().find((a) => a.name === 'dashtodockContainer');
  return {state: d._dockState, barrier: !!d._barrier, pressure: !!d._pressureBarrier, canPressure: d._canUsePressure,
    autohide: d._autohideIsEnabled, intellihide: d._intellihideIsEnabled, hover: d._box && d._box.hover, overview: Main.overview.visible,
    monitor: d._monitor && d._monitor.index, fixed: d._fixed ?? null, y: d.y, h: d.height};
})()
"""


def dock(sh):
    return sh.eval(DOCK)


def fence_state(sh):
    r = sh.call("dev.edgeline.Shell", "/dev/edgeline/Shell", "dev.edgeline.Shell1", "GetFenceState")
    return r.unpack()[0]


def companion_version(sh):
    r = sh.call("dev.edgeline.Shell", "/dev/edgeline/Shell", "org.freedesktop.DBus.Properties", "Get",
                GLib.Variant("(ss)", ("dev.edgeline.Shell1", "Version")))
    return r.unpack()[0]


def main():
    sh = Shell()
    sh.wait("the shell", lambda: sh.has_name("org.gnome.Shell"), 60)
    sh.wait("Eval", lambda: sh.eval("1 + 1") == 2, 60)
    sh.wait("the companion", lambda: sh.has_name("dev.edgeline.Shell"), 30)
    version = companion_version(sh)
    print(f"companion interface version {version}", flush=True)
    edge = arrange(sh)
    sh.wait("the layout", lambda: sh.eval("global.display.get_n_monitors()") == 2
            and sh.eval(f"(() => {{ for (let i = 0; i < 2; i++) {{ const g = global.display.get_monitor_geometry(i); if (g.y === {BORDER}) return g.x === {EDGE_X}; }} return false; }})()"), 15)
    # A session starts in the overview, where the dock is always shown.
    sh.wait("start-up to finish", lambda: sh.eval("!Main.layoutManager._startingUp"), 30)
    close_overview(sh)
    sh.eval(POINTER_SETUP)
    time.sleep(1.0)
    has_dock = dock(sh) is not None
    if not has_dock:
        notes.append("the Ubuntu dock is not installed here: the dock checks were skipped")

    # ---- without the fence the Edge is an ordinary screen below
    move_to(sh, 960, 700)
    push(sh, 0, 10, 120)
    x, y = pointer(sh)
    check(y >= BORDER + 40, "no fence: the pointer walks onto the Edge", f"at {x},{y}")

    # ---- the fence goes up with the pointer on the Edge: it is put outside
    owner = Gio.DBusConnection.new_for_address_sync(
        Gio.dbus_address_get_for_bus_sync(Gio.BusType.SESSION, None),
        Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)
    n = sh.call("dev.edgeline.Shell", "/dev/edgeline/Shell", "dev.edgeline.Shell1", "SetPointerFence",
                GLib.Variant("(s)", (edge,)), conn=owner).unpack()[0]
    check(n == 1, "the fence puts up one barrier for the one shared border", f"{n}")
    time.sleep(0.3)
    x, y = pointer(sh)
    if version >= 4:
        check(y == BORDER - 1, "a pointer on the Edge is moved to the neighbour when the fence goes up", f"at {x},{y}")
    move_to(sh, 960, 700)
    time.sleep(1.2)   # the dock hides again once the pointer has left it
    if has_dock:
        try:
            d = sh.wait("the dock to hide", lambda: (lambda s: s if s and s["state"] == 0 and s["barrier"] else None)(dock(sh)), 8)
        except RuntimeError:
            raise RuntimeError(f"the dock did not hide: {sh.eval(DOCK_DEBUG)}")
        check(d["barrier"], "the hidden dock has its pressure barrier on the border")

    # ---- push down against the border, as when calling the dock
    seen = push(sh, 0, 6, 110)
    time.sleep(0.25)
    x, y = pointer(sh)
    deepest = max(p[1] for p in seen)
    check(y < BORDER, "fenced: the pointer rests on the neighbour, not on the Edge", f"rests at {x},{y}")
    check(deepest <= BORDER + 1, "fenced: it never gets past the fence", f"deepest y seen {deepest}")
    resting_on_edge = sum(1 for p in seen[-30:] if p[1] >= BORDER)
    check(resting_on_edge <= 3, "fenced: while pushing it is not left sitting on the Edge",
          f"{resting_on_edge} of the last 30 samples were on the Edge")
    if has_dock:
        d = dock(sh)
        check(d["state"] in (1, 2), "the dock still answers the push (its barrier is hit before the fence)",
              f"dock state {d['state']}")
    if version >= 4:
        st = fence_state(sh)
        check(st["guard"] and st["drawing"], "next to the Edge the cursor is drawn clipped to its own screen",
              json.dumps({k: v for k, v in st.items()}))
        visible = sh.eval("global.backend.get_cursor_tracker().get_pointer_visible()")
        check(visible is False, "and the system cursor, which would spill onto the Edge, is hidden")
        clip = sh.eval("""
(() => {
  const a = global.stage.get_children().find((c) => c.content && c.content.constructor.name === 'EdgelineSpriteContent');
  if (!a) return null;
  const [has, cx, cy, cw, ch] = a.get_clip ? [a.has_clip, ...a.get_clip()] : [false, 0, 0, 0, 0];
  return {visible: a.visible, y: a.y, h: a.height, has, cy, ch};
})()""")
        if clip and clip["visible"]:
            bottom = clip["y"] + clip["cy"] + clip["ch"]
            check(clip["has"] and bottom <= BORDER, "nothing of the drawn cursor reaches the Edge",
                  f"its last row is y {bottom - 1}")
        else:
            notes.append(f"no cursor picture in this headless shell, the clip was not measured ({clip})")

        # ---- away from the Edge everything is handed back
        move_to(sh, 960, 300)
        time.sleep(0.3)
        st = fence_state(sh)
        visible = sh.eval("global.backend.get_cursor_tracker().get_pointer_visible()")
        check(not st["drawing"] and visible is True, "away from the Edge the system cursor is back")

        # ---- sideways along the border the pointer still cannot slip in
        move_to(sh, EDGE_X + 20, BORDER - 3)
        seen = push(sh, 7, 5, 60)
        time.sleep(0.2)
        x, y = pointer(sh)
        check(y < BORDER, "sliding along the border does not let it in either", f"rests at {x},{y}")

    # ---- the fence belongs to its owner: gone when the owner leaves the bus
    move_to(sh, 960, BORDER - 2)
    time.sleep(0.2)
    owner.close_sync(None)
    time.sleep(0.6)
    r = sh.call("dev.edgeline.Shell", "/dev/edgeline/Shell", "org.freedesktop.DBus.Properties", "Get",
                GLib.Variant("(ss)", ("dev.edgeline.Shell1", "FenceConnector"))).unpack()[0]
    visible = sh.eval("global.backend.get_cursor_tracker().get_pointer_visible()")
    check(r == "" and visible is True, "when its owner leaves the bus the fence and the cursor guard are gone",
          f"connector '{r}', cursor visible {visible}")
    move_to(sh, 960, 700)
    time.sleep(1.2)
    push(sh, 0, 10, 120)
    x, y = pointer(sh)
    check(y >= BORDER + 40, "and the Edge is an ordinary screen again", f"at {x},{y}")

    for n_ in notes:
        print(f"note {n_}")
    if failures:
        print(f"\n{len(failures)} check(s) failed")
        return 1
    print("\nshell-fence (live): ok")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001
        print(f"FAIL the test could not run: {e}")
        sys.exit(2)
