# Tasks: add-plugin-codenotch (M5.9)

## 1. Provider
- [ ] 1.1 Provider manifest that runs `codenotch.worker` at its own poll cadence and publishes `codenotch.snapshot` (AC-5.9.1)
- [ ] 1.2 Disabled providers are never polled and their credentials are never read, same as the extension (AC-5.9.2)
- [ ] 1.3 Stale readings keep their age and are labelled; a missing figure shows a dash, never 0% (AC-5.9.3)

## 2. UI
- [ ] 2.1 Canvas adapter for `render.js`; rings, widgets, dividers and gear drawn identically to the extension, checked against the extension's preview renders (AC-5.9.4)
- [ ] 2.2 Long-axis layout for 2560x720, with S, M, L and XL slot sizes, landscape and portrait
- [ ] 2.3 Tap cards replace hover cards; spring open and close with interruption continuity (AC-5.9.5)
- [ ] 2.4 Session list with per-session auto-continue at XL

## 3. Settings and verification
- [ ] 3.1 Shared settings file with the extension; changes show up live in both (AC-5.9.6)
- [ ] 3.2 Visual baselines at every size; replay of a recorded worker snapshot
