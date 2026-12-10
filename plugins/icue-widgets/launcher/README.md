# Smart Launcher & Macro Deck

A touch deck for the Xeneon Edge. Launch apps, run PowerShell / Bash / Python / cmd scripts,
send keyboard shortcuts, type text and open whole workspaces with one tap.

- Widget: `widget/` (packaged to `dist/com.xenonedge.launcher-1.0.0.icuewidget` by `node build.mjs launcher`)
- Backend: `service/index.mjs`, loaded by the Xenon Edge Companion (`companion/`)
- Your deck: **`deck.json`** in this folder. It is created from `deck.default.json` on first run
  (buttons for apps that are not installed are left out). Edit it any time: the companion
  reloads it on save and the widget picks up the change within a few seconds.

## Widget settings (iCUE)

| Setting | What it does |
|---|---|
| Tile Size | Compact / Comfortable / Large. The grid fills the widget, so small slots show fewer tiles per screen. |
| Tile Style | Tinted (glass tile, colored icon), Solid (tile filled with the button color), Minimal (icon only). |
| Show Labels | Hide labels for an icon-only deck. |
| Show Header and Tabs | Hide the title and page tabs for maximum space (swipe still changes pages). |
| Start Page | Page name, id or number shown when the widget loads. |
| Confirm Scripts and Workspaces | Script and workspace buttons need a second tap within 2.5 s ("Tap again"). |
| Show Result Messages | Toast with the result (last line of script output). Failures always show. |

Swipe left/right (or tap a tab) to change pages. A page with more buttons than fit is split into
several screens, shown with dots under the grid.

## deck.json format

```json
{
  "pages": [
    {
      "id": "apps",
      "name": "Apps",
      "icon": "app",
      "buttons": [
        { "id": "steam", "label": "Steam", "color": "#66C0F4",
          "action": { "type": "app", "path": "%PROGRAMFILES(X86)%\\Steam\\steam.exe" } }
      ]
    }
  ]
}
```

### Button fields

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Unique across the whole deck. Letters, digits, `-`, `_`, `.`. The widget can only run buttons by id. |
| `label` | yes | Text under the icon. |
| `subtitle` | no | Small second line (hidden on small tiles). |
| `icon` | no | Built-in icon name (see list below). |
| `iconFrom` | no | Path to an `.exe` / `.ico` / any file: its Windows icon is used. App buttons without `icon` use their exe icon automatically. |
| `color` | no | Hex color for the tile glow / solid style, e.g. `"#5865F2"`. Defaults to the theme accent. |
| `confirm` | no | `true` / `false` to force or skip the two-tap confirm for this button. |
| `allowParallel` | no | `true` lets the button run again while a previous run is still going. |
| `action` | yes | One of the action types below. |

Paths accept environment variables (`%LOCALAPPDATA%`, `%USERPROFILE%`, `%PROGRAMFILES%`,
`%PROGRAMFILES(X86)%`, `%WINDIR%`, ...) and `~` for your home folder. Remember to double the
backslashes in JSON (`C:\\Tools\\app.exe`) or use forward slashes.

### Action types

**app** - start a program.
```json
{ "type": "app", "path": "%PROGRAMFILES%\\Microsoft VS Code\\Code.exe", "args": ["G:\\projects\\site"], "cwd": "G:\\projects\\site", "focusIfRunning": true }
```
`focusIfRunning` brings the existing window to the front instead of starting a second copy.
Non-`.exe` targets (`.lnk`, documents) are opened with their default program.

**url** - open a link in the default browser, or any registered protocol.
```json
{ "type": "url", "url": "https://github.com" }
{ "type": "url", "url": "ms-settings:sound" }
{ "type": "url", "url": "steam://rungameid/730" }
```

**folder** - open a folder in File Explorer.
```json
{ "type": "folder", "path": "%USERPROFILE%\\Downloads" }
```

**powershell** - inline script or a `.ps1` file (relative paths are relative to this folder).
```json
{ "type": "powershell", "script": "Get-Date -Format 'HH:mm'" }
{ "type": "powershell", "file": "scripts\\system-info.ps1", "args": ["-Verbose"] }
{ "type": "powershell", "file": "C:\\scripts\\deploy.ps1", "terminal": true, "pwsh": true }
```

