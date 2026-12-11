## ADDED Requirements

### Requirement: Media library
The system SHALL keep pictures, GIFs and videos the user adds in a media library on disk and SHALL let pages
refer to them by name, so that a page stays small however large its pictures are.

#### Scenario: AC-7.1 A big wallpaper
- **WHEN** the user picks a 20 MB video as a page's wallpaper
- **THEN** the file is copied into the library, the page stores only its name, and the panel plays it

### Requirement: Page wallpaper
A page SHALL be able to show a photo, GIF, video or slideshow from the library behind its tiles, with a dim
level, a blur and an optional slow drift, alone or under a drawn background.

#### Scenario: AC-7.2 A slideshow behind the page
- **WHEN** the user picks four photos and a 30-second interval as the wallpaper
- **THEN** the panel shows them in turn, cross-fading, behind see-through tiles

### Requirement: Tile style
Each tile SHALL accept, besides its colours, transparency, corners and border, a background picture, GIF or
video from the library, a blur of what is behind it, and a depth (shadow).

#### Scenario: AC-7.3 A frosted tile on a photo
- **WHEN** a tile's transparency is 30 % and its blur 12 px over a photo wallpaper
- **THEN** the photo shows through the tile, blurred, and the tile's text stays readable

### Requirement: Size presets
Widget settings SHALL offer S, M, L and XL sizes that resize the tile in one tap within the widget's own
limits, keeping its top-left corner where it fits.

#### Scenario: AC-7.4 XL
- **WHEN** the user taps XL on a clock
- **THEN** the clock grows to the largest size its widget allows that fits on the page

### Requirement: Style strip
Widget settings SHALL show live thumbnails of the widget's family (other clocks for a clock, other sensor
cards for a sensor card…); picking one SHALL replace the tile's widget in place, keeping its position, size,
personalization and the settings both widgets share.

#### Scenario: AC-7.5 Another clock face
- **WHEN** the user picks the flip clock in a digital clock's Style strip
- **THEN** the tile becomes a flip clock in the same place and size

### Requirement: Sensor cards
The system SHALL offer a Sensor list (many readings, dense), a Sensor pair (two readings at a glance) and a
Sensor chart (one reading as a big number with its unit, its minimum and maximum since the page opened, and
an area chart).

#### Scenario: AC-7.6 Sensor chart
- **WHEN** a Sensor chart shows the CPU temperature
- **THEN** it shows the temperature large, the lowest and highest seen, and a chart of the last minutes

### Requirement: Clock faces
The system SHALL offer a Clock face widget with at least twelve faces, each with seconds, 12/24 hours and a
time zone.

#### Scenario: AC-7.7 Neon face
- **WHEN** the user picks the neon face with seconds
- **THEN** the time shows in glowing digits and the seconds advance every second

### Requirement: Web content
The system SHALL offer a Web page tile showing any https address, and a YouTube tile playing a video or
playlist, in a separate browsing session that cannot reach Xenon-Edge's own APIs.

#### Scenario: AC-7.8 A video on the panel
- **WHEN** the user puts a YouTube link in a YouTube tile
- **THEN** the video plays in the tile, and touch controls it

### Requirement: Lyrics
The system SHALL show the current song's lyrics, line by line in time with the music when timed lyrics are
known, from LRCLIB, without an account.

#### Scenario: AC-7.9 Karaoke
- **WHEN** a song with timed lyrics plays in any MPRIS player
- **THEN** the current line is highlighted and the next lines follow as the song plays

### Requirement: Categories
The widget palette SHALL hold at least fifteen categories, each with at least fifteen widgets, including
Gaming, Finance & markets, Health & wellbeing and Space & science.

#### Scenario: AC-7.10 A full palette
- **WHEN** the user opens the widget palette
- **THEN** every category shows a count of fifteen or more, and every widget draws at its default and smallest
  size without an error, an empty tile or content outside its tile
