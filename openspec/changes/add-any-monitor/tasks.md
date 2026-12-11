# Tasks: Any monitor (M2b)

## 1. Picture control on any monitor
- [x] 1.1 Parse every monitor from `ddcutil detect`, skipping invalid displays
- [x] 1.2 Target choice: wanted key, else the Edge, else the first; kept in settings (AC-2b.2)
- [x] 1.3 New target drops cached capabilities and values; Edge-only gain scaling
- [x] 1.4 RPCs `ddc.monitors` and `ddc.target`; `monitor` in `ddc.state`
- [x] 1.5 Picture page Monitor card, generic device card, the monitor's own inputs (AC-2b.1)
- [x] 1.6 Unit tests from the real detect output (Edge + AORUS + invalid eDP)

## 2. Dashboard screen
- [x] 2.1 `panel-screen.js`: Automatic, any screen, whole / bottom / top strip / window (AC-2b.3, AC-2b.4)
- [x] 2.2 Window mode: frame, taskbar, remembered bounds, optional always on top
- [x] 2.3 Letterbox on screens that are not 32:9 (AC-2b.5)
- [x] 2.4 Theme mode (touch grab) only when the dashboard fills the Edge
- [x] 2.5 Settings › Dashboard screen card with real monitor names
- [x] 2.6 Home, Dashboard header and top bar follow the chosen screen
- [x] 2.7 Unit tests for the choice and the strip geometry

## 3. Pet and docs
- [x] 3.1 The pet can live on any screen (AC-2b.6)
- [x] 3.2 Documentation section "Without a XENEON EDGE"
- [ ] 3.3 Sign-off on a desk with no Edge at all (unplugged)
