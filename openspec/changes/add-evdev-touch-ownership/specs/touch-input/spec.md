## MODIFIED Requirements

### Requirement: Touch modes via xinput
The agent SHALL offer the xinput-based touch modes `off`, `main-cursor`, `own-pointer` and `ripple` only on X11 sessions (Tier 3). On Wayland sessions the agent SHALL report these modes as unsupported and SHALL use evdev ownership instead, without spawning `xinput`.

#### Scenario: Legacy modes hidden on Wayland
- **WHEN** the session is GNOME on Wayland and a client calls `touch.setMode` with `mode:"own-pointer"`
- **THEN** the call fails with an "unsupported on this session" error and no process is spawned

### Requirement: Raw touch stream
The agent SHALL read the digitizer through evdev (multitouch protocol Type B), selected by capability rather than by name. It SHALL deliver contacts as frames stamped with the kernel's monotonic event time, with coordinates normalised to 0..1 after applying the stored calibration matrix.

#### Scenario: AC-1.2 Ten contacts tracked
- **WHEN** ten fingers rest on the panel for 30 seconds in Theme mode
- **THEN** ten contacts with distinct identifiers are reported continuously with none dropped or merged

#### Scenario: AC-1.6 Calibration applied
- **WHEN** a calibration with a deliberate 20 px offset has been applied and the user touches the 5 calibration targets
- **THEN** the reported positions are within 8 px of the targets

#### Scenario: AC-1.7 Agent-side latency
- **WHEN** contacts are streamed at the panel's native report rate for 60 seconds
- **THEN** the time from kernel event timestamp to the frame being written to the subscriber socket has p95 at most 5 ms and p99 at most 15 ms

#### Scenario: Dropped events recovered
- **WHEN** the kernel reports `SYN_DROPPED` while two contacts are down and one lifts during the drop
- **THEN** after resync the lifted contact receives an end event and the remaining contact continues

### Requirement: Lock zone in ripple mode only
The agent SHALL ignore every contact that starts inside the configured lock-zone band, in every state where the agent owns touch. The contact SHALL NOT reach gestures or plugins, even if it later moves out of the band.

#### Scenario: AC-1.5 Lock zone in every owned state
- **WHEN** the agent owns touch and a contact starts inside the band, then drags out
- **THEN** no tap, gesture or plugin event is produced for that contact

#### Scenario: Contact from outside the band
- **WHEN** a contact starts outside the band and drags into it
- **THEN** the contact is delivered normally

### Requirement: Gesture recognition
The agent SHALL classify contact sequences into swipes (one and two fingers, four directions), taps, two-finger taps, long presses and pinches, using kernel event timestamps for every duration. It SHALL emit a `gesture` event and run the bound action.

#### Scenario: AC-1.1 Recognition quality on replay
- **WHEN** the replay suite (at least 50 samples per gesture plus a noise set of resting palms and slow drags) is run through the engine
- **THEN** each gesture is recognised at least 98% of the time and the noise set yields at most 1% false gestures

#### Scenario: Stall does not distort timing
- **WHEN** the agent's event loop is artificially stalled for 400 ms during a 150 ms tap
- **THEN** the gesture is still classified as a tap

## ADDED Requirements

### Requirement: Exclusive touch ownership
The agent SHALL hold an exclusive grab (`EVIOCGRAB`) on the digitizer while EdgeLine is in Theme mode and SHALL release it in Desktop mode. Releasing SHALL be deferred until no contact is active, for at most 2 seconds.

#### Scenario: AC-1.3 Compositor sees nothing in Theme mode
- **WHEN** EdgeLine is in Theme mode and the user touches the panel
- **THEN** `libinput debug-events` (compositor view) receives zero events from the digitizer

#### Scenario: Desktop mode returns touch
- **WHEN** EdgeLine switches to Desktop mode
- **THEN** the compositor receives touch events within 50 ms after the last contact lifts

#### Scenario: AC-1.4 Fail open on crash
- **WHEN** the agent is killed with SIGKILL in Theme mode
- **THEN** desktop touch works again within 1 second without any user action

#### Scenario: AC-1.8 No stuck contact across grab
- **WHEN** the mode switches to Theme while a finger is down
- **THEN** the compositor does not keep a stuck pressed contact and the agent does not deliver the foreign contact to plugins

### Requirement: Desktop touch mapping
The agent SHALL configure the desktop's touchscreen-to-monitor mapping so that touches in Desktop mode land on the Edge. On GNOME this SHALL be the touchscreen `output` setting, keyed by the Edge's vendor, product and serial.

#### Scenario: AC-1.9 Touch lands on the Edge
- **WHEN** EdgeLine is in Desktop mode on GNOME with a second monitor attached and the user taps the centre of the Edge
- **THEN** the desktop receives the tap at the centre of the Edge, not on the other monitor

### Requirement: Touch device hotplug
The agent SHALL detect the digitizer being removed, added, or reset across suspend and resume, and SHALL reopen it and restore its grab state without a restart.

#### Scenario: AC-1.10 Replug in Theme mode
- **WHEN** the Edge's USB cable is unplugged and replugged while in Theme mode
- **THEN** within 3 seconds touch is owned by the agent again and contacts reach the stage

### Requirement: Scoped device permission
The installation SHALL grant the active seat user read access to the digitizer's event node only, through a udev `uaccess` rule matched on the touch controller's vendor and product, and SHALL NOT require membership of the `input` group.

#### Scenario: Keyboards not exposed
- **WHEN** the rule is installed
- **THEN** only event nodes of the `27c0:0859` controller carry the `uaccess` tag
