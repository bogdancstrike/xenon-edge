# Tasks: add-plugin-media-center (M5.2)

## 1. Provider
- [ ] 1.1 Extend the MPRIS watcher: multiple players, active selection, capabilities, interpolated position (AC-5.2.1)
- [ ] 1.2 ArtCache: fetch, validate, re-encode, LRU, palette extraction (AC-5.2.2)
- [ ] 1.3 Visualizer on PipeWire with FFT bands, subscription-gated (AC-5.2.3)
- [ ] 1.4 PulseMixer (libpulse async): sinks, sources, streams, actions, coalescing (AC-5.2.4)
- [ ] 1.5 Playlist shortcuts: validate Spotify URIs and links, open through `xdg-open` with the `spotify:` handler
- [ ] 1.6 Optional LRCLIB lyrics with url permission, cached per track

## 2. Music plugin
- [ ] 2.1 S, M, L and XL layouts in both orientations. Art shape, backdrop and visualiser options
- [ ] 2.2 Scrubber with drag-to-seek (only when `CanSeek`). Shuffle and repeat only when supported
- [ ] 2.3 Text size and font follow the global appearance settings, with a per-tile override

## 3. Audio Mixer plugin
- [ ] 3.1 S, M and L layouts. Faders using the kit Slider with large thumbs (AC-3.3)
- [ ] 3.2 Device switch with stream move. App icons from the icon theme by `application.icon_name`

## 4. Verification
- [ ] 4.1 Controls against Spotify desktop, Firefox YouTube, mpv and Showtime (AC-5.2.1)
- [ ] 4.2 Network audit: the renderer makes zero network requests (AC-5.2.2)
- [ ] 4.3 CPU budget for the visualiser, and 0% when hidden (AC-5.2.3)
- [ ] 4.4 Mixer reflection in `pactl` within 100 ms (AC-5.2.4)
