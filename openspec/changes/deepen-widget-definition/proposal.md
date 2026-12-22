# Change: A widget definition that says everything (M8.6)

## Why
What a widget is sits in its `W.define` entry and also in side tables: whole-row lists in the stage, chart readings in the detail view, style families, script tags in two pages and test names in `package.json`. One new tile touched 8 files, another 18.

From the architecture review of 2026-12-22, candidate 6.

## What Changes
- `W.define` accepts `rows`, `charts` and `family` (`readings: true` already means "fed by the sensor stream"). The stage and the detail view ask the definition.
- The widget script tags in both pages come from one list, checked by a test. `npm test` finds tests by name.
- Tests share one fake browser, `ui/test/helpers/widget-rig.js`.

## Impact
- Affected specs: `widget-definition` (ADDED)
- Affected code: `ui/renderer/{stage,panel-detail,widget-families,widget-kit}.js`, `ui/index.html`, `ui/dashboard.html`, `ui/package.json`, `ui/test/`
