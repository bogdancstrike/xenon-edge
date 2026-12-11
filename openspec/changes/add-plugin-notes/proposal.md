# Change: Notes & Tasks plugin (M5.11)

## Why
The owner asked for "a plugin for todo list and notes, sticky notes". The Todoist task board
(M5.6) needs an account; this one is local, works with no sign-in, and is made for the
panel, which has a touch screen but no keyboard focus.

## What Changes
- A bundled plugin `dev.edgeline.notes` with three views (tabs, or one view per tile):
  - Tasks: several lists, priority, due day, tick with a tap, completed section, clear,
    undo, progress.
  - Notes: titled notes in colours, pinned first.
  - Board: sticky notes dragged and resized by finger, dropped on a bin to delete.
- A touch keyboard inside the plugin (QWERTY/QWERTZ/AZERTY, symbols, accents by holding a
  key). A physical keyboard works too.
- Notebooks: tiles that name the same notebook share it and redraw live when another tile,
  or the editor's preview, changes it.
- Plugin platform additions this needed:
  - `storage.scope: "plugin"` in a manifest (one store shared by every tile of the plugin).
  - `edgeline.storage.onChange(cb)`.
  - Touch inside plugin tiles in Dashboard mode: contacts that start on a plugin are
    replayed as real pointer input; before this, a finger could not press anything inside
    a plugin.

## Impact
- Affected specs: `plugin-notes` (ADDED)
- UI: `bundled-plugins/dev.edgeline.notes/`, `plugin-host` (manifest, registry), main
  process (`plugin-rpc` broadcast, `dash-pointer`), `plugin-frames.js`, `stage-touch.js`,
  `plugin-kit/bridge.js`, Documentation page.
