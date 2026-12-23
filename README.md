<div align="center">

<img src="packaging/icons/edgeline-128.png" width="96" alt="Xenon-Edge logo">

# Xenon-Edge

**The Linux home for the Corsair XENEON EDGE, and for any screen you want to turn into a live touch dashboard.**

Picture control, multi-touch, a drag-and-drop dashboard with 328 widgets and 56 ready-made pages, a touch control panel for the Linux desktop (Wi-Fi, Bluetooth, audio mixer, power, services, session), plugins (Discord, Spotify, YouTube Music, Slack, Codenotch, Notes & Tasks, a launcher, iCUE widgets), page profiles, your own photos and videos as wallpapers, 34 pets and 10 pet duos that live on your dashboard, and support for ordinary monitors too.

[![Stars](https://img.shields.io/github/stars/bogdancstrike/xenon-edge?style=flat&logo=github&color=f2591d)](https://github.com/bogdancstrike/xenon-edge/stargazers)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/bogdancstrike/xenon-edge?color=success)](https://github.com/bogdancstrike/xenon-edge/commits/main)
[![Issues](https://img.shields.io/github/issues/bogdancstrike/xenon-edge)](https://github.com/bogdancstrike/xenon-edge/issues)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](#contributing)

<br>

![C++17](https://img.shields.io/badge/C%2B%2B17-00599C?style=for-the-badge&logo=cplusplus&logoColor=white)
![Qt 6](https://img.shields.io/badge/Qt%206-41CD52?style=for-the-badge&logo=qt&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-2B2E3A?style=for-the-badge&logo=electron&logoColor=9FEAF9)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![CMake](https://img.shields.io/badge/CMake-064F8C?style=for-the-badge&logo=cmake&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-FCC624?style=for-the-badge&logo=linux&logoColor=black)
![Ubuntu](https://img.shields.io/badge/Ubuntu-E95420?style=for-the-badge&logo=ubuntu&logoColor=white)
![GNOME](https://img.shields.io/badge/GNOME-4A86CF?style=for-the-badge&logo=gnome&logoColor=white)
![Debian package](https://img.shields.io/badge/.deb-A81D33?style=for-the-badge&logo=debian&logoColor=white)

<br>

<img src="docs/screenshots/panel-system.png" alt="The System page on the XENEON EDGE: clock, CPU, GPU, memory, disk, network, power, AI usage rings and launcher buttons" width="100%">

<sub><b>System</b>: the machine at a glance, with AI usage rings and launch buttons.</sub>

<img src="docs/screenshots/panel-coding-ai.png" alt="The Coding & AI page on the XENEON EDGE: Codenotch usage rings and sessions, CPU, repository stats and a clock" width="100%">

<sub><b>Coding &amp; AI</b>: Codenotch's AI usage and live agent sessions beside the machine. Two of the 56 ready-made pages, as they look on the panel.</sub>

</div>

---

## Why

The Corsair XENEON EDGE is a beautiful 14.5″ 2560×720 touchscreen strip. On Linux it arrives as an expensive letterbox: Corsair's iCUE is Windows only, there is no picture control, and the digitizer drags your cursor across your whole desktop.

**Xenon-Edge fixes all of that, then puts something worth looking at on the strip.** And because a live dashboard is useful on any screen, it works without an Edge too: on a small bar display, a second monitor, a strip of your main monitor, or in a window.

- 🧩 **Your panel, your way.** Drag, drop and resize widgets on a snapping grid or a free canvas.
- 🔄 **Landscape or portrait.** Turn the Edge upright and every page re-lays itself out for it, touch included.
- ✋ **Real touch.** Ten-finger multi-touch, gestures and a palm-rejection zone, with no driver to install.
- 🔌 **Plugins.** Discord, Spotify, YouTube Music, Slack, Codenotch, Notes & Tasks (to-dos, notes, sticky notes), a launcher, and Corsair iCUE widgets running unchanged. Touch works inside every plugin.
- 🐾 **A little life.** Sixteen animated pets with big personalities live on your dashboard.
- 🔒 **Local and safe.** No root daemon and no kernel module. Plugins run sandboxed with permissions you grant, and secrets stay in your keyring.

## Contents

- [Features](#features)
  - [Home](#home)
  - [Dashboard and the editor](#dashboard-and-the-editor)
  - [Pages, profiles and Alt+`](#pages-profiles-and-alt)
  - [Touch](#touch)
  - [Picture](#picture)
  - [Plugins](#plugins)
  - [Pet](#pet)
  - [Portrait](#portrait)
  - [Desktop control](#desktop-control)
  - [Time Tracker](#time-tracker)
  - [Animated backgrounds](#animated-backgrounds)
  - [Docker Monitor](#docker-monitor)
  - [Any monitor](#any-monitor)
  - [Settings and documentation](#settings-and-documentation)
- [Install](#install)
- [Command line](#command-line)
- [How it is built](#how-it-is-built)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Credits](#credits)

---

## Features

### Home

Everything at a glance. Each part (the Edge, picture control, touch, dashboard, auto brightness, the agent) shows its status, and anything that needs attention has a button that takes you to the fix. Below that: quick actions (dashboard, next page, sound output, mute, Do not disturb, night light, auto brightness), backlight presets, live CPU / GPU / RAM / disk / network / power, and your profiles.

<img src="docs/screenshots/control-home.png" alt="Home page" width="100%">

<img src="docs/screenshots/home-quick-actions.png" alt="Home › Quick actions: dashboard, pages, sound output, mute, Do not disturb, night light, backlight" width="100%">

### Dashboard and the editor

The dashboard is what the panel shows. The editor in the app is a **live preview of the panel** you edit directly:

- **Arrange on the glass.** Hold a tile on the panel and the page goes into arrange mode, like a phone's home screen: drag tiles to free spots or swap two of the same size, hide one with −, bring it back with a tap, or open one full screen with the button in its other corner. Saved as you go; the editor shows it at once.
- **Tap a tile to open it full screen.** Tap any tile where it is not one of its own buttons and it grows to fill the panel: the same widget, at the largest size it supports and magnified to fit, with a rail beside it that holds Close and the widget's own settings as filters: its choices (a clock's face, a forecast's units, a list's order) as chips or a stepper, and its on/off settings (seconds, a history line, the numerals) as switches. Filters are for that look only; closing puts the tile back as you set it up. Tap beside the tile, the ×, or Escape to close.
  - A CPU, GPU, memory, temperature, network, disk, power or fan tile (or any gauge, graph or number) opens its **chart** first: the value now, the last 2 minutes, hour or day with the peak marked, lowest/average/highest, and a tab for each related reading. The chart has a button for the tile's full-screen view, and that view has one back to the chart.
  - A tile that uses every tap itself (a die that rolls, a launcher, a plugin's buttons) opens from **hold › the full-screen button** that every tile gets in arrange mode.
  - Every one of the 371 tiles (the 328 widgets and the 43 plugin tiles) is opened this way, has each filter pressed and each switch turned, and is closed again by `tools/widget-audit/focus.js`, with the panel lying and standing.

<img src="docs/screenshots/panel-focus.png" alt="A tile opened full screen on the panel: the analog clock fills the strip, with Close and its switches in a rail on the right" width="100%">
- **Status pill.** One island-style pill with the most important live thing, in your priority order: PC running hot, low battery (laptop, mouse, headset), a meeting about to start (tap to join), what is playing (tap to pause), a muted microphone, or else the time and load. Other live things wait beside it as bubbles; volume, mute, output, new track and device changes pop out of it and fade.
- **Alerts on any tile.** Pick a reading and a line; the tile glows, pulses, or puts the whole panel on red alert, with a badge naming the value. Sustain times and hysteresis keep it calm and predictable.
- **Your media behind any tile.** A photo, GIF or short clip from the media library behind any widget, darkened and blurred to taste; clips keep playing while the tile updates, and pause with the panel.
- **An editor that fits a small window.** The selected tile's settings stay beside the preview (drag the line between them to resize), the page strip folds to one row, the preview zooms from 50 % to 300 % (buttons, Ctrl+wheel) and pans, and focus mode (Ctrl+Shift+F, Esc to leave) hides everything but the editor. Arrows move the selected tile, Shift+arrows resize it, Ctrl+arrows select the next one. A pill above the preview says whether the last change is being saved, is saved and on the panel, or did not get through, with Retry.
- **Style strip.** Select a tile and the Style tab shows its whole family live, at the tile's own shape: every clock and clock face for a clock, every reading card for a gauge, every now-playing layout for a player. Tap one to swap it in place; your colours and the settings both widgets share come along, and Undo puts it back.
- **328 widgets in 14 categories, plus 43 plugin tiles.** Every tile uses its room: text and lists grow with the tile, a list never shows a half-cut row, and nothing is ever smaller than 12 px.
  - *What is counted:* a widget is one entry in the editor's widget list (a widget with several faces or styles counts once); the plugin tiles are the eight bundled plugins and the 35 separate views they declare. The numbers on this page (widgets, categories, plugin tiles, desktop-control widgets, pets, duos, skins, ready-made pages) are counted from the app's own registries by `ui/test/readme-counts.test.js`, which fails when one of them drifts.
  - *Calendars (ICS, webcal, GNOME/Evolution; no sign-in):* the next meeting as a countdown with a Join button for Meet, Zoom, Teams and Webex that pulses as it nears and flashes when it starts, an agenda grouped by day in each calendar's colour, today as a timeline of blocks, the week ahead, and free time with the next focus block. Recurring events, time zones and moved or cancelled meetings are handled; events never leave the machine.
  - *Time & date:* a Clock face widget with fifteen faces (neon, minimal, bold, outline, LCD segments, nixie tubes, dot matrix, terminal, split blocks, stacked, rings, day progress, three analog dials) and a day panel on wide tiles; digital, analog, flip, binary and word clocks, world clocks, calendar, countdown, stopwatch, timer, pomodoro, interval timer, alarm, moon phase, sunrise and sunset, progress of the day and year, week number, Unix time.
  - *System:* CPU, cores, GPU, VRAM, temperatures (rings, bars, a thermometer), memory, disks, network and disk graphs, power, fans, processes, services, a health light, a speedometer, sparklines, gauges, graphs and big numbers for any reading, and sensor cards: a Sensor list (many readings, one per row, in columns on wide tiles), a Sensor pair and a Sensor chart (the reading large, its lowest and highest, two minutes as an area chart).
  - *Media & controls:* Video and Slideshow from your own media library, YouTube (videos, playlists, live streams), an HTTP button for webhooks and smart plugs (each request allowed once in the app), now playing, a track card with a spinning record, synced lyrics, internet radio, podcasts, sleep sounds, an album poster, recently played, every player at once, a waveform, a visualizer, media buttons, notifications, brightness and contrast, brightness presets, a night switch, page arrows, link buttons, quick links and a launcher.
  - *Tools & fun:* counter, dice, coin flip, random pick, scoreboard, calculator, breathing guide, habit tracker, water tracker, goal progress, magic 8-ball.
  - *Weather:* current conditions (forecast columns on large tiles) and Week weather: up to ten days with each day's range on one scale, rain chance, wind or UV, sunrise and sunset.
  - *Words & decoration:* notes, to-do, quotes, headlines, a ticker, stickers, colour blocks, section labels, upcoming dates, tip of the day, pictures.
  - *Desktop control:* Wi-Fi, Bluetooth, VPN, a control center, power profile, power and session dashboards, screen lock and session buttons, Do Not Disturb, Night Light, dark style, volume, a per-app mixer, audio devices, microphone, a systemd service manager, USB drives, a device manager, printers, a notification center, a window switcher and a system health light ([more](#desktop-control)).
  - *Web & feeds (no accounts):* a Web page tile (any site, zoomed to fit, refreshed on a timer), weather, a rain radar, exchange rates, crypto prices, air quality, GitHub repository stats and trending, Hacker News, Lobsters, DEV, RSS, news headlines, Wikipedia, live scores and league tables, Formula 1, TV tonight, trending books, xkcd, fediverse trends, free games, game deals, earthquakes, rocket launches, holidays, on this day, a picture of the day, site ping.
  - *AI:* AI service status, trending models and AI repositories, new papers, AI on Hacker News, tool releases, a local LLM monitor, local Ollama models, model prices and context windows, a VRAM planner, a model card, an agent launcher, a run timer, a glossary, a token counter, an LLM cost calculator and a prompt library.
  - *Software engineering:* developer platform status, CI runs, pull requests, package and runtime-support watch, a cron explainer, Unix time, a decoder (Base64, JWT, URL), on-call and code-freeze, a sprint board, Stack Overflow, an uptime board, a regex tester, semver ranges, a colour converter, an ID generator, HTTP status codes and Docker image tags. *Your own data:* API value (any JSON field or number in a text page, with warning lines, a delta and a sparkline), API list (rows from a JSON array, pass/fail coloured) and Prometheus (a PromQL query as a big value with history, several series as a ranked list) — for Home Assistant, Grafana, a NAS, a router or a homelab, with tokens sent only to that address.
  - *Finance & markets:* quotes, a watchlist, movers, world markets and their hours, crypto movers, a portfolio, metals, a converter, budget, spending, savings, bills, loans, compound interest, net worth, a salary ticker, inflation and payday.
  - *Health & wellbeing:* eye rest (20-20-20), move and stretch breaks, a breathing coach, posture, meditation, water, steps, sleep, mood, caffeine, meds, food, weight, gratitude, screen breaks and wind-down.
  - *Living scenes you can touch:* rain on glass that follows your real weather (drizzle, downpours, snow that settles and melts, thunder, fog) and clears where you wipe it; an aquarium whose fish come to eat where you tap and dart away from a finger; a lava lamp whose wax you drag and warm.
  - *Gaming:* live FPS with 1% and 0.1% lows from MangoHud and a debrief when the game closes, a play log, a break reminder, your Steam, Heroic and Lutris library as covers (tap to play), continue playing, patch notes for your games, free games and deals, a release radar, Dota 2 matches, the Helldivers 2 war, the Lichess daily puzzle, and games to play on the panel: five letters, minesweeper, stacker, blackjack, a life counter and a D&D initiative tracker.
  - *Space & science:* a live ISS map and passes, people in space, planets tonight, a sky dome, the lunar month, dark sky, day length, meteor showers, eclipses, aurora and space weather, the solar cycle, the Sun now, asteroid flybys, Mars, exoplanets, element of the day, constants, light travel time and the Voyagers.
- **Power you can read correctly.** The Power tile shows the draw of what you pick, and says what kind of number it is:

  | Source | What it is | Label |
  |---|---|---|
  | CPU package | The CPU's own energy counter (powercap) | Measured |
  | One GPU | The card's own power sensor; pin a card on a multi-GPU machine | Measured |
  | All GPUs | Every card's sensor added up | Added up |
  | CPU + one GPU | The two sensors added up | Added up |
  | Whole PC (estimate) | CPU + all GPUs + the watts you set for everything without a sensor (board, memory, drives, fans, USB; 60 W unless you change it), divided by your power supply's efficiency (90 % unless you change it) | Estimate |
  | Whole PC at the wall | A smart plug or energy meter you point it at (any address that returns watts) | Measured |
  | Battery | The charge or discharge rate UPower reports on a laptop | Measured |

  Only a wall meter measures the whole PC. The estimate is there for desks without one, and it shows its working: on a tile three rows tall or more (or with *Layout › Breakdown by part*) every part gets its own row, and the watts you typed in are hatched and marked as set by you. On most desktops Linux lets only root read the CPU's counter; the estimate then guesses the CPU from its load and its rated power, and marks that row as a guess. A source that cannot be read says so instead of showing another one's number.
- **Readings that say what they are.** The same rules on every sensor tile, not only on Power:
  - *Kind:* a number added up from several sensors or estimated carries a small tag (ADDED UP, ESTIMATE; SUM and EST where room is short). A plain measurement carries none.
  - *Stale:* when the agent stops sending, every sensor tile dims and shows "no reading for 12 s". The last number is never left up as if it were live. (One check every few seconds while readings arrive; nothing is redrawn unless the stream has stalled.)
  - *Missing:* a reading this computer does not have says so with the reason, for example that Linux lets only root read the CPU's energy counter; it never shows 0 or another source's number.
  - *Health:* the Health light and System health use one evaluation. They say how many checks have a reading ("4 of 6"), list each check with its value and state (Normal, Warning, Critical, Unavailable, Waiting) on a tall tile, and are green only when every check has a reading and is normal.
  - *Energy cost* is an estimate and says so: each part of the figure is marked measured, modelled from the CPU's load, or assumed (the watts you set). Today's and this month's energy come from a ledger the agent keeps whenever it runs, panel on or off: the CPU and the graphics cards as measured, and the watts you set for the rest of the machine over that same time. The tile keeps measured and estimated apart and says what the figure covers ("over 6 h 20 min of today"); time the agent was not running is left out, not filled in. With an agent too old to have the ledger, the tile counts in the panel as before.
  - *Units:* network speed in bits (kbit/s, Mbit/s, Gbit/s, steps of a thousand), disk rates and sizes in bytes (MiB/s, GiB, steps of 1024), the same number for the same traffic on every tile and on the Home page.
  - *Choices:* Disk I/O follows the busiest disk, one you pick, or all added up; Fans follows the fastest fan or one you pick. The agent reports one network interface (chosen in Settings › Sources) and one CPU temperature, so those tiles have no picker yet.
  - *Dates and times* follow the language chosen in the app.
  - *Plain names:* the response-time tile times an HTTPS request (it is not an ICMP ping); the speed test's failure figure is failed test requests, not packet loss; Decorative bars and the Stylized waveform say they are decoration (only the Audio visualizer listens); model-fit and token figures are marked as estimates; the FPS tile says its lows are percentiles of MangoHud's log samples and how many there were.
- **What the iCUE community asks for, built in.** A Doodle pad that keeps three pages, Energy cost in kWh and money, Cooling health that tells you when to dust the machine, a Fan speed comparison that says why the fans spin (no sound is measured), Device batteries for your wireless gear, a Teleprompter, an Art gallery of public-domain masterpieces and a Speed test that says what your connection is good for.
- **Pages that follow your work.** Rules like *Steam in front → Gaming page* or *VS Code → Coding page* move the panel for you, and back when you leave; pick a page by hand and the rule steps aside.
- **Voice notes on a tap.** Tap the microphone, say it, tap again; play, seek and delete your notes on the panel. It records only while you are recording and keeps everything on your PC.
- **Never talk into a muted mic again.** While your microphone is muted the panel shows it on every page, above everything, as a red pill or a full-width banner; muting flashes a big MUTED, and a tap unmutes.
- **A clipboard shelf under your keyboard.** Everything you copy (text, links, rich text, pictures), newest first: tap a card to copy it again, hold it for plain text, a star or delete. Favourites never expire. It is off until you turn it on, keeps everything only on your PC, and never keeps passwords, API keys, tokens or anything a password manager marks as secret.
- **An audio visualizer that really listens.** It hears what your speakers play (or the microphone) through PipeWire, only while the tile is on screen, and draws it as one of 23 effects in five families: classic bars, a car radio, an 80s hi-fi equaliser, VU meters, an oscilloscope, a spectrogram, synthwave, a starfield, a kaleidoscope… Swipe the tile to change effect, tap it for the gallery, or let it change with every track.
- **Grid or canvas.** Tiles snap to a 16×6 grid with even gutters, or go anywhere on a free canvas with smart alignment guides and layers.
- **Move and resize** with the mouse (eight handles) or the keyboard. Duplicate, delete, undo and redo, and S/M/L/XL presets.
- **25 skins**, 9 of them light (Night, Ember, Ocean, Neon, OLED, Midnight, Daylight, Porcelain, Sage, Paper, Linen, Mint, Sky, Lavender, Peach, Forest, Slate, Rose, Cyber, Mocha, Fjord, Grape, Terminal, Gold) plus Custom from four colours. Every skin passes a contrast check in CI, and plugins repaint in the page's skin.
- **Page looks:** cards solid, glass, outline, raised, neon or flat; rounded, sharp or soft corners; tight, normal or airy spacing; four fonts; text size 85 to 130%. Per tile: colours, opacity, corners and borders.
- **Every widget has its own settings** in the inspector, for example history lines, units, sources and labels.
- **Backgrounds:** 65 behind any page, 38 of them gently moving (aurora, rain, starfield, synthwave…), with speed and dim.
- **Your own wallpaper:** a photo, GIF, video or a cross-fading slideshow from the built-in media library, with fit, dim, blur and a slow drift. Glass tiles turn on with it.
- **Every widget is drawn and checked automatically.** `tools/widget-audit` draws all of them in the real app at their default and smallest size and flags errors, empty tiles, bad text and overflow. `tools/widget-audit/pages.js` does the same for every ready-made page, tile by tile, and saves a picture of each page.

<img src="docs/screenshots/editor-grid.png" alt="Dashboard editor: live panel preview, a selected tile with resize handles, skins, widget palette with category counts and the tile inspector" width="100%">

| Light skins | Dark skins |
| --- | --- |
| <img src="docs/screenshots/skins-light.png" alt="Six light skins on the System page"> | <img src="docs/screenshots/skins-dark.png" alt="Eight dark skins on the System page"> |

<img src="docs/screenshots/page-looks.png" alt="Three page looks: neon, outline and raised cards" width="100%">

| Template gallery: 56 pages ready to go, 5 of them canvas | Canvas: free placement with smart guides |
| --- | --- |
| <img src="docs/screenshots/editor-template-gallery.png" alt="Template gallery"> | <img src="docs/screenshots/editor-canvas.png" alt="Canvas layout"> |

Each page has one job: *Command Center* to leave on all day, *Morning Brief*, *Meeting* for when a call is on, *Deep Work*, *Screen Time*, *Developer*, *Local AI*, *Toolbox*, *Movie Night*, *Radio & Podcasts*, *Game Library*, *Match Day*, *PC Health*, *Machine History*, *Windows & Clipboard*, *Night* and more. Some use the plugins and say so in their description: *Music Lounge* (Spotify), *YouTube Music*, *Slack HQ*, *Coding & AI* (Codenotch), *Game Night* and *Discord Focus* (Discord), *Docker* and *Docker Host*, *Kitchen* and *Planner* (Notes & Tasks). Pages meant to stay on screen all day carry no tile that redraws many times a second; the few that do (*Aquarium*, *Studio*, *Zen*, *Poster*) are pages to show. Filter the gallery by group or search it by name, widget or plugin.

<img src="docs/screenshots/panel-arrange.png" alt="Arranging on the panel: hold a tile, drag it, hide it with minus, open it full screen with the button in its other corner, bring a hidden one back from the bar" width="100%">

<img src="docs/screenshots/panel-media-tiles.png" alt="Video, Slideshow, YouTube, Web page and HTTP button tiles on the panel, with a clip behind the clock" width="100%">

<img src="docs/screenshots/editor-style-strip.png" alt="Style strip: the selected clock tile's whole family drawn live, tap one to swap it in place" width="100%">

<img src="docs/screenshots/editor-template-music.png" alt="The template gallery filtered to Music: Spotify, YouTube Music and Discord pages" width="100%">

Canvas templates lay see-through tiles over a colour background:

| Glass Cockpit | Poster |
| --- | --- |
| <img src="docs/screenshots/template-glass-cockpit.png" alt="Glass Cockpit canvas template"> | <img src="docs/screenshots/template-poster.png" alt="Poster canvas template"> |
| **Zen** | **Dock** |
| <img src="docs/screenshots/template-zen.png" alt="Zen canvas template"> | <img src="docs/screenshots/template-dock.png" alt="Dock canvas template"> |

A few of the newer widgets, as the panel shows them:

<img src="docs/screenshots/widgets-time.png" alt="Binary, word and flip clocks, progress of time, moon phase, alarm, week number, Unix time" width="100%">
<img src="docs/screenshots/widgets-tools.png" alt="Dice, coin flip, random pick, scoreboard, calculator, breathing guide, habit tracker, water tracker" width="100%">
<img src="docs/screenshots/widgets-web.png" alt="Upcoming dates, tip of the day, exchange rates, crypto, air quality, sunrise and sunset, GitHub repository, Hacker News" width="100%">
<img src="docs/screenshots/settings-pages-by-app.png" alt="Settings, Pages by app: switch on, go back on, and a rule reading When steam is in front, show Gaming" width="100%">
<img src="docs/screenshots/widgets-voice-notes.png" alt="Voice notes: a big microphone button beside the list of notes, one playing; below, a recording in progress with its clock and Cancel" width="100%">
<img src="docs/screenshots/panel-mute.png" alt="Muting the microphone: a big MUTED flash, then a red Microphone muted pill that unmutes on a tap" width="100%">
<img src="docs/screenshots/widgets-clipboard.png" alt="The Clipboard shelf: copied text, a picture, a link and favourites, with the Copied confirmation and the hold menu" width="100%">
<img src="docs/screenshots/widgets-visualizer.png" alt="The audio visualizer as classic bars, a car radio, VU meters, synthwave, radial bars and an oscilloscope" width="100%">
<img src="docs/screenshots/widgets-community.png" alt="Doodle pad, energy cost, speed test, fan noise coach, device batteries, an Art Institute of Chicago print in a gilded frame, cooling health and the teleprompter" width="100%">

More of what the panel can look like:

| System Monitor | Productivity |
| --- | --- |
| <img src="docs/screenshots/panel-system-monitor.png" alt="System Monitor page"> | <img src="docs/screenshots/panel-productivity.png" alt="Productivity page"> |
| **Media** | **Macro Deck** |
| <img src="docs/screenshots/panel-media.png" alt="Media page"> | <img src="docs/screenshots/panel-macro-deck.png" alt="Macro Deck page"> |

<img src="docs/screenshots/panel-new-pages.png" alt="Markets, Cinema, Arcade, Weather & Sky and Fitness pages" width="100%">


| | |
| --- | --- |
| <img src="docs/screenshots/panel-night.png" alt="Night page"> | <img src="docs/screenshots/panel-minimal-clock.png" alt="Minimal Clock page"> |

### Pages, profiles and Alt+`

- **Pages** are dashboards. Create one from a template, a blank grid or a blank canvas, then duplicate, reorder and rename it. The page strip shows live thumbnails. Click a page to edit it without disturbing the panel; double-click to show it there.
- **Profiles** are collections of pages. Five come preconfigured (*Everyday*, *Gaming*, *Work*, *Streaming*, *Night*) and five more are a click away on the Profiles page (*Music*, *Focus*, *Developer*, *Team*, *Home*), each bringing its own pages. Name them, pick an icon and colour, choose and order their pages, and turn pages on or off.
- **Alt+`** (press) switches the Edge between your desktop and the dashboard, from anywhere.
- **Alt+`** (hold) opens a touch menu on the panel to jump to any page of the current profile.
- **Two-finger swipe** sideways on the panel flips to the next or previous page; dots show where you are. The tray menu has a Page submenu too.
- **Input lock** (globally or per page) stops the desktop mouse from pressing anything on the panel while touch keeps working.

<img src="docs/screenshots/control-profiles.png" alt="Profiles page" width="100%">

<img src="docs/screenshots/profiles-ready-made.png" alt="Ready-made profiles: Music, Focus, Developer, Team and Home, each with its pages" width="100%">

### Touch

The Edge's digitizer reports up to 10 simultaneous contacts (measured), and Xenon-Edge reads it directly:

- **Desktop mode.** The Edge is a normal touchscreen for GNOME, mapped to the Edge only, so touching it never moves your other monitor's cursor.
- **Dashboard mode.** Xenon-Edge owns touch: taps press dashboard buttons and nothing leaks to the desktop. If the app stops, touch returns to the desktop at once.
- **Gestures.** Swipes, taps, long press and pinch can each run an action (next page, play/pause, brightness and more).
- **Lock zone.** A band along any edge ignores touches, so a resting palm cannot fire anything.
- **Calibration** on the panel itself, and a live **touch test**.

<img src="docs/screenshots/control-touch.png" alt="Touch page" width="100%">

### Picture

Every control is built from what the panel reports over DDC/CI, not from a fixed list:

- **Backlight, brightness, contrast and sharpness.** Double-click any slider knob to reset it to its default.
- **Colour presets and RGB gain**, which is editable under the preset that accepts it.
- **Input source**, labelled with the physical ports (USB-C is DisplayPort Alt Mode inside).
- **Auto brightness by time of day.** Draw your own curve with as many points as you like; no webcam involved.
- **Per-app rules and ICC profiles**, plus blanking and a factory reset.
- **Works on any monitor** that speaks DDC/CI. Choose which one when you have several.

<img src="docs/screenshots/control-picture.png" alt="Picture page" width="100%">

### Plugins

Plugins add tiles to the dashboard. They run sandboxed and can do only what you allowed (network domains, secrets, sensors), with a log and a revoke button for each.

| Plugin | What it does |
| --- | --- |
| **Discord Command Center** | Voice channel, who is speaking, mute and deafen, per-person volume, voice settings, mentions and DMs, through Discord's own local RPC. |
| **Spotify** | Cover art, a seek bar you tap or drag, play, skip, shuffle, repeat and volume for the Spotify app or web player, no setup. **Sign in with Spotify** (browser, no password typed into Xenon-Edge) for likes, your queue, playlists and choosing the device. |
| **YouTube Music** | The same player for music.youtube.com or the YouTube Music desktop app. **Sign in with Google** for like, dislike and your playlists, in the browser too; with the desktop app's API Server on, the queue as well. |
| **Slack** | One-tap status presets, away or active, pause notifications, latest mentions and unread DMs. **Sign in with Slack** in the browser; the sign-in renews itself. |
| **Codenotch** | AI coding-tool usage rings (Claude, Codex, Gemini, Copilot, Cursor…), live agent sessions with auto-continue, approvals, and the machine at a glance. A port of [codenotch-ubuntu](https://github.com/bogdancstrike/codenotch-ubuntu). |
| **Notes & Tasks** | To-do lists with priority, due days, tick and delete right on the tile, undo; notes in colours; a sticky-note board you drag around. Built-in touch keyboard (QWERTY/QWERTZ/AZERTY, accents by holding a key). Local, no account; tiles on the same notebook stay in sync. |
| **Launcher** | Apps with their real icons, websites (and your Chrome/Firefox bookmarks), scripts, multi-launch buttons, folders and Xenon-Edge actions. |
| **iCUE widgets** | Corsair's `.icuewidget` files from the Xeneon Edge widget store run unchanged; their settings become editor settings, and the Sensors, Media and Notifications data providers answer as in iCUE. |
| **Your own** | A small HTML/JS API (`edgeline.*`), with a complete example to copy. See *Documentation › Plugins*. With permission, a plugin can also read and drive the desktop through `edgeline.system.<domain>` (network, power, Bluetooth, audio, services, storage, session, GNOME settings, printers): `status()`, `watch(cb)` and the domain's actions, each checked against what you granted; powering down asks you first. See [docs/DBUS.md](docs/DBUS.md). |

Signing in to Spotify, Slack and Google happens in your browser (OAuth 2.0 with PKCE and a loopback redirect); Xenon-Edge never sees your password and keeps the sign-in encrypted in your keyring. How it works, and how to register the apps a build signs in with: [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

| Discord Command Center | Codenotch |
| --- | --- |
| <img src="docs/screenshots/discord-xl-sample.png" alt="Discord plugin (sample data)"> | <img src="docs/screenshots/codenotch-full-sample.png" alt="Codenotch plugin (sample data)"> |
| **Notes & Tasks** | **Typing on the panel** |
| <img src="docs/screenshots/panel-notes-tasks.png" alt="Notes & Tasks plugin: tasks, sticky board, notes"> | <img src="docs/screenshots/panel-notes-keyboard.png" alt="Notes & Tasks touch keyboard"> |
| **Music Lounge: Spotify, lyrics, the time (sample data)** | **Spotify beside a Discord voice channel (sample data)** |
| <img src="docs/screenshots/panel-music-players.png" alt="Music Lounge page: the Spotify player with its queue, the lyrics and the time"> | <img src="docs/screenshots/panel-spotify-slack.png" alt="Spotify tile beside a Discord voice channel tile, with lyrics and a flip clock"> |
| **Sign in with Slack, Spotify or Google** | **Slack HQ (sample data)** |
| <img src="docs/screenshots/plugins-sign-in.png" alt="Account cards with Sign in with Slack, Spotify and Google buttons"> | <img src="docs/screenshots/panel-slack-ytmusic-tall.png" alt="Slack HQ page: Slack beside tasks, the time and the agenda"> |
| **Launcher on the panel** | **Plugin manager** |
| <img src="docs/screenshots/panel-launcher.png" alt="Launcher on the panel"> | <img src="docs/screenshots/control-plugins.png" alt="Plugins page"> |

### Pet

A little companion that lives on your dashboard. It comes out when the dashboard opens and goes home when you switch back to Desktop mode, so it never gets in your way. Pick one of **34 characters**, or a **duo** of two who live their own story together. Each has its own personality, lines, walk, signature moves and, for many, a wardrobe they change into now and then.

<img src="docs/screenshots/pets-all-16.png" alt="The first sixteen pets" width="100%">

The first sixteen:

| Pet | Who they are | Special move |
| --- | --- | --- |
| **Mochi** ♀ cat | Round tabby, loves naps and head pats | Pounce across the screen |
| **Kenta** ♂ shiba swordsman | Loyal, goofy, carries a katana | Iai slash |
| **Momo** ♀ bunny | Shy and bouncy | Sky-high super hop |
| **Kage** ♂ red-panda ninja | Silent and quick | Vanishes in smoke, reappears elsewhere |
| **Yuki** ♀ fox | A clever kitsune | Blue foxfire |
| **Ember** ♂ baby dragon | Puffs smoke when cross | Fire breath |
| **Luna** ♀ owl witch | Night owl, grumpy at noon | Colour spell |
| **Pixel** ♂ hamster hacker | Caffeinated, quotes error messages | Turbo zoomies |
| **Boba** ♀ axolotl idol | Never stops singing | Live concert with a spotlight |
| **Taro** ♂ tanuki trickster | Shape-shifter with a magic leaf | Disguises himself as another pet |
| **Mira** ♀ unicorn diva | Knows she is fabulous | Paints a rainbow and leaps along it |
| **Sora** ♂ penguin emperor | Believes he rules the panel | Royal belly slide |
| **Nyx** ♀ goth bat | Hates sunlight, loves dark mode | Night flight |
| **Chomp** ♂ land shark | Always hungry, all teeth | Big chomp (balls are not safe) |
| **Bao** ♀ panda glutton | Thinks about bamboo all day | Rolls until she is dizzy |
| **Kero** ♂ frog DJ | Laid back, nods to every beat | Snatches a fly with his tongue |

And eighteen more: **Coco** the poodle starlet, **Bella** the black cat, **Sakura** the kitsune shrine maiden, **Hana** the neko magical idol, **Bruno** the corgi photographer, **Vivi** the fox-girl supermodel, and people as well as animals: **Bog** (photographer and software engineer), **Mia** (dentist, model and dancer), **Ava** (fitness coach), **Sofia** (fashion creator), **Elena** (travel vlogger), **Chloe** (beauty artist), **Yuna** (dance idol), **Isabella** (singer), **Leo** (streamer), **Marco** (chef), **Alex** (skater) and **Noah** (musician).

**Duos.** Two pets share the panel, talk to each other (30 to 70 short chats per duo), play scenes and react to what the other does: move them close and they cheer up.

| Duo | Who | Duo | Who |
| --- | --- | --- | --- |
| Photo shoot | Bog & Mia | Runway | Bruno & Vivi |
| Dojo sparring | Kenta & Kage | Idol & fan | Boba & Pixel |
| Fox sisters | Sakura & Yuki | Diva-off | Mira & Coco |
| Dragon & witch | Ember & Luna | Snack attack | Bao & Chomp |
| Club night | Kero & Bella | Studio session | Noah & Isabella |

**Wardrobes.** Mia, Ava, Sofia, Elena, Chloe, Yuna and Isabella have 40 outfits each; Bog, Vivi, Hana, Leo, Marco, Alex and Noah 14 to 16. They change behind a little dressing screen, and sometimes match each other on purpose.

**Make it yours.** The pet builder lets you design your own character (looks, hair, eyes, outfit, moves), preview it turning around, save it, and export or import it as an `.edgepet` file. See *Documentation › Pet*.

**What they do**

- **They have moods.** Energy, tummy, fun and temper drift over time. Each pet starts with its own personality (playful, lazy, grumpy, chatty, speed), and you can retune it with sliders or quick moods.
- **They have quirks.** Night owls nap in the afternoon instead of at night, gluttons get hungry fast, hyper pets rarely tire, and vain ones pose a lot.
- **They live their own lives.** They walk, run, nap, sleepwalk, dance, sing and meditate. They also get the zoomies, trip over nothing, sneeze, get hiccups after eating, peek in from the edge of the screen, do backflips, pose, sulk and throw tantrums.
- **They react to you.**
  - Each touch does something different: a tap pokes, a double tap plays the special move, a held finger makes them lean into your hand, a rub over the head is a pat and lower down a tickle, lifting picks them up, and a fling throws them.
  - Feed them treats and toss them a ball.
  - Play **hide and seek**: they hide half off the edge, and you tap them to find them.
- **They react to your machine.** They dance when music plays and nod when the track changes, sweat when the CPU or the graphics card runs hot, remark on a CPU that has been flat out for a while, and sleep at night.
- **They remember.** A few counters kept on this PC: which hours you usually come by, what you do with them most. They greet you after a long gap, notice when you are early or late, and avoid repeating the move they played last. Nothing is sent anywhere.
- **Bog and Mia are a couple.** Besides the photo shoot they high-five at the top of a jump, slow-dance into a dip, play hide and seek, give each other gifts, quarrel and make up, stargaze at night, share earbuds while music plays, and fan each other when the machine runs hot. A relationship value (shown on the Pet page) moves with all of it and changes how they treat each other. On his own Bog flies a drone, deploys (not always with success) and stretches his back; Mia turns pirouettes, leaps a grand jeté and checks her smile.
- **They cost next to nothing when nothing happens.** One clock steps everything a pet animates: 15 steps a second while it walks or performs, 24 in the air, 5 while it breathes or sleeps, and none when there is nothing to draw. Standing still with nobody at the panel it rests between breaths, and it stops completely while its window is hidden or the panel is off. Reduce motion (Settings, Accessibility) is respected.
- **Friendship grows** with everything you do together, from *Strangers* up to *Inseparable*.

| Luna casts a spell | Boba's concert |
| --- | --- |
| <img src="docs/screenshots/pet-luna-spell.png" alt="Luna's colour spell"> | <img src="docs/screenshots/pet-boba-concert.png" alt="Boba's concert"> |
| **Mira's rainbow** | **Pixel gets the zoomies** |
| <img src="docs/screenshots/pet-mira-rainbow.png" alt="Mira's rainbow"> | <img src="docs/screenshots/pet-pixel-zoomies.png" alt="Pixel's zoomies"> |

<img src="docs/screenshots/control-pet.png" alt="Pet page" width="100%">

<img src="docs/screenshots/control-pet-settings.png" alt="Pet page: characters, duos, looks and behaviour" width="100%">

### Portrait

Mount the Edge upright, set **Settings › Displays › Orientation** in GNOME, and the dashboard follows within a second or two:

- **Every page is laid out again for the tall panel.** Tiles keep their reading order and roughly their size, pair up side by side when they are narrow, and fill the screen. Nothing to redo by hand. Canvas pages keep their layered groups (glass tiles over a colour block) together.
- **Touch turns with the screen**, using the same transform GNOME uses, so a tap lands where your finger is.
- **Make a page's portrait layout your own** in the editor's *Portrait* view: move and resize tiles there and the landscape layout stays as it was. *Automatic* goes back to the automatic layout.
- **Widgets and plugins adapt** to the taller and squarer shapes (every built-in widget is checked at the shapes a turned panel produces).
- **Settings › Dashboard on the panel › Orientation** can also fix Landscape or Portrait, which is handy for a dashboard in a window.

<img src="docs/screenshots/panel-portrait-templates.png" alt="Five page templates on a portrait Edge" width="100%">

| **Portrait view in the editor** |
| --- |
| <img src="docs/screenshots/editor-portrait-view.png" alt="The editor's Portrait view" width="100%"> |

### Desktop control

The panel is also a touchscreen control panel for the Linux desktop. The agent talks to the desktop's own services over D-Bus (NetworkManager, UPower, power-profiles-daemon, BlueZ, systemd, UDisks2, logind, GNOME's settings) and to PipeWire, and the dashboard gets **28 desktop-control widgets** and **six ready-made pages** (the *System Control* profile):

- **Quick settings:** a GNOME-style Control center (Wi-Fi, Bluetooth, Do Not Disturb, Night Light, dark style, VPN, volume, power profile), plus each one as its own tile.
- **Network:** the connection you are on (Wi-Fi name and signal, or cable and link speed), internet check, live traffic, nearby networks to join with a tap, VPN switches.
- **Audio:** a Volume mixer with the master, a slider per app that is playing, the output device and the microphone; an Audio devices picker; a big microphone mute.
- **Power and session:** battery or AC power with your wireless devices' batteries, the power profile, and lock, suspend, log out, restart and power off. Everything except lock asks for a second tap.
- **System:** a systemd Service manager (failed first, memory, restart / stop / start), a Device manager and USB drives (mount, safe eject), Printers, a Notification center (urgency, dismiss, Do Not Disturb) and a System health light.
- **Windows:** a Window switcher lists your open windows with their app icons and screens. Tap one to bring it forward; tap the one in front to minimise it, like a taskbar. Its action bar maximises or restores, snaps to the left or right half, sends it to the next screen, minimises or closes it (two taps). Pinned apps open with a tap. It reads windows through the Xenon-Edge Companion shell extension (version 3; log out and in once after updating). Titles are shown on the panel and never stored.
- **Fast and light:** state arrives as change events, not polling. The few sources that must be polled (audio, services, printers) are polled only while a page that shows them is on screen. Nothing that needs a system password ever happens silently: polkit asks.

<img src="docs/screenshots/panel-system-quick-settings.png" alt="Quick Settings page: control center, mixer, Do Not Disturb, lock, Night Light, session buttons" width="100%">

| Network Hub | Sysadmin |
| --- | --- |
| <img src="docs/screenshots/panel-system-network-hub.png" alt="Network Hub page"> | <img src="docs/screenshots/panel-system-sysadmin.png" alt="Sysadmin page"> |
| **Audio Desk** | **Power & Session** |
| <img src="docs/screenshots/panel-system-audio-desk.png" alt="Audio Desk page"> | <img src="docs/screenshots/panel-system-power-session.png" alt="Power and Session page"> |

Scripts can drive Xenon-Edge too, through its own D-Bus service `dev.edgeline.Ctl1` (show the dashboard, change page, post a notification…): see [docs/DBUS.md](docs/DBUS.md).

### Time Tracker

Where does the day go? The **Time Tracker** widget counts how long each app has focus while you are at the machine, and sorts it into **Development, Browsers, Games, Communication, Design and Other**:

- **Today** as a donut with a legend, **the week** as stacked bars by category, **top apps**, the app in focus right now, and an optional **daily goal** (for example four hours of development, or a limit on games).
- **Fits any tile:** a ring on a small tile, donut and legend on a medium one, everything on a big one; or pick Today, This week or Top apps.
- **Honest numbers:** nothing is counted while the screen is locked, and once you have been away for five minutes the time since your last keystroke is taken back.
- **Your categories:** add lines like `obsidian = dev` in the tile's settings to move any app.
- **Private:** only app names, never window titles; 60 days kept in `~/.local/share/edgeline/activity.json`, cleared from the command line with `edgeline call activity.reset`.
- **On GNOME Wayland** the small *Xenon-Edge Companion* shell extension (shipped with the package) tells the agent which app has focus; the tile offers to turn it on, and it takes effect at your next login. Without it only XWayland apps are seen.

<img src="docs/screenshots/panel-time-tracker.png" alt="Time Tracker tiles: today's donut, the week as stacked bars, top apps and a daily goal" width="100%">

The *Screen Time* page template puts it together with a focus timer and your tasks.

### Animated backgrounds

26 backgrounds move quietly behind a page's tiles: minimal dark ones (Midnight, Black glow, Graphite, Carbon, Dots, Lines), colourful ones (Aurora, Nebula, Purple haze, Ocean, Sunset, Ember, Forest, Waves, Synthwave, Neon edge), light ones (Daylight, Paper, Clouds, Mint, Sorbet) and particles (Starfield, Snowfall, Fireflies, Bokeh, Code rain). Pick one per page in the editor, with a speed and a dim level; glass cards let it show through. They are cheap (compositor-only CSS, or a small canvas at 30 fps at most) and stop while the dashboard is hidden, with Reduce motion, and on battery unless you say otherwise. Sixteen page templates come with one.

<img src="docs/screenshots/backgrounds-panel.png" alt="One page with four backgrounds: Purple haze, Synthwave, Aurora and Clouds" width="100%">

### Docker Monitor

Your Docker host, at a glance and at a touch. One **Docker Monitor** plugin with five tabs:

| Tab | What you get |
|---|---|
| **Overview** | Daemon status, containers by state (running, stopped, paused, unhealthy), images, a security score, host CPU and RAM with Docker's share, Docker's disk use, an hour of CPU history, the busiest containers, recent events |
| **Containers** | Live CPU, memory (against its limit), network, disk I/O and uptime per container; filter and sort; **start, stop, restart, pause, resume**; details (command, ports, mounts, environment *names*, limits) and checks; **live logs** with level filters, search highlights and download |
| **Compose** | Projects and their services, up / restart / stop a whole project, project logs |
| **Storage** | Images (size, tags, in use, **pull updates**, remove dangling or unused), volumes (size, who mounts them), networks (subnet, containers), disk use and what can be reclaimed |
| **Diagnostics** | Health & security checks (privileged, root, Docker socket mounted, exposed ports, missing limits, no health check…), daemon events, crash / OOM / unhealthy / CPU / memory **alerts** (also as panel notifications), CPU, memory and network history, restarts and uptime |

Stop, restart and removing images need a second tap. The plugin talks to the local daemon through its socket and only polls while a Docker tile is shown. Nine skins (Harbor blue, Black for OLED, Graphite, Night, Abyss teal, Violet, Terminal green, Light, or follow the panel), an accent colour and text size; it fits any tile from a 3 × 2 summary to the whole panel, in landscape or portrait.

<img src="docs/screenshots/panel-docker-host.png" alt="The Docker Host page: Docker Monitor's overview beside CPU, memory, GPU, RAM history and VRAM tiles" width="100%">

<table>
<tr><td><img src="docs/screenshots/docker-containers.png" alt="Docker Monitor: containers with live CPU, memory and network"></td><td><img src="docs/screenshots/docker-sheet.png" alt="Docker Monitor: a container's sheet with actions, gauges and details"></td></tr>
<tr><td><img src="docs/screenshots/docker-logs.png" alt="Docker Monitor: live logs filtered to warnings and errors"></td><td><img src="docs/screenshots/docker-storage.png" alt="Docker Monitor: images, volumes and networks with disk use"></td></tr>
<tr><td><img src="docs/screenshots/docker-health.png" alt="Docker Monitor: health and security checks with a score"></td><td><img src="docs/screenshots/docker-history.png" alt="Docker Monitor: CPU, memory and network history"></td></tr>
</table>

<img src="docs/screenshots/docker-skins.png" alt="Docker Monitor in six skins: Black, Graphite, Abyss, Violet, Terminal and Light" width="100%">

The *Docker Host* page template puts one big Docker Monitor beside CPU, memory, GPU, network and disk tiles; *Docker* shows the overview, containers, Compose and the health checks side by side with CPU, RAM and GPU. (Screenshots use the plugin's sample data.)

### Any monitor

No XENEON EDGE? Xenon-Edge still works:

- **Dashboard on any screen.** Use a screen whole, as a 32:9 strip at its top or bottom, or as a normal window that remembers where you left it. On other aspect ratios the board keeps its proportions.
- **Picture control on any DDC/CI monitor**, with a monitor picker on the Picture page.
- **The pet** follows the dashboard to whichever screen shows it.

### Settings and documentation

- **Appearance:** six themes, an accent colour from swatches or hue and lightness sliders, interface size, a compact sidebar, and the **language**: English (default) or Română, for the window, the panel and dates. Each dashboard page can have its own accent too (page editor › Accent), which every tile and plugin follows.
- **The panel:** where the dashboard goes, page cycling, dimming when idle and at night, burn-in protection, a hidden pointer, tap sounds.
- **Accessibility:** four settings that apply at once to the window and the panel. *Large touch targets* makes what you press at least 48 px in the window (all but an inline link and one contents entry); on the panel tiles keep their layout, and a tap just beside a small button counts as a tap on it, so a button answers in a box of up to 48 px (less where two buttons touch, as in a game grid: measured, 512 of 817 tile controls reach 48 px and the smallest answers in 31 px, where it was 18). *Minimum text size* (12, 14, 16 or 18 px) stops any tile text from being drawn smaller. *High contrast* strengthens text and borders on top of the theme or skin in use: secondary text reaches at least 7:1 in the window and 4.5:1 on the panel (19 widgets that set their own colours, such as the chess and word games, are not changed). *Reduce motion* is On, Off or Follow the system, and reaches the window, the panel and plugins. Keyboard focus always shows as a two-tone ring and, on Settings, Picture, Touch, Plugins and Documentation, stays on the control you are using while live readings update the page. Warnings in numbers, bars and status dots do not rely on colour alone: a mark, a striped bar or a different dot shape says the same thing (chart lines and coloured cells still do).
- **Startup:** start on login or in the tray, the panel at start (desktop, dashboard or as you left it), the first page, what the close button does, and Quit. Opening Xenon-Edge while it is already running always brings its window back. On a desktop that shows no tray icons (GNOME without AppIndicator support) it says so, does not hide at login, and the login entry repairs itself if it points at a build that is gone.
- **The mouse and the panel:** with *Mouse can enter the dashboard screen* off (the default), the pointer stops at the Edge's border as if the Edge were not there. It never rests on the panel, none of the cursor's picture is drawn on it, and a dock that hides on that border still opens when you push against it. Needs the Xenon-Edge Companion shell extension (version 4; log out and in once after updating, Settings tells you when). The companion also repairs a GNOME drawing fault that the Edge's place sets off: with the Edge below the main screen at another scale (125 % against 100 %), a dock that hides at the bottom of the main screen comes back twice its size and cut off, because its cached picture was made at the Edge's scale while it was parked there. The companion has the dock draw again when its scale changes; this works whether the mouse may enter the Edge or not.
- **Default apps:** the file manager and terminal the Launcher opens (Nemo, Tilix…).
- **Data sources:** which network interface and which GPUs the tiles measure.
- **Diagnostics:** one page that looks at the app and its agent, the panel's three links (USB, display, picture control), touch, the desktop around it and which readings this machine has, and says for each how it stands and **what to do** when it is not right. Five states that are never mixed up: fine, note, problem, off, and not known; what could not be checked is never counted as fine. It looks when you open it or press Check again, and does not poll. *Copy report* and *Save report…* give the list as text for an issue, with your home folder, user name, computer name and network addresses taken out.
- **Earlier versions of your pages:** kept without asking, by the agent: your pages as they were before each of the last three changes, and at the end of each of the last 14 days they changed. *Settings › Earlier versions of your pages* lists them with their time and page names and restores one; what it replaces is kept too, so a restore can be undone. A page file that cannot be read is set aside and shown, never overwritten.
- **Backup:** export and import settings, pages, profiles and the pet as one JSON file. Export first shows what your widget settings hold that looks like a password, a token or a web address, then offers three kinds of file: everything, everything **without those secrets** (and without plugins' own data), or the bare layout for sharing. Import shows the sections in the file, lets you pick, and saves what you had first.
- A full **in-app Documentation** page explains every feature and how to write a plugin.

<img src="docs/screenshots/control-settings.png" alt="Settings: dashboard screen, appearance with accent colours, dashboard on the panel" width="100%">

| Default apps and backup | Documentation |
| --- | --- |
| <img src="docs/screenshots/settings-backup.png" alt="Settings › Default apps and Backup"> | <img src="docs/screenshots/control-documentation.png" alt="Documentation page"> |

More screenshots: [`docs/screenshots`](docs/screenshots/README.md).

---

## Install

**Ubuntu / Debian** (tested on Ubuntu 26.04, GNOME 50, Wayland):

```sh
git clone https://github.com/bogdancstrike/xenon-edge.git
cd xenon-edge
./install.sh
```

`install.sh` installs the build dependencies, builds the `.deb` into `build/` and installs it with apt, which also pulls in the runtime dependencies such as `ddcutil` and Qt 6. It asks for your password once: in the terminal, or in the desktop's own dialog when it was started without one (from a file manager, say). A script that runs it unattended can name a password helper in `SUDO_ASKPASS`, as `sudo` documents, and no dialog is opened. Re-run it to upgrade.

- `./install.sh --build-only` only builds the package.
- `./install.sh --no-deps` skips apt for the build dependencies.

Already have the package? `sudo apt install ./build/edgeline_*.deb`

<details>
<summary><b>If the installer stops at "interface dependencies"</b></summary>

That step downloads the interface's packages from registry.npmjs.org and Electron (about 100 MB) from github.com. When it fails, the installer names the cause under npm's own message. The one that surprises people:

**`unable to get local issuer certificate`** or **`unable to verify the first certificate`**. Node checks HTTPS against its own built-in list of certificate authorities, not the system's. On a network that re-signs HTTPS (a company proxy, some VPN and antivirus software) `curl` and `apt` work and Node does not. The installer has Node trust the system's certificates as well, so if that authority is installed on your system it now just works. If it is not, install it and run the installer again:

```sh
sudo cp your-authority.crt /usr/local/share/ca-certificates/
sudo update-ca-certificates
./install.sh
```

or name the file for one run: `NODE_EXTRA_CA_CERTS=/path/to/your-authority.pem ./install.sh`. The installer never turns certificate checks off.

Other causes it names: a connection that dropped (it tries once more by itself), a proxy that is not set (`https_proxy=http://host:port ./install.sh`), files left owned by root after a run with `sudo` (do not run the installer with `sudo`; it asks for the password itself), a full disk, and a wrong clock.

</details>

Then start **Xenon-Edge** from the app grid, or run `edgeline-ui`. The package installs udev rules that give your user (and only the active seat) access to the panel's control channel and its touch controller. If the panel does not answer straight away, replug it once.

<details>
<summary><b>Other distributions: the AppImage</b></summary>

```sh
(cd ui && npm ci)
packaging/appimage/build.sh        # needs docker; writes dist/EdgeLine-<version>-x86_64.AppImage
```

The agent inside is built on Ubuntu 22.04 (glibc 2.35) and carries its own Qt, so the file runs on distributions that do not ship the same libraries. An AppImage installs nothing, so the udev rule that lets your user reach the panel's control channel and touch controller is yours to put in place: unpack it (`./EdgeLine-*.AppImage --appimage-extract`), copy `squashfs-root/resources/udev/60-corsair-xeneon.rules` to `/etc/udev/rules.d/` and run `sudo udevadm control --reload && sudo udevadm trigger`.

On Ubuntu use the `.deb`. Ubuntu 24.04 and later do not let a program without an AppArmor profile set up the namespaces Chromium's process sandbox needs, and an AppImage cannot carry the setuid helper that is the other way. The AppImage notices this at start, says so on its error output and starts without that sandbox; `EDGELINE_REQUIRE_SANDBOX=1` makes it refuse instead. The `.deb` keeps the sandbox everywhere.

</details>

<details>
<summary><b>Build from source by hand</b></summary>

```sh
# agent (C++17, Qt 6)
cmake -S agent -B agent/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build agent/build
(cd agent/build && ctest)

# interface (Electron, Node 18+)
(cd ui && npm ci && npm test && npm start)

# package
./packaging/deb/build.sh

# does the built package start? (a throwaway home on a virtual screen; not on a desk where the app is in use)
packaging/smoke.sh /opt/edgeline/edgeline-ui /usr/bin/edgeline
```

The C++ tests use a `CHECK` macro rather than `assert`, so a Release build still verifies everything.

</details>

## Command line

The `edgeline` CLI talks to the agent, so everything is scriptable:

```sh
edgeline status                  # panel, DDC and touch at a glance
edgeline set backlight 60        # any picture value
edgeline profile save Movie      # picture profiles: list | save | apply | delete
edgeline mode toggle             # desktop <-> dashboard (what Alt+` does)
edgeline pages next              # also: prev | set <id> | list
edgeline pages menu              # the page menu on the panel
edgeline call pages.get          # any agent method, JSON in and out
edgeline watch touch.point       # stream events as JSON lines
edgeline touch --live 15         # measure real contacts under your fingers
edgeline touch doctor            # is touch healthy? one line per check, with fixes
edgeline touch record take.jsonl # record the panel; touch replay take.jsonl plays it back
```

`edgeline methods` lists every method the agent answers.

## How it is built

```mermaid
flowchart LR
  subgraph Hardware
    EDGE["XENEON EDGE<br/>2560×720"]
    MON["Other monitors"]
  end
  subgraph Agent["edgeline-agent (C++17 · Qt 6, runs as you)"]
    DDC["DDC/CI<br/>ddcutil"]
    HID["HID control<br/>hidapi"]
    TOUCH["Touch<br/>evdev · uaccess"]
    SENS["Sensors<br/>NVML · hwmon · MPRIS"]
    SYS["Desktop integrations<br/>NetworkManager · UPower · BlueZ<br/>systemd · UDisks2 · logind · PipeWire"]
    STORE["Pages · profiles<br/>rules · settings"]
  end
  subgraph UI["Electron interface"]
    CTRL["Control window"]
    DASH["Dashboard window"]
    PET["Pet window"]
    PLUG["Plugin sandbox"]
  end
  CLI["edgeline CLI"]
  EDGE <--> DDC & HID & TOUCH
  MON <--> DDC
  Agent <-- "NDJSON over a<br/>Unix socket" --> UI
  CLI <--> Agent
  PLUG --> DASH
```

- **Agent.** A small C++ service that owns the hardware: DDC/CI, the Edge's HID channel, the touch controller through evdev (with an exclusive grab only while the dashboard shows), sensors, and the stores for pages, profiles and rules. It speaks newline-delimited JSON RPC on `$XDG_RUNTIME_DIR/edgeline.sock`. Its API is one class written across `agent/src/agent/Api*.cpp`, one file per job (state answers, profiles, display, touch, sensors), and a test keeps each under 900 lines. It also keeps an energy ledger: watt-hours per day for the parts that report power, with how much of the day each figure covers (`edgeline call energy.history '{"days":7}'`).
- **Desktop integrations.** One provider per desktop service inside the agent (Qt D-Bus), exposed as `network.*`, `power.*`, `audio.*`… RPCs with `<domain>.changed` events. Widgets never touch D-Bus. The agent also exports `dev.edgeline.Ctl1` on the session bus ([docs/DBUS.md](docs/DBUS.md)).
- **Interface.** Electron: the control window, a frameless dashboard window on the panel, a transparent pet window, and sandboxed plugin frames. The main process is `ui/main.js` (windows, the agent connection, the tray) plus one file per job under `ui/main/` (plugins and their services, backup, diagnostics, launcher buttons, weather, the login entry, the Alt+` shortcut); each part is handed live views of what it needs from `main.js`, and `ui/test/main-parts.test.js` checks that what a part reads is what it is handed.
- **What it costs to run.** With the System page, a busy plugin tile, two pets and the control window open, the installed app uses 12.5 to 17.6 % of one CPU core on the desk it was measured on (it was 36.5 %); with every window hidden, 2 %. Nothing on the panel animates at the screen's rate: backgrounds, readings and pets move in a few steps a second off shared clocks. The method, the split by part and the rules for new code are in [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md); `tools/perf/` holds the two measuring tools. Load on the graphics card and power draw were not measured.
- **Specs.** Every feature is specified in [`openspec/`](openspec/changes) with acceptance criteria. `tools/spec_check.py` validates them and writes the traceability matrix.
- **Releases.** The version lives in `ui/package.json`; both packages and the agent take it from there. CI builds the `.deb` and the AppImage on every push and starts each one. A `v<version>` tag runs the same steps and prepares a draft release with both packages and their SHA-256 checksums; the notes are that version's section of [CHANGELOG.md](CHANGELOG.md). `tools/release_check.py` refuses a tag whose version, changelog or AppStream entry disagree. A draft reaches nobody until it is published by hand.

## Roadmap

Live status is in [`docs/TASKS.md`](docs/TASKS.md). Recommended improvements to what is already there: [`docs/IMPROVEMENTS.md`](docs/IMPROVEMENTS.md). The specs track what is built and what is next.

| Area | Status |
| --- | --- |
| Picture control, any monitor, auto brightness | ✅ done |
| Touch: ownership, gestures, lock zone, calibration | ✅ done (a few hardware sign-offs left) |
| Dashboard: grid and canvas editor, 328 widgets, 56 templates (5 canvas), 25 skins, 65 backgrounds | ✅ done |
| Media library: photo, GIF, video and slideshow wallpapers | ✅ done |
| iCUE parity (M7): tile pictures and glass, style strip, sensor and clock-face galleries, slideshow, video, web and YouTube tiles, four new widget categories | 🚧 in progress ([plan](docs/ICUE-RESEARCH.md)) |
| Time Tracker: time per app category, Companion shell extension | ✅ done |
| Docker Monitor plugin, Docker and Docker Host pages | ✅ done |
| Desktop control: D-Bus integrations (network, power, Bluetooth, audio, services, storage, session, GNOME, printers), 28 desktop-control widgets, System Control profile | ✅ done |
| Pages, profiles, Alt+` page menu | ✅ done |
| Plugin platform, iCUE widget compatibility | ✅ done |
| Discord, Codenotch, Launcher, Notes & Tasks plugins | ✅ done |
| Pet | ✅ done: 34 pets, 10 duos, wardrobes, a pet builder, hide and seek, friendship |
| Steam, clipboard, media center, task board plugins | 🔜 specified, not built |
| GNOME Shell companion extension | 🔜 specified |
| Agent hardening (soak tests, perf budgets), Ubuntu packaging polish | 🔜 specified |

## Contributing

Issues and pull requests are very welcome, especially:

- **Plugins and widgets.** See *Documentation › Plugins* in the app; the bundled *System Pulse* plugin is a complete example.
- **Other distributions.** Fedora, Arch and NixOS packaging.
- **Hardware reports.** Other bar displays and monitors with DDC/CI quirks.

Please run the tests before opening a PR:

```sh
(cd agent/build && ctest) && (cd ui && npm test) && python3 tools/spec_check.py
```

Commits follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`…).

⭐ If Xenon-Edge makes your Edge useful on Linux, a star helps others find it.

## Credits

- A fork of **EdgeLine** by [aabdelghani](https://github.com/aabdelghani/corsair-xeneon-edge-linux), which did the original protocol and DDC/CI work. See [PROTOCOL.md](PROTOCOL.md), [docs/TOUCH.md](docs/TOUCH.md) and [docs/HARDWARE.md](docs/HARDWARE.md) (the measured EDID, DDC/CI features and touch axes).
- Protocol facts are re-implemented from open sources; no code is copied. The HID work cross-references OpenRGB (GPL-2) and OpenLinkHub (GPL-3), which is why this project is GPL-3.0.
- The Ubuntu typeface is bundled under the Ubuntu Font Licence, and Font Awesome Free under its own terms.

Licensed under the [GPL-3.0](LICENSE). Not affiliated with or endorsed by Corsair, Discord or Anthropic.
