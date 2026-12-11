## ADDED Requirements

### Requirement: Xenon-Edge D-Bus service
The agent SHALL export `dev.edgeline.Ctl` at `/dev/edgeline/Ctl` with interface `dev.edgeline.Ctl1` on the session bus, offering methods to show, hide and toggle the dashboard, open the page menu, change page, list pages, set the panel brightness, and post, list, dismiss and clear panel notifications, with `Mode`, `ActivePage`, `Brightness` and `NotificationCount` properties and change signals.

#### Scenario: AC-5.13.1 Notify from a script
- **WHEN** a script calls `dev.edgeline.Ctl1.Notify("backup", "Backup finished", "42 GB")`
- **THEN** it gets an id back, `NotificationAdded` is emitted, and the notification shows in the panel's Notifications and Notification center widgets

#### Scenario: AC-5.13.2 Errors are readable
- **WHEN** `ShowPage` is called with an id that does not exist
- **THEN** the call fails with `dev.edgeline.Ctl1.Error.Failed` and a message naming the id

### Requirement: Desktop notifications reach the panel
The agent SHALL capture notifications sent to the desktop's notification server, including on GNOME where clients address the server by its unique name, and keep the latest twenty with app, summary, body, urgency and time.

#### Scenario: AC-5.13.3 notify-send
- **WHEN** `notify-send -u critical "Disk" "Almost full"` runs in the user's session
- **THEN** `notifications.list` contains it exactly once with urgency 2 and source `desktop`

### Requirement: Desktop integrations API
The agent SHALL provide, for each of network, power, bluetooth, audio, services, storage, session, desktop and printers, a `<domain>.getStatus` RPC, the domain's actions as `<domain>.<action>` RPCs that answer when done, and `<domain>.changed` events while a client watches the domain through `system.watch`. A missing or stopped service SHALL read as `available: false` with a reason, within the read timeout, without starting the service.

#### Scenario: AC-5.13.4 Reading every domain
- **WHEN** a client calls each `<domain>.getStatus` on a GNOME desktop with NetworkManager, UPower and PipeWire running
- **THEN** every call answers within two seconds, and a stopped Bluetooth service reads as unavailable with "the Bluetooth service is not running"

#### Scenario: AC-5.13.5 Change events
- **WHEN** a client watches `power` and `audio` and the power profile or the output's mute changes
- **THEN** the client receives `power.changed` and `audio.changed` with the new state

#### Scenario: AC-5.13.6 Unsafe input is refused
- **WHEN** `services.control` gets a name that is not a `.service` unit, or `power.setProfile` an unknown profile, or `storage.unmount` a system volume
- **THEN** the call fails with a message and nothing is changed

### Requirement: Desktop control widgets
The dashboard SHALL offer a Desktop control widget category covering Wi-Fi, Bluetooth, VPN, power profile, power and session dashboards, screen lock, session control, Do Not Disturb, Night Light, dark style, volume, a per-app volume mixer, audio devices, microphone, a systemd service manager, USB drives, a device manager, printers, a notification center, a control center and a system health light. Widgets SHALL read only the agent's integration state and act only through the integration RPCs.

#### Scenario: AC-5.13.7 A tap acts on the desktop
- **WHEN** the user taps Do Not Disturb in the Control center or taps along the master volume slider
- **THEN** GNOME's notification banners or the output volume change accordingly, and the tile shows the new state within two seconds

#### Scenario: AC-5.13.8 A second tap for destructive actions
- **WHEN** the user taps Power off, Restart, Log out, Suspend, or stop or restart on a service once
- **THEN** the button only arms ("tap again") for four seconds, across panel redraws, and the action runs only on a second tap within that time

#### Scenario: AC-5.13.9 Sliders by touch
- **WHEN** a finger on the panel starts on a slider and moves
- **THEN** the slider follows the finger and sets the value, and the contact is neither a tap nor a page swipe

### Requirement: System control pages
The template gallery SHALL have a Desktop control group with Quick Settings, Network Hub, Audio Desk, Sysadmin and Power & Session pages, and the Profiles page SHALL offer a System Control ready-made profile made of them.

#### Scenario: AC-5.13.10 Adding the profile
- **WHEN** the user adds the System Control profile
- **THEN** the five pages are created and every tile on them shows live readings or says why it cannot
