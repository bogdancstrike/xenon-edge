# ADR-002: Theme/Desktop modes with a tap/hold hotkey owned by the agent

- Status: Accepted (back-end choice pending spike S2)
- Date: 2026-12-10
- Change: `add-display-modes-and-pages`

## Context
- The user wants Alt+` (configurable): tap toggles Theme and Desktop; holding for 1.5 s opens a page picker.
- Telling a tap from a hold requires both press and release events.
- Electron `globalShortcut` reports press only and doesn't work for Wayland-native global capture. On GNOME 50 the supported route is the GlobalShortcuts portal, whose spec defines `Activated` and `Deactivated`.

## Decision
- The agent owns a pure `HotkeyMachine` (tap, hold, advance, commit, cancel, autorepeat immunity) fed by pluggable back ends:
  1. GlobalShortcuts portal (`Activated`/`Deactivated`)
  2. Portal plus companion modifier polling, if `Deactivated` isn't delivered
  3. `XGrabKey` on X11
  4. CLI `hotkey down/up` and discrete commands
- The tap toggles on release. Hold opens the picker at the threshold and suppresses the toggle.
- The mode controller orders transitions so touch is never grabbed while nothing can receive it.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Electron `globalShortcut` | Press only; no release; unreliable on Wayland |
| Read the keyboard via evdev | Would grant the agent every keystroke (a keylogger capability); rejected on security grounds |
| Two separate shortcuts only | Doesn't meet the requirement; kept only as the CLI fallback |
| Toggle on press | Can't then distinguish hold; causes a flash of the wrong mode |

## Consequences
- The hotkey works the same through every back end, and the CLI makes it fully testable.
- A GNOME conflict (`switch-group` on Alt+`) needs a wizard.
- Validation: AC-2.1 to AC-2.6.
