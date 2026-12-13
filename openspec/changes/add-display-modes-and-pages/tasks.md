# Tasks: add-display-modes-and-pages (M2)

## 1. Spike: hotkey on Ubuntu 26.04 (2 days, do first)
- [ ] 1.1 Minimal Python/GLib client for `org.freedesktop.portal.GlobalShortcuts` binding `ALT+grave`. Record whether `Deactivated` arrives on release, its timestamp accuracy, and behaviour while the key is held (repeat Activated?)
- [~] 1.2 Confirm GNOME's `switch-group` default on 26.04 and whether the portal takes the combo over or refuses it (partial: default is `<Super>Above_Tab`, no clash; portal v1 present; taking the combo needs the approval dialog, see ADR-002 spike notes)
- [ ] 1.3 Decide the primary back end (portal-only or portal plus companion poll). Record it in ADR-002 as "Validated"

## 2. Agent: mode controller
- [x] 2.1 `ModeController` with the ordered enter and leave sequences. RPCs `mode.get`, `mode.set`, `mode.toggle`; event `mode` (AC-2.1) (`mode.get/set/toggle`; the UI opens the stage, the agent grabs touch; a client's mode is released when it disconnects)
- [x] 2.2 Persist and restore the startup mode policy (Settings → Panel at start: Desktop / Dashboard / As I left it; `startsInDashboard` in app-prefs.js with tests; restart tested both ways)
- [x] 2.3 Input-lock resolution (global default plus page override) wired to the companion barriers or the stage's ignore-mouse fallback (AC-2.7) (fallback only: `defaults.inputLock` + `page.inputLock`, the stage drops trusted mouse input and plugin frames take no pointer while touch still works; barriers wait for the M1b companion)

## 3. Agent: hotkey engine
- [ ] 3.1 Pure `HotkeyMachine` (injected clock) with exhaustive script tests: tap, hold, hold plus advance, Esc, timeout, autorepeat (AC-2.1 to AC-2.4)
- [ ] 3.2 `PortalBackend` (QtDBus): CreateSession, BindShortcuts, Activated and Deactivated
- [ ] 3.3 `CompanionPollBackend`
- [ ] 3.4 `X11Backend` (Tier 3)
- [~] 3.5 CLI: `edgeline hotkey down|up`, `edgeline mode toggle|theme|desktop`, `edgeline pages menu|next|prev|set <id>` (partial: `mode`, `pages list|next|prev|set|menu` done; `hotkey down|up` waits for the agent-side HotkeyMachine)
- [ ] 3.6 Settings: combo recorder, threshold slider, ring delay, back-end status line, GNOME conflict detection and rebind (AC-2.5, AC-2.6)

## 4. Pages
- [x] 4.1 JSON Schema `pages.schema.json`. `Pages` store with atomic writes. RPCs `pages.list/get/set/activate/create/delete/reorder`; event `pages` (done as `pages.get/set/activate` + `pages` event; create/delete/reorder go through `pages.set` with `baseRev` conflict detection; `layout: grid|canvas` added)
- [x] 4.2 Migration from `panel-prefs.json` (AC-2.8) (from `panel.json`: theme, page, hidden tiles)
- [x] 4.3 Two-finger horizontal swipe changes page. Page dots overlay (partial: any gesture can be bound to dashboard-page-next/previous; no default binding or dots yet) (`stageTwoFingerSwipe` in stage-touch.js with tests; dots on every page change; tested on the virtual panel)

## 5. Stage
- [ ] 5.1 Stage window (Xwayland ozone, class `edgeline-stage`), placement through the companion or Electron bounds
- [ ] 5.2 Layer architecture. Move ripple and calibration into overlays. Remove the three old windows (AC-2.9)
- [ ] 5.3 Hide/show with throttling and plugin visibility messages. Re-show at most 150 ms (AC-2.10)
- [ ] 5.4 Touch-to-DOM translator in main (tap, drag, wheel with momentum, long press) (AC-2.11)
- [~] 5.5 Page picker overlay (partial: on-panel page menu with tile maps per page and profile chips, tap to pick, 9 s idle close; no keyboard navigation, see note): cards with live thumbnails (rendered at 1/8 scale on page change), keyboard and touch navigation (AC-2.2, AC-2.3)
- [ ] 5.6 Hold-progress ring overlay

## 6. Control window
- [x] 6.1 Themes/Pages tab: **Theme mode / Desktop mode toggle**, input-lock toggle (global and per page) with its effective-state text, page list with add, rename, reorder and delete, and a skin per page (AC-2.12) (Dashboard page: mode switch, page strip, editor page settings with skin and input lock; global lock in Settings)
- [x] 6.2 Tray: "Theme mode" switch and "Page" submenu ("Dashboard on panel" switch and a Page submenu of the running profile)

## 7. Verification
- [ ] 7.1 Playwright: picker flows driven through `edgeline hotkey down/up` with a fake clock
- [ ] 7.2 Hardware sign-off on Ubuntu 26.04: AC-2.1 to AC-2.12

## Page templates and personal pages (owner request, 2026-12-10)
- [x] T.1 Template format (a `pages.schema.json` page plus name, description, thumbnail) and a bundled `templates/` directory with 12 templates (AC-2.14) (40 templates in `renderer/stage.js` `W.TEMPLATES`, 7 of them canvas, in seven groups; 15 combine widgets with the Spotify, YouTube Music, Slack, Discord, Codenotch, Notes and Launcher plugins; thumbnails are live previews; gallery filter chips with counts and search; `test/templates.test.js`)
- [x] T.2 `pages.addFromTemplate`, `pages.create`, `pages.duplicate`, `pages.rename`, `pages.reorder`, `pages.delete` RPCs (agent is the single writer) (AC-2.13, AC-2.15) (all through `pages.set` with `baseRev`: the agent validates and is the single writer)
- [x] T.3 Gallery in the page picker and in the control window, with live thumbnails; placeholders for plugins that are missing (AC-2.13) (control window gallery with live previews; the panel's page menu draws tile maps)
- [x] T.4 Personal page settings: skin, grid, input-lock override; tile editing comes with the M3 layout editor (AC-2.15)

## Profiles and the Alt+` hold (owner request, 2026-12-11)
- [x] P.1 `profiles` + `profile` in the pages document; agent validation, normalise, `runningPages`; `stepPage` inside the running profile (unit tests) (AC-2.17)
- [x] P.2 Five starter profiles from the template gallery, added once (`renderer/profile-presets.js`, `test/profiles.test.js`) (AC-2.18)
- [x] P.3 Ready-made profiles (Music, Focus, Developer, Team, Home) on the Profiles page, each card listing its pages, added whole or not at all under the page and profile limits; verified by adding Music to a 13-page document (AC-2.19)
- [x] P.3 Profiles page: create, rename, icon and colour, on/off, add (own page or template), reorder and remove pages, run, duplicate, delete; picture snapshot per profile; title-bar switcher
- [x] P.4 Press vs hold from key repeats (`ui/shortcut-press.js`, fake-clock tests); page menu on the panel; `pages.menu` RPC and `edgeline pages menu [hide]` (AC-2.16)
- [x] P.5 Verified on GNOME 50 Wayland with a uinput keyboard: press, 2 s hold from both modes, press-to-close, tap a profile and a page
  Note: GNOME custom keybindings report no key release, so AC-2.2's progress ring and AC-2.3's Alt-held cycling need the portal back end (still open).

## Panel gestures and quick settings (owner request, 2026-12-11)
- [x] G.1 The page follows two or three fingers, springs back short of an eighth of the width, slides on past it or on a flick; no animation with Reduce motion (`renderer/panel-pager.js`, thresholds in `stage-touch.js` with tests) (AC-2.20)
- [x] G.2 One finger in from the left edge goes back to the page shown before, from the right edge forward again, with an edge arrow; a gesture bound on the Touch page wins (AC-2.21)
- [x] G.3 Quick settings sheet from the top edge that follows the finger: Controls, Media, Dashboards and Xenon-Edge tabs, closes on swipe up, a tap outside, the chevron or Escape (`renderer/panel-shade.js`) (AC-2.22)
- [x] G.4 Settings › Quick settings button: a button in the panel's top-right corner that opens the same sheet, off by default (AC-2.23)
- [ ] G.5 Automated checks for the sheet and the edge gestures in the running panel (today: the swipe thresholds are unit tested, the rest was verified by hand on the virtual panel)

