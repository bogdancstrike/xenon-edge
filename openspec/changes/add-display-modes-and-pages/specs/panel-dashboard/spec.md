## MODIFIED Requirements

### Requirement: Fixed tile dashboard
The UI SHALL render the active page on the stage window in Theme mode. The built-in tiles (clock, CPU, GPU, memory, disk, network, now playing, power, notifications) SHALL be packaged as first-party plugins placed on pages, not as a fixed dashboard.

#### Scenario: Built-in tiles as plugins
- **WHEN** a fresh install enters Theme mode for the first time
- **THEN** the default "System" page shows the built-in tiles as plugin tiles that can be moved, resized or removed

## REMOVED Requirements

### Requirement: Dashboard themes
**Reason**: Replaced by the skin system in `add-design-system` (skins per page, more presets, user-derived palettes).
**Migration**: Night, Daylight, Porcelain, Sage and User are shipped as skins with the same colours. Existing selections migrate automatically.
