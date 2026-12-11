# Tasks: add-plugin-codenotch (M5.9)

## 1. Provider
- [x] 1.1 Provider (`ui/providers/codenotch.js`) that runs the Codenotch worker every 20 s and publishes its snapshot on the `codenotch` topic; the installed worker (`/usr/lib/codenotch`) when present, else EdgeLine's vendored copy (AC-5.9.1)
- [x] 1.2 Disabled providers are never polled and their credentials are never read: enablement is the worker's own check, and the plugin only reads the snapshot (AC-5.9.2)
- [x] 1.3 Stale readings keep their age and are labelled; a missing figure shows a dash, never 0%; a failed scan keeps the last real snapshot and shows why (AC-5.9.3)

## 2. UI
- [x] 2.1 Canvas adapter for `render.js` (bundled unchanged by `tools/bundle-codenotch.js`); rings, widgets, dividers and gear drawn by Codenotch's own code; a test drives the renderer through a recording context so it can only use what the adapter implements (AC-5.9.4)
- [x] 2.2 Layouts by tile size: one big ring (S), notch (M), notch and card (L, XL), cards only (a tall row or a grid of landscape cards, whichever is bigger) (AC-5.9.7)
- [x] 2.3 Tap cards replace hover cards; spring open and close keep position and velocity when interrupted (AC-5.9.5)
- [x] 2.4 Session list with per-session auto-continue, in the tall and the landscape card

## 3. Settings and verification
- [x] 3.1 Settings sheet behind the gear (or a long press) writes Codenotch's own settings through the worker; checked live: 24-hour clock and weather place changed from the panel, seen by the worker, and restored (AC-5.9.6)
- [x] 3.2 Sample data mode for looks and screenshots; screenshots in `docs/screenshots/codenotch-*.png`
- [x] 3.3 Actions bounded to a fixed list, with session key, provider id and coordinate checks, tested against a fake worker (AC-5.9.8)
- [ ] 3.4 Pixel comparison against the extension's own preview harness (needs the GNOME Shell harness on CI)
