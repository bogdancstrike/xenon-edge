# Recommended improvements to existing features

A review of Xenon-Edge at `453879f` (2026-12-23) for Taiga #21. It covers features that already exist; ideas for
new ones are in [COMMUNITY-RESEARCH.md](COMMUNITY-RESEARCH.md), and work in progress is in [TASKS.md](TASKS.md).
Nothing here is built yet: this is a list to choose from.

**Evidence.** *Reproduced*: the app's own code was run and showed it. *Read*: found in the code, not run.
*Board*: already open in TASKS.md, and still true in the code where a file is named.
**Effort.** S: up to 2 days. M: about a week. L: more. These are estimates for one developer.

## Start with these five

| Order | Item | Why first |
|---|---|---|
| 1 | [R1](#r1-timers-that-survive-and-can-be-heard) Timers that survive and can be heard | An alarm, a timer or a planned shutdown can be lost without a word |
| 2 | [R2](#r2-http-buttons-keep-headers-on-the-approved-server) HTTP buttons keep headers on the approved server | A key can reach a server nobody approved; small fix |
| 3 | [R3](#r3-widget-search-that-finds-things) Search that finds things | 328 widgets are only useful if they can be found; small fix |
| 4 | [R4](#r4-web-tiles-that-start-with-their-last-answer-and-back-off) Web tiles: last answer at start, back off when refused | Affects every web tile, in two files |
| 5 | [R5](#r5-one-place-for-city-calendars-and-units) One place for city, calendars and units | Removes the most repeated setup work |

## Fix what lets people down

### R1. Timers that survive and can be heard

Time tiles: Timer, Alarm, Pomodoro, Stopwatch, Interval timer, Sleep timer, Shutdown timer. Effort M.

- **State is lost with the dashboard.** *Read.* Tile state is "never persisted" (`state()` in `widget-kit.js`), and
  leaving the dashboard closes its window (`closeDashboardWindow()` in `main.js`). So Alt+\` to the desktop ends a
  running timer, and cancels a planned shutdown without saying so.
- **Alarm and Timer make no sound.** *Read.* They only flash their tile, so on another page nothing is noticed.
  Pomodoro does not move to its next phase while its page is not drawn.
- **A long snooze never rings.** *Reproduced.* The alarm rings only within 30 minutes of its time, but snooze can be
  set to 60. Snoozes of 9, 20 and 29 minutes rang again; 30 and 60 did not.

Recommended: keep running timers in the main process, saved to disk; tiles only show and control them. When one ends,
ring (with a volume and an off switch), show a banner on whichever page is up, and send a desktop notification.

Done when: a timer survives Alt+\` twice and an app restart; an alarm on a hidden page is seen and heard; every
allowed snooze rings; a planned shutdown still happens, or says that it was cancelled.

### R2. HTTP buttons keep headers on the approved server

`ui/http-button.js`. Effort S. *Reproduced* with two local servers.

An approval covers one method and address, but the request follows redirects. A 307 to another server delivered the
POST and its `X-Api-Key` header there. (`Authorization` was dropped by the platform; custom headers are not.)

Recommended: stop at a redirect to another origin and ask for approval of the new address. Separately, consider asking
again when the body or headers of an approved request change on an *imported* page.

Done when: a cross-origin redirect sends nothing and names the new address; same-origin redirects still work.

### R3. Widget search that finds things

`edPalette()` in `page-dashboard.js`, `edPicker()` in `page-dashboard-context.js`, template search. Effort S.
*Reproduced* on the real registry:

| Typed | Found now | Matching every word in any order |
|---|---:|---:|
| `gpu temperature` | 2 | 6 |
| `temperature gpu` | 0 | 6 |
| `network speed` | 0 | 1 |
| `ram usage` | 0 | 0 (needs synonyms) |
| `vreme` ("weather", app in Romanian) | 0 | 0 (translated names are not searched) |

Recommended: one shared matcher for all three places that matches every word in any order, ignores accents, searches
the translated name too, and knows a short synonym list (ram/memory, bitcoin/crypto). Rank matches in the name first.
Documentation search already matches word by word (`docsMatches`). Then add Recent and Favourites to the widget list.

Done when: every row above finds the obvious widget, held by a test.

### R4. Web tiles that start with their last answer and back off

`ui/feed-store.js`, `ui/feed-http.js`. Effort S to M.

- **Nothing survives a restart.** *Read.* Answers live in memory, so starting offline gives empty tiles even though
  the tiles already know how to show old data with its age.
- **A service that refuses is asked every minute.** *Reproduced*: 30 requests in 30 minutes for one tile. The message
  says "rate limited", yet `Retry-After` is ignored; the account code (`providers/account.js`) already respects it.
- **403 is always called "rate limited"**, although it often means "not allowed". *Read.*

Recommended: save good answers to disk with a size limit, leaving out feeds that carry private data (calendars, custom
API tiles) unless the owner agrees; respect `Retry-After`, otherwise wait 1, 2, 4… minutes up to the feed's own
refresh time; word 403 on its own.

Done when: an offline start shows the last answer with its age; a 429 with `Retry-After: 600` is not asked again for
ten minutes, except by Try again.

### R5. One place for city, calendars and units

Effort M. *Read*, counted from the registry.

- 17 widgets have their own city setting: 15 default to Bucharest, Rain radar to London, one is empty. A new user
  corrects each one they use.
- All five agenda widgets have their own calendar list, so one secret address is pasted up to five times, and each copy
  is one more secret inside the pages file.
- Units are set per tile; the app-wide choice is still open. *Board.*

Recommended: Settings › My details with home city, calendars, 12/24 h and units. Tiles default to "same as Settings"
and can still differ. Tiles that were already changed keep their value.

Done when: a new page shows the right city and calendar with no tile setup, and existing pages look the same.

### R6. Alerts that work when the page is not showing

`applyAlert()` in `stage.js`. Effort M. *Read.*

A tile alert ("GPU over 85 °C for 5 s") is judged while that tile is drawn. On another page, or on the desktop, nothing
happens, and nothing records that it did.

Recommended: judge the rules in one place, on every reading. Offer per rule: tile only, panel banner, desktop
notification. Keep a short log with time, peak and duration. Build it on the same banner and sound as R1.

Done when: a rule on page A raises its banner while page B is up, once, and appears in the log.

### R7. A backup that says what it leaves out

`buildBackup()` in `ui/main/backup-ipc.js`. Effort S to M. *Read.*

Wallpapers and videos from the media library, voice notes and clipboard history are not in an export. Pages that use
the media library therefore come back without their pictures, and nothing says so: the in-app
Documentation calls the full export "All of it", and its "Not in a backup" list does not name them.

Recommended: first list what is left out, with sizes. Then offer "with media" as an archive (the 32 MiB JSON limit does
not suit videos). Voice notes and clipboard stay out unless ticked.

Done when: a page with a wallpaper looks the same after a restore on a clean profile, or the export said it would not.

## Make good features better

| # | Feature | Today | Recommended | Evidence | Effort |
|---|---|---|---|---|---|
| R8 | Clipboard shelf | Shows 60 items while up to 1,000 can be kept and the tab counts them all; no search | Load more while scrolling; search in Settings › Clipboard history, where there is a keyboard | Read: `widgets-clipboard.js` | S |
| R9 | Voice notes | The store can rename a note; the tile has no way to do it, so notes are told apart by date | Rename from the app; export a note to a folder | Read: `voice-notes.js` | S |
| R10 | Pages by app | Rules know only the app in front; picture profiles have a separate rule list of their own | Add time of day and "before a meeting" as conditions; let one rule set both page and picture profile | Read: `page-rules.js`, `ProfileRules` | M |
| R11 | Night dim, Auto brightness | Fixed clock times, wrong by hours between summer and winter | Allow "sunset − 30 min" and "sunrise", using the city from R5 | Read: `BrightnessSchedule`, `dashboard.js` | S to M |
| R12 | Page editor | One tile at a time; Duplicate stays on the same page | Select several tiles to move, delete or restyle; copy and paste tiles between pages; apply a look to many pages | Read: `editor-session.js`; bulk look also in community research | M |
| R13 | Gaming | Nothing slows down when a full-screen game runs | Pause animated backgrounds and pets and slow the web tiles while a game is full screen; measure with `tools/perf` | Read | M |
| R14 | Romanian | 198 of 328 widget names, 188 descriptions and 666 of 724 setting labels read the same as in English (some, such as brand names, rightly) | Translate names and common labels first; a test that stops the count from rising | Reproduced | M |
| R15 | Update check | `alpha.10` counts as older than `alpha.2` (text order), so a tenth pre-release would not be offered. It also asks only for GitHub's latest full release, so alpha users hear of no alphas | Compare number parts as numbers; an "include pre-releases" switch | Reproduced (ordering), read | S |
| R16 | Sensors | Temperature is one CPU sensor; the network tiles follow one interface | `temps[]` and `interfaces[]` with rates from the agent, then pickers. This also unblocks the Sensor explorer | Board; read: `SensorSource.cpp` | M |
| R17 | Device status | Six places each decide "connected" by their own rule | One status model for all of them, as planned on the board | Board | M |
| R18 | Touch and keyboard | 305 of 817 tile controls are under 48 px; the Pet page loses keyboard focus on updates | Fix the most used tiles first; patch the Pet page in place like the other pages | Board, not recounted | M |
| R19 | Docker Monitor | Polls for 90 s after its last tile has gone; no read-only mode | Stop on tile close; a read-only switch that hides start, stop, remove and prune | Board; read: `docker.js` | S |

## Before adding more

- **Finish real-finger touch testing.** Five tasks of `add-evdev-touch-ownership` wait for the panel's touch cable.
  Until then every gesture rests on a software twin. No code replaces this.
- **Bring the specs back in step.** 23 of the change folders have open tasks, and some describe things already built in
  another form (clipboard, launcher, AI monitor). Archive or rewrite those, so the open list means something.
- **Decide on CPU power.** Reading it without root needs a udev rule that relaxes a kernel protection. Recommended: an
  opt-in switch in the installer that explains the trade-off, off by default.

## Suggested batches

1. **Trust:** R2, R3, R15, R8, R9. Small, independent, one release.
2. **Never miss it:** R1, then R6 on the same banner and sound.
3. **Set up once:** R5, then R4 and R11.
4. **Daily comfort:** R12, R10, R7, R13; R14, R16 to R19 as time allows.

## How this was checked

Read: the README, the board, the performance notes, the community research, and the code named above. Run: the widget
registry with its search, translations and Alarm tile on a fake clock; the feed store on a fake clock; the HTTP button
against two local servers; the version comparison with Qt. Not done: the app was not started, nothing was tried on the
Edge itself, and no signed-in account was used. Items marked *Read* deserve a quick reproduction before work starts.