**python** - uses `python` on PATH (change with `"python"` in the companion config).
```json
{ "type": "python", "file": "scripts\\disk-report.py" }
{ "type": "python", "script": "import random\nprint(random.randint(1, 6))" }
```

**bash** - Git Bash (`C:\Program Files\Git\bin\bash.exe`) is used when installed, otherwise WSL.
```json
{ "type": "bash", "file": "scripts/git-pull-all.sh", "args": ["/c/Users/me/source"], "terminal": true }
{ "type": "bash", "script": "uptime" }
```

**cmd** - a batch script.
```json
{ "type": "cmd", "script": "@echo off\r\nipconfig | findstr IPv4" }
```

Options for all script types:
- `terminal: true` opens a visible console window that stays open. Otherwise the script runs
  hidden, and the last line it prints is shown on the Edge (exit code 0 = success).
- `timeoutMs` kills a hidden script after this long (default 120000, set `scriptTimeoutMs` in the
  companion config to change the default).
- `cwd` sets the working folder (default: this folder).
- Scripts get `XENON_BUTTON_ID` and `XENON_DECK_DIR` environment variables.

**keys** - send a keyboard shortcut. Join keys with `+`; separate several shortcuts with spaces.
```json
{ "type": "keys", "keys": "ctrl+shift+esc" }
{ "type": "keys", "keys": "win+shift+s" }
{ "type": "keys", "keys": "ctrl+c alt+tab ctrl+v" }
```
Key names: `ctrl shift alt win`, `a`-`z`, `0`-`9`, `f1`-`f24`, `enter esc tab space backspace delete insert home end
pageup pagedown up down left right printscreen capslock`, `num0`-`num9`, `plus minus comma period slash
semicolon quote bracketleft bracketright backslash backquote`, media keys `playpause nexttrack prevtrack mediastop
volumeup volumedown volumemute`.

**text** - type text into the focused window.
```json
{ "type": "text", "text": "Thanks, talk soon!" }
```

**workspace** - run several actions in order, with optional delays. Steps are inline actions or
`{ "ref": "<button id>" }` to reuse another button.
```json
{ "type": "workspace", "steps": [
  { "ref": "vscode" },
  { "ref": "terminal", "delayMs": 600 },
  { "type": "url", "url": "http://localhost:3000", "delayMs": 600 }
] }
```

**multi** - like workspace, but all steps start at the same time.
```json
{ "type": "multi", "steps": [ { "ref": "discord" }, { "ref": "steam" } ] }
```

### Built-in icons

`activity alert app bell bolt bot briefcase calculator camera chat check chip clock code coffee cpu disk dollar door down download eye
fan file folder gamepad globe gpu hash headphones heart hourglass image keyboard layers left link list lock logout mail memory
message mic micOff minus monitor moon music network next pause play plug plus power prev python record refresh right rocket
scissors screen search server settings shield sparkles speaker star sun task terminal thermo trash up upload
users video volume volumeHigh volumeLow volumeX wave`

## Example scripts

| File | What it does |
|---|---|
| `scripts/system-info.ps1` | CPU, memory, uptime and Windows version. |
| `scripts/disk-report.py` | Free space on every drive. |
| `scripts/git-pull-all.sh` | `git pull --ff-only` in every repo under `~/source/repos` (or `$XENON_REPOS_DIR`, or the first argument). |

## Companion API (for reference)

All calls need iCUE or the companion token (see `companion/`).

| Method | Path | |
|---|---|---|
| GET | `/api/launcher/deck` | Pages and buttons (no scripts or paths), icons inline as data URLs. |
| GET | `/api/launcher/icon/:id` | PNG icon for a button. |
| POST | `/api/launcher/run` `{ "id": "..." }` | Runs a deck button. Only ids that exist in deck.json can run - request bodies never carry commands. Returns `{ ok, exitCode, message, output, durationMs }`, or `{ running: true, runId }` for long scripts. |
| GET | `/api/launcher/runs` / `/api/launcher/runs/:runId` | Recent runs and their output. |
| POST | `/api/launcher/reload` | Reload deck.json now. |

Problems in deck.json (bad JSON, unknown action types, duplicate ids, missing fields) are listed on the
companion settings page and as a "deck issues" chip in the widget header. Valid buttons keep working.
