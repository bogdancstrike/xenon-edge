# Tasks: Notes & Tasks plugin (M5.11)

## 1. Platform
- [x] 1.1 `storage.scope: "plugin"` in manifests; registry stores it under one key
- [x] 1.2 `edgeline.storage.onChange`: main broadcasts writes, frames relay them (AC-5.11.5)
- [x] 1.3 Touch inside plugin tiles: replay contacts as pointer input through the dashboard's debugger channel (AC-5.11.6)

## 2. Plugin
- [x] 2.1 Notebook model (normalise, tasks, sort, due labels, remove/restore, sticky placement) with unit tests
- [x] 2.2 Tasks view: lists, priority, due, tick animation, completed, clear, undo (AC-5.11.1, AC-5.11.2)
- [x] 2.3 Notes view: colours, pin, grid
- [x] 2.4 Board view: drag, resize, bin, tilt (AC-5.11.3)
- [x] 2.5 Touch keyboard: layouts, symbols, held-key accents, auto capitals, physical keys (AC-5.11.4)
- [x] 2.6 Settings: view, notebook, title, sort, completed, colours, tilt, text size, accent, keyboard

## 3. Verification
- [x] 3.1 A virtual multitouch screen through the agent: add, type, tick, drag, sync
- [x] 3.2 Documentation page section and screenshots
- [ ] 3.3 Sign-off with a finger on the real Edge (the touch controller is unplugged)
