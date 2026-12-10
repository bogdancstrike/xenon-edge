# Design: System Stats

## Sources (Ubuntu 26.04)

| Metric | Source | Rate (fg/bg) | Notes |
|---|---|---|---|
| CPU load | `/proc/stat` | 1 s / 5 s | per-core optional |
| CPU freq | `/sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq` | 1 s / 5 s | average and max |
| Temps, fans | `/sys/class/hwmon/hwmon*/{temp,fan}*_input` + `*_label` | 2 s / 10 s | user maps sensors to friendly names; presets for k10temp, coretemp, nvme, amdgpu, nct67xx |
| NVIDIA | NVML (dlopen) | 1 s / 5 s | util, mem, temp, power, clocks, fan |
| AMD GPU | `amdgpu` sysfs (`gpu_busy_percent`, `mem_info_vram_*`, hwmon) | 1 s / 5 s | existing reader |
| RAM | `/proc/meminfo` | 2 s / 10 s | |
| Disk I/O, fill | `/proc/diskstats`, `statvfs` | 1 s / 10 s | |
| SSD health | UDisks2 `org.freedesktop.UDisks2.Drive.Ata` SMART and `NVMe.Controller` health | 10 min | no root, no smartctl |
| Network | `/sys/class/net/*/statistics` | 1 s / 5 s | interface pinning kept |
| Ping | TCP connect timing to a configurable host:port | 5 s | no raw sockets |
| Package power | `/sys/class/powercap/intel-rapl:*/energy_uj` | 1 s | root-only by default. Optional udev rule offered, otherwise "GPU draw only" label |

All readers open their files once and keep the fds (pread at offset 0). There is no per-tick open or close and no process spawning.

## History
- Ring buffer per series: tier A of 600 x 1 s, tier B of 8640 x 10 s (average, min, max), about 70 KB per series.
- `sys.history {series, range}` returns downsampled arrays sized for the requesting slot's pixel width.

## Alerts
```jsonc
{ "id":"gpu-hot", "series":"gpu0.temp", "op":">", "value":85, "hysteresis":3,
  "forSec":10, "cooldownSec":300, "actions":["notify","flash"] }
```
The state machine (ok → pending → firing → recovering) is a pure unit with tests.

## Layouts
- **S:** big ring (load or temp), label, value in `--fs-xl`.
- **M:** ring plus 60 s sparkline plus a secondary value.
- **L:** a 2x2 quad (CPU, GPU, RAM, VRAM), each with a ring, temperature and frequency; heat colours from `--heat-*`.
- **XL:** left area with stacked area graphs (CPU and GPU load and temperature, 10 min, tap to cycle through 1 h and 24 h); right column with fans (RPM bars), drives (health badge, fill), network (in and out sparkline, ping) and active alerts.
- Portrait: the same modules stacked vertically.
