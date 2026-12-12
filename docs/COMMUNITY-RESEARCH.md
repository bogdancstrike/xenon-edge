# XENEON EDGE community research: what iCUE's ecosystem offers, and what Xenon-Edge lacks

Research done 2026-12-11/12, read-only. Our current set was checked against
`ui/renderer/widgets*.js` (294 widget ids) and `ui/bundled-plugins/*/manifest.json` (Codenotch, Discord, Docker,
Notes, Slack, Spotify, YouTube Music, example) before anything was called a gap. I also counted the items listed as
"being added" (Gaming, lyrics, radio, podcasts, Reddit, scores, radar, media library, picture and frosted tiles,
S/M/L/XL, style strip, sensor list/pair/chart, clock-face gallery, week weather, slideshow, web page, YouTube, HTTP
buttons). Excluded by the owner: Home Assistant, OBS, Twitch and YouTube Studio. Kick, Streamlabs and Twitch-chat
products are left out for the same reason.

The best single data source turned out to be `community/index.json` in inerthel's repo. A daily script rebuilds it,
and it lists **166 Elgato Marketplace iCUE widgets** (name, maker, price, category, description) and **123 GitHub
community widgets**, generated 2026-12-10. Section 1.5 is built from it.

---

## 1. Per source

### 1.1 inerthel-agi/icue-edge-widgets
<https://github.com/inerthel-agi/icue-edge-widgets>. Widgets are Apache-2.0 and the companion is MIT. The Rig Pet
mascots are fan art of trademarked characters (Doraemon, Kirby, Miku…), so **do not reuse them**.

It has 30 Edge widgets and 5 pump-LCD widgets, plus "iCUE Edge Companion", a Rust/Tauri tray app that feeds 16 of
them local data on `127.0.0.1:47821`.

