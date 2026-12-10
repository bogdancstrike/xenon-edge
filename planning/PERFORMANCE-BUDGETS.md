# Performance Budgets

Measured on the reference machine (Ubuntu 26.04, GNOME 50, NVIDIA), averaged over 10 minutes, with the panel in the stated state. CPU is "% of one core".

## Theme mode, default "System" page (System Stats L + Music M + Clock S + Notifications M), solid cards, no background animation

| Metric | Budget |
|---|---|
| Agent CPU (with built-in providers) | ≤ 1.5% |
| Stage renderer plus GPU process CPU | ≤ 3% |
| Agent RSS | ≤ 40 MB |
| All EdgeLine processes RSS (agent, main, stage, GPU process, providers) | ≤ 350 MB |
| Timer wakeups attributable to EdgeLine (`powertop`) | ≤ 10/s |

## Theme mode, heavy page (video background + glass cards + visualiser + System Stats XL)

| Metric | Budget |
|---|---|
| Stage renderer plus GPU process CPU | ≤ 12% (with hardware video decode) |
| GPU utilisation attributable to the stage | ≤ 8% |
| Frame rate (animations) | ≥ 55 fps for interactions; background capped at 30 fps |

## Desktop mode

| Metric | Budget |
|---|---|
| Stage renderer CPU | ≤ 0.2% |
| Providers | background rate or paused within 2 s |
| Agent CPU | ≤ 0.5% |

## Latency

| Path | Budget |
|---|---|
| Kernel touch event to agent socket write | p95 ≤ 5 ms, p99 ≤ 15 ms |
| Kernel touch event to ripple painted | p95 ≤ 50 ms |
| Tap to plugin click handler | p95 ≤ 40 ms |
| Hotkey release to mode visibly changed | ≤ 150 ms |
| Desktop to Theme re-show | ≤ 150 ms |
| Page switch | ≤ 200 ms |
| Agent event-loop lag | p99 < 20 ms under 10 Hz `state.all` |

## Per-plugin allowances (foreground)

| Plugin | CPU | RSS (provider) |
|---|---|---|
| System Stats | ≤ 0.8% (in agent) | — |
| Music (with visualiser) | ≤ 3% | — (in agent) |
| Clipboard | ≤ 0.2% idle | ≤ 30 MB DB cache |
| Steam Hub | ≤ 0.5% idle | ≤ 60 MB (Python) |
| Task Board | ≤ 0.3% idle | ≤ 50 MB (Python) |
| AI Monitor | ≤ 1% | ≤ 50 MB |
| Discord | ≤ 0.5% | ≤ 50 MB |
| Launcher Deck | ≤ 0.1% idle | — (in agent) |

## Measurement method
- `edgeline perf --sample 600` collects agent figures. `pidstat -u -r -p <pids> 1 600` collects the rest.
- Chromium tracing (`--trace-startup` or a DevTools Performance capture) for paint counts and frame times.
- `powertop --csv` for wakeups.
- Any regression over 10% against the last release fails the nightly job.
