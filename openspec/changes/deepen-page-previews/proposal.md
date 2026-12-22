# Change: One host for every page preview (M8.4)

## Why
Preview frames speak a small message protocol. Seven places build those messages by hand, and only the control window answers the frames' requests, so the previews in the panel's page menu never get feeds, weather or icons.

From the architecture review of 2026-12-22, candidate 4.

## What Changes
- `ui/renderer/preview-host.js`: creates frames, waits until they are ready, sends state, answers requests and drops frames that are gone.
- The editor, page strip, style strip, widget preview, inspector and the panel's page menu use it.

## Impact
- Affected specs: `page-previews` (ADDED)
- Affected code: `ui/renderer/{page-preview,page-menu,page-dashboard,page-dashboard-context,editor-inspector}.js`, `ui/dashboard.html`, `ui/index.html`
