# Media & Audio Control Center

Xenon Edge widget for the Corsair Xeneon Edge (iCUE `dashboard_lcd`).

- **Now playing:** title, artist, album and album artwork from iCUE's Media plugin (Windows media session). It works with Spotify, YouTube in a browser and local players. Play/pause, next and previous are touch buttons.
- **Artwork styling:** the accent color comes from the album art, and a blurred copy of the art sits behind the widget. Both can be turned off.
- **Live audio visualizer:** the companion captures system audio (WASAPI loopback) and runs an FFT. Styles are **Bars**, **Mirror**, **Wave**, **Ring around artwork** and **Off**.
- **Per-app mixer:** one row per app with its icon and name, a volume slider with a live peak meter, and a mute toggle. All audio streams from the same app are merged into one row.
- **Master and microphone:** volume and mute for both.
- **Device switching:** pick the default output or input device. The device list is always visible in L/XL. In S/M, tap the device chip to open it.
- **Source detection:** the app that is currently loudest (Spotify, Chrome, ...) is shown with its icon.

## Layouts

| Slot | Content |
|------|---------|
| S (840x344, 696x416) | Artwork, track info, visualizer strip, transport, master volume |
| M (840x696) | Now playing + master volume + app mixer |
| L (1688x696) | Now playing (hero) - mixer - devices |
| XL (2536x696) | Same as L, wider |
| Vertical M/L/XL | Stacked: now playing, mixer, devices |

## Settings (iCUE widget panel)

| Property | Meaning |
|----------|---------|
| Visualizer | bars / mirror / wave / ring / off |
| Visualizer Bands | 16-96 frequency bands |
| Show Mixer | Hide the mixer and devices to keep only the player |
| Hide System Sounds | Drop the Windows "System sounds" row |
| Accent From Artwork | Use the album art color as the accent |
| Artwork Backdrop | Blurred album art behind the widget |
| Appearance | Shared Xenon themes, card style, glow, custom accent, transparency |

## Companion

Now playing and transport work through the iCUE Media plugin alone. The visualizer, mixer, master/mic and devices need the **Xenon Edge Companion** (`companion/start.ps1`). If the companion is offline, the widget shows a small "Companion offline" badge and hides the mixer.

Service endpoints (`/api/media-audio/...`). The companion only answers iCUE itself or callers holding its token:

| Method | Path | Body / result |
|--------|------|---------------|
| GET | `/state` | `{ output, input, outputs[], inputs[], apps[] }`. Apps are merged by process, each with `pids[]` and an `icon` URL |
| GET | `/icon/:pid` | App icon PNG, cached by executable path |
| POST | `/app` | `{ pid, volume?, muted? }`. Applies to every PID of the same app |
| POST | `/endpoint` | `{ flow: "output" \| "input", volume?, muted? }` |
| POST | `/default` | `{ deviceId }`. Sets the default for all roles |
| POST | `/media-key` | `{ key: "playpause" \| "next" \| "prev" \| "stop" }`. Fallback transport via media keys |
| SSE | `/levels` | `levels` events about 15 times a second: `{ output, input, apps: { key: peak } }` |
| SSE | `/spectrum?bands=48` | `spectrum` events at 30 fps: `{ bands[], peak }`. Capture runs only while at least one client is connected |

When you drag a slider quickly, the writes are merged: only one native call per target runs at a time, and the latest value is the one applied.

Config (`companion/config.json` -> `"media-audio"`): `levelsFps` (15), `spectrumFps` (30), `spectrumBands` (48).

## Preview outside iCUE

With the companion running:

```
http://localhost:47850/preview/media-audio/index.html?token=<companion token>&demo=1
```

`demo=1` uses fake tracks with generated artwork and a synthetic visualizer. Any property can be overridden with a query parameter, for example `&visualizerStyle=ring&theme=neon&showMixer=false`.
