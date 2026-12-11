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

### Requirement: Browser sign-in
Spotify, Slack and the YouTube Music plugin's Google account SHALL be signed in through the system browser with OAuth 2.0 authorization code and PKCE (S256) over a loopback redirect, never by typing a password or secret into Xenon-Edge, against the app registration built into the build (`oauth-clients.json`) or the user's own. Tokens SHALL be kept encrypted with the desktop keyring, renewed without the user, and revoked at the service on sign-out.

#### Scenario: AC-5.12.10 Sign in with the browser
- **WHEN** the user presses Sign in with Slack and allows access in the browser
- **THEN** the authorize URL carries a S256 code_challenge and user scopes only, the code is exchanged without a client secret, the sign-in is stored encrypted, the card shows the user and workspace, and a callback with another state is refused

#### Scenario: AC-5.12.11 Renewal and sign-out
- **WHEN** the access token has expired and the tile asks Slack (or Google) for something
- **THEN** the provider renews it first with the refresh token and the call succeeds; a refresh the service refuses signs the user out with a message instead of failing forever; Sign out revokes the grant at the service and deletes the file

#### Scenario: AC-5.12.12 YouTube Music likes through the Google account
- **GIVEN** the Google account is signed in and the song plays in a browser tab without the desktop app
- **WHEN** the user taps the thumbs-up on the tile
- **THEN** the song (from the player's address, else one cached search) is rated like on YouTube, a second tap takes it back, and the tile lists the user's playlists, which open in YouTube Music

