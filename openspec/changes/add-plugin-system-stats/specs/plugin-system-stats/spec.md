## ADDED Requirements

### Requirement: Hardware telemetry without process spawning
The System Stats provider SHALL publish CPU, GPU (NVIDIA and AMD), RAM, VRAM, temperature, frequency, power, fan, disk, SSD health and network metrics from kernel interfaces, NVML and UDisks2, without spawning processes.

#### Scenario: AC-5.1.1 Zero spawns
- **WHEN** the plugin streams in the foreground for 10 minutes on a machine with an NVIDIA GPU
- **THEN** the agent's spawn counter does not increase

#### Scenario: AC-5.1.2 Accurate readings
- **WHEN** readings are compared with `sensors`, `nvidia-smi` and `free` at the same moment
- **THEN** every value agrees within one unit of its display precision

#### Scenario: Missing source shown honestly
- **WHEN** RAPL energy counters are not readable by the user
- **THEN** the power view is labelled as GPU draw only, not as total system power

### Requirement: Persistent history
The provider SHALL keep 10 minutes of 1-second samples and 24 hours of 10-second aggregates (average, min and max) per series, independent of the UI's lifetime.

#### Scenario: AC-5.1.4 History survives reload
- **WHEN** the stage is reloaded after 15 minutes of streaming
- **THEN** the graphs immediately show the previous 10 minutes at 1-second resolution

### Requirement: Temperature and load alerts
The plugin SHALL support alert rules with threshold, direction, hysteresis, minimum duration and cooldown, and SHALL notify the user through a desktop notification and a panel flash.

#### Scenario: AC-5.1.3 Hysteresis prevents spam
- **WHEN** a GPU temperature rule at 85 °C with 3 °C hysteresis and 10 s duration sees the value step from 70 to 90 °C and then hover between 84 and 86 °C for 10 minutes
- **THEN** exactly one alert fires

### Requirement: Slot-specific layouts
The plugin SHALL provide distinct S, M, L and XL layouts in landscape and portrait, built from the UI kit and styled only through design tokens.

#### Scenario: Resize keeps data
- **WHEN** the user resizes the tile from M to XL
- **THEN** the XL layout appears with full history without refetching from zero
