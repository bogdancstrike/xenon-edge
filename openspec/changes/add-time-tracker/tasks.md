## 1. Companion extension
- [x] 1.1 `dev.edgeline.Shell1` GetFocus / FocusChanged (app id, name, WM class, XWayland), debounced 250 ms
- [x] 1.2 Tested in a headless GNOME Shell 50 with a Wayland app (AC-5.14.1)
- [x] 1.3 Shipped in the `.deb`; `companion.enable` turns it on (or queues it for the next login)

## 2. Agent
- [x] 2.1 Ledger: per-day per-app seconds, idle take-back, lock, 60-day prune (unit tests; AC-5.14.2, AC-5.14.3, AC-5.14.4)
- [x] 2.2 Focus from the companion, X11 fallback, idle and lock from Mutter and the screensaver
- [x] 2.3 RPCs and the `activity` event

## 3. UI
- [x] 3.1 Time Tracker widget: donut, week bars, top apps, now, goal; layouts by size; note when only XWayland apps are seen (AC-5.14.6)
- [x] 3.2 Categories with user overrides (tests; AC-5.14.5)
- [x] 3.3 Screen Time template, docs, screenshot
- [ ] 3.4 Sign-off after a real login with the companion on (owner)
