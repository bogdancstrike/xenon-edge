# panel-dashboard Specification

## Purpose
Baseline (upstream v0.7.0): the fixed dashboard window shown on the Edge. It has a 12x3 grid of built-in tiles, five themes, and two pages chosen from the control window.

## Requirements

### Requirement: Fixed tile dashboard
The UI SHALL render a dashboard window on the Edge with built-in tiles (clock, CPU, GPU, memory, disk, network, now playing, power, notifications) on a 12 by 3 grid at 2560x720.

#### Scenario: Open dashboard
- **WHEN** the user enables "Dashboard on panel"
- **THEN** a frameless, non-focusable, always-on-top window covering the Edge shows the selected page

### Requirement: Dashboard themes
The UI SHALL offer the dashboard themes Night, Daylight, Porcelain, Sage and User, where User takes background, card and text colours from the user.

#### Scenario: Theme persisted
- **WHEN** the user selects Sage and restarts the app
- **THEN** the dashboard opens in Sage

### Requirement: Edge display detection by resolution
The UI SHALL identify the Edge as the display that is exactly 2560x720, falling back to a non-primary 32:9 display no wider than 4000.

#### Scenario: Exact resolution
- **WHEN** a 2560x720 display is attached
- **THEN** it is used as the Edge
