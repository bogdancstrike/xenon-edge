## ADDED Requirements

### Requirement: Per-player media control
The agent SHALL report every MPRIS player and SHALL apply a control to the player a request names.

#### Scenario: AC-5.12.1 Aimed control
- **WHEN** Spotify and a YouTube Music browser tab both play and the Spotify tile's next button is tapped
- **THEN** only Spotify skips

#### Scenario: AC-5.12.2 Seek by touch
- **WHEN** the seek bar is tapped at 75%
- **THEN** the player's position moves to 75% of the track within two seconds

### Requirement: Music players without setup
The Spotify and YouTube Music plugins SHALL play, pause, skip, seek and change volume with no account.

#### Scenario: AC-5.12.3 Follows the player
- **WHEN** the Spotify app plays a track and no Spotify account is connected
- **THEN** the tile shows the title, artist, cover and a moving seek bar, and its buttons work

#### Scenario: AC-5.12.4 Covers only from current players
- **WHEN** a plugin page asks the kit for an image URL that no player is publishing
- **THEN** the request is refused

### Requirement: Accounts set up where the widget is configured
Logins and keys SHALL be set up from the widget's settings (and the Plugins page), SHALL be kept
encrypted in the keyring, and SHALL never be given to the plugin page.

#### Scenario: AC-5.12.5 Spotify PKCE login
- **WHEN** the user saves a client ID and presses Connect
- **THEN** the browser opens Spotify's consent page and a matching callback on 127.0.0.1 completes the login; a callback with a wrong state is refused

#### Scenario: AC-5.12.6 Slack token checked before it is kept
- **WHEN** a token is pasted that Slack refuses
- **THEN** nothing is saved and the reason is shown

#### Scenario: AC-5.12.7 A tile cannot log in or out
- **WHEN** a plugin tile calls spotify.login
- **THEN** the call is refused

### Requirement: Slack at a touch
The Slack plugin SHALL set status from presets, switch presence, pause notifications, and list mentions and unread direct messages.

#### Scenario: AC-5.12.8 Status preset
- **WHEN** the "In a meeting" preset with 60 minutes is tapped
- **THEN** Slack's status becomes that text and emoji and expires in an hour

#### Scenario: AC-5.12.9 Only Slack deep links open
- **WHEN** a mention is tapped
- **THEN** a slack:// link built from Slack's own ids opens, and nothing else can be opened through this action
