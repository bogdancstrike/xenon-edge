## ADDED Requirements

### Requirement: Voice room with speaking indicators
The Discord provider SHALL show the participants of the user's current voice channel and highlight who is speaking, using the Discord client's local RPC.

#### Scenario: AC-5.8.1 Speaking latency
- **WHEN** a participant starts speaking
- **THEN** their avatar is highlighted on the panel within 300 ms

### Requirement: Voice controls
The plugin SHALL control self mute, self deafen, input and output volume, and per-user volume and local mute, and SHALL reflect changes made in the Discord client.

#### Scenario: AC-5.8.2 Mute from the panel
- **WHEN** the user taps Mute on the panel
- **THEN** the Discord client shows the user muted, and unmuting in the Discord client updates the panel within 300 ms

### Requirement: Channel navigation
The plugin SHALL list the user's servers and their channels, join and leave voice channels with one tap, and select text channels.

#### Scenario: AC-5.8.3 Join voice
- **WHEN** the user taps a voice channel in another server
- **THEN** the Discord client joins that channel and the voice room view shows its participants

### Requirement: Resilient connection
The provider SHALL reconnect automatically when the Discord client restarts and SHALL refresh its OAuth token without user action while the refresh token is valid.

#### Scenario: AC-5.8.4 Discord restart
- **WHEN** the Discord client is quit and started again
- **THEN** the tile shows "reconnecting" and returns to a live state within 10 seconds of Discord being ready

### Requirement: Honest capability limits
The plugin SHALL state when voice settings are controlled by another application. It SHALL count unread messages only from Discord's desktop notifications and label them as such. It MUST NOT use self-bot or user-token methods for data that the RPC does not provide, such as friends' presence.

#### Scenario: AC-5.8.5 Another app holds voice settings
- **WHEN** a different RPC application already controls voice settings
- **THEN** the voice controls show "controlled by another app" instead of failing silently

#### Scenario: Friends list not faked
- **WHEN** the user's app lacks relationship access
- **THEN** no friends-online view is shown and settings explain why
