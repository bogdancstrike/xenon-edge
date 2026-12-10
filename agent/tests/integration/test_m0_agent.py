#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""M0 harden-agent-runtime acceptance tests against a real agent process.

usage: test_m0_agent.py <agent-binary> <fake-ddcutil-dir> [subscriptions|spawns|lag|soak|all]

  AC-0.4  one client cannot stop another's sensor stream; disconnect releases it
  AC-0.3  state.all, touch.config and system.info never spawn a process
  AC-0.2  event-loop lag p99 < 20 ms with state.all at 10 Hz (EDGELINE_LAG_SECONDS, default 60)
  AC-0.1  SIGTERM with 5 streaming clients: exit < 500 ms, socket removed, no orphans
          (EDGELINE_SOAK_CYCLES, default 100)
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from agentkit import Agent, processes_running  # noqa: E402

failures = []


def check(ok, what):
    print(("  ok    " if ok else "  FAIL  ") + what)
    if not ok:
        failures.append(what)


def test_subscriptions(binary, fake):
    print("AC-0.4 subscriptions")
    a = Agent(binary, fake).start()
    try:
        stage, cli, watcher = a.client(), a.client(), a.client()
        r = stage.call("sensors.subscribe", {"intervalMs": 500})["result"]
        check(r["streaming"] and r["subscribed"], "stage subscribes")
        check(r["intervalMs"] == 500, "interval is the subscriber's 500 ms")
        r = cli.call("sensors.stream", {"enabled": False})["result"]
        check(r["streaming"], "CLI stream:false leaves the sampler running")
        got = stage.collect(1.6, "sensors")
        check(len(got) >= 2, f"stage keeps receiving sensors ({len(got)} in 1.6 s)")
        # A faster subscriber speeds it up; leaving restores the slower rate.
        r = cli.call("sensors.subscribe", {"intervalMs": 100})["result"]
        check(r["intervalMs"] == 250, "interval clamped to 250 ms minimum")
        cli.close()
        time.sleep(0.2)
        r = watcher.call("sensors.unsubscribe")["result"]
        check(r["subscribers"] == 1, "CLI disconnect released its subscription")
        stage.close()
        time.sleep(0.3)
        watcher.collect(0.6)  # drain anything already in flight
        got = watcher.collect(1.5, "sensors")
        check(len(got) == 0, "sampling stops after the last subscriber disconnects")
        r = watcher.call("agent.perf")["result"]
        check(all(k in r for k in ("lagP50", "lagP99", "lagMax", "rssKb", "cpuPct", "spawns")),
              "agent.perf has lagP50, lagP99, lagMax, rssKb, cpuPct, spawns")
    finally:
        a.cleanup()


def test_spawns(binary, fake):
    print("AC-0.3 no spawns on hot paths")
    a = Agent(binary, fake).start()
    try:
        c = a.client()
        time.sleep(2.0)  # let startup discovery (tool versions, ddcutil detect) settle
        before = c.call("agent.perf")["result"]["spawns"]
        for _ in range(300):
            c.call("state.all")
            c.call("touch.config")
            c.call("system.info")
            c.call("touch.state")
        after = c.call("agent.perf")["result"]["spawns"]
        check(after == before, f"spawn counter unchanged ({before} -> {after})")
    finally:
        a.cleanup()


def test_lag(binary, fake):
    seconds = float(os.environ.get("EDGELINE_LAG_SECONDS", "60"))
    print(f"AC-0.2 loop lag under state.all at 10 Hz for {seconds:.0f} s")
    a = Agent(binary, fake).start()
    try:
        c = a.client()
        c.call("sensors.subscribe", {"intervalMs": 1000})
        c.call("agent.perf", {"reset": True})
        t_end = time.monotonic() + seconds
        nxt = time.monotonic()
        while time.monotonic() < t_end:
            c.call("state.all")
            nxt += 0.1
            time.sleep(max(0.0, nxt - time.monotonic()))
        r = c.call("agent.perf")["result"]
        print(f"        lagP50={r['lagP50']:.3f} ms lagP99={r['lagP99']:.3f} ms "
              f"lagMax={r['lagMax']:.3f} ms samples={int(r['lagSamples'])} cpu={r['cpuPct']:.2f}% rss={r['rssKb']} kB")
        check(r["lagSamples"] > seconds * 50, "probe sampled at fine resolution")
        check(r["lagP99"] < 20.0, f"lag p99 {r['lagP99']:.2f} ms < 20 ms")
    finally:
        a.cleanup()


def test_soak(binary, fake):
    cycles = int(os.environ.get("EDGELINE_SOAK_CYCLES", "100"))
    print(f"AC-0.1 SIGTERM soak, {cycles} cycles x 5 streaming clients")
    worst = 0.0
    bad_exit = bad_sock = 0
    for i in range(cycles):
        a = Agent(binary, fake).start()
        try:
            clients = [a.client() for _ in range(5)]
            for c in clients:
                c.call("sensors.subscribe", {"intervalMs": 250})
                c.call("touch.subscribe")  # may fail on Wayland; the call is what matters
            dt = a.terminate()
            if dt is None or dt > 0.5:
                bad_exit += 1
            worst = max(worst, dt or 99)
            if os.path.exists(a.sock):
                bad_sock += 1
            for c in clients:
                c.close()
        finally:
            a.cleanup()
    time.sleep(0.2)
    orphans = processes_running(os.path.join(fake, "ddcutil")) if fake else []
    check(bad_exit == 0, f"every exit within 500 ms (worst {worst * 1000:.0f} ms)")
    check(bad_sock == 0, "socket removed on every exit")
    check(not orphans, f"no orphaned ddcutil processes ({orphans})")


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 64
    binary, fake = sys.argv[1], sys.argv[2]
    which = sys.argv[3] if len(sys.argv) > 3 else "all"
    tests = {"subscriptions": test_subscriptions, "spawns": test_spawns,
             "lag": test_lag, "soak": test_soak}
    for name, fn in tests.items():
        if which in ("all", name):
            fn(binary, fake)
    if failures:
        print(f"m0-agent: {len(failures)} failure(s)")
        return 1
    print("m0-agent: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
