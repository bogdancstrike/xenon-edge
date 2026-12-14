#!/usr/bin/env python3
# Xenon-Edge: what the running app costs, by kind of process.
# SPDX-License-Identifier: GPL-3.0-or-later
"""cpu.py [seconds] [label] [--match PREFIX]

CPU time the app's processes used over a stretch of seconds, as a percentage
of one core: the total, the GPU process (which composes every frame any
window produces), the busiest renderers (one per window or plugin tile) and
the main process. Read from /proc; nothing is attached to the app.

By default it measures the installed app (/opt/edgeline/edgeline-ui). For a
development copy pass --match with the start of its command line, e.g.
--match ui/node_modules/electron/dist/electron

Change one thing, measure again, compare: docs/PERFORMANCE.md has the method
and the numbers this was used for.
"""
import os, sys, time

args = [a for a in sys.argv[1:]]
match = '/opt/edgeline/edgeline-ui'
if '--match' in args:
    i = args.index('--match'); match = args[i + 1]; del args[i:i + 2]
secs = float(args[0]) if args else 15.0
label = args[1] if len(args) > 1 else 'as it runs'
hz = os.sysconf('SC_CLK_TCK')
def snap():
    out = {}
    for pid in os.listdir('/proc'):
        if not pid.isdigit(): continue
        try:
            cmd = open(f'/proc/{pid}/cmdline', 'rb').read().replace(b'\0', b' ').decode(errors='replace')
            if not cmd.startswith(match): continue
            st = open(f'/proc/{pid}/stat').read().rsplit(')', 1)[1].split()
            out[pid] = (int(st[11]) + int(st[12]), cmd.split('--type=')[1].split()[0] if '--type=' in cmd else 'main')
        except Exception: pass
    return out
a = snap()
if not a:
    sys.exit(f'no process whose command line starts with {match}')
time.sleep(secs)
b = snap()
by = {}
for pid, (t, kind) in b.items():
    if pid in a: by.setdefault(kind, []).append(round(100 * (t - a[pid][0]) / hz / secs, 1))
tot = sum(sum(v) for v in by.values())
print(f"{label:44s} total {tot:5.1f}%  gpu {sum(by.get('gpu-process', [])):5.1f}%  renderers {sorted(by.get('renderer', []), reverse=True)[:4]}  main {sum(by.get('main', [])):.1f}%", flush=True)
