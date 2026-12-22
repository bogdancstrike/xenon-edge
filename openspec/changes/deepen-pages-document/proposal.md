# Change: One writer for the pages document (M8.1)

## Why
Eight places in the interface each read the pages, edit them, write them back and decide for themselves what an error means. The panel's shade and page menu treat a full disk as a conflict and say nothing. Two quick undos send the same entry twice. In the agent, showing another page is saved like an edit, so three swipes replace all of the last three saves.

From the architecture review of 2026-12-22, candidate 1.

## What Changes
- `ui/renderer/pages-doc.js`: one module that applies a named change to the newest document, merges, retries on a conflict, keeps writes in order, keeps undo and redo, and reports any other error to its caller.
- The editor, tile settings, arrange mode, the shade, the page menu, the input lock and backup restore use it. Their own read, edit, write loops go.
- The agent stores which page is showing in `active-page.json`. A page switch still raises `rev` and is still broadcast, so a stale writer is still refused, but it no longer rotates `pages.json.1` to `.3`.

## Impact
- Affected specs: `pages-document` (ADDED)
- Affected code: `ui/renderer/{dashboard,panel-arrange,panel-shade,page-menu,page-settings,page-dashboard}.js`, `ui/main/backup-ipc.js`, `agent/src/agent/Api.cpp`, `agent/src/core/PagesStore.*`
- No RPC changes shape. `pages.json` keeps its `active` field, so an older version still opens it.
