# Tasks: add-plugin-system-stats (M5.1)

## 1. Provider
- [ ] 1.1 Readers with persistent fds: proc, cpufreq, hwmon, meminfo, diskstats, net (AC-5.1.1)
- [ ] 1.2 GPU: NVML and amdgpu unified into `sys.gpu[]`
- [ ] 1.3 UDisks2 health reader (ATA SMART attributes, NVMe percentage-used and critical warning)
- [ ] 1.4 Optional RAPL with an honest fallback label
- [ ] 1.5 Sensor discovery and the labelling UI (map hwmon inputs to names, hide sensors)

## 2. History and alerts
- [ ] 2.1 Two-tier ring buffers. `sys.history` with downsampling to the requested width
- [ ] 2.2 Alert engine (pure) plus rule editor UI. Notification through the portal (AC-5.1.3)

## 3. Front end
- [ ] 3.1 S, M, L and XL layouts in landscape and portrait using kit Ring, Sparkline, Area chart and Bar list
- [ ] 3.2 Tap interactions: cycle time range, tap a metric to pin it in S and M
- [ ] 3.3 Remove the legacy built-in system tiles. Migrate their visibility settings

## 4. Verification
- [ ] 4.1 Readings vs `sensors`, `nvidia-smi` and `free` within ±1 unit (AC-5.1.2)
- [ ] 4.2 Spawn counter stays 0 during a 10-minute stream (AC-5.1.1)
- [ ] 4.3 Alert hysteresis replay test (AC-5.1.3)
- [ ] 4.4 History survives a stage reload (AC-5.1.4)
