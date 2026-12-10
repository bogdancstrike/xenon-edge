# Design: Media & Audio Center

## Players (MPRIS)
- Sources: any `org.mpris.MediaPlayer2.*` bus name, including Spotify desktop, Firefox and Chromium (YouTube, YouTube Music), mpv (with mpv-mpris), Rhythmbox, Lollypop, VLC and Showtime.
- Active player selection: the most recently started playback, unless the user pins one. Capability flags come from `CanSeek`, `CanGoNext`, `Shuffle` and `LoopStatus` support. Unsupported controls are hidden, not disabled.
- Position: interpolated locally from `Position` and `Rate`, re-synced on `Seeked`, so there's no polling.

## Art cache
- Accepted sources: `file://` (inside the user's home, or a temp path owned by the player) or `https://` (allowlisted CDNs: Spotify `i.scdn.co`, YouTube `i.ytimg.com`, and others configurable).
- Fetched by the agent with a 4 MB limit and a 5 s timeout, decoded and re-encoded to WebP at 512 px, cached by URL hash (LRU, 50 MB).
- A palette is extracted (3 dominant colours) for an optional "art tint" accent.

## Visualiser
- `pw_stream` capture with target `@DEFAULT_MONITOR@`, mono mixdown, 48 kHz, 1024-sample hop, 2048-point Hann FFT, 64 log-spaced bands from 30 Hz to 16 kHz, attack and decay smoothing, 30 Hz publish.
- Active only while a visible tile subscribes to `media.spectrum`. The stream is destroyed when unsubscribed.
- Rendered on canvas as bars, a mirrored wave, or a radial ring around circular art.

## Mixer (libpulse async)
- `audio.sinks[]`, `audio.sources[]`, `audio.streams[]` (app name, icon name, volume, muted, sink).
- Actions: `audio.setVolume {stream|sink|source, value}`, `audio.mute`, `audio.setDefaultSink`, `audio.setDefaultSource`, `audio.moveStream`.
- Volume writes are coalesced to at most 30 per second while dragging.

## Layouts (Music)
- **S:** art with play/pause overlay, and a progress ring around the art (circular style).
- **M:** art on the left; title, artist and progress bar on the right; prev, play and next.
- **L:** large art; title, artist and album; scrubber with times; shuffle, prev, play, next and repeat; visualiser strip.
- **XL:** immersive. Blurred art fills the backdrop, art on the left, metadata and controls in the centre, lyrics or the playlist shortcut grid on the right, and a full-width visualiser.
- Style options: art shape (compact rounded or circular), backdrop (skin, art blur, art tint), visualiser (bars, wave, ring, off).

## Layouts (Audio Mixer)
- **S:** master volume knob plus output device chip.
- **M:** output selector plus three app sliders.
- **L:** every app stream with vertical faders, input and output device lists, and per-app mute.
