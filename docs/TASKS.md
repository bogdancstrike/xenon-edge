# Xenon-Edge: live task board

Kept up to date while work happens. States: `pending` · `doing` · `done` · `blocked`.
Specs live in `openspec/changes/<change>/tasks.md`; this file is the running log of where
work stands.

## Where things stand

- **Now:** the open spec items (on-screen keyboard for the whole app, `.edgeskin` import/export).
- **Queue (owner requests, in order):** nothing waiting beyond the open spec items.
- **Just done:** iCUE Notifications provider (`plugins.Notificationsprovider`: `getNotificationCount()`, `notificationCountChanged()`), with the `icue-notes` fixture; verified live with a panel notification posted over D-Bus. Before that: plugins can use the desktop: `edgeline.system.<domain>` (`status()`, `watch(cb)`, any action by name) for network, power, bluetooth, audio, services, storage, session, desktop and printers, behind `topic:system.<domain>` / `action:system.<domain>.control` permissions checked in the frame host and again in the main process; ending the session or powering down from a plugin asks in a dialog; `edgeline-plugin validate` flags undeclared calls; verified live with a test plugin (network feed, Do Not Disturb toggled through GNOME, a refused read logged). Fixed on the way: the agent started by the UI inherited Electron's `XDG_CURRENT_DESKTOP=Unity`, which turned off the GNOME controls (Do Not Disturb, Night Light, dark style); apps opened from the Launcher got it too. Before that: English/Romanian interface (Settings › Appearance › Language, English by default): the control window, the panel and the editor previews, dates in Romanian too; about 1,100 strings plus patterns for text with numbers; English comes back exactly when switched back; about +1.5% of one core on the live panel. Before that: 26 animated page backgrounds (Minimal, Colour, Light, Particles; speed, dim; paused while hidden, in thumbnails, with Reduce motion and on battery; 16 templates use one; about +5% of one core). Before that: accent hue and lightness sliders (per page in the editor, with live preview on every tile and plugin; and for the app in Settings); Developer page now lists only what exists (D-Bus and Plugins cards, .deb and install.sh). Before that: Docker Monitor (M5.15): a Docker provider in the UI (local socket; containers and live stats, images, volumes, networks, disk use, Compose projects, events, health and security checks, an hour of history, crash / OOM / unhealthy / threshold alerts as panel notifications; polls only while shown) and the `dev.edgeline.docker` plugin with Overview, Containers (start, stop, restart, pause, resume; details; live logs with filters, search and save), Compose, Storage (pull, prune) and Diagnostics tabs; nine skins including Black and Light; Docker Host and Docker Ops page templates with CPU, RAM and GPU tiles; tested live on a throwaway container. Safety: a global Claude Code hook now blocks recursive deletes of root, home or system folders in commands and in written files, and the test strings that looked like one were replaced. Before that: Time Tracker (M5.14): the Xenon-Edge Companion GNOME Shell extension (`dev.edgeline.Shell1`, focused app on Wayland, tested in a headless GNOME Shell 50) shipped in the .deb; agent ActivityTracker (seconds per app per day, idle take-back, lock, 60 days kept, `activity.*` RPCs); Time Tracker widget (categories with your own overrides, donut, week bars, top apps, now, daily goal, five layouts by tile size); Screen Time template. Before that: desktop control (M5.13, owner request 2026-12-11): a Qt D-Bus integration layer in the agent (`agent/src/integrations/`: NetworkManager, UPower + power-profiles-daemon, BlueZ, PipeWire audio, systemd user + system, UDisks2, logind + hostname1, GNOME settings, CUPS) as `<domain>.getStatus`, `<domain>.<action>`, `<domain>.changed`, `system.status`, `system.watch`; 23 Desktop control widgets (control center, Wi-Fi, Bluetooth, VPN, power profile, power and session dashboards, lock, session buttons with a second-tap guard, Do Not Disturb, Night Light, dark style, volume, per-app mixer, audio devices, microphone, service manager, USB drives, device manager, printers, notification center, system health); touch sliders; five templates (Quick Settings, Network Hub, Audio Desk, Sysadmin, Power & Session) and the System Control profile; docs/DBUS.md. Verified live: every domain reads in < 0.1 s, change events, DND and volume taps act on GNOME, Power off only arms on one tap. Before that: the agent on the session bus as `dev.edgeline.Ctl` (`dev.edgeline.Ctl1`: dashboard, pages, brightness, notifications; signals and properties); desktop notifications fixed on GNOME 50 (libnotify addresses the daemon by its unique name), kept with ids, urgency and icon, 20 kept, dismiss one, post from scripts; the old .deb removed from git history (force-pushed). Before that: browser sign-in (OAuth 2.0 + PKCE, loopback redirect) for Spotify, Slack and a new Google account for YouTube Music (likes, dislikes, playlists in the browser too); tokens encrypted, renewed, revoked on sign-out; one Sign in with … button per card; docs/ACCOUNTS.md. Before that, page presets: 17 new templates (40 in all, 7 canvas) in seven groups, 15 of them mixing widgets with the Spotify, YouTube Music, Slack, Discord, Codenotch, Notes and Launcher plugins; gallery filter chips with counts, search and plugin badges; five ready-made profiles (Music, Focus, Developer, Team, Home) added whole or not at all; Gaming, Work and Streaming profiles gained the new pages. Before that, portrait support: the agent reports the Edge's rotation and turns touch with it; the panel window follows its screen and lays every page out for portrait automatically (reading order, size kept, no holes; canvas groups kept together); the editor's Portrait view keeps a page's own portrait layout; Settings › Orientation; every widget checked at turned shapes (21 fixed); `personalise` crash on the panel fixed (tiles with their own colours broke the page). Before that: Spotify, YouTube Music and Slack plugins (M5.12): a shared music player in the plugin kit over MPRIS (the agent now reports every player and can aim controls at one), Spotify account extras (likes, queue, playlists, devices via PKCE), YouTube Music desktop-app extras (like, dislike, queue), Slack status presets, presence, pause, mentions and unread DMs; account setup in the widget's settings and on the Plugins page; provider tests against fake APIs.
- **Last done:** M3: palette engine and contrast gate, 15 new skins (24 presets, 9 light), plugins repaint in the page's skin, page looks (cards, corners, spacing, font, text size). Before that, M2: startup mode policy (Desktop / Dashboard / As I left it), two-finger swipe between pages with page dots, input lock (global and per page), tray Page submenu, `edgeline pages list|next|prev|set`. Before that: XI2 reader fixes and CI (M0 complete). Before that: `docs/HARDWARE.md` (M0 5.2). Before that: the UI finds the Edge by the agent's identity (M0 5.3). Before that: `edgeline touch doctor` (M1 4.3), `edgeline touch record` (M0 6.2) and `edgeline touch replay`, tested on the virtual panel (M1 suite 26/26). Before that: page templates remade: 23 (was 14), 18 grid + 5 canvas (Glass Cockpit, Poster, Studio, Zen, Dock with see-through tiles), all using the new widgets; Canvas badge in the gallery; picture of the day falls back to Wikimedia Commons when NASA's demo key is over quota; `ui/test/templates.test.js` checks every template (widgets exist, fit, no grid overlap, size limits, presets). Before that: 103 widgets (was 43): 60 new across time, system, media, controls, a new Tools & fun group and a new Web & feeds group (named sources only, through `ui/feeds.js`). Before that: rich Settings page (M3.4): accent colour, interface size, compact sidebar, reduce motion; dashboard page cycling, idle and night dimming, burn-in shift, hidden pointer, tap sound; start in tray, dashboard at start, first page, close action; export/import of settings, pet, pages and profiles. Before that: new app logo. Before that: pets batch: 16 pets with personalities, quirks, new moves, hide and seek, friendship; the pet lives on the dashboard only; README Pets section. Before that: `install.sh` replaces an installed copy and keeps (and backs up) settings; Notes & Tasks plugin (M5.11): to-do lists, notes, sticky board, touch keyboard, shared notebooks; touch now reaches inside every plugin tile (fe146e2). Before that: README rewrite as Xenon-Edge (features, technology bar, fresh screenshots); `install.sh`
  (build the .deb + install with apt; replaces install-dev.sh); the .deb is built locally into `build/` (not committed); repo made public;
  any monitor (M2b): DDC on any monitor, dashboard on any screen / strip / window, pet on any screen;
  old-template tiles become the plugins that replaced them (Discord, Codenotch). Before that: Pet (M5.10): six characters, engine, window over the Edge, Pet page, docs, tests, screenshots;
  Codenotch plugin, installed and verified with live data (rings, landscape cards, notch+card board,
  settings sheet writing the shared Codenotch settings); profiles = collections of pages, 5 starter profiles, Alt+` hold page menu (verified
  with real key presses); Discord plugin (e0ce7ed); plugin host + iCUE compatibility (fffa7aa); Launcher plugin (2e2197f); dashboard
  batch: 43 widgets, layout editor (grid + canvas), page strip, templates, Home page (a258c9b, 59dc6f5).
- **Waiting on hardware/owner:** real-finger
  M1 checks need the touch controller (27c0:0859), which is off USB again. Cable or port worth checking.
- **Next, in order:** (M0 done) a Linux data side for the owner's iCUE widgets (their Windows companion); then the remaining specs
  (M0 CI + HARDWARE.md, M3 design-system rest, M4 providers/bus in the agent,
  M5 plugins, M6).

## Owner requests (UI)

| Task | State | Notes |
|---|---|---|
| Desktop control over D-Bus: Wi-Fi, Bluetooth, VPN, power profiles, DND, lock, session, printers, USB, Night Light, mixer, services | done | M5.13 (AC-5.13.1..10); `agent/src/integrations/`, `ui/renderer/widgets-desktop.js`, docs/DBUS.md. Open: Bluetooth actions with bluetoothd running; slider drag by a real finger |
| System-control pages ("dashboards/pages for system control") | done | Quick Settings, Network Hub, Audio Desk, Sysadmin, Power & Session; System Control profile |
| D-Bus interface of our own, integrated with the notifications widget | done | `dev.edgeline.Ctl1`; Notification center widget (urgency, dismiss, DND) |
| Time Tracker widget | done | M5.14 (AC-5.14.1..6); `shell-extension/`, `agent/src/core/ActivityTracker.*`, `ui/renderer/widgets-activity.js`. Open: sign-off after a real login with the Companion on |
| Docker Monitor plugin + Docker page | done | M5.15 (AC-5.15.1..6); `ui/providers/docker.js`, `ui/bundled-plugins/dev.edgeline.docker/`, templates `docker-host`, `docker-ops`; nine skins |
| Spotify, YouTube Music, Slack plugins | done | M5.12; real-account sign-off needs the owner's accounts |
| API keys and logins set in the widget's settings | done | Account section in the Dashboard inspector (Spotify, Slack, YouTube Music, Discord) |
| Portrait orientation: detect rotation, layouts fit portrait | done | AC-3.10, AC-3.15..17; verified on the Edge turned with Mutter's temporary config |
| More and better page presets and profiles (widgets + plugins) | done | 40 templates, 10 ready-made profiles; AC-2.19 |
| Sign in to Spotify, Slack, YouTube Music through the browser (OAuth2) | done | AC-5.12.10..12; real sign-in needs app registrations (docs/ACCOUNTS.md) |
| Profiles = collections of pages; paging stays inside the running profile | done | pages doc gains `profiles` + `profile`; agent validates/normalises them, `stepPage` uses `runningPages` (unit tests) |
| 5 starter profiles (Everyday, Gaming, Work, Streaming, Night) | done | `renderer/profile-presets.js`, added once on first visit; Everyday keeps the user's pages; tested |
| Profiles page: create, name, switch on/off, add/reorder pages, run | done | picture snapshots kept below; a profile can restore one |
| Alt+`: press switches desktop/dashboard, hold shows the page menu on the panel | done | `ui/shortcut-press.js` (fake-clock tests); hold = GNOME key repeats; menu overlay in the panel window; `edgeline pages menu`; verified with a uinput keyboard on GNOME 50 (press, 2 s hold from both modes, press closes menu, taps) |
| Codenotch plugin: port codenotch-ubuntu (rings, sessions, widgets) and install it | done | `ui/providers/codenotch.js` runs the installed worker (else a vendored copy, unpacked from the asar); `bundled-plugins/dev.edgeline.codenotch` draws with Codenotch's own render.js through a cairo-on-canvas adapter; layouts: notch, notch + landscape card, card grid, one big ring; tap cards with auto-continue; settings sheet writes the shared settings (24 h clock and weather place round-tripped live); Coding & AI template uses it; tests: fake worker + renderer-through-adapter |
| Pet: a desktop companion (6 anime-style animals: 3 female, 3 male incl. a ninja and a swordsman) | done | `renderer/pet-characters.js`, `pet.css`, `pet-engine.js` (mood, personality, physics, pokes/petting/throw, treats, ball, music + heat, night sleep, 6 specials), `pet.html` window over the Edge (input shape = the pet's box; dashboard leaves contacts on the pet to the pet), Pet page (preview, actions, mood, gallery, looks, personality, behaviour, where). Tests: `ui/test/pet-engine.test.js` (8, fake DOM). Spec `add-pet` (M5.10). Real-mouse check of the shipped window still open: screen locked |
| Normal monitors: the app without a XENEON EDGE | done | spec `add-any-monitor` (M2b). Agent: every DDC monitor, target by mfg:model:serial (`ddc.monitors`, `ddc.target`); Picture Monitor card. UI: `panel-screen.js` (Automatic / any screen, whole / bottom / top strip / window, letterbox), Settings › Dashboard screen with real monitor names, Home + Dashboard + top bar follow it, pet on any screen. Tests: ddcclient (real detect output), panel-screen (10). Verified with the Edge + AORUS CO49DQ. Open: sign-off with no Edge plugged in |
| Public repo, README as Xenon-Edge, fresh screenshots | done | `gh api` PATCH visibility=public; README rewritten (badges, technology bar, hero, feature tour, install, CLI, mermaid architecture, roadmap, contributing); 20 screenshots retaken; old upstream shots removed; visible brand renamed to Xenon-Edge (package and commands stay `edgeline`) |
| `install.sh`: build the .deb and install it | done | installs build deps with apt (node/npm only if missing), `npm ci`, `packaging/deb/build.sh`, `apt-get install ./build/*.deb`; tested end to end; `install-dev.sh` removed; the .deb stays out of git (owner: install.sh builds it); package now depends on `libevdev2` |
| Notes & Tasks plugin: to-do lists, notes, sticky notes | done | `ui/bundled-plugins/dev.edgeline.notes` (spec `add-plugin-notes`, M5.11): tasks (lists, priority, due, tick, − delete and + add right on the tile, completed, clear, 5 s undo), notes (colours, pin), sticky board (drag, resize, bin), built-in touch keyboard (QWERTY/QWERTZ/AZERTY, symbols, held-key accents ă î ș ț, auto capitals) + physical keys; notebooks shared by tiles (`storage.scope: "plugin"`, live via `storage.onChange`); Productivity template uses it, new Planner template. Built-in To-do widget gained − buttons. Tests: `ui/test/notes-model.test.js` (8). Verified by finger on a uinput touchscreen fed to the agent |
| (found) a finger could not press anything inside plugin tiles in Dashboard mode | done | the tap became `iframe.click()`; contacts that start on a plugin are now replayed as real pointer input through the dashboard's debugger channel (fe146e2) |
| 15+ pets, crazier, strong personalities; more behaviours and animations | done | 16 pets (8 ♀ / 8 ♂): + Luna owl witch, Pixel hamster hacker, Boba axolotl idol, Taro tanuki (disguises as other pets), Mira unicorn diva, Sora penguin emperor, Nyx goth bat, Chomp land shark, Bao panda, Kero frog DJ; each with own special, personality and lines; quirks (night owl, glutton, hyper, vain); new moves (zoomies, trip, sneeze, hiccups, peek, scratch, meditate, sing, backflip, pose, tantrum, sleepwalk); hide and seek, Trick/Zoomies/Sing buttons, friendship level. Tests 11/11; checked on the live dashboard |
| The pet lives on the dashboard only (leaves in Desktop mode, never on the main desktop) | done | owner request; screen/show options removed; verified: no pet window in Desktop mode, one over the dashboard (d789192) |
| Pets section + screenshots in the README | done | table of all 16, what they do, 5 new screenshots |
| New app logo | done | an X (Xenon) behind a dark 32:9 strip (the Edge) on an orange squircle; `packaging/icons/edgeline.svg` + PNGs 16 to 512 (also `ui/assets/icons`), title-bar mark, Developer page; picked from three drafts for legibility at tray size |
| (found) pages from older templates showed "not installed yet" for Discord / Codenotch tiles | done | `W.LEGACY` + `resolveTile` map old ids to the plugins; the editor saves the migration once plugins register; templates use the Discord plugin |
| Footer: link to `bogdancstrike/xenon-edge` + "open an issue"; drop ddcutil/xinput lines | done | verified in the running app |
| Sliders: double-click the knob resets to default | done | `renderer/slider-reset.js`; only a double-click on the knob counts (judged at the first press, so a track double-click still jumps); tested with real mouse events on the panel |
| Input source shows DisplayPort-1 although connected by USB-C | done | not a bug in detection: USB-C video is DP Alt Mode and the firmware reports it as 0x0f "DisplayPort-1". Chips now read **USB-C** / **HDMI**; the scaler's 5 phantom codes (VGA, DVI...) are behind "+5 codes" |
| Auto brightness by hour (no webcam) | done | agent `AutoBrightness` + `core/BrightnessSchedule` (points with 30 min ramps, default 07:00 80 %, 18:00 60 %, 21:00 35 %, 23:00 15 %); a manual change pauses it until the next point; RPCs `autoBrightness.get/set/resume`; verified writing the real panel. UI card done (curve, editable 24-hour points, fade, pause/resume) |
| Dashboard toggle can be switched on but never off (stuck in Theme) | done | race: main sent `dashboard-status` before the reply and the renderer then flipped the flag back; now decides from main's state and sets, never flips. on/off x4 verified |
| Documentation page in the sidebar (all features, how to set and use) | done | `renderer/page-docs.js`: 9 sections, searchable sticky table of contents; claims checked against the code and package |
| Window too small: no scrollbar, bottom of pages unreachable | done | `#main` scrolls (upstream hid the overflow); verified at the 940x620 minimum |
| (found) agent inherited the UI's DevTools listening socket | done | agent closes inherited fds at startup |
| Dashboard page: more widgets, drag and drop, resize, customise | done | layout editor written and tested: live preview of the panel, drag to move, handles to resize, palette drag-and-drop, undo/redo, keyboard, per-tile settings + Personalization (colours, opacity, corners, border), page bar (add, duplicate, reorder, delete, rename), skins incl. custom colours. Packaging + docs + commit next |
| Widget palette with 30-40 widgets | done | 43 widgets in 5 categories (time 9, system 21, media 3, controls 5, info 5); category chips show counts, e.g. "System (21)"; search |
| iCUE-style customisation (widget library, settings, personalization) | done | researched Corsair's widget docs; palette by category with search, Widget settings + Personalization sections per tile, size presets S/M/L/XL |
| Canvas pages: free placement and sizing, not only grid cells | done | page Layout: Grid or Canvas (8 px lattice over 2560x720, tiles may overlap, layers front/back, smart guides to edges/centres/neighbours, Alt = no snap, exact X/Y/W/H in px). Agent validator accepts `layout: "canvas"` (unit tests pass); editor test running |
| Home page (first in the sidebar, default): general info, quick actions, status | done | `renderer/page-home.js`: greeting + clock + Show dashboard; 6 status tiles (Edge, picture control, touch, dashboard, auto brightness, agent) with a fix button when something is wrong; quick actions (dashboard, next page, edit layout, auto brightness, backlight presets); live machine glance; panel pages; profiles; help links |
| Launcher plugin: apps, scripts, multi-launch, web + saved sites, very customisable | done | `ui/launcher.js` (main) + `widgets-launcher.js` (panel) + `page-dashboard-launcher.js` (editor). Kinds: app, website (default or chosen browser), script (+args, terminal), command, multi-launch (ordered, delay), folder (opens in place), EdgeLine action. Real app icons (icon theme lookup), site favicons from the site itself (cached 30 d), symbol/emoji/picture icons, per-button colour; tile layout grid/row/list/dock, 5 button styles, icon shape/size, labels. Bookmark import from Chrome-family + Firefox (snap/flatpak too). Safety: scripts/commands run only once approved on this machine (picking/typing in the editor approves; imported ones show Approve), second tap for scripts/commands/multi-launch. Tests: `ui/test/launcher.test.js`; end to end on the panel window (folder nav, two-tap command ran) |
| ~100 widgets (goal raised from 30-40) | done | 103 built in + plugin tiles. `renderer/widgets-plus.js` (binary/word/flip clocks, progress of time, moon, alarm, week, Unix time, interval timer, CPU/GPU temp, VRAM, net/disk graphs, temperatures, bars, four numbers, uptime, speedometer, thermometer, health light, sparklines, track card, visualizer, track progress, notification count, media strip, brightness presets, contrast, page arrows, link button, quick links, night switch), `renderer/widgets-fun.js` (counter, dice, coin, random pick, scoreboard, calculator, breathe, habits, water, goal, 8-ball, quote, headline, ticker, sticker, colour block, section label, upcoming, tip; currency, crypto, air quality, sun times, GitHub, Hacker News, on this day, dad joke, NASA APOD, ping). Web data through `ui/feeds.js` (named feeds, checked params, cached). All 60 rendered on the panel, taps verified (counter/habits/water saved with the page; calculator). Tests: `ui/test/widgets.test.js` (4 + 8 feed checks). Screenshots `docs/screenshots/widgets-*.png` |
| Easy plugin import + "how to write a plugin" in Documentation | done | Plugins page (sidebar): drop or choose a file/folder (.edgeplugin, iCUE .icuewidget, .zip, folder), review sheet with each permission as a checkbox, on/off, revoke, log, remove. Docs: "Plugins and iCUE widgets" + "Writing a plugin". SDK: `edgeline-plugin new/dev/validate/pack/install/list`, hot reload ~0.3 s |
| Discord plugin (M5.8), Sidekick / My Discord Widget level | done | provider `ui/providers/discord.js` (local RPC over the snap/deb/Flatpak socket, OAuth with the owner's app, secret + token in the keyring, reconnect, voice lock); plugin `ui/bundled-plugins/dev.edgeline.discord`: S bar / M tabs / L / XL (rail, channels with who is in each voice channel, call stage with speaking rings + timer + ping, chat pane), per-person volume and local mute, voice settings (devices, volumes, noise suppression), favourites, notification pop-ups, 8 themes incl. animated, compact/standard, call-first/chat-first, sample data. Setup card on the Plugins page; docs section. Verified live: authorised (all scopes incl. messages.read), 12 servers, reading #general, mute round trip 75 ms. Tests: `ui/test/discord-provider.test.js` (fake client: speaking < 300 ms, restart < 10 s, lock). Joining a real voice channel left for the owner |
| Plugin host (M4 phase 1) | done | `ui/plugin-host/` (zip, manifest v1, registry), `ui/plugin-kit/` (bridge `window.edgeline`, iCUE shim, kit CSS), `renderer/plugin-frames.js`. Sandboxed out-of-process iframes, per-plugin CSP, grants checked in stage and main, secrets via safeStorage, storage with quotas, busy-plugin banner. Hostile fixture: 15/15 escapes blocked on the panel |
| iCUE widget compatibility (M4b) | done (most) | owner's System Stats and Media and Audio import and render; settings, groups, tr(), localStorage, Sensors/Media providers, unavailable providers report fallback. Their Windows companion (localhost:47850) is not on Linux, so System Stats shows its own "waiting for companion": port the data side next (M5) |
| Remake the predefined pages and add more (after all plugins/widgets are in) | done | 23 templates, 5 on canvas; each rendered on the panel and checked |
| Pages easy to create, edit, flip through and deploy | done | page strip with live thumbnails, LIVE badge; editing a page no longer puts it on the panel; "Show on panel" / double-click deploys; PgUp/PgDn flips; New page card opens the gallery |
| Sidebar: Dashboard second, after Home | done | |
| Settings page: very rich (many settings, toggles, sliders) | done | spec `add-settings-page` (M3.4). `ui/app-prefs.js` (checked values, test 6), six cards: Appearance (theme, accent presets/custom, size, compact sidebar, reduce motion), Dashboard on the panel (cycle pages, idle dim, night dim, burn-in shift, hide pointer, tap sound; applied live in `dashboard.js`), Startup and window, Keyboard and monitor, Updates, Backup (export/import JSON, reset, open folder). Verified live: accent, compact sidebar, zoom, night dim 40 %, idle dim after 1 min + wake, cycling every 5 s, hidden pointer, first page. Open: export/import round trip through the real file dialogs |
| Discord plugin like "My Discord Widget" (Elgato marketplace) + Sidekick look | pending | high priority; M5.8 |
| Implement every feature in the specs (docs/, openspec/) | doing | roadmap order, interleaved with the requests above |
| Implement all the specs | doing | in roadmap order: M1 touch, M2 pages, M3 design system + layout editor, M4 plugins ... |
| ~10 preconfigured pages + personal pages | done | 23 templates (18 grid, 5 canvas; remade with the new widgets, Dec 2026; was 14) in an "Add a page" gallery with live thumbnails, plus blank grid / blank canvas; pages.json is the agent's (M2 RPCs, 16/16 integration checks) |
| Touch | done (software) | M1 below: evdev ownership, gestures, lock zone, dashboard taps, Touch page; tested on a uinput twin of the panel (20/20 agent checks + UI end to end). Real-finger checks wait for the controller to reconnect |
| Alt+` switches Desktop <-> Dashboard | done | `edgeline mode [toggle\|dashboard\|desktop]`; the app installs a GNOME custom shortcut `<Alt>grave` on first run and moves GNOME's own Alt+` (switch-group) out of the way, restoring it if turned off in Settings; grab verified (Shell action id), command verified; real keypress pending an unlocked session |

## Open questions for the product owner

| # | Question | State |
|---|---|---|
| U1 | "Plugins compatible with envato plugins" | resolved: Elgato marketplace (iCUE) widgets, so M4b `add-icue-widget-compat` |
| U4 | Owner's Elgato/iCUE widgets (`~/workspace/dev/plugins-xenon-envato`): test with them, refactor, add to `plugins/`, more customisation and features, work well on Ubuntu | imported into `plugins/icue-widgets/` (no secrets, no Corsair SDK files); mapped to M4b fixtures and M5.1/5.2/5.3/5.7/5.8 starting code |
| U5 | About 10 preconfigured pages (dashboards) to choose from, plus personal pages the user creates and configures | specified in M2 `add-display-modes-and-pages` (pages spec: template gallery with 12 templates, user-defined pages; AC-2.13 to AC-2.15; tasks T.1 to T.4) |
| U3 | Codenotch plugin (port of `codenotch-ubuntu`, same features and design) | done: M5.9 `openspec/changes/add-plugin-codenotch` |
| U2 | Discord plugin must look at least as good as "Sidekick for Discord" | recorded in `openspec/changes/add-plugin-discord/REFERENCE-sidekick.md` (M5.8) |

## Setup

| Task | State | Notes |
|---|---|---|
| Fork upstream (GPL-3.0) with its history, add `openspec/`, `planning/`, `tools/`, `SPEC.md` | done | `upstream` remote kept |
| Private GitHub repo `bogdancstrike/xenon-edge` | done | |
| Build deps installed (qt6-base-dev, hidapi, evdev, udev, secret, x11/xi, dbus) | done | |
| Baseline build + tests green | done | 14/14 ctest, UI node tests |

## M0: harden-agent-runtime

| Task | State | Notes |
|---|---|---|
| 1.1 Async-signal-safe shutdown (B1, AC-0.1) | done | self-pipe (`core/UnixSignals`) rather than signalfd, because a blocked mask is inherited by children; soak 100x5: worst exit 79 ms |
| 1.2 LoopLagProbe + histogram (AC-0.2) | done | `core/PerfProbe`: 1 s idle tick, 10 ms for 5 min after any `agent.perf` (wakeup budget); 60 s at 10 Hz passes |
| 1.3 Spawn counter around every QProcess start (AC-0.3) | done | `core/Spawn`; 1200 hot-path calls, +0 spawns |
| 1.4 `agent.perf` RPC + `edgeline perf` | done | `edgeline perf [--sample N] [--json]` |
| 2.1 ToolInfo cache (async, once) (B2) | done | paths from an in-process PATH lookup, versions asked once |
| 2.2 `systemSnapshot()` reads only the cache | done | colord state is cached too; `color.setProfile` replies later (deferred) |
| 2.3 SensorSource: no `waitForFinished` | done | async lspci; failed units over systemd D-Bus every 30 s (was `systemctl` every tick) |
| 2.4 NVML via dlopen (AC-0.6) | done | 10-min soak on the installed agent: 599 samples, 0 nvidia-smi, values match (`tests/integration/soak_nvml.py`) |
| 2.5 TouchControl: Tier 1 Unsupported, no spawns; Tier 3 XIQueryDevice | done | `x11/XiTopology`, cached and invalidated on XI_HierarchyChanged; Tier 3 writes still use xinput |
| 3.1 RpcServer per-connection ids, release on disconnect (B8, AC-0.4) | done | plus deferred replies |
| 3.2 `sensors.subscribe/unsubscribe`, `touch.subscribe/unsubscribe`; `*.stream` aliases | done | |
| 3.3 Interval = min of subscribers, clamped 250..10000 | done | |
| 4.1 to 4.3 XI2 reader fixes (B5, B6, B12) | done | queued events drained, master duplicates dropped, ids per (device, touch); the XI2 signal was never connected (UniqueConnection with a lambda): fixed. Smoke-tested as an X11 session under Xvfb; no X11 touch hardware here |
| 5.1 `display.edge` RPC (Mutter DisplayConfig, DRM EDID fallback) (B10, AC-0.5) | done | finds the Edge on DP-2 through Mutter; `display.edge` event on MonitorsChanged |
| 5.2 Record real EDID in `docs/HARDWARE.md` + fixtures | done | `docs/HARDWARE.md`: EDID, USB ids, DDC/CI features, touch axes |
| 5.3 `edge-display.js` prefers agent identity; "guessed" label | done | `locateEdge(displays, primary, identity)`: identity, label, exact, guessed; live: this desk matches by identity; 4 new table cases |
| 6.1 `touch-replay/v1` format | done | `core/TouchReplay` |
| 6.2 `edgeline touch record` | done | evdev source, kernel timestamps, refuses during the dashboard's grab; plus `touch replay` |
| 6.3 `touch_replay` test driver | done | synthetic fixture; real recordings come with M1 |
| 7.1 CI perf job | done | GitHub Actions: agent (build, tests, AC-0.2/0.3 perf, AC-0.1 soak under Xvfb), UI tests, spec checker; green |
| 7.2 Signal soak test (100 x SIGTERM, 5 clients) | done | `ctest -L slow` |
| 7.3 Display table tests | done | real EDIDs |
| 2.6 (extra) MprisWatcher: blocking D-Bus reads on every sensor tick | done | ListNames + GetAll async, controls sent without waiting; unit test + fake MPRIS player end to end |
| Build `.deb` into `build/`, install, test on hardware | done | `bash packaging/deb/build.sh` → `build/edgeline_0.8.0~alpha.1_amd64.deb`; installed and tested on the Edge |
| (extra) EdgeDevice HID poll blocked the loop ~55 ms every 2 s | done | found on hardware with `agent.perf`; now a udev hotplug monitor (`linux/UdevMonitor`): lagMax 54.7 → 0.26 ms, CPU 0.56 → 0.09% |

## Plugins (owner's widgets)

| Task | State | Notes |
|---|---|---|
| Import widget sources into `plugins/icue-widgets/` | done | config.json (Discord secret), token, built packages, .exe and Corsair SDK wrappers excluded |
| Use them as iCUE compatibility fixtures | pending | M4b |
| Port system-stats → M5.1 | pending | |
| Port media-audio → M5.2 | pending | |
| Port launcher → M5.3 | pending | |
| Port ai-agents → M5.7 | pending | |
| Port discord → M5.8 (Sidekick-level visuals) | pending | |

## Later milestones

| Milestone | State |
|---|---|
| M0 harden-agent-runtime | done (CI green) |
| M1 add-evdev-touch-ownership | doing: software done and tested on a uinput twin, doctor/record/replay CLI done; open: replay fixtures and hardware ACs with real fingers |
| M1b add-gnome-shell-companion | pending |
| M2 add-display-modes-and-pages | doing: modes, pages, templates, profiles, swipe, input lock, start policy done; open: portal hotkey back end, single stage window |
| M3 add-design-system | doing: palette engine, 24 skins, contrast gate, page looks, editor done; open: kit, keyboard overlay, `.edgeskin`; done since: backgrounds, portrait, i18n |
| M4 add-plugin-platform | doing: plugin host, import, bundled plugins done; open: providers/bus in the agent |
| M4b add-icue-widget-compat | doing: iCUE widgets run; open: Linux data side for the owner's widgets |
| M5.1 to M5.8 plugins | doing: Discord, Launcher, Notes and To-do, Pet, Codenotch shipped |
| M5.9 add-plugin-codenotch (new, owner request) | done (3.4 pixel diff vs the extension harness pending) |
| M6 update-packaging-ubuntu | pending |

## What is left in the specs (2026-12-11)

Counted from `openspec/changes/*/tasks.md` (done / open):

| Change | Done | Open | Notes |
|---|---|---|---|
| M0 harden-agent-runtime | 24 | 0 | done: every task ticked; CI green (agent, perf AC-0.2/0.3, soak AC-0.1, UI, specs) |
| M1 add-evdev-touch-ownership | 18 | 5 | real-finger sign-offs (controller off USB): fixtures (1.3), thresholds (3.2), replay suite (3.3), grab with a finger down (1.2), hardware soak (6.2) |
| M1b add-gnome-shell-companion | 0 | 15 | not started |
| M2 add-display-modes-and-pages | 17 | 15 | startup mode policy, two-finger swipe + dots, input lock (fallback), tray Page submenu, `pages list/next/prev/set` CLI and the template/page tasks done; open: portal hotkey spike and back ends, agent HotkeyMachine, single stage window (5.x), Playwright and hardware sign-off |
| M2b add-any-monitor | 15 | 1 | sign-off with no Edge |
| M3 add-design-system | 4 | 22 | palette engine (OKLab), contrast gate in CI, 24 skins (9 light), plugins follow the skin, page looks (cards, corners, spacing, font, text size); editor 4.2/4.3 |
| M4 add-plugin-platform | 12 | 3 | providers/bus in the agent |
| M4b add-icue-widget-compat | 9 | 1 | Linux data side for the owner's widgets |
| M5.1–M5.7 plugins: system stats, media center, launcher deck, clipboard, Steam, task board, AI agent monitor | 0 | 101 | launcher deck and AI monitor (Codenotch) largely exist in other forms; Steam, clipboard, task board, media center not built |
| M5.8 Discord | 13 | 0 | done |
| M5.9 Codenotch | 10 | 1 | |
| M5.10 Pet | 11 | 1 | real-mouse check of the window shape |
| M5.11 Notes & Tasks | 10 | 1 | real-finger sign-off |
| M6 update-packaging-ubuntu | 0 | 10 | `install.sh` and the .deb cover part of it |
