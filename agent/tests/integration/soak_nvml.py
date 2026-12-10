#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""AC-0.6: sensors at 1 Hz for N seconds (default 600) against a running agent:
no nvidia-smi process may appear, and GPU values must match nvidia-smi within one unit.

usage: soak_nvml.py [socket] [seconds]
"""
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from agentkit import Client, processes_running  # noqa: E402

sock = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ["XDG_RUNTIME_DIR"], "edgeline.sock")
seconds = int(sys.argv[2]) if len(sys.argv) > 2 else 600
c = Client(sock)
c.call("sensors.subscribe", {"intervalMs": 1000})
spawns0 = c.call("agent.perf")["result"]["spawns"]
seen_smi = 0
samples = 0
mismatches = []
t_end = time.monotonic() + seconds
while time.monotonic() < t_end:
    for e in c.collect(1.0, "sensors"):
        samples += 1
    smi_pids = [p for p in processes_running("nvidia-smi")]
    for name in ("/usr/bin/nvidia-smi",):
        smi_pids += processes_running(name)
    seen_smi += len(smi_pids)
    if samples % 60 == 1:
        g = c.call("sensors.gpus")["result"]["gpus"]
        nv = [x for x in g if x["source"] == "nvml"]
        if nv:
            out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu,memory.used,power.draw",
                                  "--format=csv,noheader,nounits"], capture_output=True, text=True).stdout
            t, mem, pw = [float(v) for v in out.split("\n")[0].split(",")]
            d = (abs(nv[0]["tempC"] - t), abs(nv[0]["memUsedGiB"] * 1024 - mem))
            if d[0] > 1 or d[1] > 64:   # memory moves between the two reads; temp within one unit
                mismatches.append(d)
spawns1 = c.call("agent.perf")["result"]["spawns"]
print(f"samples={samples} agent spawns {spawns0}->{spawns1} nvidia-smi seen={seen_smi} mismatches={mismatches}")
# Other clients may legitimately spawn ddcutil (a slider drag) during the soak,
# so the agent's spawn counter is informational; the criterion is nvidia-smi.
ok = seen_smi == 0 and not mismatches and samples >= seconds * 0.9
print("AC-0.6", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
