# iCUE on the XENEON EDGE: what it offers, and what Xenon-Edge takes from it

Research for milestone M7 (`openspec/changes/add-icue-parity`), December 2026. Sources are Corsair's
own pages, the Elgato Marketplace, community widget projects, and 18 reference photos of real setups.
Nothing here copies Corsair's or anyone's artwork or code; the ideas are re-made in Xenon-Edge's own style.

Sources:
[Widgets explained](https://www.corsair.com/us/en/explorer/diy-builder/accessories/xeneon-edge-widgets-explained/) ·
[What can I use the XENEON EDGE for?](https://www.corsair.com/us/en/explorer/gamer/monitors/what-can-i-use-the-xeneon-edge-for/) ·
[Stream Deck widget](https://www.corsair.com/us/en/explorer/gamer/monitors/how-to-use-stream-deck-widget-on-corsair-xeneon-edge/) ·
[Control Center (Elgato Marketplace)](https://marketplace.elgato.com/product/control-center-fb32a3a3-2774-494b-aacb-05044dc5b143) ·
[inerthel-agi/icue-edge-widgets](https://github.com/inerthel-agi/icue-edge-widgets) ·
[Karieo/XENEON-Edge-Widgets-](https://github.com/Karieo/XENEON-Edge-Widgets-) ·
[Qaem: 7 setup ideas](https://qaemdev.com/guides/xeneon-edge-setup-ideas)

## 1. What iCUE ships

| Group | Widgets |
|---|---|
| Sensors | Sensor List (dense), 2 Sensors (a pair at a glance), Sensor Chart (one reading as a live line), FPS, Ping (current, average, min, max, loss) |
| Time and info | Clock Face (a gallery of faces: digital with seconds, flip, analog…), Calendar, Weather (up to 10 days, sunrise/sunset, wind; more detail at bigger sizes), Air Quality, Decision Coin, Chronograph, Stopwatch |
| Media | Media (controls), Volume (a slider per audio source) |
| Web and content | Web URL, iFrame, Image/Video, Slideshow, YouTube (a video or playlist), Twitch Chat, Twitch Live |
| Utilities | Windows Notifications (tap to delete, clear all), Launch App, SimHub, Stream Deck (up to 4 × 8 keys, ten pages) |
| Custom | HTML/CSS/JS widgets with a manifest (`.icuewidget`), imported and exported |

**The editor** (reference photos 6, 16, 17, 18): the device's page shown large, with page dots and a "+"
under it. Below sit three panes side by side: the widget palette (icons, search), *Settings* (Size
**S / M / L / XL** as a segmented control, then the widget's own options; Clock Face shows a column of face
thumbnails), and *Personalization* (a **Custom Style** switch, **Background** colour, **Image** (picture or
GIF), **Widget Transparency** slider). With Custom Style off, the page's personalization applies.

**Pages Personalization**: a background for the whole page, behind see-through widgets (photos 1, 9, 11,
12, 18: a galaxy, a forest, keycaps, a gold emblem).

## 2. What the best third-party widgets add

- **Control Center**: a tile editor (add, move, resize, duplicate, folders), light/dark, colours,
  backgrounds, transparency, spacing, text size, corner shape and *depth*, for the whole dashboard or one
  tile; **On / Off looks per tile**; custom actions (HTTP/JSON, scripts, shortcuts, multi-step); rules on
  sensor values.
- **inerthel widgets**: a *Style* setting with 22 looks on every widget; synced lyrics on Now Playing; a rig
  pet that reacts to heat; a card when an AI agent waits for permission.
- **Karieo widgets**: one theme per widget (terminal, grimdark, race telemetry), 17 fonts; a game HUD with
  a shift-light bar; YouTube subscribers with a 14-day chart; OBS control with scene tally borders and
  hold-to-stop; a sky that follows sunrise and sunset. XL shows everything, L and S drop panels, M stacks.
- **Flow for Discord, Twitch Live Radar, Music Pro** (photos 8, 13, 14): big round avatars with a speaking
  ring; a grid of followed channels, live ones in colour with a thumbnail; a now-playing card on the
  cover's own blurred colours.

## 3. What the photos teach about looks

1. A **photo or video behind everything**, widgets see-through on top (1, 9, 11, 12, 18). The single
   strongest look, and the one we lacked: our backgrounds were drawn effects only.
2. **One huge number per reading**, unit small and raised, name in a small-caps kicker with an icon,
   `± min ↑ max` underneath, an area chart filling the rest (10, 11, 17).
3. **Rings with a thick coloured arc** and the value in the middle (1, 6, 9).
4. **Flip and neon clocks** as statement pieces: coloured tiles, glowing digits, seconds (1, 2, 3).
5. **Button grids** with real app icons, rounded squares, on a translucent plate (1, 2, 12, 18).
6. **Weather as a column of days** with one glyph per day, and sunrise, sunset and wind (2, 6, 18).
7. **Embedded video** (YouTube, a stream) taking a third of the strip (9, 10, 15, 16).

## 4. Where Xenon-Edge stands

| Idea | Before M7 | M7 |
|---|---|---|
| Free placement, resize, duplicate, pages with swipe, profiles | Done (grid and canvas, 69 pages, 32 profiles) | — |
| Per-tile colours, transparency, corners, border | Done (Personalization) | Add **background picture / GIF / video**, **blur**, **depth** |
| Page looks (card style, corners, spacing, font, accent) | Done (Look tab) | — |
| Page background | 26 drawn effects, animated | Add **your own photo, GIF, video or slideshow**, with dim and blur |
| Size S / M / L / XL | Free sizes only | Add **one-tap size presets** |
| A gallery of faces / styles per widget | Separate widgets | Add a **Style strip**: live thumbnails of a widget's family, swapped in place |
| Sensor list / 2 sensors / sensor chart with min/max | Partly (stat, graph, multi-stat) | Add **Sensor list**, **Sensor pair**, **Sensor chart** in the photos' style |
| Clock faces | Many clocks | Add **Clock face** with a dozen faces (neon, flip tiles, analog, minimal…) |
| Weather up to 10 days | 6 days | Add **Week weather** (10 days, sunrise, sunset, wind; scales with size) |
| Image / Video / Slideshow | Picture only | Add **Slideshow** and **Video**, from a media library |
| Web URL / iFrame / YouTube | — | Add **Web page** and **YouTube** tiles |
| Synced lyrics | — | Add **Lyrics** (LRCLIB, no account) |
| Sports scores | — | Add **Live scores** (ESPN's public scoreboard) |
| Stream Deck-style grid | Launcher, macro deck | Launcher gains **HTTP request** buttons |
| Home automation, OBS | — | **Home Assistant** and **OBS Studio** plugins |
| Twitch live radar, YouTube channel stats | — | **Twitch** and **YouTube Studio** plugins (your own keys, set in the tile) |
| Discord voice with avatars | Done (eight widgets) | — |
| Notifications list | Done | — |
| Rig pet reacting to heat | Done (the pet sweats when the CPU is hot) | — |
| Game HUD (FPS, 1 % lows) | — | Later: needs MangoHud's log on Linux |
