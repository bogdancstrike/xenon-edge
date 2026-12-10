## ADDED Requirements

### Requirement: Private clipboard history
The clipboard provider SHALL record copied text, links, rich text and images newest first, and SHALL NOT store offers marked sensitive, strings matching the password heuristic (unless disabled), or copies from denylisted applications.

#### Scenario: AC-5.4.1 Secrets never stored
- **WHEN** a password manager copies a password, and separately the user copies a random 20-character token from a terminal
- **THEN** neither appears in the history or in the database file

### Requirement: Restore to clipboard
Tapping an item SHALL place it on the system clipboard through the GNOME companion. Rich items SHALL offer "copy as plain text".

#### Scenario: AC-5.4.2 Tap then paste
- **WHEN** the user taps a history item and presses Ctrl+V in a text editor
- **THEN** the editor receives exactly that item's content

### Requirement: Favourites and groups
Users SHALL be able to mark items as favourites, name them, sort them into groups, and create new favourites by typing on the on-screen keyboard. Favourites SHALL never be removed by history limits or expiry.

#### Scenario: AC-5.4.3 Favourites survive clearing
- **WHEN** the user clears the history and the expiry job runs
- **THEN** all favourites and their groups remain

### Requirement: Off by default
Clipboard history SHALL be disabled on a fresh install and SHALL require the user to enable it after a screen that explains what is stored and where. It SHALL offer pause and clear-all at any time.

#### Scenario: AC-5.4.4 Nothing stored before opt-in
- **WHEN** the plugin is placed on a page but history has not been enabled, and the user copies text
- **THEN** nothing is stored and the tile shows the enable screen

#### Scenario: Companion missing
- **WHEN** the GNOME companion is not enabled
- **THEN** the tile explains that clipboard history needs the companion and offers to enable it
