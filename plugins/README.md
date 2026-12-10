# Plugins

## `icue-widgets/`: the owner's Xeneon Edge widgets (port sources)

Imported on 2026-12-10 from the product owner's own iCUE widget set (author "Xenon Edge",
ids `com.xenonedge.*`). They were written for Windows: iCUE hosts the widget HTML, and a
Node.js "companion" on `127.0.0.1:47850` (plus a C# helper) supplies hardware, audio,
Discord, agent logs and launching.

Left out on purpose: built packages (`build/`, `dist/`), the compiled helper (`.exe`), the
companion's runtime data and token, the owner's `config.json` (it holds a Discord client
secret) and `deck.json`, and Corsair's iCUE SDK wrapper scripts (Corsair copyright, all
rights reserved; never committed here).

| Widget | Becomes | Milestone | Notes for the port |
|---|---|---|---|
| `system-stats/` | System Stats plugin | M5.1 | nvidia-smi → agent NVML (done in M0); Windows sensors → agent SensorSource; history in the agent |
| `media-audio/` | Media & Music + Audio Mixer | M5.2 | Windows audio sessions → PipeWire/libpulse in the agent; MPRIS for now playing |
| `launcher/` | Launcher & Macro Deck | M5.3 | PowerShell/`start` → `systemd-run --user --scope`, OpenURI portal; keys via RemoteDesktop portal/libei |
| `ai-agents/` | AI & Agent Monitor | M5.7 | Windows paths (`C:\Users\…\.claude`) → XDG paths; hooks installer in sh/mjs instead of `.ps1` |
| `discord/` | Discord (bar: "Sidekick for Discord", see the change's REFERENCE-sidekick.md) | M5.8 | Discord local RPC over `$XDG_RUNTIME_DIR/discord-ipc-0` (also snap/flatpak paths) instead of the Windows named pipe |
| `_shared/` | input to the design system and UI kit | M3 | 8 themes, card styles, accent and glow → tokens and skins |
| `companion/` | replaced by agent providers | M4 | token-authenticated localhost HTTP → sandboxed providers on the agent bus |

Until the plugin platform exists (M4), the widgets also serve as the main **iCUE
compatibility fixtures** (M4b): `x-icue-property` meta tags, `x-icue-groups`, `tr()`
translations and the `window.iCUE` lifecycle all have to work unmodified.
