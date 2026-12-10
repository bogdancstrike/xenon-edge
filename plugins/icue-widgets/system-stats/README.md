# System Stats

Hardware monitor for the Xeneon Edge: CPU, GPU, RAM and VRAM load with rings and sparklines, temperatures, clocks, power, fans and pumps, SSDs, network throughput, a history graph (Load / Temps / Network / Power) and temperature alerts.

## Where the data comes from

| Data | Source |
|---|---|
| CPU load, per-thread load, clock | companion (Windows performance counters) |
| RAM | companion |
| GPU load, temp, clocks, power, VRAM, fan | companion via `nvidia-smi` (NVIDIA only) |
| Network, disk read/write | companion (performance counters) |
| Disks: model, health, usage, wear/temperature | companion via PowerShell storage cmdlets; wear and temperature need the companion to run as administrator |
| CPU temperature, fans, pumps, other temps | iCUE sensors (Sensors plugin) |
| History graph | companion keeps 15 min at 1 s and 2 h at 15 s |

Without the companion the widget still shows the iCUE sensors.

## Widget settings (in iCUE)

- **CPU / GPU temperature sensor**: pick from iCUE's sensors (the GPU falls back to nvidia-smi)
- **Units**: °C / °F
- **Graph range**: 1 min to 2 h
- **Alerts**: on/off, CPU and GPU thresholds (the widget frame pulses red and a banner appears)
- **Show fans / disks / network**
- **Appearance**: theme, card style, glow, accent

## Layouts

- **S**: four tiles (CPU, GPU, RAM, VRAM).
- **M**: tiles plus the history graph.
- **L / XL**: adds network, fans and pumps, storage and per-thread panels.
- **Vertical** sizes stack the same panels.

## API (`/api/system-stats/...`)

`GET snapshot`, `GET history?range=1m|5m|15m|1h|2h`, `GET disks`, `POST disks/refresh`, SSE `stream`.
