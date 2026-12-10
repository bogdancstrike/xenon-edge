# Xenon Edge widgets

Five iCUE widgets for the Corsair Xeneon Edge, plus one small local service ("the companion") that gives them access to things a widget can't reach by itself: hardware counters, per-app audio, Discord, coding-agent logs and launching programs.

| Folder | Widget | Needs the companion for |
|---|---|---|
| `system-stats/` | **System Stats**: CPU/GPU/RAM/VRAM, temps, clocks, power, fans, SSDs, network, history graphs, temperature alerts | GPU (nvidia-smi), per-core load, disks, network, history. CPU temp and fans come from iCUE sensors |
| `discord/` | **Discord Command Center**: voice channel with speaking rings, mute/deafen/volume, join/leave, unread messages, friends, servers and channels | everything (Discord local RPC) |
| `ai-agents/` | **AI & Coding Agent Monitor**: Claude Code / Codex / OpenCode sessions, tokens, cost, 5h limits, tasks, LiteLLM/vLLM/Ollama metrics, GPU, touch approvals | everything |
| `media-audio/` | **Media & Audio**: now playing with artwork, visualizer, per-app volume, output/input device switching | mixer, devices, visualizer. Playback uses iCUE's Media plugin |
| `launcher/` | **Macro Deck**: apps, URLs, folders, PowerShell/Python/Bash scripts, key shortcuts, text snippets, workspaces | everything |

Each plugin folder has its own README with the details.

## Quick start

1. **Start the companion** (Node.js 20+ required):

   ```powershell
   .\start.ps1
   ```

   It runs in the background without a window and opens the settings page at http://localhost:47850/.

2. **Import the widgets** in iCUE: open your Xeneon Edge → Widgets → **+** (import) → pick a file from `dist\`:

   - `com.xenonedge.systemstats-1.0.0.icuewidget`
   - `com.xenonedge.discord-1.0.0.icuewidget`
   - `com.xenonedge.aiagents-1.0.0.icuewidget`
   - `com.xenonedge.mediaaudio-1.0.0.icuewidget`
   - `com.xenonedge.launcher-1.0.0.icuewidget`

   Then drag them onto the Edge in any size (S / M / L / XL, horizontal or vertical). Each layout adapts to its slot.

3. **One-time setup** for the widgets that need it (see the settings page):
   - **Discord**: paste your app's client secret, press *Connect Discord*, approve in Discord. See `discord\README.md`.
   - **AI agents (optional)**: to approve Claude Code permission prompts from the Edge, install the hooks:
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\ai-agents\hooks\install-claude-hooks.ps1
     ```
   - **Macro Deck**: edit `launcher\deck.json` (it hot-reloads).
   - **System Stats**: pick the CPU temperature sensor in the widget settings. Run the companion as administrator if you want SSD wear and temperature.

## start.ps1

| Command | What it does |
|---|---|
| `.\start.ps1` | Start in the background and open the settings page |
| `.\start.ps1 -Foreground` | Run in the console with live logs |
| `.\start.ps1 -Status` | Show if it's running and each module's state |
| `.\start.ps1 -Stop` / `-Restart` | Stop / restart |
| `.\start.ps1 -Build` | Rebuild all widget packages into `dist\`, then start |
| `.\start.ps1 -Autostart` | Start automatically when you sign in to Windows (shortcut in your Startup folder) |
| `.\start.ps1 -NoAutostart` | Remove that |
| `-NoBrowser` | Don't open the settings page |

If PowerShell refuses to run scripts, use `powershell -ExecutionPolicy Bypass -File .\start.ps1`.

## Themes

Every widget shares one design system (`_shared/`) and has the same **Appearance** settings in iCUE:

- **Theme**: Midnight (default), Aurora, Neon, Ember, Terminal, Graphite, OLED black, Frost (light), or *iCUE page colors*
- **Card style**: glass, solid or outline
- **Ambient glow** on or off
- **Custom accent color**, text and background color, transparency

## Security

The companion listens only on 127.0.0.1 / ::1, port 47850. Requests from websites are rejected; only iCUE's own widget process, or a client with the token in `companion\data\token.txt`, can use the API. Scripts in the Macro Deck run only if they're listed in your `deck.json`; nothing a request sends is executed.

## Development

```
_shared/            design system (xenon.css, xenon.js, icons) copied into every widget
companion/          server.mjs, native helper (C#), settings page
<plugin>/widget/    the iCUE widget source
<plugin>/service/   the companion module for that widget
build.mjs           node build.mjs [plugin] [--no-package]  ->  build\ and dist\
```

Preview a widget in a browser while the companion runs:
`http://localhost:47850/preview/<plugin>/index.html?token=<token>&demo=1&theme=neon`
(resize the window to 840x344, 840x696, 1688x696 ... to see each slot).

Packaging uses Corsair's CLI: `npm i -g icuewidget-cli`.
