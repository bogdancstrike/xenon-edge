#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""M1 evdev touch, against a virtual panel (uinput) with the Edge's axes.

The virtual panel needs root, so it is started separately and driven through
a FIFO; this test runs unprivileged:

    mkfifo $D/in; sudo build/fake_edge_touch < $D/in > $D/out &
    EDGELINE_FAKE_TOUCH_DIR=$D python3 test_m1_touch.py

A runtime udev rule must mark "EdgeLine test TouchScreen" LIBINPUT_IGNORE_DEVICE
so the compositor never acts on simulated touches (see docs/TESTING-TOUCH.md).
"""
import json
import os
import signal
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from agentkit import Agent  # noqa: E402

D = os.environ.get("EDGELINE_FAKE_TOUCH_DIR")
if not D:
    print("SKIP: EDGELINE_FAKE_TOUCH_DIR not set (needs the virtual panel)")
    sys.exit(77)
PROBE = os.environ.get("EDGELINE_GRABPROBE")

W, H = 16383, 9599


class Panel:
    def __init__(self, d):
        self.fifo = open(os.path.join(d, "in"), "w", buffering=1)
        self.outpath = os.path.join(d, "out")

    def nodes(self):
        with open(self.outpath) as f:
            return [l.strip() for l in f if l.startswith("/dev/")]

    def send(self, *cmds):
        for c in cmds:
            self.fifo.write(c + "\n")
        self.fifo.flush()

    def px(self, nx, ny):
        return int(nx * W), int(ny * H)

    def down(self, slot, nx, ny):
        x, y = self.px(nx, ny)
        self.send(f"d {slot} {x} {y}", "s")

    def move(self, slot, nx, ny):
        x, y = self.px(nx, ny)
        self.send(f"m {slot} {x} {y}", "s")

    def up(self, slot):
        self.send(f"u {slot}", "s")


def grab_state(node):
    if not PROBE:
        return None
    return subprocess.run([PROBE, node], capture_output=True, text=True).stdout.strip()


results = []


def check(name, ok, detail=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))


panel = Panel(D)
node = panel.nodes()[-1]
env = {"EDGELINE_TOUCH_DEVICE": "name:EdgeLine test TouchScreen"}
binary = os.environ.get("EDGELINE_AGENT", os.path.join(os.path.dirname(__file__), "..", "..", "build", "edgeline-agent"))
with Agent(binary, extra_env=env) as agent:
    c = agent.client()
    st = c.call("touch.state")["result"]
    check("opens the virtual digitizer by capability", st["evdev"]["available"] and st["evdev"]["node"] == node,
          st["evdev"].get("node") or st["evdev"].get("error"))
    def touch_config(lock=None):
        cfg = {"gestures": {"enabled": True, "bindings": {}}, "lockZone": lock or {"enabled": False}}
        r = c.call("touch.setConfig", cfg)
        assert "result" in r, r

    touch_config()

    # Desktop mode: not grabbed, nothing published to a non-subscriber.
    check("desktop mode: not grabbed", not st["evdev"]["grabbed"] and grab_state(node) in (None, "free"))
    panel.down(0, 0.5, 0.5); panel.up(0)
    ev = c.collect(0.4, "touch.point")
    check("desktop mode: contacts not published", len(ev) == 0, f"{len(ev)} events")

    # Theme mode: grabbed exclusively (AC-1.3 proxy), contacts and gestures flow.
    c.call("mode.set", {"mode": "theme"}); time.sleep(0.2)
    st = c.call("touch.state")["result"]
    check("theme mode: grabbed, owner agent", st["evdev"]["grabbed"] and st["owner"] == "agent")
    check("theme mode: exclusive (another grab is refused)", grab_state(node) in (None, "busy"), grab_state(node))
    panel.down(0, 0.5, 0.5); panel.send("w 60"); panel.up(0)
    ev = c.collect(0.5, "touch.point", "gesture")
    pts = [e for e in ev if e["event"] == "touch.point"]
    gs = [e["data"]["gesture"] for e in ev if e["event"] == "gesture"]
    check("tap delivered as begin/end", [p["data"]["phase"] for p in pts][:1] == ["begin"] and pts[-1]["data"]["phase"] == "end")
    check("tap recognised", gs == ["tap"], gs)
    nx = pts[0]["data"]["nx"] if pts else -1
    check("coordinates normalised from the axis range", abs(nx - 0.5) < 0.001,
          [(p["data"]["phase"], round(p["data"]["nx"], 4), round(p["data"]["ny"], 4)) for p in pts])

    # B4: kernel time, not processing time. Stall the agent 400 ms during a 150 ms tap.
    panel.down(0, 0.3, 0.4)
    os.kill(agent.proc.pid, signal.SIGSTOP)
    panel.send("w 150"); panel.up(0)
    time.sleep(0.4)
    os.kill(agent.proc.pid, signal.SIGCONT)
    gs = [e["data"]["gesture"] for e in c.collect(0.5, "gesture")]
    check("stalled loop: a 150 ms tap is still a tap (kernel timestamps)", gs == ["tap"], gs)

    # Swipe left, one finger, 300 ms.
    panel.down(0, 0.8, 0.5)
    for i in range(1, 7):
        panel.send("w 50"); panel.move(0, 0.8 - i * 0.1, 0.5)
    panel.up(0)
    gs = [e["data"]["gesture"] for e in c.collect(0.5, "gesture")]
    check("swipe left recognised", gs == ["swipe-left"], gs)

    # Ten contacts with distinct ids (AC-1.2 shape).
    for s in range(10):
        x, y = panel.px(0.05 + s * 0.09, 0.5)
        panel.send(f"d {s} {x} {y}")
    panel.send("s")
    ev = c.collect(0.4, "touch.point")
    ids = {e["data"]["id"] for e in ev if e["data"]["phase"] == "begin"}
    check("ten simultaneous contacts, distinct ids", len(ids) == 10, len(ids))
    for s in range(10):
        panel.send(f"u {s}")
    panel.send("s"); c.collect(0.3, "touch.point", "gesture")

    # AC-1.5 lock zone: starts in the right 40 % band, drags out: nothing delivered unlocked, no gesture.
    touch_config({"enabled": True, "side": "right", "fraction": 0.4})
    panel.down(0, 0.9, 0.5)
    for i in range(1, 7):
        panel.send("w 40"); panel.move(0, 0.9 - i * 0.12, 0.5)
    panel.up(0)
    ev = c.collect(0.5, "touch.point", "gesture")
    unlocked = [e for e in ev if e["event"] == "touch.point" and not e["data"].get("locked")]
    gs = [e for e in ev if e["event"] == "gesture"]
    check("lock zone: a contact starting in the band is dropped even when dragged out",
          not unlocked and not gs, f"{len(unlocked)} unlocked, {len(gs)} gestures")
    panel.down(0, 0.2, 0.5); panel.send("w 40"); panel.move(0, 0.75, 0.5); panel.up(0)
    ev = c.collect(0.4, "touch.point")
    check("lock zone: a contact from outside the band is delivered", any(not e["data"].get("locked") for e in ev))
    touch_config()

    # Deferred ungrab: finger down, switch to desktop: still grabbed until it lifts.
    panel.down(0, 0.5, 0.5)
    time.sleep(0.1)
    c.call("mode.set", {"mode": "desktop"}); time.sleep(0.1)
    st = c.call("touch.state")["result"]["evdev"]
    check("ungrab deferred while a finger is down", st["grabbed"] and st["ungrabPending"])
    panel.up(0); time.sleep(0.15)
    st = c.call("touch.state")["result"]["evdev"]
    check("ungrab happens when the finger lifts", not st["grabbed"] and grab_state(node) in (None, "free"))

    # Foreign contact: down in desktop mode, then theme: never delivered.
    panel.down(1, 0.4, 0.4); time.sleep(0.1)
    c.call("mode.set", {"mode": "theme"})
    panel.move(1, 0.45, 0.45); panel.up(1)
    ev = c.collect(0.4, "touch.point")
    check("contact begun before the grab is not delivered (foreign)", len(ev) == 0, f"{len(ev)} events")

    # AC-1.10 replug in theme mode: reopened and re-grabbed.
    before = len(panel.nodes())
    panel.send("r"); t0 = time.time(); ok = False
    while len(panel.nodes()) == before and time.time() - t0 < 3:
        time.sleep(0.01)
    while time.time() - t0 < 3:
        st = c.call("touch.state")["result"]["evdev"]
        if st["available"] and st["grabbed"] and st["node"] == panel.nodes()[-1]:
            ok = True
            break
        time.sleep(0.05)
    check("replug: reopened and grabbed again", ok, f"{(time.time() - t0) * 1000:.0f} ms")
    panel.down(0, 0.5, 0.5); panel.up(0)
    check("replug: contacts reach the stage", len(c.collect(0.4, "touch.point")) >= 2)

    # Stage owner leaves: back to desktop, grab released.
    c2 = agent.client()
    c2.call("mode.set", {"mode": "theme"})
    c2.close(); time.sleep(0.3)
    st = c.call("touch.state")["result"]
    check("stage client gone: back to desktop, released", st["displayMode"] == "desktop" and not st["evdev"]["grabbed"])

    # 4.3 / 6.2: `edgeline touch doctor` and `touch record` against this agent.
    cli = os.path.join(os.path.dirname(binary), "edgeline")
    cenv = dict(agent.env)
    node = panel.nodes()[-1]
    doc = json.loads(subprocess.run([cli, "touch", "doctor", "--json"], env=cenv, capture_output=True, text=True).stdout)
    by = {x["check"]: x for x in doc["checks"]}
    check("touch doctor: node and owner", doc["node"] == node and by["Owner"]["status"] == "ok"
          and "desktop mode" in by["Owner"]["detail"], by["Owner"]["detail"])
    rec_path = os.path.join(agent.dir, "rec.jsonl")
    rec = subprocess.Popen([cli, "touch", "record", rec_path, "--seconds", "1.5"], env=cenv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.4)
    panel.down(0, 0.25, 0.5)
    for i in range(1, 9):
        panel.send("w 15"); panel.move(0, 0.25 + i * 0.06, 0.5)
    panel.up(0)
    out, _ = rec.communicate(timeout=10)
    lines = open(rec_path).read().splitlines()
    head = json.loads(lines[0]) if lines else {}
    check("touch record: touch-replay/v1 with the device's axes", head.get("format") == "touch-replay/v1"
          and head.get("device", {}).get("xMax") == W and len(lines) > 5, f"{len(lines)} lines")
    check("touch record: replay recognises the swipe", "swipe-right" in out, out.strip().splitlines()[-1] if out else "")
    rp = subprocess.run([cli, "touch", "replay", rec_path], env=cenv, capture_output=True, text=True)
    check("touch replay: same gestures from the file", rp.returncode == 0 and "swipe-right" in rp.stdout, rp.stdout.strip())
    c.call("mode.set", {"mode": "theme"}); time.sleep(0.2)
    doc = json.loads(subprocess.run([cli, "touch", "doctor", "--json"], env=cenv, capture_output=True, text=True).stdout)
    owner = {x["check"]: x for x in doc["checks"]}["Owner"]
    check("touch doctor: sees the dashboard's grab", "holds the panel" in owner["detail"] and owner["status"] == "ok", owner["detail"])
    r = subprocess.run([cli, "touch", "record", rec_path, "--seconds", "0.3"], env=cenv, capture_output=True, text=True)
    check("touch record: refuses while the dashboard holds the panel", r.returncode == 2, r.stderr.strip().splitlines()[0] if r.stderr else "")
    c.call("mode.set", {"mode": "desktop"}); time.sleep(0.2)

    # AC-1.4 fail open: SIGKILL in theme mode releases the grab.
    c.call("mode.set", {"mode": "theme"}); time.sleep(0.1)
    node = panel.nodes()[-1]
    agent.proc.kill(); t0 = time.time()
    while grab_state(node) == "busy" and time.time() - t0 < 1:
        time.sleep(0.005)
    check("SIGKILL in theme mode: grab released within 1 s", grab_state(node) in (None, "free"),
          f"{(time.time() - t0) * 1000:.0f} ms")

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