| Widget | What it does | Settings |
|---|---|---|
| rig-pet | Pet reacts to CPU/GPU heat with hysteresis, sleeps more at night, has needs and levels, earns accessories, lives in a room that shows the real weather, 39 mascots, reacts to music and Claude Code | name, mascot, personality (calm/energetic/grumpy), accessory "best earned", warm/hot °C, room weather + city, preview mode that cycles all states, **your own image per mood** (calm/sleepy/warm/hot) |
| system-pulse | CPU/GPU/RAM/VRAM rings (−120°…+120° arc) with temperature under each, last minute | — |
| rig-monitor | 3-minute graph per part, **brand name of the part as title**, min/avg/peak with the **peak marked on the graph**, amber/red when hot, 1–4 sections | show CPU/GPU/mem/cooling |
| flip-clock | Flip, **nixie** or **VFD** face | face, 12/24h, seconds, date |
| rain-window | The weather outside drawn as a window, with the time | city, units |
| weather-now, daily-brief | Current weather + sunrise/sunset; the day at a glance | city, units, 12/24h |
| world-clock | 4 zones | tz1–4, format |
| focus-timer | Pomodoro | work, break, long break, cycles |
| countdowns | 3 dated countdowns, each with its own colour | label/date/colour ×3 |
| habit-rings | 3 daily habits as rings | label/goal ×3 |
| github-repo-monitor, ci-radar | Repo stats; one lamp per repo's last Actions run + review queue | repo(s), user, token |
| iss-horizon | ISS position, ground track, pass estimates on a Leaflet map | map style dark/day/satellite/auto |
| now-playing | Any player: **brand mark of the player**, cover colours, **synced lyrics (tap a line to seek)**, shuffle/repeat, visualiser, volume, **sleep timer** | cover colours on/off |
| spotify | Queue, lyrics, Premium | theme dark/light/**blur** |
| claude-usage, codex-usage, ai-cost | Quotas, tokens, estimated cost per model price | price table per model |
| agent-activity | What Claude Code is doing; **the whole widget turns into one card when the agent waits for you** | — |
| game-session | The game in front, play time, FPS avg and **1 % low**, CPU/GPU peaks, **a debrief after the game closes**, break reminder | break after N min |
| free-games, patch-radar | Epic free games + watched Steam prices; **Steam patch notes/announcements of your games** | country, Steam app ids |
| grid-pulse | France's live electricity mix and carbon intensity | — |
| energy-cost | **What the PC costs in electricity**: watts now, today, month, projection (CPU+GPU power + fixed rest-of-PC, 62 days kept) | price/kWh, currency, base watts |
| audio-mixer, control-deck | Per-app volume; 10 system actions | — |
| network-pulse, stocks, screen-time | Rates + ping; quotes; time per app | ping target, bits/bytes; symbols |
| pump widgets | Gauges in car-brand designs (Race, Munich, Stuttgart, GR, GT-R…), coolant tank, aquarium, iris, chronograph, vinyl, carousel faces | design, measure, alert °C, room temp, carousel interval, FPS while gaming |

**Looks.** Every Edge widget has a `Style` combobox with **22 looks**: Instrument (default), Apple, OpenAI, SpaceX,
Nothing, Anthropic, Google, Terminal, Corsair, Aurora, Paper, Brutalist, Synthwave, Abyss, Sunset, Newsprint,
Blueprint, Forest, Pastel, Amber, HUD, Bloomberg. Each look is only a token set (`shared/widget-styles.css`): font,
label font, case, tracking, kicker colour, pill radius, badge style, card radius/border/top rule/background/padding,
number weight and font, **glow on numbers**, bar height/radius/track/fill (Nothing uses **dot-matrix bars**), overlay
line. Terminal adds a "> " before kickers. iCUE's colour, background and transparency settings still win over the
style palette.

**Robustness and UX.** Failed requests retry after 12 s. **Stale data is labelled as old** rather than shown as current.
Failed fetches back off for 5 minutes.

**Companion app.** A "Bench" design: recessed panels, raised keys that travel, LEDs for states, segmented meters, mono
readouts, DIN lettering, and Light/Dark/OLED themes. It also has:
- a **live map of the Edge**: each widget in its slot at its S/M/L/XL size, free cells hatched;
- filters with counts;
- a built-in changelog page;
- a **Community page** that installs GitHub widgets pinned to a commit and blob hashes (or a release's SHA-256), with
  author, stars, licence, filters and sort, and a "nobody reviews these" note;
- an Elgato Marketplace tab that lists 166 widgets and links out to them.

### 1.2 FlowKits, "Best XENEON EDGE widgets"
<https://getflowkits.com/blog/best-xeneon-edge-widgets/>. FlowKits sells many of the listed widgets.

| Widget | Notable |
|---|---|
| Flow for Outlook & Teams ($20) | **Big minutes-to-next-meeting countdown**, time left with **Join** once started, colour-per-account hour timeline, unread mail + Teams chats, **Focus button turns on DND** |
| Flow for Gmail ($15) | Countdown that goes **normal → amber → red** as the meeting nears, Join opens Meet, today/week/month views in calendar colours, inbox with an on-panel reader, merged accounts, read-only |
| Flow for Spotify ($15) / Music Pro ($10) | Covers grid for playlists/albums/artists, synced lyrics, queue; Music Pro: art fills the panel, accent from cover, **drag to seek, tap art to pause, swipe to skip** |
| Volume Mixer ($5) | A fader per app **appears/disappears with the app**, solid bar = live output, dim bar = set level, mic fader + mute, rows or columns, 8 themes + custom background |
| Sensor Bar (Corsair, free) | Chosen sensors as live bars |
| Smoke Clock (Corsair, free) | **Digits dissolve into smoke** on change |
| Flow for Google Analytics ($6) | Per-minute bars for the last 30 min, today vs yesterday at the same time, top pages/sources/countries on wide slots, sales pop up |
| Flow for Discord ($12) | Speaking rings, **hold to disconnect**, **"you're talking while muted" warning**, per-user volume to 200 %, game/Discord balance slider |
| Farmhand FS25 ($20), Lightroom Classic Control ($20) | Game-mod board (workers, fields, market); photo culling with Pick/Reject, stars, 13 Develop sliders synced both ways |
| Teleprompter ($4.99) | Script scroll at pace, word-by-word highlight, sits below the webcam |
| FLOW//EDGE ($9.36) | Named focus routines (Pomodoro, Deep Work, 52/17) on a big ring |
| Flow Reset (free) | Idle bubble on water; at break time a **singing bowl chimes**, 20 s far-look, a stretch for one body area (28 moves, 7 areas, seated alternatives), 1 min breathing that follows the bubble, "Later" snoozes 10 min |
| Habit Calendar, Checklist, Doodle Pad (Corsair, free) | Month streak grid; **per-instance named lists**; finger sketch with colours, brush, eraser, undo/redo |
| NOTE//EDGE ($13.37) | Sticky-note board with stacks |
| Others named | End of Work Countdown, Pomodoro Living Garden (**grows a pixel tree as you focus**), Moon Phase Clock, Robex Tourbillon, Performance Grapher, Gridline Dash (bento tiles), Ping Monitor (latency vs threshold bands), AI Usage Dashboard, Market Command Center (sparklines), Retro Terminal (**CRT boot sequence, then a clock**), WC Football Scores (**fan mode tints the widget in your country's colours**), Pocket Golf (pull back to aim), Star Citizen Edge Control |

The article's advice: start with Sensor Bar + Checklist + a clock; wider slots show more; the marketplace has an
"Interactive" filter. Most paid widgets are Windows-only and there are no trials.

### 1.3 Corsair, "iCUE Widgets app explained"
<https://www.corsair.com/us/en/explorer/gamer/accessories/icue-widgets-app-explained/>

The app has a Widget Library on the left, a live preview in the centre and settings on the right. It also has:
- **a Marketplace tab inside the app** with search by name, maker, tag and category, a **Purchased badge**, and
  Install or Purchase. After checkout in the browser, the app returns and installs automatically.
- ownership tied to the account (an unowned widget is greyed, not deleted);
- `.icuewidget` import;
- a new widget lands at its smallest size with its settings open;
- a 6-slot grid with up to 30 pages, and an **All Pages View** for bulk changes.

The companion "Widgets explained" article adds that deleting a widget removes it from all devices and can't be undone.

### 1.4 Qaem (qaemdev.com)
<https://qaemdev.com/xeneon-edge>

**Spacedash** (formerly EdgeOS) is a Windows desktop app and the closest analogue to Xenon-Edge:
<https://getspacedash.com>. It has:
- 98 widgets, 48 of them free; Premium is $19.99 one-time;
- grid layouts, with a free canvas in Premium;
- `.edgeskin` skins bundling layouts, widgets, colours and background;
- per-profile portrait layouts, and profiles that **switch automatically by app or time** (Premium);
- **pause while a full-screen game runs or under high load**;
- custom widgets (`widget.json` + `index.html`), and iCUE widget import (Premium);
- Rainmeter skins and Wallpaper Engine;
- a **Dynamic Island** (see below);
- these widgets: window mirror, Speed test, Keep awake, Language switch, System tray icons, Taskbar, Remote PC, Nudge,
  Photo frame, Virtual Stream Deck.

Qaem's iCUE widgets ($5–15): Twitchify, Launchify (live tiles that launch or switch apps), Deckord (Discord +
soundboard), Browser Media Controls (switch/close tabs), EdgeTube, **Wordle**, Gmail Connect (**sign in by QR code**),
**Taskbar** (open windows + pins), GameShelf, OBStream, Labify, **Wallpaper Engine Connect**, GitHub/Slack/Notion/Stripe
Connect, **Football** (scores, fixtures, tables), Wave Link Connect, Playnite Library, Home Assistance, Broadlink
(learned IR remotes, macros, rooms), **Govee** (LAN lights), Kickify, **Obsidian Connect** (no sign-in, no plugin),
**Dynamic Island**.

**Dynamic Island** (<https://qaemdev.com/products/dynamic-island>, $9.99) is one pill that shows what is going on and
opens on tap. It shows now playing (with seek), focus rings, the next meeting with Join, weather, CPU/GPU, temps,
batteries, BT devices, FPS, downloads, screenshots, and a custom status. **Alerts appear and fade**: volume/mic change,
new song, low battery, device connected, PC hot. Extra activities become bubbles beside the pill, or two share it,
with **priority rules**. Styles are Floating, From the edge and Squarer; glass or iCUE colours; placement follows the
tile's side or a corner.

### 1.5 Elgato Marketplace, iCUE section
<https://marketplace.elgato.com/icue> (54 featured items on the landing page). The full list of 166 comes from
`community/index.json`. Corsair's own free widgets are Sensor Bar, Smoke Clock, Moon Phase Clock, Doodle Pad, Formula
One Next Race, **Live Commute** (drive time between two places), Daily Quote, Football/Baseball/Hockey/Basketball
Scores, Matchday Live, ViewStats, Countdown, RSS (5 feeds in tabs), End of Work Countdown, **Card Optimizer** (credit
card annual credits), **Lunch Roulette**, **London Tube**, **BART** departures, Tarot, Health Reminder, Pomodoro,
Checklist, Habit Calendar, Robex Tourbillon and WC Football.

Notable third-party products, by theme. I opened the product pages marked with a dagger (†).

- **Monitoring.**
  - **Sensors†** (Respawn): a tile builder for graphs, gauges, bars, numbers and tiles. It has global and per-tile
    style, **threshold rules that recolour tiles**, renaming of sensors and fans, unit choice, a two-finger swipe to
    change pages, and 9 languages.
  - **My PC Stats†** (StreamSpell): auto-detects sensors, up to 12 custom sensors, an FPS card only while gaming, and
    a 5-minute line with **lowest and highest marked**. Cards go **amber near the limit and red over it**. A **bell
    opens an alert log (time, peak, duration)**, and a stopped fan or pump turns its card red. **Hold a card to
    move/hide it, tap it to enlarge with min/avg/max**. It also has a compact view, saved layouts, **10 skins** plus an
    animated background, and 12 languages.
  - **Hardware Monitor XL**; **Gaming Performance Pro**; **Frame Session** (FPS, 30 s average, 60 s graph, accent
    shifts with the target FPS).
  - **BIO-GRID Vantage†**: MONO/SIGNAL styles, dot-matrix readouts, image or **video backgrounds**, text-size sliders.
  - **EDGE/DOT** (dot-matrix FPS); **HWiNFO Sensor Dashboard**.
  - **Tube Monitor** (sensors on a **valve-amp faceplate**, amber tubes, back-lit meters, with a "try in your browser"
    demo).
  - **Dust Alarm†**: compares CPU/GPU temps **at the same load** day by day against a post-cleaning baseline. It warns
    with "Creeping up" (+5 °C) and "Time to clean" (+8 °C), tells a warm room from dust, and has an "I cleaned it"
    reset.
  - **Silent Mode Coach** ranks fans by how close each is to its top speed (Quiet/Moderate/Loud) and explains why.
  - **Device Batteries** (wireless peripherals); **PingWidget** (latency, jitter, loss).
- **Sci-fi consoles.**
  - **Starship Ops Panel†**: six sensor slots with segmented bars, **manual Red/Yellow Alert**, and **automatic Red
    Alert when a sensor crosses a threshold (the whole console turns red, the title flashes the sensor's name)**. It
    has 5 synthesized alarm sounds, a live **stardate**, a month calendar, 8 Stream Deck keys, music, 4 palettes, and
    a custom ship name and registry.
  - The PE Advanced/Tactical consoles, Orbital Command, and Cave Redline (a red-lit command deck).
- **All-in-one desks.**
  - **Cave Aurora Edge†** has:
    - 8 shortcuts with real app icons;
    - Lock and Task Manager, with **shutdown/restart behind a press-and-hold ring**;
    - tasks with a due date, duration and priority, a timer that flashes at the goal and keeps counting, and a
      history calendar;
    - a countdown that survives restarts (saved as its finish time);
    - media with a picker when two players run, mic mute, and an output picker;
    - CPU/GPU/RAM/net sparklines;
    - **Movie Mode dims the dashboard**;
    - a **LAYOUT mode where you drag one panel onto another to swap them**;
    - 5 named backgrounds (Midnight Aurora, Ember Aurora, Total Eclipse, Violet Nebula, Graphite Slate);
    - **colour choices checked for readability**.

  Also Cave Nexus, Cave Wonder (a living ringed planet behind the clock), and **Sage Desk** (a cozy pastel pixel-art
  all-in-one).
- **Clocks.**
  - **TimeCockpit†** has 7 faces: Modern Tabular with a 12-segment hour ring, Split-Card, Analog Chronometer, Studio
    Minimal, Stacked Poster (Swiss type, seconds in a pill), **Cockpit Avionics HUD** with corner reticles and Zulu
    time, and **Retro 7-segment with unlit ghost segments**. It also has a **Workday Horizon** (% of the workday
    done), focus modes, **market-close beacons**, a 4-city world matrix, and "zero-FPS idle".
  - **Pixel Time†**: an LED matrix in **round LED, square pixel or CRT dot styles**, a **tear-off calendar card**, a
    studio seconds bar, a **rotating info line** (week number, day of year, second zone, two sensors), **pixel
    transitions on digit change, an hour sweep and night dimming**.
  - Photoreal IN-14 nixie (**tubeless mode**); Nixie Clock with ghost digits and flicker; **Fireflies** (8,192 synced
    fireflies around a clock); **TimeBloom** (a reaction-diffusion simulation seeded by the digits); Autumn Clock
    (falling leaves); Smoke Clock; Robex Tourbillon.
- **Ambient and toys.** Rain on Glass (5 views; snow lands on the glass and melts), Koi pond (feed, stir), Pixel
  Aquarium (tap to feed), Lava Lamp (squish and drag the wax), Snow Globe (shake), Glow Peg Art (a peg board you draw
  on), ANT FARM, Chuffaway Railway, Christmas Screensaver (scenes plus real video loops), MillaPixelForest (follows the
  real time of day), Gradient Wallpapers (100 drifting gradients sized exactly to the tile), **The Long Gallery** (430
  public-domain masterpieces in museum frames), and Lofi (animated backgrounds with music).
- **Media.**
  - **Music Visualizer†** has 28 effects in 3 families: Car Radio (car stereo, hi-fi LED, amber, VU, tape, boombox,
    night drive, pixel EQ), Neon (bars, mirror, circle, skyline, mountains, dot matrix, wave, oscilloscope, waterfall,
    bubbles) and Trips (plasma, tunnel, kaleidoscope, warp, swirl, aurora, lava, ribbons, pulse rings, fireworks). It
    has 11 palettes, a **microphone mode**, **hold to open the gallery, swipe to switch**, and **auto-rotation**.
  - **RetroAmp**: internet radio and music folders, a 10-band EQ, and **thousands of classic Winamp skins**.
  - **Nocturne Deck** (hi-fi LCD with 7-segment, a 48-band spectrum); **Segment Seven** (a cassette deck with level
    meters and a volume knob).
  - Audio Switch (outputs as big icons); Piano Plus (real samples); **Audio Notes** (voice memos); Voicemod.
- **Productivity.**
  - **Up Next Multi-Calendar†** shows 4 ICS feeds side by side with a big countdown. **The alert pulses, then flashes
    hard; tap or Join stops it.** It has Join links for Meet/Zoom/Teams/Webex, can hide declined events, and **keeps
    the last good schedule on screen with a plain error**.
  - Calendar Countdown (5 ICS feeds, 4 views by size); Teams Calendar.
  - Task boards: Todoist, Trello, Asana, ClickUp, Habitica.
  - Toggl Track; Obsidian (vault on disk, no sign-in).
  - Clipboard and Clipboard Shelf (history, pins, images, tap to copy again).
  - Edge Notes, Sticky Notes, Whimsy Notes, NOTE BOOK (textured covers, **animated page turns**), Miso's Library
    (**every to-do is a book on a shelf**), Focus Cats (**focus sessions adopt pixel cats**).
  - Time Zone Planner (shared working hours across 8 cities); DOT Converter; Calculator Pro; Teleprompter.
  - **WAQTI** and **Prayer Times Edge** (countdown to the next prayer); **Almanach** (saint of the day, saying,
    sunrise).
  - **Window Manager for XENEON†**: open windows with icon, title, state and monitor. You can focus, minimise,
    maximise, **snap left/right, move to a monitor**, and close (with confirmation). It has pinned favourites and
    **a different layout for each of the 8 size and orientation combinations**.
- **Gaming.**
  - Telemetry dashboards for Forza, ATS, Elite Dangerous, No Man's Sky, Star Citizen, Satisfactory and FS25.
  - **Helldivers 2 war map**; Valorant/R6 trackers.
  - Steam Hub/Library (launch games), Game Radar (CheapShark, GamerPower), **Game Release Radar** (countdown to
    releases you wait for), Fortnite Item Shop, Insider Gaming news.
  - Chess Salon (watch Lichess live, daily puzzle, 2,700 offline puzzles, 8 AI levels).
  - Games and toys: Poker, Blackjack, Casino, Geiger (a minesweeper-like), Lattice (a stacker), Fowl Hunt, Final
    Vectors (ATC), idle games (Bone Yard, Lighthouse Harbour, Fishing Dock), roguelites (Salt & Gunpowder,
    Swornsteel), MTG Card Case, Death Counter, Decide (wheel, 3D dice, coin).
  - **Replay for NVIDIA** (save the last minutes with one tap).
- **Other.**
  - **CamView / Camera** (live camera feeds, a camera wall); **Creality Monitor** (3D printer status, temperatures,
    camera, pause/stop).
  - BetterWeather (NWS); BetterFall (US foliage map); Santa Tracker; Air Alerts UA; Orbit Radar (16,000 satellites);
    Raket (launches); Luna (3D moon, eclipses).
  - Marketplace browsers: Icons, Profiles and Updates.

### 1.6 Other community projects (GitHub)
- **Karieo/XENEON-Edge-Widgets-** (no licence, so all rights are reserved; take ideas only). One theme per widget
  (terminal, grimdark, race telemetry), 17 fonts. Widgets: GAME HUD, DAYBREAK (a sky that follows sunrise and sunset),
  AMBIENCE (a live soundscape mixer), SKETCH (chalkboard with three saved pages), JUKEBOX (spinning record and a wall
  of recent tracks), QUESTS (a chore board with XP and streaks), GRIDIRON, PIT WALL, GRIMOIRE, WARGAME, and Edge Test
  Kit (day-1 checks for touch, sensors and microphone).
- **Linux rivals.**
  - **LabRaTox/EdgeDisplayWidgets** (MIT, QML kiosk): 22 clock faces; quick actions that run shell commands or HTTP
    calls, with **live status** and folders; Joplin notes; Govee/Tuya lights; 7 themes plus a theme store.
  - **karubits/dashpunk** (GPL-3): an ICS agenda with a next-meeting chip; **Teams and Mattermost notifications in
    per-app columns**; a visualizer with 6 modes including a MilkDrop-style warp.
  - **skyphoenix EdgeHub** (MIT/Apache, Rust + Qt):
    - **19 ready-made "screens"**, each with a passive preview listing its widgets and the setup it needs;
    - data tiles that ship **labelled but unconnected**;
    - an **HTTP/JSON value widget** (JSON path, shown as a number, gauge or list);
    - a KPI tile read from a URL *or a local file*, with thresholds;
    - **Prometheus/Grafana PromQL charts** and fleet monitoring;
    - widgets for Meds, Braindump, Right Now, End of Day and System Age;
    - a HID orientation sensor.
  - **chainlist/edgestation** (GPL-3): the URL widget is a native browser view with **browser profiles**; a "logs
    timeline" (type what you're doing); a widget marketplace; timers that wait while their page is hidden or a game is
    full screen; failures contained per tile.
- **macOS rivals.**
  - **Fremkit** (MIT): a live editor with undo/redo; an **iPad and Android app that shows a page over LAN, paired by
    QR**; a browser extension that **sends a tab's video to the Edge**; compact widgets in the nav bar with a
    full-size popover; per-tile "how much of the tile the accent paints"; credentials kept in the keychain.
  - **kira-edge** (MIT): **switches profile automatically before the next meeting**; every action is a URL; a
    **full-screen MUTED overlay**.
  - **EdgeControl** (MIT): 27 widgets, 10 clock themes, 8 theme presets, 6 font levels.
- **Others.** YoutubeToXeneon (send a YouTube video to the Edge at the same timecode), RTXLens (LGPL; per-pin
  connector current on a 12V-2x6 cable, 53★), SideCrab/Clawdeck (Claude sessions with a pixel crab whose mood is the
  status, and answering from the panel), Matrix Rain (GPL-3), C64 Weather (a PETSCII boot screen).

I could not find Reddit threads through search: only Corsair's regional pages came back. The community signal above
comes from GitHub and the Marketplace.

---

## 2. Gap list, sorted by value (★ = the 10 that would make us stand out most)

Effort: S is up to about 2 days, M is about a week, L is several weeks.

**Built so far (2026-12-12):** #1 calendar agenda and next-meeting countdown; #2 alert rules and Red Alert; #3 game session, FPS HUD and the Gaming category; #4 the tap-to-expand detail view and on-panel arrange (hold a tile: move, swap, hide, restore); #5 the Status pill; #6 rain on glass, aquarium and lava lamp; #7 API value, API list and Prometheus tiles; #8 the Window switcher (Companion version 3); #12 the Doodle pad; #13 Energy cost; #14 Cooling health; #15 the Fan noise coach; #16 Device batteries; #27 the Teleprompter; #29 the Art gallery; #35 the Speed test; #10 the audio visualizer (23 effects in five families, swipe, gallery, auto-rotate, mic mode; the now-playing skins are still to do); #11 the Clipboard shelf (history, favourites, secrets never kept, off until turned on); #30 Pages by app (the panel follows the app in front, goes back after, never fights a manual pick); #28 Voice notes (tap to record, list, play and seek, delete; WAV files on this PC, recording only while recording); #31 the muted-microphone indicator (pill or banner on every page, MUTED flash, tap to unmute; "talking while muted" is not possible: a muted PipeWire source sends silence).

| # | Gap | What it is | Why it matters | Effort |
|---|---|---|---|---|
| 1 ★ | **Calendar agenda + next-meeting countdown** | Read ICS/webcal feeds and GNOME Online Accounts (EDS): today's timeline in calendar colours, a big "in 7 min" countdown, time left once started, **Join** for Meet/Zoom/Teams links. The alert pulses, then flashes; a tap stops it. Keep the last good schedule on feed errors. | The #1 paid category (Flow Outlook/Gmail $15–20, Up Next, Calendar Countdown, Teams Calendar). Our "Upcoming" is a hand-typed date list. On Linux, GOA makes it free and sign-in-less. | M |
| 2 ★ | **Universal alert rules + "Red Alert"** | For any numeric tile: thresholds with hysteresis. The tile goes amber near the limit and red over it, with an optional page-wide red state naming the sensor and an optional synthesized chime. A **bell/alert log** keeps time, peak and duration. Stopped fan = red. | Sensors, My PC Stats, Starship Ops and Control Center all sell this. Docker and Codenotch have their own alerts; a shared engine for every widget would be unique. | M |
| 3 ★ | **Game session + FPS HUD** | From MangoHud's CSV/log or gamescope: FPS, 1 % low, a 60 s trace, CPU/GPU peaks, and **a debrief after the game closes**, plus a break reminder. Auto-switch to a Gaming profile and **throttle updates while a game is full screen**. | Six-plus products (Game Session, Frame Session, GAME HUD, FpsEdge, Gaming Performance Pro, EDGE/DOT). Nobody does it on Linux. Check overlap with the Gaming batch. | M–L |
| 4 ★ | **Tap-to-expand detail view + on-panel arrange** | Tap any sensor/stat tile for a full-page overlay with a longer history and min/avg/max; hold a tile on the panel to move or hide it (restore with one tap). | My PC Stats' standout interaction. It turns every small tile into a deep one without new widgets. | M |
| 5 ★ | **Dynamic Island (status pill)** | A compact tile, or a top-edge overlay, that shows the highest-priority live thing: track with seek, running timer/pomodoro, next meeting with Join, Discord call, PC hot, low peripheral battery, a **volume/mic change toast that fades**. It expands on tap, extra items become bubbles, and the user sets the priority order. | Spacedash's Premium headline and a $9.99 Qaem product. We already have every data source; it's composition. | M |
| 6 ★ | **Interactive ambient scenes pack** | Living tiles: **rain on glass that follows the real weather** (snow lands and melts), aquarium/koi (tap to feed), lava lamp (drag the wax), snow globe (shake), fireflies around a clock, a pixel forest following the time of day. Each is paused when hidden. | Around 30 "Artistic" Marketplace items at $1–15 each, the biggest category by count. Our 26 backgrounds are passive; touch play is the hook. | M per 2–3 scenes |
| 7 ★ | **HTTP/JSON value + KPI + PromQL tiles** | Poll any URL, pick a value by JSON path, and show it as a number, gauge, sparkline or list with thresholds. A KPI from a local file. A Prometheus/Grafana PromQL chart. | EdgeHub's strongest feature for developers and homelabbers. It complements the HTTP *buttons* already planned, and lets users make their own widgets without coding. | S–M |
| 8 ★ | **Window switcher / taskbar strip** | Through the GNOME Shell companion: open windows with app icon, title and monitor. Tap to focus; minimise, maximise, snap left/right, move to a monitor, close with confirmation; pinned apps. | Window Manager for XENEON, Qaem Taskbar and Spacedash Taskbar. It's hard on Wayland for others, and our shell extension makes it ours. | M |
| 9 ★ | **Community gallery + shareable dashboard packs** | An in-app Gallery listing plugins/widgets from GitHub repos tagged e.g. `xenon-edge-plugin`, built by a daily index, **pinned to commit + hash**, with stars, licence and an "unreviewed" note. Plus `.edgepack` = pages + look + media + required plugins in one file, with a preview showing what it needs. | inerthel's Community page and EdgeStation's marketplace. A pack format (like Spacedash skins) lets users share whole setups, which grows an ecosystem. | M–L |
| 10 ★ | **Visualizer effect gallery + retro hardware media skins** | 20+ visualizer effects in families (car radio, neon, trips), **hold to open the gallery, swipe to switch, auto-rotate**, a mic mode. Now-playing skins for a cassette deck, hi-fi LCD with 7-segment, valve amp, Beosound-like brushed metal, Winamp-like. | Music Visualizer, RetroAmp, Nocturne Deck, Segment Seven and Retro Radio are all paid. We have one visualizer and a waveform. Skins are the stand-out look. | M |
| 11 | Clipboard shelf | History of text, links and images; pin, favourite, tap to copy again (via the shell companion). Spec `add-plugin-clipboard` exists but isn't built. | Three paid products. Very useful under a keyboard. | M |
| 12 | Doodle / sketch pad | Finger drawing with colours, brush size, eraser, undo/redo and 3 saved pages; a glow-peg variant. | Free Corsair favourite and Karieo SKETCH. Cheap to build and good for touch. | S |
| 13 | Energy cost meter | Watts from RAPL, hwmon or nvidia-smi plus a base load, giving kWh today/month, cost at the user's tariff, and a projection. Optional grid carbon intensity or hourly price feed. | inerthel energy-cost, Elpris DK1, grid-pulse. Topical in Europe and easy with data we have. | S |
| 14 | Dust alarm / thermal-health trend | Daily temperature at equal load against a post-cleaning baseline, "Time to clean", a warm-room check, and an "I cleaned it" button. | A unique, clever, cheap product; our sensor history makes it nearly free. | S |
| 15 | Fan noise coach | Ranks fans by % of their max RPM, gives Quiet/Moderate/Loud, and explains the cause ("GPU at 92 % load"). | Silent Mode Coach. A distinctive, explanatory tile. | S |
| 16 | Peripheral batteries | Mouse, headset, controller and keyboard batteries from UPower/BlueZ, with names, icons and colours, plus a low-battery toast. | Device Batteries and Sensors. Check whether our battery/bluetooth widgets already show peripherals. | S |
| 17 | Gamified focus | A focus timer that grows a tree/garden or adopts cats; tasks as books on a shelf. Could reuse the pet. | Focus Cats, Pomodoro Living Garden, Miso's Library, Habit Calendar. It makes pomodoro sticky. | S–M |
| 18 | Camera wall | MJPEG/HLS/RTSP (via go2rtc/ffmpeg) or a v4l2 webcam tile, single or mosaic. | CamView, Camera, CCTV Mosaic. 3D-printer and workshop users want it. Not Home Assistant. | M |
| 19 | 3D printer monitor | Moonraker/Klipper, OctoPrint, Bambu LAN, Creality: job, % done, ETA, temperatures, camera, pause/stop. | Creality Monitor, plus Bambu in Fremkit. A Linux-heavy maker audience. | M |
| 20 | Mail inbox | Unread count and list via IMAP/GOA, tap to read on the panel, archive or mark read. | Flow for Gmail, Gmail Connect, brooksyd2 Gmail. | M |
| 21 | Task-service boards | Todoist (simple REST, complete with a tap) and an **Obsidian vault reader** (today's daily note tasks, due items, bookmarks; files only). Trello/ClickUp/Asana later. | Chamuka Labs sells four of these; Obsidian Connect needs no sign-in. | S each |
| 22 | Transit and commute | Departures from GTFS-realtime/TfL/national APIs for a chosen stop, and drive time between two saved places (OSRM). | Corsair made London Tube, BART and Live Commute themselves, so the demand is real. | M |
| 23 | Prayer times + Almanach | Offline prayer-time calculation with a countdown to the next prayer; saint of the day, a saying, sunrise. | Two prayer products and Almanach; a large audience; offline maths. | S |
| 24 | Touch games pack | Wordle-like, a minesweeper (Geiger-style), a stacker, solitaire/blackjack, **Lichess daily puzzle + TV game**, an MTG/board-game life counter, tabletop trackers (D&D conditions). | About 20 paid games on the Marketplace. Check against the Gaming batch. | M (pack) |
| 25 | Game-specific dashboards | Helldivers 2 war map (public API), ETS2/ATS telemetry (native Linux SDK), Elite Dangerous journal HUD (Proton prefix), Dota 2 via OpenDota (no key). | Big-ticket niche products ($8–30). Linux-native telemetry is possible. | M each |
| 26 | Game library launcher + patch radar | Steam/Heroic/Lutris installed games as covers you tap to launch; Steam news/patch notes for your games; release countdowns. Spec `add-plugin-steam-hub` exists. | Steam Hub, Steam Library, GameShelf, Playnite, Patch Radar, Game Release Radar. | M |
| 27 | Teleprompter | Paste a script; it scrolls at your pace with word highlight and a tap to start. | It fits the Edge's spot under the webcam; two products sell it. | S |
| 28 | Voice notes | Record from the mic, list, play back, delete. | Audio Notes. | S |
| 29 | Art gallery tile | Public-domain masterpieces (Art Institute of Chicago / Met / Rijksmuseum open APIs) drifting or in matched museum frames, with the title card. | The Long Gallery. It pairs with the planned slideshow. | S |
| 30 | Auto-switch dashboard profile | By focused app or full-screen state (AppRules exist for picture profiles), by schedule, or minutes before a meeting. | Spacedash Premium, kira-edge meeting auto-switch. | S–M |
| 31 | Mute overlay / talking-while-muted | A full-screen MUTED banner on mic mute; a warning when the mic picks up voice while muted. | kira-edge; Flow for Discord's best detail. | S |
| 32 | Phone/tablet mirror | Serve a chosen page to a phone or tablet browser on the LAN, paired by QR and revocable. | Fremkit's iPad/Android apps. It extends the product beyond the Edge. | M |
| 33 | Send video to the Edge | A browser extension or URL handler that moves the current YouTube/tab video to the Edge at the same timecode. | YoutubeToXeneon, Fremplay. | M |
| 34 | Per-app notification columns | Teams/Mattermost/any app in its own column, with tap to dismiss and an unread badge on the page rail. | dashpunk. Our notification center is a single list. | S |
| 35 | Speed test + jitter/loss | A one-tap speed test (librespeed/Cloudflare); ping with jitter and loss bands. | Spacedash, PingWidget, Corsair Ping Monitor. Check what our ping shows. | S |
| 36 | Seasonal/fun extras | Santa tracker, Christmas video loops, Matrix rain, a CRT boot sequence before the clock, a C64-style weather screen, WC fan mode (tint in a team's colours). | Cheap delight and good for screenshots. | S each |
| 37 | Audio effects switcher | EasyEffects presets / PipeWire filter chains as big tiles; a soundboard. | The Linux answer to Voicemod and Wave Link tiles. | S–M |
| 38 | Direct LAN lights | Govee LAN, Hue bridge, Elgato Key Light, LIFX. Not Home Assistant, but **ask the owner first**. | Govee Connect, Phue, Fremkit Key Light. | M |

**Editor and UX gaps.** These are not widgets.

| Gap | What | Effort |
|---|---|---|
| Template preview with a "needs" list | Before a preset is added, show its widgets and sizes **and the setup each needs** ("CI status → add a repo"). Data tiles arrive labelled but unconnected and never poll a stranger's host. | S |
| Hold-ring confirm | Shutdown, disconnect and close-window fill a ring while held. This reads better than a second-tap guard. | S |
| Swipe between faces on the panel | Hold a clock or visualizer to open its gallery on the panel and swipe to change the face. This is the panel-side twin of the planned editor style strip. | S |
| "All pages" bulk view | Apply a look, background or accent to many pages at once (iCUE's All Pages View). | S |
| Readable stale states | Every network tile shows "updated 12 min ago" or "offline, showing last data", and keeps the last good data (Up Next, inerthel). Check how consistent we are. | S |
| Per-size designed layouts | Make sure S/M/L/XL and portrait each get a *designed* layout, not a scaled one (Window Manager ships 8 layouts). Rule of thumb from Karieo: XL shows all, L drops panels, M stacks, S is one hero. | ongoing |
| Try-in-browser demos | A static demo page per widget with sample data (Tomorrowish does this). Good for the README and for issue reports. | M |
| More languages | Sensors ships 9 and My PC Stats 12; we have EN/RO. Add DE/FR/ES first. | M |
| Pause in games | Lower or stop refresh while a full-screen game runs (EdgeStation, Spacedash). | S |

---

## 3. Look-and-feel patterns worth copying (in words; no artwork or code)

1. **Style = token set.** inerthel's 22 looks each change only: font and label font, letter-case and tracking of
   kickers, pill vs square badges, card radius, a border vs a top rule vs a filled card, number weight and glow, bar
   thickness, and bar shape (Nothing uses dotted bars). Our 24 skins are palette-led. Adding **shape and type**
   families would multiply the looks at low cost:
   - telemetry/instrument (thin top rules, mono labels, light big numbers);
   - glass (Apple-like soft corner glows, 22 px cards);
   - dot-matrix (round-dot bars, mono caps, one red dot);
   - phosphor terminal ("> " kickers, green glow);
   - editorial serif numbers;
   - Material tonal (28 px radius, filled pills);
   - Bloomberg amber-on-black;
   - blueprint grid lines;
   - brutalist (heavy borders, no radius);
   - HUD (corner brackets, reticles).
2. **Hardware skeuomorphism as statement faces.** Ideas to build in our own style:
   - nixie tubes with **unlit ghost digits** and a gentle flicker, plus a "tubeless" variant;
   - VFD and 7-segment behind a recessed bezel with ghost segments;
   - a valve-amp faceplate with amber tubes and back-lit meters;
   - a cassette deck or hi-fi LCD with level meters;
   - a car-radio or tachometer dashboard;
   - a brushed-metal media player;
   - split-flap and split-card clocks;
   - an LED matrix with selectable dot shape (round LED, square pixel, CRT).
3. **Motion that means something.** Pixel transitions when a digit changes; an hour sweep on the hour; digits
   dissolving into smoke; the **sky behind the clock following the sun**, and the **weather scene behind the data**
   following real conditions; night dimming; moods with hysteresis so states don't flicker. Each is paused when
   hidden ("zero-FPS idle").
4. **Escalation colour.** Normal, then amber, then red as a limit or meeting nears. The final state takes over the whole
   tile or console (Starship Red Alert, the inerthel agent card, the Up Next flash). Everything else stays calm until
   something matters.
5. **Readings that explain themselves.** The part's brand name as the kicker ("Ryzen 9 7950X"), min/avg/peak under
   every chart, the **peak marked on the line**, "± min ↑ max" under one huge number, and text that says *why*
   ("GPU at 92 %, fans loud").
6. **Dense but layered.** One hero number or ring per tile, a secondary row, and a sparkline filling the rest. XL
   shows everything, L drops panels, M stacks, S is the hero alone. A **rotating info line** (week number, day of
   year, second zone, sensors) adds content without clutter.
7. **Cover-driven colour.** Accent and background taken from the album art, a blurred cover behind the player, and the
   player's brand mark in the corner. A "fan mode" tints a sports tile in your team's colours.
8. **Cozy pixel-art family.** Pastel all-in-one desks, cats, gardens, libraries, idle villages along the bottom edge.
   This is a distinct audience from the sci-fi console crowd; both sell.
9. **Sci-fi console family.** Segmented bars, a stardate, ship name and registry, docking panels that slide over when
   one is tapped, palette presets (classic, blue, red, yellow).
10. **Touch idioms.**
    - Swipe the art to skip, tap the art to pause, drag the bar to seek.
    - Tap a lyric line to seek to it.
    - Hold to open a gallery; swipe to change face or effect.
    - Two-finger swipe for pages inside a busy widget.
    - Hold-ring for anything destructive.
    - Big round avatars with speaking rings.
    - Faders that appear with an app and disappear when it stops (solid bar = live level, dim bar = set level).
11. **Calm backgrounds.** Named aurora/nebula/eclipse gradients that drift slowly, painted at the tile's exact size so
    nothing stretches. Transparency fades only the background, never the text. Colour choices are checked for
    readability (we already have a contrast gate).

**Licences seen:**
- inerthel widgets: Apache-2.0; its companion: MIT. The mascots are trademarked fan art: avoid them.
- Karieo: no licence, so all rights are reserved.
- Marketplace widgets: proprietary.
- EdgeHub: MIT/Apache-2.0. LabRaTox EdgeDisplayWidgets, EdgeControl, Fremkit and kira-edge: MIT.
- dashpunk, EdgeStation, Matrix Rain and Phue: GPL-3.0. RTXLens: LGPL-3.0.

Only ideas are proposed here; nothing should be copied.
