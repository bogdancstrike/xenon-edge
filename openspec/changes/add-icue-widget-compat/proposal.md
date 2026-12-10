# Change: iCUE widget compatibility layer (M4b)

## Why
A large catalogue of Xeneon Edge widgets already exists for iCUE. These are HTML packages with a JSON manifest, settings declared in `x-icue-property` meta tags, lifecycle hooks through an `icueEvents` global, and data from plugins declared in `required_plugins` and reached at `window.plugins.<module>`. Letting users import widgets they own makes EdgeLine immediately useful and makes porting them to Linux trivial.

## What Changes
- An importer for `.icuewidget` packages and unpacked widget folders. The package container format is confirmed in the first task: it is expected to be a zip archive and must be verified against real packages.
- A shim script injected before the widget's scripts. It:
  - parses `x-icue-property` meta tags and the `x-icue-groups` block into EdgeLine `props` and settings groups
  - defines each property as a global, sets `iCUE_initialized`, and dispatches `icueEvents.onICUEInitialized` and `onDataUpdated`
  - provides `window.plugins.<Module>` adapters for the Sensors, Media and Notifications providers, mapped to EdgeLine topics. Each plugin's `plugin<Module>_initialized` flag and `onInitialized` callback are honoured
  - maps manifest `permissions` (file, folder, url, ...) to EdgeLine permissions
  - supplies `tr()` from `translation.json`
- Windows-only providers (FPS, Stream Deck, Device Action, Link) report as not initialised, so widgets show their own fallback.
- Size mapping: iCUE dashboard sizes (Small, Medium, Large, Extra large) map to EdgeLine slots S, M, L, XL.
- A compatibility report per widget: which providers and permissions it needs and which are available on Linux.

## Impact
- Affected specs: new `icue-compat`
- New code: `ui/compat/icue-shim.js`, `agent/plugins/IcueImporter.*`, `ui/compat/providers/*.js`
- Depends on: `add-plugin-platform`
- Legal: widgets are only ever loaded from files the user imports. Nothing is bundled or redistributed. Trademarks appear only in descriptive text.

## Fixtures
The owner's five widgets in `plugins/icue-widgets/` (system-stats, discord, ai-agents, media-audio, launcher) are the first compatibility fixtures. They must load unmodified, with their `x-icue-property` settings and `x-icue-groups` panels, under the iCUE shim. Corsair's SDK wrapper scripts are never vendored: the shim provides compatible globals.
