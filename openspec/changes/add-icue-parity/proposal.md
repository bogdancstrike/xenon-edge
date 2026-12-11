# Proposal: add-icue-parity (M7)

## Why
People who buy a XENEON EDGE compare whatever runs on it with Corsair iCUE and the Elgato Marketplace.
The research in `docs/ICUE-RESEARCH.md` (iCUE's own widgets, the best third-party ones, and 18 photos of
real setups) shows where Xenon-Edge already goes further (pages, profiles, canvas, 190+ widgets, pets,
desktop control) and where it falls short: your own photo or video behind the page, a picture behind a
single tile, one-tap S/M/L/XL sizes, a gallery of looks per widget, sensor cards in the "big number, min/max,
area chart" style, embedded web and video, lyrics, scores, and a few integrations (Home Assistant, OBS,
Twitch, YouTube).

## What Changes
- **Media library**: pictures, GIFs and videos you add are copied to `~/.config/edgeline/media/` and served
  to the panel by name (`xe-media://`), so pages stay small and files can be big.
- **Page wallpaper**: a photo, GIF, video or slideshow from the library behind the page, with dim, blur and
  slow drift; mixes with the drawn backgrounds.
- **Tile style**: a background picture, GIF or video per tile, blur (frosted glass) and depth (shadow), next
  to the existing colours, transparency, corners and border.
- **Editor**: Size S / M / L / XL presets per widget; a Style strip of live thumbnails of the widget's family
  (clocks, sensors, media…) that swaps the tile in place keeping its position and size.
- **Widgets**: Sensor list, Sensor pair, Sensor chart, Clock face (a dozen faces), Week weather, Slideshow,
  Video, Web page, YouTube, Lyrics, Live scores.
- **Launcher**: HTTP request buttons (GET/POST to a URL, e.g. a webhook or a smart plug).
- **Plugins**: Home Assistant (entities as toggles, sliders and readings), OBS Studio (scenes, record,
  stream, mic), Twitch (live radar of followed channels), YouTube Studio (subscribers and views). Keys are
  entered in the tile's own settings and stored like other sign-ins.

## Impact
- `ui/main.js` (media protocol, library IPC, web page partition), `ui/renderer/stage.js`,
  `backgrounds.js`, `page-dashboard.js`, new `widgets-icue.js`, new bundled plugins.
- Page documents only gain names (`media:<file>`), so the 6 MiB page limit is no longer a limit on pictures.
- Docs: `docs/ICUE-RESEARCH.md`, the in-app Documentation, README, screenshots.
