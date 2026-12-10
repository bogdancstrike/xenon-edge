## ADDED Requirements

### Requirement: Universal player control
The media provider SHALL discover every MPRIS player, select the active one (or the user's pinned one), and expose play, pause, next, previous, seek, shuffle and repeat according to each player's advertised capabilities. Controls a player does not support SHALL be hidden.

#### Scenario: AC-5.2.1 Common players
- **WHEN** Spotify desktop, YouTube in Firefox, mpv and Showtime each play in turn
- **THEN** play/pause, next and previous work for each, seek works where the player advertises it, and track metadata updates within 1 second of a change

### Requirement: Private album art
Album art SHALL be fetched and cached by the agent from allowlisted sources, with size and time limits, and SHALL be delivered to the renderer as embedded data. The renderer MUST NOT make network requests for art.

#### Scenario: AC-5.2.2 No renderer network traffic
- **WHEN** 20 tracks with remote art are played while network requests from the stage renderer are recorded
- **THEN** zero requests originate from the renderer and art appears within 1 second of each change

### Requirement: Audio visualiser
The provider SHALL produce a 64-band spectrum at 30 Hz from the default output's monitor, only while a visible tile is subscribed.

#### Scenario: AC-5.2.3 Visualiser budget
- **WHEN** a visualiser tile is visible for 10 minutes during playback
- **THEN** agent plus provider CPU stays at or below 3% of one core, and it drops to 0% within 2 seconds of the tile being hidden

### Requirement: Per-app volume and device switching
The Audio Mixer SHALL list audio streams per application with volume and mute, list output and input devices, set the defaults, and move playing streams to a newly selected output.

#### Scenario: AC-5.2.4 Mixer reflects instantly
- **WHEN** the user drags an app's fader on the panel
- **THEN** `pactl list sink-inputs` shows the new volume within 100 ms of release

#### Scenario: Output switch moves streams
- **WHEN** the user selects headphones as output while music plays on speakers
- **THEN** the music continues on the headphones without restarting

### Requirement: Music widget presentation
The Music plugin SHALL provide S, M, L and XL layouts in landscape and portrait, with compact or circular art, a backdrop of skin, art blur or art tint, a visualiser style of bars, wave, ring or off, a text size control, and user-defined Spotify playlist shortcuts.

#### Scenario: Playlist shortcut
- **WHEN** the user taps a saved playlist shortcut
- **THEN** the playlist starts in the Spotify desktop client and the tile shows the new track
