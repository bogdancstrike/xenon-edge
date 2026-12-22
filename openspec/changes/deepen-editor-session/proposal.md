# Change: An editor session without a screen (M8.5)

## Why
The Dashboard editor's state is one global object with 47 fields, used from more than eight files. Whoever changes a field must remember to bump a counter and redraw. No test loads the editor's main file.

From the architecture review of 2026-12-22, candidate 5.

## What Changes
- `ui/renderer/editor-session.js`: the page being edited, selection, draft, orientation and history, with no DOM. It says when something changed; views follow.
- Selection, draft, orientation and reconnect go through its actions.

## Impact
- Affected specs: `editor-session` (ADDED)
- Affected code: `ui/renderer/{page-dashboard,page-dashboard-context,editor-chrome,editor-inspector,editor-keys,page-home,page-profiles,app}.js`
- Depends on `deepen-pages-document`, which owns saving and undo.
