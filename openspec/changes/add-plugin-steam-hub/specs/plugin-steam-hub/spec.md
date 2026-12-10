## ADDED Requirements

### Requirement: Local Steam library
The Steam provider SHALL list installed games from every Steam library folder of deb, snap and flatpak Steam installations by reading Steam's local files, with art from Steam's local cache, without credentials or network access. It SHALL update when games are installed or removed.

#### Scenario: AC-5.5.1 Two library folders
- **WHEN** games are installed in the default library and on a second drive
- **THEN** all of them are listed with name and art, and a newly installed game appears within 10 seconds of installation finishing

### Requirement: One-touch launch and now playing
The plugin SHALL launch a game through the `steam://rungameid/` URI and SHALL show the currently running game and its session time.

#### Scenario: AC-5.5.2 Launch from the panel
- **WHEN** the user taps Play on a game
- **THEN** Steam starts the game and the tile shows it as now playing with a running session timer

### Requirement: Opt-in deals
Deal tracking SHALL be disabled until the user enables it and grants the deals source's `url` permission. It SHALL show cover art, price and discount, support category filters and a widget-local wishlist, and open store pages only after confirmation.

#### Scenario: AC-5.5.3 No traffic before opt-in
- **WHEN** the plugin runs for an hour with deals disabled
- **THEN** neither the provider nor the front end makes any network request

### Requirement: Large libraries stay smooth
The library view SHALL use virtualised rendering and SHALL scroll a 1000-game library smoothly by touch.

#### Scenario: AC-5.5.4 Scroll performance
- **WHEN** a 1000-game fixture library is flicked from top to bottom in the XL layout
- **THEN** the frame rate stays at or above 55 fps on the reference machine
