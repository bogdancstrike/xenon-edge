# Change: Any monitor, with or without a XENEON EDGE (M2b)

## Why
The owner asked whether the app can be used on setups with normal monitors, and asked for
that to be supported. Until now the dashboard opened only on the Edge and the Picture page
drove only the Edge; with no Edge connected most of the app was greyed out.

## What Changes
- Picture control (DDC/CI) on any monitor: the agent lists every monitor `ddcutil detect`
  finds and drives the one the user chooses (kept by maker, model and serial, so a new bus
  number after a reboot does not matter), else the Edge, else the first one. The Edge-only
  gain conversion applies only to the Edge.
- A dashboard screen chooser: Automatic (the Edge, else a window on the main screen), or
  any screen, used whole, as a 32:9 strip at its top or bottom, or as a normal window that
  remembers where it was and can stay on top.
- The dashboard keeps its 32:9 proportions on screens of other shapes (letterbox, centred).
- Touch ownership (Theme mode) only when the dashboard fills the Edge.
- The pet can live on any screen.
- Home, Dashboard and the top bar name the screen and the monitor in use.

## Impact
- Affected specs: `any-monitor` (ADDED)
- Agent: DdcClient, Api (`ddc.monitors`, `ddc.target`, `monitor` in `ddc.state`).
- UI: `panel-screen.js`, main process, Picture, Settings, Home, Dashboard and Pet pages.
