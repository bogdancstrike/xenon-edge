# Tasks: add-desktop-control (M5.13)

## 1. D-Bus service
- [x] 1.1 `dev.edgeline.Ctl1`: methods, properties, signals (`agent/src/agent/DBusService.*`) (AC-5.13.1, AC-5.13.2)
- [x] 1.2 Notifications captured on GNOME 50 (unique-name owner), posted, listed, dismissed; `notifications.*` RPCs and event (AC-5.13.3)
- [x] 1.3 `test_notifications`

## 2. Integrations
- [x] 2.1 SystemHub, Integration base (worker threads, timeouts, no auto-start, debounced signals, polling only while watched) (AC-5.13.4, AC-5.13.5)
- [x] 2.2 network, power, bluetooth, audio, services, storage, session, desktop, printers providers (AC-5.13.4)
- [x] 2.3 Input checks: unit names, profiles, system volumes, removable-only eject (AC-5.13.6)
- [x] 2.4 `test_integrations`: pw-dump and lpstat parsers, unit-name guard
- [ ] 2.5 Bluetooth actions on a machine with bluetoothd running (the test machine has it stopped)

## 3. Widgets and pages
- [x] 3.1 Slider, switch and confirm button in the kit; slide gesture in stage-touch (AC-5.13.9)
- [x] 3.2 23 Desktop control widgets (`ui/renderer/widgets-desktop.js`) (AC-5.13.7, AC-5.13.8)
- [x] 3.3 Panel watches only the domains its page uses; editor preview gets real readings, never acts
- [x] 3.4 Five templates (Desktop control group) and the System Control profile (AC-5.13.10)
- [ ] 3.5 Slider drag with a real finger on the Edge (touch controller off USB during this work)

## 4. Docs
- [x] 4.1 `docs/DBUS.md`, README Desktop control section, in-app Documentation, screenshots
