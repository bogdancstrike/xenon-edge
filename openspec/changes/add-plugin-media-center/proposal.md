# Change: Media & Audio Center plugin, including the Music widget (M5.2)

## Why
Now-playing and audio control are the second most-used Edge features. The user asked for Spotify, YouTube and local media controls; album art and an animated visualiser; per-app volume; and device switching. They also asked for a music widget with the look and features of the marketplace Music Widget:
- song, artist, album, art and progress
- shuffle, repeat and seek when the source supports them
- Spotify playlist shortcuts
- compact or circular art
- skins and animated backgrounds
- a text size control
- S to XL sizes, horizontal and vertical

## What Changes
- Provider `dev.edgeline.media` (C++ in the agent, extending the existing MPRIS watcher):
  - `media.players[]`, `media.active`, `media.track`, `media.position`, `media.capabilities`
  - actions `media.play/pause/next/prev/seek/shuffle/repeat/select`
- Album art fetched, validated and cached by the agent, and delivered as `data:` URIs. The renderer never contacts remote hosts.
- Visualiser: PipeWire capture of the default sink monitor, FFT, 64 log bands at 30 Hz, published only while a visualiser tile is visible.
- Audio mixer: per-application volume and mute, default output and input selection, and moving streams. Uses libpulse (pipewire-pulse), async.
- Playlist shortcuts: user-defined `spotify:` URIs or `https://open.spotify.com/playlist/...` links, opened through the Spotify desktop client.
- Optional synced lyrics through LRCLIB (needs the `url lrclib.net` permission; off by default).
- Two plugins share the provider:
  - **Music** (`dev.edgeline.music`): player-focused, S to XL, compact or circular art, blurred-art backdrop option
  - **Audio Mixer** (`dev.edgeline.audio-mixer`): app volumes and device switcher, S to L

## Impact
- Affected specs: new `plugin-media-center`
- Code: `agent/src/providers/media/*` (MPRIS, ArtCache, Visualizer, PulseMixer), `plugins/music/*`, `plugins/audio-mixer/*`
- New dependencies: libpipewire-0.3, libpulse, kissfft (vendored, BSD)
- Depends on: `add-plugin-platform`, `add-design-system`

## Starting point
The owner's own iCUE widget `plugins/icue-widgets/media-audio/` (widget + companion service) is the starting code for this plugin: port it to the plugin platform and to Ubuntu, keep its features, and make it more customisable. See `plugins/README.md`.
