# Change: One module for settings files (M8.2)

## Why
Each writer of a settings file picks its own answer to half-written files, damage and failure, and most pick silence. A damaged `panel.json` reads as empty and the next change overwrites it. Restoring a backup reports the interface, panel and pet sections as done even when the write failed.

From the architecture review of 2026-12-22, candidate 2.

## What Changes
- `ui/settings-file.js`: read, replace and update a JSON file. Writes go to a temporary file, are synced and renamed, with mode 0600. A damaged file is set aside as `<name>.bad`, never overwritten.
- Interface, panel, pet, plugin, clipboard, voice note, shortcut and account settings use it.
- A failed write is an error the caller sees. Backup restore lists it as failed.

## Impact
- Affected specs: `settings-files` (ADDED)
- Affected code: `ui/main.js`, `ui/backup.js`, `ui/main/backup-ipc.js`, `ui/main/shortcut-install.js`, `ui/clipboard-shelf.js`, `ui/voice-notes.js`, `ui/plugin-host/registry.js`, `ui/providers/*.js`
- File names and contents do not change. Caches that can be rebuilt stay as they are.
