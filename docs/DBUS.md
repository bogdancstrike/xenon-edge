# D-Bus and the desktop integrations

Xenon-Edge uses D-Bus in two directions:

1. **It is a D-Bus service.** `edgeline-agent` exports `dev.edgeline.Ctl` on the session bus, so scripts, shortcuts and other apps can show the dashboard, change page, set the brightness and post notifications to the panel.
2. **It is a D-Bus client.** The agent reads and controls the desktop's own services (NetworkManager, UPower, power-profiles-daemon, BlueZ, systemd, UDisks2, logind, GNOME settings) and hands the results to the dashboard as plain JSON. Widgets and plugins never see a D-Bus name, path or interface.

## 1. `dev.edgeline.Ctl1`: control Xenon-Edge from anywhere

| | |
| --- | --- |
| Bus | session |
| Name | `dev.edgeline.Ctl` |
| Object | `/dev/edgeline/Ctl` |
| Interface | `dev.edgeline.Ctl1` |

### Methods

| Method | Arguments → result | What it does |
| --- | --- | --- |
| `ShowDashboard` | | Puts the dashboard on the panel |
| `HideDashboard` | | Back to the desktop |
| `ToggleDashboard` | | Either of the above (what a short Alt+` does) |
| `ShowPageMenu` | | The page menu on the panel (what holding Alt+` does) |
| `NextPage`, `PreviousPage` | | Steps through the running profile's pages |
| `ShowPage` | `s id` | Shows the page with that id |
| `ListPages` | → `a{sv}` | `active` and `pages` (`id`, `name`) |
| `SetBrightness` | `i percent` | The panel's backlight, 0–100 |
| `Notify` | `s app, s summary, s body` → `u id` | A notification for the panel only (not the desktop) |
| `GetNotifications` | → `av` | The latest 20 notifications, each an `a{sv}` |
| `DismissNotification` | `u id` | Removes one |
| `ClearNotifications` | | Removes all |

Errors come back as `dev.edgeline.Ctl1.Error.Failed` with a readable message, for example `no page with id 'nope'`.

### Properties and signals

- Properties: `Version` (s), `Mode` (s: `dashboard` or `desktop`), `ActivePage` (s), `Brightness` (i), `NotificationCount` (u). `PropertiesChanged` is emitted when they change.
- Signals: `ModeChanged(s)`, `PageChanged(s)`, `NotificationAdded(u id, s app, s summary, s body)`, `NotificationsChanged(u count)`.

### Examples

```sh
# Show the dashboard on a given page
gdbus call --session --dest dev.edgeline.Ctl --object-path /dev/edgeline/Ctl \
  --method dev.edgeline.Ctl1.ShowPage 'system-monitor'

# Tell the panel a long job is done
gdbus call --session --dest dev.edgeline.Ctl --object-path /dev/edgeline/Ctl \
  --method dev.edgeline.Ctl1.Notify 'backup' 'Backup finished' '42 GB in 18 min'

# Follow page changes
gdbus monitor --session --dest dev.edgeline.Ctl --object-path /dev/edgeline/Ctl
```

Desktop notifications (`notify-send`, any app) also reach the panel's Notifications and Notification center widgets: the agent watches `org.freedesktop.Notifications.Notify` on the session bus.

## 2. Desktop integrations: the agent's `<domain>.*` API

Each desktop service has one provider in `agent/src/integrations/`. They all share the same shape:

- `<domain>.getStatus` → the domain's state as JSON (`available: false` with a `reason` when the service is missing or stopped);
- `<domain>.<action>` → runs an action and answers when it is done, or with an error;
- `<domain>.changed` events carry the new state whenever it changes;
- `system.status` → every domain at once; `system.watch {domains: [...]}` → which domains this client wants events for.

Reads run on worker threads with 1.5 s timeouts and never start a stopped service (a stopped `bluetoothd` reads as *not running* instead of hanging). Changes arrive as D-Bus signals. The few sources with no change signal (PipeWire, systemd's unit list, CUPS) are polled, and only while some client watches them.

| Domain | Source | State | Actions |
| --- | --- | --- | --- |
| `network` | NetworkManager | state, internet check, primary connection (Wi-Fi name and signal, IP, link speed), devices, nearby Wi-Fi, VPNs | `setWifiEnabled {enabled}`, `connect {ssid}` (saved or open networks), `disconnect {iface}`, `setVpn {uuid, active}`, `scan` |
| `power` | UPower, power-profiles-daemon | battery (percent, state, time left, rate, health), peripherals' batteries, power profile | `setProfile {profile}` |
| `bluetooth` | BlueZ | adapter power, paired devices with battery | `setPowered {powered}`, `connect {address}`, `disconnect {address}` |
| `audio` | PipeWire (`pw-dump`, `wpctl`) | outputs, inputs, per-app streams with volume and mute | `setVolume {id or target: output/input, percent}`, `setMute {…, muted}`, `setDefault {id}` |
| `services` | systemd (user and system) | running and failed services with memory, CPU time and PID | `control {scope, name, action: start/stop/restart}` |
| `storage` | UDisks2 | drives, volumes, mount points | `mount {device}`, `unmount {device}`, `eject {drive}` |
| `session` | logind, hostname1, GNOME session manager | user, host, OS, uptime, lock and idle state, what the system allows | `lock`, `suspend`, `hibernate`, `reboot`, `powerOff`, `logout` |
| `desktop` | GNOME settings, gsd Color | Do Not Disturb, Night Light (on, temperature, active, paused), dark style | `setDnd {on}`, `setNightLight {enabled}`, `setNightLightTemperature {kelvin}`, `pauseNightLight {paused}`, `setDarkStyle {dark}` |
| `printers` | CUPS (`lpstat`) | printers, state and reason, queued jobs | none |

WirePlumber has no D-Bus API for volumes, so audio goes through PipeWire's own tools. CUPS's D-Bus interface only sends signals, so printers are read with `lpstat`. GNOME-only settings (Do Not Disturb, Night Light, dark style) report `available: false` on other desktops; everything else works on any desktop.

### Safety

- Actions that need privileges (system services, mounting, power) go through polkit, which asks for a password when the system's policy says so. Xenon-Edge never runs anything as root.
- Unit names are checked (`*.service` only, no paths); system volumes cannot be unmounted from the panel; only removable drives can be ejected.
- On the panel, suspend, log out, restart, power off, and stopping or restarting a service each need a second tap within four seconds.
- Plugins reach a domain only with a permission the user granted on the Plugins page: `topic:system.<domain>` to read it, `action:system.<domain>.control` to change it (see below). Each call is checked in the main process before it reaches the agent; refused calls go to the plugin's log.

### From a plugin

```js
// manifest.json: "permissions": [{ "type": "topic", "name": "system.network" },
//                                 { "type": "action", "name": "system.network.control" }]
edgeline.system.network.watch((net) => draw(net));            // live while the tile is shown
const power = await edgeline.system.power.status();           // one read
await edgeline.system.network.setWifiEnabled({ enabled: false }); // any action of the domain
```

Domains: `network`, `power`, `bluetooth`, `audio`, `services`, `storage`, `session`, `desktop` (read and control) and `printers` (read only). Log out, suspend, hibernate, restart and power off from a plugin ask you in a dialog every time. `edgeline-plugin validate` flags calls the manifest does not cover.

### From the command line

```sh
edgeline call network.getStatus
edgeline call power.setProfile '{"profile":"balanced"}'
edgeline call audio.setVolume '{"target":"output","percent":35}'
edgeline call services.control '{"scope":"user","name":"syncthing.service","action":"restart"}'
```
