# Change: Desktop control over D-Bus (M5.13)

## Why
The owner asked for Xenon-Edge to become a touchscreen control panel for the Linux
desktop, not only a monitoring dashboard: Wi-Fi, Bluetooth, VPN, power profiles, Do Not
Disturb, screen lock and session control, printers, USB devices, Night Light, a volume
mixer, audio devices, the microphone, a systemd service manager, and dashboards that
combine them. The owner also asked for a D-Bus interface of Xenon-Edge's own, integrated
at least with the notifications widget, and set the architecture: a Qt D-Bus layer inside
the C++ agent, one provider per desktop service, exposed through the agent's NDJSON RPC
and events; widgets never talk to D-Bus; generic integrations stay independent of GNOME.

## What Changes
- Agent: `dev.edgeline.Ctl1` on the session bus (dashboard, pages, brightness,
  notifications; properties and signals). Desktop notifications are captured from
  `org.freedesktop.Notifications` and can be listed, posted and dismissed.
- Agent: `src/integrations/`, a SystemHub of nine providers: network (NetworkManager),
  power (UPower, power-profiles-daemon), bluetooth (BlueZ), audio (PipeWire), services
  (systemd user and system), storage (UDisks2), session (logind, hostname1, GNOME session
  manager), desktop (GNOME settings, gsd Color) and printers (CUPS). Each answers
  `<domain>.getStatus`, runs `<domain>.<action>`, and broadcasts `<domain>.changed`;
  `system.status` and `system.watch` complete the API.
- UI: a Desktop control widget category (23 widgets), touch sliders and switches, a
  second-tap guard for destructive actions, five page templates in a new Desktop control
  group, and a System Control ready-made profile.
- Docs: `docs/DBUS.md`, the README, and the in-app Documentation page.

## Impact
- New C++ sources under `agent/src/integrations/`, `agent/src/agent/DBusService.*`.
- New UI file `ui/renderer/widgets-desktop.js`; changes in `dashboard.js`, `stage.js`,
  `stage-touch.js`, `widget-kit.js`, `page-dashboard.js`, `main.js`, `preload.js`.
- No new runtime dependency: Qt6 DBus was already linked; `pw-dump`, `wpctl`, `lpstat`
  and `gsettings` are used when present and reported as unavailable otherwise.
