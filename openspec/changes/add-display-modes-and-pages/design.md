# Design: add-display-modes-and-pages

## Mode controller (agent)

```
            mode.set(theme) / hotkey tap
  DESKTOP ─────────────────────────────────► THEME
     ▲   ungrab (deferred), barriers off,        grab touch, barriers on (if inputLock),
     │   stage hide, plugins → background        stage show, plugins → foreground
     └───────────────────────────────────────────
            mode.set(desktop) / hotkey tap
```
- Ordering when entering Theme: show the stage (UI acknowledges `stage.ready`), then grab, then turn barriers on. When leaving: barriers off, ungrab, then hide. Touch is never grabbed while nothing on screen can receive it.
- Persisted: the last mode, restored at login (configurable: always Desktop, always Theme, or last).

## Hotkey engine

```
 IDLE --down(combo)--> ARMED(t0)            ringTimer(300ms) -> event hotkey.progress
 ARMED --up(key) [t<T]--> emit TOGGLE -> IDLE
 ARMED --t>=T--> PICKER(open, sel=current)
 PICKER --down(key) while mod held--> sel=next (wrap)
 PICKER --up(mod)--> commit(sel) -> IDLE      (if mode==desktop, commit also enters theme)
 PICKER --esc | timeout 10s--> cancel -> IDLE
 PICKER --touch(page)--> commit(page) -> IDLE
 any --repeat down while ARMED--> ignored (autorepeat)
```
- `T` (hold threshold) defaults to 1500 ms, adjustable from 400 to 3000 ms. The ring delay defaults to 300 ms.
- The engine is pure C++ with an injected clock. It is unit-tested with event scripts.

### Back ends (all feed `down(id, tMs)` / `up(id, tMs)`)

| Back end | Down | Up | Notes |
|---|---|---|---|
| Portal GlobalShortcuts | `Activated` | `Deactivated` | Bind with `preferred_trigger` `ALT+grave`. The user confirms in GNOME's dialog once. |
| Portal + companion poll | `Activated` | poll `GetModifiers` every 40 ms until the combo's modifier clears | Used if the spike shows GNOME does not emit `Deactivated`. "Hold" then means holding the modifier, and a further press of the key during the hold arrives as another `Activated`. |
| X11 `XGrabKey` | KeyPress | KeyRelease | `XkbSetDetectableAutoRepeat`. Tier 3. |
| CLI | `edgeline hotkey down` | `edgeline hotkey up` | For desktops with press and release bindings (Hyprland `bind` + `bindr`). |
| CLI discrete | `edgeline mode toggle` | — | `edgeline pages menu` opens the picker directly. |

### Conflict detection (GNOME)
Read `org.gnome.desktop.wm.keybindings switch-group` and the `switch-group-backward` variant. If either contains `<Alt>Above_Tab` or `<Alt>grave`, show a warning with two buttons: "Use a different EdgeLine shortcut" and "Remove GNOME's binding". The second writes the setting only after confirmation and remembers the old value for undo.

## Pages

```jsonc
// ~/.config/edgeline/pages.json   (schema: planning/schemas/pages.schema.json)
{
  "version": 1,
  "active": "work",
  "pages": [
    { "id": "work", "name": "Work", "skin": "graphite-glass",
      "orientation": "landscape", "grid": { "cols": 16, "rows": 4 },
      "inputLock": null,                       // null = use global default
      "tiles": [ { "id": "t1", "plugin": "dev.edgeline.ai-monitor", "slot": "L",
                   "x": 0, "y": 0, "w": 8, "h": 4, "props": {} } ] }
  ]
}
```
- Written atomically (write to a temp file, fsync, rename). The agent is the only writer and the UI goes through RPC, so the control window and the stage can't race.
- Migration: `panel-prefs.json` (theme, page, tiles) becomes the pages `System` and `Media`, using the closest skin.

## Stage window
- One BrowserWindow, class `edgeline-stage`, frameless, never focusable, always on top, background set to the skin's `--bg` so it never flashes white.
- Layers, bottom to top: background (skin) → grid of tile iframes → host overlays (page dots, toast, picker, OSK, ripple, calibration).
- Hidden, not destroyed, in Desktop mode: `webContents.setBackgroundThrottling(true)`, a host `visibility` message to every plugin, and the agent sets the plugins' provider rate to background. Re-show must take at most 150 ms.

## Touch delivery to the DOM
- The agent sends frames on a dedicated, subscription-only `touch.frame` stream to the UI main process. Main converts them:
  - one contact, short and still: `sendInputEvent({type:'mouseDown'/'mouseUp', x, y, clickCount:1})`
  - one contact moving: `mouseMove` with the button held. For a scroll container, the host turns vertical or horizontal drag into `mouseWheel` with momentum
  - long press: a `contextmenu`-like host event that plugins can claim
  - two or more contacts: kept in the host for gestures. Plugins can opt in to raw contacts with the `touch.raw` permission
- Coordinates map from normalised panel space to the stage's DIP space, honouring orientation (landscape, or portrait for a vertically mounted Edge).
- The ripple is drawn on the overlay layer (CSS transforms only), with a global on/off switch.

## Input lock
- Global default plus a per-page override.
- Effect in Theme mode:
  - touch is always owned by the agent
  - the mouse is confined by companion barriers when available; otherwise the stage sets `setIgnoreMouseEvents(true)` so stray clicks do nothing
- The Themes/Pages settings tab shows the effective state in plain words.
