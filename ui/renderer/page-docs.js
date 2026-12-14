// EdgeLine UI: the Documentation page. Every feature, how to set it, how to use it.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Written as data so the table of contents and the search are built from the
// same source as the text. Keep it true to the build: anything not working
// yet says so, the same rule the rest of the UI follows.
'use strict';

const DOCS = [
  {
    id: 'start', icon: 'fa-solid fa-flag-checkered', title: 'Getting started',
    blocks: [
      ['p', 'Xenon-Edge drives the Corsair Xeneon Edge (2560 × 720, 14.5″) on Linux: picture settings, a live dashboard on the panel, touch, profiles and per-app rules. Two parts work together: this window, and a small background agent (edgeline-agent) that talks to the hardware. The agent keeps running when the window is closed, so schedules and rules keep working.'],
      ['h', 'Connecting the panel'],
      ['ul', [
        'Video: one USB-C cable with DisplayPort Alt Mode, or HDMI. USB-C also carries touch and the panel\'s HID channel.',
        'The dot in the title bar and at the bottom of the sidebar turns green when the agent finds the panel over DDC/CI (“Panel connected”); amber means no panel yet or the agent is not running.',
        'If the panel shows “no panel”, see Troubleshooting below.',
      ]],
      ['h', 'Start at login'],
      ['p', 'Settings → Start on login adds an autostart entry. At login Xenon-Edge restores your last picture values and dashboard, then stays in the tray.'],
      ['p', 'Opening Xenon-Edge while it is already running (from the app menu, the dock or a terminal) always brings this window back, whether it was closed to the tray or started hidden at login.'],
      ['note', 'GNOME shows tray icons only with AppIndicator support turned on (on Ubuntu: the “Ubuntu AppIndicators” extension). Without it there is no icon in the top bar: Xenon-Edge notices, shows the window at login instead of hiding, says so in Settings → Startup and window, and offers Quit there.'],
      ['h', 'The tray'],
      ['ul', [
        'Profile: switch the running profile (the pages the panel steps through).',
        'Dashboard on panel: show or hide the dashboard on the Edge.',
        'Blank panel: turn the picture off and on (the panel stays connected).',
        'Quit Xenon-Edge: closes the window and the tray; the panel keeps its last settings.',
      ]],
    ],
  },
  {
    id: 'home', icon: 'fa-solid fa-house', title: 'Home',
    blocks: [
      ['p', 'Where Xenon-Edge opens. It shows whether everything is working and puts the common actions one click away.'],
      ['dl', [
        ['Status', 'The Edge (connector, resolution, scale), picture control (DDC/CI), touch, the dashboard, auto brightness and the agent, each green, amber or red. Anything not working says why and has a button that goes to the fix.'],
        ['Quick actions', 'Dashboard on/off, next page on the panel, edit the layout, auto brightness on/off, sound output (each click moves to the next device: speakers, monitor, headset…), mute, Do not disturb, Night light, and backlight presets (Night 15 %, Low 35 %, Day 60 %, Bright 90 %).'],
        ['This machine', 'CPU, GPU, memory, disk, network and power at a glance, live.'],
        ['Profiles', 'Switch the running profile with one click.'],
      ]],
    ],
  },
  {
    id: 'picture', icon: 'fa-solid fa-sliders', title: 'Picture',
    blocks: [
      ['p', 'Every control is built from what the panel itself reports over DDC/CI, so ranges and options are the panel\'s real ones.'],
      ['dl', [
        ['Backlight', 'The LED backlight level (VCP 0x10). The main “how bright” control.'],
        ['Brightness', 'The panel\'s separate signal brightness, set over its USB HID channel (the same control iCUE shows).'],
        ['Contrast, Sharpness', 'As reported by the panel. Sharpness on this panel goes 0–4.'],
        ['Preset', 'Colour presets from the panel: sRGB, Display Native, 5000 K … 9300 K and User 1.'],
        ['RGB gain', 'Per-channel gain. Editable only under “User 1”: every other preset drives the channels itself and would ignore a write. Locked while a measured ICC profile is bound, to keep that calibration valid.'],
        ['Input source', 'USB-C or HDMI. USB-C video is DisplayPort Alt Mode, so the panel reports it as “DisplayPort-1”; Xenon-Edge shows it as USB-C. “+5 codes” reveals the scaler\'s generic list (VGA, DVI …): the Edge has none of those sockets, and choosing one blanks the panel until you switch back.'],
        ['Blank panel', 'Turns the picture off without disconnecting the display.'],
        ['Reset to defaults', 'Runs the panel\'s own factory reset. This also resets RGB gain.'],
        ['ICC profile', 'Shows the colour profile colord has bound to the Edge. An automatic EDID profile is not a calibration and does not lock anything.'],
      ]],
      ['h', 'How to use the sliders'],
      ['ul', [
        'Drag, or click the track to jump. Values are written when you release, to keep DDC traffic low.',
        'Double-click a slider\'s knob to put it back to its default (Backlight 80 %, Contrast and Sharpness mid-range, RGB gain full, Brightness 50). Double-clicking elsewhere on the track still jumps there.',
        'The DDC log on the right shows every read and write, so you can see that a change reached the panel.',
      ]],
    ],
  },
  {
    id: 'auto-brightness', icon: 'fa-regular fa-sun', title: 'Auto brightness',
    blocks: [
      ['p', 'Dims and brightens the backlight by time of day. No camera or light sensor is used. It runs in the agent, so it works with the window closed.'],
      ['h', 'Set it up'],
      ['ol', [
        'Picture page → Auto brightness card → switch it on.',
        'Edit the points: each row is “from this time (24-hour HH:MM), backlight N %”. Use the slider for the level and × to remove a point; “+ Add point” adds one.',
        'Choose Fade: how long each change fades in before its time (instant, 15, 30, 60 or 90 minutes).',
        '“Default” restores 07:00 80 %, 18:00 60 %, 21:00 35 %, 23:00 15 %.',
      ]],
      ['p', 'The curve shows the whole day; the dot is now. Changes apply immediately.'],
      ['h', 'Manual changes'],
      ['p', 'Moving the Backlight slider (or a brightness gesture, or the CLI) pauses the schedule until its next point, so it never fights you. The card shows “Paused … resumes at HH:MM” and a “Resume now” button.'],
      ['code', 'edgeline call autoBrightness.get\nedgeline call autoBrightness.set \'{"enabled":true,"rampMin":30,"points":[{"time":"07:00","percent":80},{"time":"22:00","percent":20}]}\'\nedgeline call autoBrightness.resume'],
    ],
  },
  {
    id: 'dashboard', icon: 'fa-solid fa-gauge-high', title: 'Dashboard on the panel',
    blocks: [
      ['p', 'A live dashboard drawn on the Edge at its native 2560 × 720: clock and date, CPU and GPU with sparklines, memory, disk, network, now playing with media controls, power draw and notifications.'],
      ['h', 'Turn it on and off'],
      ['p', 'Dashboard page → the switch next to the title, the Touch page’s Desktop / Dashboard buttons, the tray’s “Dashboard on panel”, or the keyboard: Alt + ` (the key above Tab). On puts the dashboard on the Edge in front of the desktop; off gives the panel back to the desktop.'],
      ['dl', [
        ['Alt + ` (press)', 'Switches between the desktop and the dashboard.'],
        ['Alt + ` (hold)', 'Shows the page menu on the panel: big cards for the running profile’s pages, and the other profiles below. Tap a page to put it on screen, or a profile to switch to it. Pressing twice quickly does the same; a press while the menu is up closes it. It closes by itself after 9 seconds.'],
        ['Shortcut setup', 'Installed as a GNOME keyboard shortcut the first time Xenon-Edge starts. GNOME normally uses Alt + ` for “switch windows of an app”; that one moves to Super + ` only, and comes back if you turn the shortcut off in Settings.'],
        ['From a terminal', 'edgeline mode toggle, edgeline mode dashboard, edgeline mode desktop. Bind any of them to another key in GNOME Settings → Keyboard → Custom Shortcuts if you prefer.'],
      ]],
      ['note', 'GNOME ignores custom shortcuts on the lock screen, so Alt + ` works only once you are logged in.'],
      ['h', 'Pages'],
      ['p', 'The panel shows one page at a time; you can have up to 69, in up to 32 profiles. The strip at the top of the Dashboard page shows them all as live thumbnails. The page marked LIVE is the one on the panel.'],
      ['dl', [
        ['Edit a page', 'Click its thumbnail. Editing does not change what the panel shows, so you can rework a page in peace.'],
        ['Right-click a page', 'Edit, Show on panel, Rename, Duplicate, Add to profile…, Move left or right, Export skin and Delete. Add to profile lists every profile with a tick where the page already is: click one to add the page or take it out (a profile keeps at least one page), or make a new profile with just this page. The context-menu key or Shift+F10 opens the same menu from the keyboard.'],
        ['Deploy it', 'Show on panel (or double-click the thumbnail) makes it the panel’s page. On the panel, swipe sideways with two or three fingers to flip through the running profile’s pages (fingers moving left show the next one; the page follows your fingers and slides into place); dots at the bottom show where you are. See Panel gestures for the full list. The tray menu’s Page submenu, Home’s Next page, Page Up / Page Down here and `edgeline pages next|prev|set <id>` do the same.'],
        ['Input lock', 'Stops the desktop mouse from pressing anything on the panel while the dashboard is up, so a pointer that drifts onto the Edge cannot change a page or press a button. Touch keeps working. Turn it on for every page in Settings → Dashboard on the panel, or per page in the editor (Default / On / Off). The pointer can still move onto the panel; keeping it out entirely needs the GNOME companion, which is not built yet.'],
        ['New page', 'The “New page” card opens the gallery: 56 ready-made pages, a blank grid or a blank canvas. The chips along the top filter by group (Everyday, Work, Music, Play, Machine, Desktop control, Calm, Canvas, each with its count); the search box finds a template by name, widget or plugin (try “spotify” or “slack”). Badges under a template name the plugins it uses. Canvas pages (marked Canvas) lay see-through tiles over a colour background. A template is copied, so change anything.'],
        ['Pages with plugins', 'Music Lounge (Spotify), YouTube Music, Slack HQ, Coding & AI (Codenotch), Game Night and Discord Focus (Discord), Docker and Docker Host, and Kitchen, Productivity, Planner, Deep Work and Meeting (Notes & Tasks). A page that needs an account or a program says so at the start of its description. A plugin that needs an account shows its setup steps on the tile and in the editor until it is connected.'],
        ['Pages to leave on, pages to show', 'A page that stays on screen all day (Command Center, System Monitor, the work pages) carries no tile that redraws many times a second, so it costs almost nothing. Aquarium, Studio, Zen and Poster move all the time and use more of the processor: they are pages to show, and Aquarium says so in its description.'],
        ['Rename, reorder, copy, delete', 'Name field under the preview; the arrows, copy and bin buttons next to Show on panel. Delete asks for a second click, and the last page cannot be deleted.'],
        ['Flip while editing', 'Page Up / Page Down.'],
        ['Fold the strip', 'Fold, at the end of the strip’s header, leaves one row: the page’s name, previous and next, a menu of every page, and Show on panel. Pages opens the strip again. A window less than 720 px high starts folded; after that your choice is remembered.'],
      ]],
      ['h', 'Widgets'],
      ['p', '328 built-in widgets in fourteen groups, plus every plugin\'s tiles: Time & date (26: a Clock face with fifteen faces, from neon and nixie tubes to three analog dials, each with seconds, 12/24 hours, a time zone and a day panel on wide tiles; also your calendars: next meeting with Join, agenda, day timeline, week ahead, free time), System (41: also sensor cards: a Sensor list, a Sensor pair and a Sensor chart with lowest and highest; Power, which shows the draw of what you pick and says what kind of number it is: the CPU package, one GPU or all of them, CPU and GPU added up (each of those measured or added up from sensors), an estimate of the whole PC (the sensors plus the watts you set for everything that has none, over your power supply\'s efficiency; on a tall tile every part gets its own row and the ones you set are marked), a wall meter you point it at, which is the only real whole-PC measurement, or the battery\'s rate on a laptop; Energy cost, an estimate that turns watts into kWh and money today, this month and by month end at your tariff: the agent counts the measured energy of the CPU and the graphics cards whenever it runs (not only while the panel is on), the tile adds the watts you set for the rest of the machine over that same time, keeps measured and estimated apart and says how much of the day the figure covers; Cooling health, which learns your idle temperature when the machine is clean (120 idle minutes; it says how many it has) and tells you when it is time to dust it; and Fan speed comparison: how fast the fans spin against their top speed and what is making them spin (no sound is measured)), Media & alerts (22: also the Audio visualizer, which hears what your speakers play (or the microphone) and draws it as one of 23 effects in five families: bars, retro hardware (a car radio, a hi-fi equaliser, VU meters, an oscilloscope, a spectrogram), lines, circles and neon; swipe the tile to change effect, tap it for the gallery, or let it change every few minutes or with each track. It listens through PipeWire only while the tile is on screen and keeps nothing; Video and Slideshow from your media library, YouTube (a video, playlist or live stream, muted unless you turn the sound on), synced lyrics, internet radio, podcasts, sleep sounds, and the Status pill: the most important live thing in one pill, with toasts that fade), Controls (16: also the HTTP button, which sends one web request you wrote: a webhook, a smart plug, a home server. Each method and address is allowed once here in the Xenon-Edge window under Widget settings, so a page imported from someone else cannot send requests on its own), Desktop control (28: also the Clipboard shelf: what you copied, newest first (text, links, rich text and pictures); tap a card to copy it again, hold it (or right-click) for plain text, a star or delete; History and Favourites tabs and kind filters. It is off until you turn it on in the tile or in Settings › Clipboard history, where you also choose how many copies and for how long it remembers, which apps it never keeps copies from, and type favourites of your own. Everything stays on this PC; passwords, keys, tokens and anything a password manager marks as secret are never kept. Device batteries, the charge of your wireless mouse, headset, keyboard and controller with the low ones first; a Window switcher: your open windows with app icons; tap to bring one forward, then maximise, snap left or right, send to the next screen, minimise or close it), Notes & info (22: also Voice notes: tap the microphone, say it, tap again to keep it; the notes are listed newest first with play, a bar to seek and delete (it asks first). It records only while you are recording, ten minutes at most, and keeps the notes on this PC; Week weather, up to ten days with ranges on one scale, rain, wind or UV, sunrise and sunset), Tools & fun (25: also a Doodle pad with eight inks, three brushes, an eraser, undo and three pages that stay drawn; a Teleprompter that scrolls your script at your reading pace with the current line lit; living scenes you can touch: rain on glass that follows the weather and clears where you wipe, an aquarium whose fish come to eat where you tap, a lava lamp you can drag and warm), Web & feeds (34: also an Art gallery, a public-domain masterpiece from the Art Institute of Chicago in a gilded, black or white frame; a Speed test (download, upload, ping, jitter, loss, and what the connection is good for); a Web page tile, any site zoomed to fit and refreshed on a timer; live scores, league tables, Formula 1, news, rain radar, TV tonight, books, xkcd), AI (18: also Ollama, model prices, a VRAM planner, an agent launcher), Software engineering (21: also Stack Overflow, uptime, regex, semver, colours, IDs, HTTP codes, Docker tags, and your own data: API value, API list, Prometheus), Finance & markets (19: quotes, watchlist, movers, portfolio, metals, budget, bills, savings, loans), Health & wellbeing (17: eye rest, move and stretch breaks, breathing, meditation, water, sleep, mood, caffeine, meds, steps, weight, gratitude, screen breaks, wind-down), Gaming (18: live FPS and lows from MangoHud with a debrief after, play log, break reminder, your Steam, Heroic and Lutris games as covers to tap and play, continue playing, patch notes, free games and deals, release radar, Dota 2, the Helldivers 2 war, the Lichess puzzle, five letters, minesweeper, stacker, blackjack, a life counter, a D&D initiative tracker) and Space & science (21: ISS map and passes, people in space, planets tonight, a sky dome, the lunar month, dark sky, day length, meteors, eclipses, aurora, space weather, the solar cycle, the Sun now, asteroid flybys, Mars, exoplanets, element of the day, constants, light travel time, the Voyagers). Each group shows its count in the palette.'],
      ['p', 'Readings say what they are. A number added up from several sensors or estimated carries a small tag (ADDED UP, ESTIMATE; SUM and EST where room is short), as on the Power tile. When the agent stops sending, every sensor tile dims and shows “no reading for 12 s” instead of leaving the last number up as if it were live. A reading this computer does not have says so with the reason (for example that Linux lets only root read the CPU\'s energy counter) rather than showing 0. The Health light and System health say how many of their checks have a reading (“4 of 6”), list every check with its value and state on a tall tile, and are green only when every check has a reading and is normal. Network speed is in bits (kbit/s, Mbit/s, Gbit/s, in steps of a thousand); disk rates and sizes are in bytes in steps of 1024 (MiB/s, GiB). Dates and times follow the language chosen in the app. Disk I/O follows the busiest disk, one disk you pick, or all of them added up; Fans follows the fastest fan or one you pick; a disk or fan that is gone says so. The agent reports one network interface (chosen in Settings › Sources) and one CPU temperature, so those tiles have no picker of their own.'],
      ['p', 'Every tile uses its space: text is sized from the room it has (a short quote on a big tile is big), lists share the tile\'s height and grow with it, a list never shows a row cut in half, large numbers fill their tile with the last minute drawn faintly behind them, and a tile with nothing to show says so in the middle with its icon. No text is ever smaller than 12 px.'],
      ['p', 'Counters, scoreboards, habits, water and goals keep their numbers with the page, so they survive a restart. Web widgets need no account: Xenon-Edge fetches only the named sources (Open-Meteo, Frankfurter, CoinGecko, GitHub, Hacker News, Wikipedia, icanhazdadjoke, NASA) and caches each answer for minutes to hours; the only thing sent is what you typed into the widget, such as a city or a repository name.'],
      ['ol', [
        'Find a widget in the list (search, or pick a group; the number in brackets is how many it holds).',
        'Drag it onto the preview where you want it, or right-click the preview and choose Add widget here. A click on a widget in the list opens its settings instead: one already on the page is selected (click again for the next one), and one that is not can be set up first and then added with those settings.',
        'Drag the tile to move it; drag an edge or corner handle to resize it.',
        'With the tile selected, change its Widget settings and its Personalization (background, opacity, accent and text colour, corner radius, border) on the right.',
        'Personalization › Picture: a photo, GIF or short clip from your media library behind any tile, with darkness and blur. Clips play muted, loop, and keep playing as the tile updates.',
        'Style tab (under the preview; the Style button at the top of the tile\'s settings opens it): the selected tile\'s family drawn live at its own shape, for example all twenty clocks and clock faces for a clock, or gauge, graph, number, chart and pair for a reading. Tap one to swap the tile in place: same spot and size, your colours and the settings both widgets share are kept. Use the arrows when there are more than fit; Ctrl+Z undoes a swap.',
        'On the panel, tap a tile anywhere that is not one of its own buttons and it opens full screen: the same widget at the largest size it supports, magnified to fit, with a rail beside it that holds Close and the widget’s own settings as filters: its choices (a clock’s face, a forecast’s units, a list’s order) as chips or a stepper, and its on/off settings (seconds, a history line) as switches. The filters are for that look only; closing puts the tile back as you set it up. Tap beside the tile, the × or Escape to close. A tile that uses every tap itself (a die that rolls, a launcher, a plugin’s buttons) opens from hold › the full-screen button.',
        'A sensor tile (CPU, GPU, memory, temperatures, network, disks, power, fans, or a gauge, graph or number set to a reading) opens its chart first: the value now, a large chart of the last 2 minutes, hour or day with the peak marked, its lowest, average and highest, and tabs for related readings. The chart has a button for the tile’s full-screen view, and that view has a History button back to the chart. Tap outside, the ×, swipe down or Escape to close; the chart closes by itself after 90 s. Turn both off in Settings › Dashboard on the panel.',
        'Alert (under Personalization): any tile can watch one reading (CPU, GPU temperature, memory, disk, network, power, fans...) and light up when it goes above or below a line, at once or only after 5 s, 30 s or 2 min. Show it as a red ring, a pulsing ring, or Red alert, which frames the whole panel in red. A badge on the tile names the reading; it clears once the reading is a little back on the safe side, so it never flickers.',
      ]],
      ['dl', [
        ['Settings panel', 'The selected tile’s settings stay beside the preview while you edit and scroll on their own, so a tile and its settings are on screen together even in the smallest window. Drag the line between the preview and the panel to change its width, or focus the line and use the arrow keys; double-click for the usual width. The width is remembered.'],
        ['Zoom', 'The − and + buttons above the preview, Ctrl + wheel over it, or Ctrl + Plus, Ctrl + Minus and Ctrl + 0: Fit, or 50 % to 300 %. A zoomed preview scrolls; drag an empty spot, or anywhere with the middle button, to pan. Moving and resizing tiles work the same at every zoom.'],
        ['Focus mode', 'The last button of the bar above the preview, or Ctrl + Shift + F, hides the sidebar and the page’s header so the editor has the whole window. Exit focus, or Esc, brings them back.'],
        ['Saved or not', 'There is no Save button: every change is sent to the agent as you make it. The pill above the preview says Saving…, then Saved and where the page stands: on the panel, the panel’s page while the dashboard is off, or not on the panel. If a change does not get through it says Not saved with the reason and a Retry button, and the page stays as it was.'],
        ['Keyboard', 'Click the preview, or Tab to it, then: arrows move the selected tile one cell, Shift + arrows resize it, Ctrl + arrows select the next tile that way, Enter goes to its settings, Delete removes it, Ctrl + D duplicates it, Esc deselects, Ctrl + Z / Ctrl + Shift + Z undo and redo (60 steps). A move that would leave the page or cover another tile is refused, with a message that says why.'],
        ['Sizes', 'S, M, L and XL presets under Size; every widget has a smallest size it still reads well at.'],
        ['Weather', 'Uses Open-Meteo. Only the city name you type is sent, no account or key; results are kept 15 minutes.'],
        ['Launcher', 'See “Launcher” below.'],
      ]],
      ['h', 'Launcher'],
      ['p', 'A tile of buttons that start things. Select the tile, and its buttons are listed under Widget settings: click one to edit it, use the arrows to reorder, ✕ to remove, and the chips underneath to add more.'],
      ['dl', [
        ['App', 'Any installed app (the list comes from your .desktop files, including Flatpak and Snap). Its own icon is used. Two entries at the top, File manager and Terminal, start whichever you picked in Settings › Default apps.'],
        ['Website', 'An address, opened in your default browser or a browser you choose. The site’s own icon is fetched from the site itself (never through a third-party icon service) and kept for a month.'],
        ['Script', 'Choose a file: an executable, or a .sh or .py script. Optional arguments; “Show in a terminal” opens it in your terminal and waits for Enter at the end.'],
        ['Command', 'A command line, run with sh -c, e.g. “code ~/projects/site”.'],
        ['Multi-launch', 'One button that starts several apps, sites, scripts or commands in order, with a pause between them (400 ms by default). Good for “start my work setup”.'],
        ['Folder', 'A button that opens more buttons in place, with a back arrow. Its icon shows a preview of what is inside.'],
        ['Xenon-Edge action', 'Back to desktop, next / previous page, play/pause and tracks, brighter / dimmer, clear notifications.'],
        ['Import saved sites', 'Reads bookmarks from Chrome, Chromium, Brave, Edge, Vivaldi and Firefox (including Snap and Flatpak). Search, tick the ones you want, and add them here or as a folder.'],
      ]],
      ['p', 'Each button can have its own label, icon (automatic, a symbol, an emoji or a picture) and colour. The tile has a title, layout (grid, one row, list, dock), columns, button style (tiles, glass, outline, icons only, coloured), icon shape and size, labels below, beside or hidden, and a flash when tapped.'],
      ['note', 'Safety: scripts, commands and multi-launches need a second tap on the panel (turn that off per tile if you prefer). A script or command runs only after it has been approved on this computer: choosing a file or typing a command in Xenon-Edge approves it; one that arrived inside an imported page shows a shield and an Approve button until you check it.'],
      ['h', 'Grid or canvas'],
      ['p', 'Each page has a Layout, chosen next to its skin.'],
      ['dl', [
        ['Grid', 'Tiles snap to cells (16 × 6 by default; 4 to 16 columns, 4 to 8 rows) with even gutters, and can never overlap. The quickest way to a tidy page.'],
        ['Canvas', 'Place and size tiles freely, to the pixel, anywhere on the 2560 × 720 panel. Tiles may overlap: Front / Back (or [ and ]) change which is on top. Smart guides line a tile up with the panel’s edges and centre and with other tiles; Snap sets the step (8 to 64 px); hold Alt while dragging to place freely. The inspector shows exact X, Y, W and H in panel pixels.'],
      ]],
      ['note', 'Switching a page to Canvas keeps every tile where it was. Switching back to Grid fits tiles to the nearest cells; any that overlap and cannot fit are listed first, and Undo brings them back.'],
      ['h', 'Look'],
      ['dl', [
        ['Skins', '24 presets, dark ones first: Night, Ember, Ocean, Neon, OLED black, Midnight, Forest, Slate, Rose, Cyber, Mocha, Fjord, Grape, Terminal, Gold; light: Daylight, Porcelain, Sage, Paper, Linen, Mint, Sky, Lavender, Peach. Custom takes four colours (ground, card, text, accent) and works out the rest, fixing any label that would be too faint to read. Plugin tiles repaint in the page’s skin too.'],
        ['Cards', 'Solid, Glass (frosted, best over a picture or colour block), Outline, Raised (a soft shadow), Neon (a glow in the accent colour) or Flat.'],
        ['Corners, spacing, font, text size', 'Rounded, Sharp or Soft corners; Tight, Normal or Airy gaps between tiles; Default, Ubuntu, Serif or Mono; text from 85% to 130%. These apply to every tile on the page.'],
        ['Background', '65 backgrounds behind the tiles, in two sets: Static (still colour, gradient and texture grounds) and Animated (38 that move slowly: aurora, nebula, synthwave, waves, starfield, snowfall, fireflies, bokeh, code rain and more). Thumbnails move when you point at them. Pick a speed and how much to dim it. Solid cards cover most of it: the Glass cards switch lets it show through. Settings › Dashboard on the panel › Animated backgrounds can keep them still on battery or always; they also stop while the dashboard is hidden or Reduce motion is on.'],
        ['Your own picture or video', 'At the top of the Background tab. Add photos, GIFs or short videos (JPG, PNG, WebP, AVIF, GIF, MP4, WebM, MOV, up to 500 MB each); they are copied into Xenon-Edge’s media library (~/.config/edgeline/media), so moving the originals later changes nothing. Tap one for a still wallpaper, several for a slideshow that cross-fades in the order you picked them, every 10 seconds to 15 minutes. Fill or show the whole picture, dim and blur it, and turn on a slow drift. Videos play muted and loop. A drawn background chosen as well becomes a light overlay on the picture. Glass cards turn on with the first picture. Right-click a file in the library to remove it; “Open the library folder” shows the files.'],
        ['Accent', 'Skin keeps the skin\'s own accent. Custom gives the whole page one of your own: drag the rainbow slider for the hue and the grey one for lighter or darker. Every tile follows it, plugins included, and the preview changes while you drag.'],
        ['Per tile', 'Personalization overrides the skin for one tile.'],
        ['GPU and network sources', 'Settings › Data sources: which graphics card(s) the GPU widgets read (NVIDIA through NVML, AMD from amdgpu) and which network interface the network widgets follow.'],
      ]],
    ],
  },
  {
    id: 'discord', icon: 'fa-brands fa-discord', title: 'Discord on the panel',
    blocks: [
      ['p', 'The Discord Command Center plugin puts your call, servers and channels on the panel. It talks to the Discord desktop app on this computer (deb, snap or Flatpak) through Discord\'s local RPC, so Discord has to be running.'],
      ['h', 'Setting it up (once)'],
      ['ol', [
        'In the Discord Developer Portal create an application (or use yours) and copy its Application ID.',
        'Under OAuth2 › Redirects add http://localhost:47850/api/discord/callback, then press Reset Secret and copy the Client Secret.',
        'In Xenon-Edge open Plugins › Discord Command Center › Set up, paste both and press Save. The secret goes into your keyring.',
        'Press Connect Discord (here or on the tile) and approve the prompt that opens inside Discord. The login is kept, encrypted, and refreshed on its own.',
      ]],
      ['p', 'Discord only allows this for the application\'s owner and the accounts listed under App Testers in the portal.'],
      ['h', 'Using it'],
      ['dl', [
        ['Call', 'Everyone in your voice channel, with a green ring while they talk, mute and deafen badges, camera and stream markers, and a call timer. Tap someone to set their volume (0 to 200%) or mute them only for you.'],
        ['Buttons', 'Mute, Deafen, Voice settings (microphone and output device, volumes, noise suppression) and Leave. Leave asks for a second tap unless you turn that off.'],
        ['Servers and channels', 'Pick a server on the left rail. Voice channels show who is in them before you join; tap Join. Tap a text channel to read it on the panel (or open it in Discord, if you prefer). The star keeps a channel under Favourites.'],
        ['Messages', 'The bell lists the mentions and DMs Discord notified you about since Xenon-Edge connected; new ones pop up on the tile. Tap one to open it in Discord.'],
      ]],
      ['h', 'Eight widgets'],
      ['dl', [
        ['Command Center', 'Everything at once, as described above. It adapts to its size.'],
        ['Voice call', 'Just the people in your call, as big as the tile allows. Its control bar is optional (Settings › Call).'],
        ['Now speaking', 'A spotlight on whoever is talking, readable across the room, up to three at once. When it goes quiet the last voice stays, dimmed, with how long ago. A strip of everyone in the call sits below.'],
        ['Voice controls', 'Big Mute, Deafen and Leave buttons, and the microphone and output volume sliders, noise suppression and your ping.'],
        ['Quick join', 'Voice channels as tiles, with the avatars of who is inside. Pick a server or Favourites at the top; tap a tile to join, the star to keep it.'],
        ['Messages', 'Your mentions and DMs, with mark as read and clear.'],
        ['Channel view', 'One text channel, live. Pick it from your favourites or any server at the top.'],
        ['Call status', 'A one-line bar: who is in the call, the timer, mute, deafen and leave.'],
      ]],
      ['h', 'Making it yours'],
      ['p', 'In the Dashboard inspector: Standard or Compact style, call-first or chat-first, which panes to show, people as cards, avatars or a list, themes (panel skin, Midnight, Graphite, Blurple, Aurora and Nebula animated, Light, or your own gradient), accent and speaking colours, see-through panels, text size, avatar shape, timer, ping, pop-up time, and hiding message text. Sample data shows a pretend call, to try looks without being in one.'],
      ['p', 'The tile adapts to its size: a one-line bar at small sizes (who is in the call, mute, deafen, leave), tabs for Call, Channels and Chat at medium, and side-by-side panes at large and full width.'],
      ['h', 'What Discord does not allow'],
      ['p', 'Discord\'s local RPC cannot send messages, turn on the camera, share the screen, play soundboard sounds or list your friends, so the plugin does not pretend to. The unread count only covers notifications since Xenon-Edge connected. If another app controls Discord\'s voice settings, the buttons say so instead of failing quietly.'],
    ],
  },
  {
    id: 'music', icon: 'fa-solid fa-music', title: 'Spotify and YouTube Music',
    blocks: [
      ['p', 'Two music players for the panel: cover art, a seek bar you can tap or drag, play, skip, shuffle, repeat and volume. They follow the player on this computer through MPRIS, so there is nothing to set up for playback: start Spotify (the app or open.spotify.com) or YouTube Music (music.youtube.com or the desktop app) and the tile follows it. Each tile controls its own player, even when several play at once.'],
      ['h', 'Signing in (optional)'],
      ['p', 'Select the tile in the Dashboard editor (Account) or open Plugins › Spotify or YouTube Music, and press Sign in with Spotify or Sign in with Google. Your browser opens the service\'s own sign-in page; sign in there and press Allow, and the card shows your name and picture a moment later. Your password never passes through Xenon-Edge: the browser hands back a one-time code to a small server on this computer (127.0.0.1), and only the resulting sign-in is kept, encrypted in your keyring. Sign out removes it here and tells the service.'],
      ['dl', [
        ['Spotify', 'A heart to like the song; on a big tile, Up next and your playlists (tap to play) and a chip with the device that plays (tap to move playback). Spotify allows starting playlists, skipping in the queue and moving playback only for Premium accounts; liking works on Free.'],
        ['YouTube Music', 'Like and dislike (a second tap takes it back) and your playlists (tap one to open it in YouTube Music), in a browser tab as well as the desktop app. The song is matched by its address when the player gives one, else by one search for artist and title.'],
        ['YouTube Music desktop app', 'With Pear Desktop, turn on its API Server plugin, tap Connect to the app on the tile and choose Allow in the app: the tile adds the queue (tap a song to play it). Choose in the settings whether to follow the app, a browser tab, or both.'],
      ]],
      ['h', 'If the button is greyed out'],
      ['p', 'Then this build has no app registration built in for that service, and you add your own once under “Use your own … app” on the same card. Spotify: create an app in the Spotify Developer Dashboard with the Redirect URI http://127.0.0.1:43821/callback and Web API ticked, and paste its Client ID (no secret). Google: in the Google Cloud console turn on the YouTube Data API v3, set up the Google Auth Platform as External and create a Desktop app client, and paste its Client ID and secret (Google treats a desktop app\'s secret as public). Spotify lets a developer app serve five listed users and needs its owner to have Premium; a Google app left in Testing signs you out after 7 days, so publish it.'],
      ['h', 'Making them yours'],
      ['p', 'Background (blurred cover art, the brand colour, or the panel skin), cover shape (rounded, square, circle, or a spinning vinyl), accent, text size, dancing bars, and which buttons show. The layout follows the tile: a strip, a square, a card, a tall column, or a wide card with the extras pane.'],
    ],
  },
  {
    id: 'slack', icon: 'fa-brands fa-slack', title: 'Slack',
    blocks: [
      ['p', 'Your Slack status and messages at a touch: one-tap status presets, away or active, pause notifications for a while, your latest mentions and unread direct messages. Tapping one opens it in Slack.'],
      ['h', 'Signing in'],
      ['p', 'Select the Slack tile in the Dashboard editor (Account) or open Plugins › Slack, and press Sign in with Slack. Your browser opens Slack: pick the workspace and press Allow. Slack hands out a sign-in that renews itself every 12 hours; after 30 days without Xenon-Edge running it runs out and you sign in again. Sign out also revokes it at Slack. Some workspaces need an admin to approve new apps.'],
      ['h', 'If the button is greyed out'],
      ['ol', [
        'This build has no Slack app built in: open “Use your own Slack app” on the card and press Create the Slack app. Slack opens with everything filled in; pick your workspace and press Create.',
        'Copy the Client ID from the app\'s Basic Information page (App Credentials), paste it and press Save.',
        'Press Sign in with Slack.',
      ]],
      ['p', 'An app made the old way still works: paste its User OAuth Token (xoxp-…) under “Or paste a User OAuth Token instead”. Such a token does not renew itself.'],
      ['h', 'Using it'],
      ['dl', [
        ['Status', 'Tap a preset, or your status line for the full list with "clear after". Edit the presets in the settings, one per line: :emoji_code: | text | minutes.'],
        ['Away and pause', 'Active/Away switches your presence. Pause stops notifications for the times you choose (30 min, 1 h, 2 h by default) and shows what is left.'],
        ['Mentions and messages', 'The latest mentions with channel and text, and direct messages with unread counts. At strip size, tap the counts to see them.'],
      ]],
    ],
  },
  {
    id: 'codenotch', icon: 'fa-solid fa-robot', title: 'Codenotch: AI usage on the panel',
    blocks: [
      ['p', 'The Codenotch plugin is the Codenotch GNOME extension on the Edge: a ring per AI tool showing how much of its allowance is used, your live coding sessions with auto-continue, and the clock, weather and system widgets. It is drawn by Codenotch\'s own renderer, so the panel and the notch on your main screen look the same.'],
      ['h', 'Where the numbers come from'],
      ['p', 'Only from the Codenotch worker, the same program the extension runs. When Codenotch is installed (the codenotch .deb) Xenon-Edge uses that worker, so both share one settings file and one cache. Without it, Xenon-Edge runs its own copy of the worker. Tools you switch off are never read: their sign-ins are left alone. A figure the worker does not have shows as a dash, never as 0%, and an old reading says how old it is.'],
      ['h', 'Adding it'],
      ['ol', [
        'Open Dashboard, press Add widget and pick Codenotch under Plugins (or start from the Coding & AI page template).',
        'Resize it: the tile picks its own layout from its size.',
        'Tap the gear on the notch (or press and hold anywhere on the tile) for Codenotch\'s settings.',
      ]],
      ['h', 'Layouts'],
      ['dl', [
        ['Notch', 'The extension\'s black notch: rings, then widgets, then the gear. Tap a ring for its card: every allowance with its reset time, and the sessions. Tap a widget for its details.'],
        ['Notch and cards', 'The notch on top and the chosen tool\'s card laid across the tile under it. Tap another ring to switch; a short bar marks which ring the card belongs to. This is what a large tile uses.'],
        ['Cards only', 'A card per tool, in a grid that fits the tile.'],
        ['One big ring', 'A single tool, the most used one or the one you choose, for small tiles.'],
      ]],
      ['h', 'Sessions and auto-continue'],
      ['p', 'Each running Claude Code, Codex or other agent session is listed under its tool, marked working or waiting. A session started in tmux can auto-continue: when its limit resets, Codenotch nudges it to carry on. Flip the switch on the card; the line under it says when the next nudge is due.'],
      ['h', 'Settings'],
      ['p', 'The sheet behind the gear changes Codenotch itself, so the extension sees every change and its changes show up here: which tools are on, which widgets sit on the notch, the weather place (search for it by name), 24-hour clock and seconds, showing what is left instead of what is used, the run-out forecast, stepped colours, and where a ring turns orange and red.'],
      ['p', 'The tile\'s own look is in its Dashboard inspector: layout, which tool the big ring shows, widgets on or off, size, notch position (hanging from the top, centred, or standing on the bottom), background, text contrast, the weekly ring, the time-left arc, animations, tap cards and how long they stay open. Sample data shows pretend accounts, for trying looks or taking screenshots.'],
    ],
  },
  {
    id: 'notes', icon: 'fa-solid fa-note-sticky', title: 'Notes & Tasks: to-dos, notes and sticky notes',
    blocks: [
      ['p', 'A to-do list, a notebook and a sticky-note board for the panel, kept on this computer: no account, nothing sent anywhere. Everything works with a finger; a built-in keyboard pops up when you type.'],
      ['h', 'Adding it'],
      ['ol', [
        'Open Dashboard, press Add widget and pick Notes & Tasks under Productivity (or start from the Productivity page template).',
        'In its inspector, choose what it shows: all three as tabs, or only Tasks, Notes or the Board. A big Board next to a Tasks tile works well.',
        'Give tiles the same Notebook name to share one set of tasks and notes; a different name starts a separate notebook (Work, Home, a project).',
      ]],
      ['h', 'Tasks'],
      ['ul', [
        'Tap + to add a task: type it, pick a priority (Low, Medium, High) and a due day (Today, Tomorrow, Next week), then Save, or press the keyboard\'s return key.',
        'Tap the circle to tick a task off; it moves to Completed. Tap it again to bring it back. Tap the text to edit or delete it.',
        'Lists: the chips under the tabs. Tap one to switch, tap the selected one to rename, recolour or delete it, tap + for a new list.',
        'Clear removes the list\'s completed tasks (tap twice, unless you turn the question off). Anything deleted or cleared can be brought back with Undo for five seconds.',
        'Sort as added, priority first or due date first. Overdue days are red, today is in the accent colour.',
      ]],
      ['h', 'Notes'],
      ['p', 'Tap + for a note with a title and text. Pick a colour and pin the ones that should stay first; the rest are newest first. Tap a note to edit it. Empty notes are thrown away on Save.'],
      ['h', 'Sticky board'],
      ['ul', [
        'Tap + for a sticky note; it lands where there is room, in the next colour (or always the colour you set).',
        'Drag a note to move it, drag its bottom-right corner to resize it, tap it to write on it or change its colour and text size.',
        'Drop a note on the bin that appears while dragging to delete it (Undo brings it back).',
      ]],
      ['h', 'The touch keyboard'],
      ['ul', [
        'QWERTY, QWERTZ or AZERTY (set in the tile\'s inspector). ?123 and #+= for numbers and symbols.',
        'Hold a letter for its accents, then slide onto one and lift: a for ă â, i for î, s for ș, t for ț, and more for French, German and Spanish.',
        'Shift capitalises one letter; tap it twice for caps lock. Sentences start with a capital by themselves.',
        'Done hides the keyboard so you can reach the colour and date options; the keyboard button in the sheet brings it back. With a keyboard plugged in, or in the editor\'s preview, just type (Tab moves between fields, Ctrl+Enter saves, Esc cancels).',
      ]],
    ],
  },
  {
    id: 'portrait', icon: 'fa-solid fa-mobile-screen', title: 'Portrait: the Edge turned upright',
    blocks: [
      ['p', 'Mount the Edge upright and turn it in GNOME: Settings › Displays › pick the XENEON EDGE › Orientation (Portrait Left or Portrait Right). The dashboard notices within a second or two.'],
      ['dl', [
        ['Pages', 'Every page is laid out again for the tall panel: tiles keep their reading order (left to right becomes top to bottom) and roughly their size, narrow ones pair up side by side, and the page fills the screen. A canvas page keeps tiles laid over a colour block together.'],
        ['Touch', 'Touch turns with the screen, the same way GNOME turns it in Desktop mode, so a tap lands under your finger.'],
        ['Your own portrait layout', 'In the Dashboard editor choose View › Portrait (it opens there on its own while the Edge is turned). Move or resize a tile and the page keeps that portrait layout; its landscape layout does not change. Automatic forgets it again. Widgets added in the Portrait view also get a place on the landscape layout.'],
        ['Fixed orientation', 'Settings › Dashboard on the panel › Orientation: Automatic follows the screen; Landscape or Portrait fixes it, for example for a dashboard in a window.'],
      ]],
      ['p', 'Widgets and plugins are told the size of their tile, so they pick a layout that fits it (the music players and Slack have a tall layout of their own). A widget that did not fit anywhere is listed in the editor as "did not fit"; give it room in the Portrait view or remove another tile.'],
    ],
  },
  {
    id: 'time-tracker', icon: 'fa-solid fa-hourglass-half', title: 'Time Tracker',
    blocks: [
      ['p', 'The Time Tracker widget shows where your day goes: the time each app has focus, sorted into Development, Browsers, Games, Communication, Design and Other. Add it from the Notes & info category, or start from the Screen Time page template.'],
      ['h', 'What it shows'],
      ['ul', [
        'Today as a donut with the time per category, and the week as one stacked bar per day.',
        'Top apps today, and the app in focus right now with how long it has had focus.',
        'An optional daily goal: hours of one category (or all screen time) with a progress bar; on the week chart it is a dashed line.',
        'Small tiles show just the ring; larger ones add the legend, the week and the apps. Show in the tile\'s settings fixes one view.',
      ]],
      ['h', 'How time is counted'],
      ['ul', [
        'Only while you are at the machine: nothing is added while the screen is locked.',
        'After five minutes without a key press or mouse move, the time since the last input is taken back, so a video left playing does not count as work.',
        'Only app names are kept, never window titles: 60 days in ~/.local/share/edgeline/activity.json. edgeline call activity.reset clears it.',
      ]],
      ['h', 'Your own categories'],
      ['p', 'In the tile\'s settings, add one line per app under Your categories, for example obsidian = dev or spotify = other. The left side is any part of the app\'s name or id; the right side is dev, browser, games, comms, design or other.'],
      ['h', 'The Companion extension'],
      ['p', 'On GNOME Wayland apps cannot see which window has focus. The package installs a small GNOME Shell extension, Xenon-Edge Companion, that tells the agent which app is in front (never what is in it). Press See all apps or Turn on in the tile; GNOME starts a newly installed extension at your next login. Until then only XWayland apps are counted.'],
    ],
  },
  {
    id: 'docker', icon: 'fa-brands fa-docker', title: 'Docker Monitor',
    blocks: [
      ['p', 'The Docker Monitor plugin shows and runs your Docker host from the panel. Add it from the Plugins category of the palette, or start from the Docker Host page template (one big Docker Monitor with CPU, memory, GPU, network and disk tiles) or Docker (four Docker tiles: overview, containers, Compose and health checks, with CPU, RAM and GPU).'],
      ['h', 'The five tabs'],
      ['dl', [
        ['Overview', 'Daemon version, containers by state (running, stopped, paused, unhealthy), images, a security score, host CPU and memory with Docker\'s share, Docker\'s disk use, the last hour of CPU, the busiest containers and recent events. Tap a number to jump to that list.'],
        ['Containers', 'Every container with live CPU, memory (against its limit), network and uptime. Filter by running, stopped or problems; sort by CPU, memory or name. Tap one for its sheet: Start, Stop, Restart, Pause, Resume, gauges, a CPU line, its command, ports, networks, mounts, environment names (never values) and its checks.'],
        ['Compose', 'Projects found from Compose labels, with their services, CPU and memory; Up, Restart and Stop for the whole project, and the project\'s logs with each line marked by service.'],
        ['Storage', 'Disk use by images, containers, volumes and build cache, and what can be reclaimed. Images with size, tags and use, Pull to update one, remove dangling or all unused; volumes with size and who mounts them; networks with their subnet and containers.'],
        ['Diagnostics', 'Health and security checks (privileged, root, Docker socket mounted, host network or PID, ports on all interfaces, no limits, no health check, unhealthy, restarts, out of memory), daemon events, alerts, and history charts for CPU, memory and network plus restarts and uptime.'],
      ]],
      ['h', 'Logs'],
      ['p', 'Logs opens from a container or a Compose project: live follow (pause it to read), All, Warnings + errors or Errors, a search box that highlights matches, and Save, which writes the lines to your Downloads folder.'],
      ['h', 'Alerts'],
      ['ul', [
        'A crash (an exit other than a normal stop), an out-of-memory kill, a failing health check, or CPU or memory above the limits set in the tile\'s settings raises an alert, once per container and cause in ten minutes.',
        'With Crashes and alerts as panel notifications on, they also appear as notifications.',
        'docker stop, docker kill and docker rm -f are not crashes.',
      ]],
      ['h', 'Safety and access'],
      ['ul', [
        'Stop, Restart and removing images need a second tap within four seconds.',
        'The plugin reads the daemon through /var/run/docker.sock (or DOCKER_HOST if it is a unix:// socket). Your user needs to be in the docker group; otherwise the tile says so.',
        'It only polls while a Docker tile is shown, and stops a minute and a half after.',
        'Looks: nine skins (Harbor blue, Black for OLED panels, Graphite, Night, Abyss teal, Violet, Terminal green, Light, or the panel\'s own), an accent colour and text size. Sample data shows a made-up host for trying them.',
      ]],
    ],
  },
  {
    id: 'desktop', icon: 'fa-solid fa-house-laptop', title: 'Desktop control (Wi-Fi, audio, power, services…)',
    blocks: [
      ['p', 'The panel can run your Linux desktop: the agent reads and controls the desktop\'s own services (NetworkManager, UPower, power profiles, Bluetooth, systemd, disks, the session, GNOME\'s settings, PipeWire, CUPS). Add the tiles from the Desktop control category, or the whole System Control profile from the Profiles page.'],
      ['h', 'Ready-made pages'],
      ['dl', [
        ['Quick Settings', 'A GNOME-style control center, the volume mixer, the panel\'s brightness, Night Light and the power buttons.'],
        ['Network Hub', 'The connection with its live traffic, a speed test, data used this month, Wi-Fi networks to join, VPN switches and Bluetooth devices.'],
        ['Audio Desk', 'Every app\'s volume, the output and microphone to use, a big mic mute and what is playing.'],
        ['Sysadmin', 'systemd services to restart, one health light, disks and USB drives, who is logged in, the network addresses and the printers.'],
        ['Power & Session', 'Battery or AC power, the power profile, lock to power-off, and the notification center.'],
        ['Windows & Clipboard', 'Your open windows to bring forward or snap (needs the Xenon-Edge Companion extension), what you copied lately, one-tap desktop scenes, the volume and your wireless devices\' batteries.'],
      ]],
      ['h', 'Using them'],
      ['ul', [
        'Tap a switch or a quick-settings button to toggle it. Drag a slider with a finger or the mouse, or tap where you want it.',
        'Wi-Fi joins saved networks and open ones with a tap; a new secured network needs its password once in GNOME\'s settings.',
        'Suspend, log out, restart, power off, and stopping or restarting a service ask for a second tap within four seconds ("tap again").',
        'Anything that needs a system password (a system service, mounting a disk) shows the usual password dialog on the desktop.',
        'A tile whose service is missing says so, for example "Bluetooth unavailable: the Bluetooth service is not running".',
        'In the editor the tiles show your real readings, but taps in the preview never change anything.',
      ]],
      ['h', 'Scripts and other apps'],
      ['p', 'Xenon-Edge has its own D-Bus service, dev.edgeline.Ctl1 on the session bus: show or hide the dashboard, go to a page, set the brightness, post a notification to the panel, follow page changes. The same desktop readings are on the command line: edgeline call network.getStatus, edgeline call power.setProfile \'{"profile":"balanced"}\'. The full reference is docs/DBUS.md in the repository.'],
    ],
  },
  {
    id: 'monitors', icon: 'fa-solid fa-display', title: 'Without a XENEON EDGE (ordinary monitors)',
    blocks: [
      ['p', 'Everything except the Edge\'s own touch works on any setup. With no Edge connected, the dashboard opens as a normal window on your main screen; Settings › Dashboard screen chooses something else.'],
      ['h', 'Where the dashboard goes'],
      ['dl', [
        ['Automatic', 'The XENEON EDGE when it is connected, filling it; otherwise a window on the main screen.'],
        ['Whole screen', 'Any monitor, for example a small bar display (1920×480, 1920×720…) or a second monitor. The dashboard covers it and stays on top.'],
        ['Strip at the bottom or top', 'A band of the panel\'s proportions (32:9) across a monitor\'s full width; at the bottom it sits above the taskbar.'],
        ['A window', 'A normal window with a title bar: move it, resize it, put it on any screen. It remembers where you left it; it can be kept above other windows.'],
      ]],
      ['p', 'On a screen that is not 32:9 the dashboard keeps its proportions and is centred, so tiles never stretch. Alt+` shows and hides it wherever it is. The mouse works on it as usual; on the Edge, touch belongs to it while it shows.'],
      ['h', 'Picture control on any monitor'],
      ['p', 'The Picture page drives any monitor that speaks DDC/CI (most do; it may need switching on in the monitor\'s own menu). With several, the Monitor card chooses which one: brightness, contrast, colour presets, RGB gain, input, auto brightness and profiles act on that monitor. Automatic means the Edge when connected, else the first monitor found.'],
      ['h', 'The pet'],
      ['p', 'It lives on the dashboard\'s screen by default, or on the main screen, or any screen you pick on the Pet page.'],
    ],
  },
  {
    id: 'pet', icon: 'fa-solid fa-paw', title: 'Pet: a companion on your dashboard',
    blocks: [
      ['p', 'A little character that lives along the bottom of the dashboard. It walks around, naps, dances, gets bored, sulks when you poke it too much, watches your mouse and reacts to what your computer is doing. It only takes taps and clicks on itself: the tiles around it work as usual.'],
      ['h', 'The characters'],
      ['dl', [
        ['Mochi ♀', 'A round tabby cat. Special move: Pounce, a huge leap across the screen.'],
        ['Momo ♀', 'A shy, bouncy bunny. Special move: Super hop, sky-high in a ring of stars.'],
        ['Yuki ♀', 'A kitsune fox with a huge fluffy tail. Special move: Foxfire, blue spirit flames.'],
        ['Kenta ♂', 'A shiba swordsman with a katana on his back. Special move: Iai slash.'],
        ['Kage ♂', 'A red panda ninja. Special move: Smoke vanish, gone and back somewhere else.'],
        ['Ember ♂', 'A baby dragon with flappy wings. Special move: Fire breath.'],
        ['Luna ♀', 'An owl witch and a night owl: naps in the afternoon, wide awake at night. Special move: Colour spell.'],
        ['Pixel ♂', 'A hyper hamster hacker with a headset. Rarely tired. Special move: Turbo zoomies.'],
        ['Boba ♀', 'An axolotl pop idol who sings all the time. Special move: Live concert, with a spotlight.'],
        ['Taro ♂', 'A tanuki trickster with a magic leaf. Special move: Leaf disguise, turns into another pet for a while.'],
        ['Mira ♀', 'A vain unicorn who poses a lot. Special move: Rainbow leap.'],
        ['Sora ♂', 'A dramatic penguin emperor, easily offended. Special move: Belly slide.'],
        ['Nyx ♀', 'A goth bat; another night owl. Special move: Night flight.'],
        ['Chomp ♂', 'A land shark who is always hungry. Special move: Big chomp (it eats the ball if it is close).'],
        ['Bao ♀', 'A panda who thinks about bamboo all day; always hungry. Special move: Panda roll.'],
        ['Kero ♂', 'A laid-back frog DJ who jumps like a real frog. Special move: Fly snack, with his tongue.'],
        ['Coco ♀', 'A poodle starlet with pearls. Struts. Special move: Catwalk, under camera flashes.'],
        ['Bella ♀', 'A black cat femme fatale. Sways. Special move: Blown kiss, the panel fills with hearts.'],
        ['Sakura ♀', 'A three-tailed kitsune shrine maiden. Glides. Special move: Sakura storm.'],
        ['Hana ♀', 'A neko magical idol with a wand. Skips. Special move: Magical transformation.'],
        ['Vivi ♀', 'A fox-girl supermodel with endless hair and an evening gown. Struts. Special move: Runway, under a spotlight and flashes.'],
        ['Bog ♂', 'A photographer and software engineer in a navy shirt. Photo sessions, snapshots, codes, tests in prod, rubber-duck debugging, coffee. Ten signature moves, 14 outfits (hoodies included). Special: Hotfix.'],
        ['Mia ♀', 'A dentist, model and dancer with long ombré hair. Checks your smile, poses for the camera and dances. Ten signature moves, 40 outfits. Special: Dance floor.'],
        ['Ava ♀', 'A fitness coach with a high blonde ponytail. Special: Yoga flow.'],
        ['Sofia ♀', 'A fashion creator with long dark waves and big hoops. Special: Fit check.'],
        ['Elena ♀', 'A travel vlogger with beach waves and freckles. Special: Wanderlust.'],
        ['Chloe ♀', 'A beauty artist with a platinum bob and pearls. Special: Glow up.'],
        ['Yuna ♀', 'A dance idol with black hair and blunt bangs. Special: K-pop routine.'],
        ['Isabella ♀', 'A singer with big auburn curls and a red gown. Special: Serenade.'],
        ['Leo ♂', 'A streamer in a black hoodie. Special: Clutch play.'],
        ['Marco ♂', 'A bearded chef. Special: Chef\'s kiss.'],
        ['Alex ♂', 'A skater with curls and a backwards cap. Special: Kickflip.'],
        ['Noah ♂', 'A musician with a bun, a goatee and glasses. Special: Guitar solo.'],
        ['Bruno ♂', 'A corgi photographer in a beret, camera always ready. Special move: Photo burst.'],
      ]],
      ['h', 'Walks and signature moves'],
      ['p', 'Every pet walks its own way (prance, march, hop, sneak, glide, fly, scurry, bounce, waddle, strut, sway, skip, stomp, trot): Ember, Luna and Nyx fly, Kero and Momo hop, Kage sneaks. Each also has three to seven signature moves it plays now and then on its own: Kage throws shuriken, Ember breathes fire, Kenta spins and slashes his katana, Hana and Luna cast spells, Bruno takes photos, Coco flips her hair. The Pet page lists them; tap one to see it. Bog and Mia have the most. Bog flies his drone (it circles overhead and takes a photo from above), deploys from his laptop (most days the rocket flies, some days it comes back down and he fixes it forward) and stretches his back after too long at the keyboard. Mia turns a triple pirouette into an arabesque, leaps a grand jeté across the panel, and checks her smile in a hand mirror. A pet leans away from the move it played last, so it does not repeat itself.'],
      ['h', 'Duos'],
      ['p', 'Two pets on the panel at once, each living its own life. Every so often the duo acts out one of its scenes together (ten or more per duo): they walk up to each other, face each other and talk, pose and photograph, duel, dance, play tag, take a selfie, high-five. Choose a duo on the Pet page; tap a scene there to start it now. Duos: Photo shoot (Bog & Mia), Runway (Bruno & Vivi), Dojo sparring (Kenta & Kage), Idol & fan (Boba & Pixel), Fox sisters (Sakura & Yuki), Diva-off (Mira & Coco), Dragon & witch (Ember & Luna), Snack attack (Bao & Chomp), Club night (Kero & Bella), Studio session (Noah & Isabella). Every duo has 30 or more conversations of its own (Bog & Mia have 70) and can act out any of the 27 scenes when you ask, not only its own. They notice each other too: when one gets the camera out the other poses, Mia’s dentist coat makes Bog nervous, a dance gets joined or filmed, a tantrum gets comforted; bring them close together by dragging and they are happy to see each other. Sometimes Mia changes into her version of Bog’s outfit and tells him they match.'],
      ['p', 'Bog and Mia have eight more scenes of their own. A high five at the top of a jump. A slow dance that ends in a dip. Hide and seek, one counting with eyes shut while the other hides at the edge. A gift, set down in a box and opened. A small quarrel: backs turned, each sneaking a look, then one comes over to make up. Some scenes need a reason: stargazing only at night, one pair of earbuds between them only while music plays (they say the track when the player gives one), and one fanning the other only when the machine runs hot.'],
      ['p', 'The two keep a relationship, from Keeping their distance to Inseparable, shown on the Pet page. What they do together raises it, a quarrel lowers it and making up gives more back. It changes what they do: the closer they are, the more often they stroll over to each other and the more they dance, hug and give gifts; a kiss gets one back; when you throw one, the other comes to check on them. After a quarrel that was cut short they are not speaking: no applause for each other, a cold shoulder when they meet, and the next scene is most likely making up. Each glances at the other when the other starts something.'],
      ['h', 'Right-click'],
      ['p', 'Right-click a pet card for Preview (a turntable window), its moves and outfits, Customize, its duos, and for your own pets Edit in the builder, Export and Remove. Right-click a duo for every scene, a surprise scene, or a preview of either character.'],
      ['h', 'Make it yours: the turntable'],
      ['p', 'The preview at the top of Make it yours shows your pet on its own. Drag it to turn it around (it keeps spinning a little when you let go), choose Front, three-quarter, Side or Back, turn on the slow spin, zoom with the wheel or the slider, double-click to reset. Try each of its moves, its special, emotes and outfits there: nothing changes on the panel.'],
      ['h', 'The pet builder'],
      ['p', 'Create your own opens the builder: a person you put together like a game character. Basics (name, who they are, body, a line about them, special move, walk), Hair (style, fringe or beard, colour, or any colour with the dropper), Face (eyes, lips, earrings, freckles, beauty mark, glasses), Skin & colours, Outfit (what they wear first and how often they change), Moves (3 to 10 signature moves), Personality (playful, lazy, grumpy, chatty, speed) and Voice (their own lines, several separated by |). The turntable on the left updates as you go. Surprise me rolls a random person. Save to my pets, or Save & put on the panel. Start from any pet with right-click › Make my own from this: people keep their whole look, others lend their moves and personality. Export shares it as a .edgepet file; built pets are drawn from known parts only, so the file carries no drawing and nothing else.'],
      ['h', 'Life together'],
      ['dl', [
        ['Desk buddy', 'Reminders from your pet to drink water, stretch and rest your eyes (choose how often, or off; the play button tries one now), and a Pomodoro companion: it tells you when to take a break and when to get back to it. Nothing is said during quiet hours.'],
        ['Moments', 'Good morning and lunch greetings, Friday evening (weekend!), late-night nudges to go to bed, Christmas, New Year, Halloween, Valentine\'s, 1 March, snow in December, its birthday and milestones of days together. Each at most once a day.'],
        ['Photo booth', 'Take a photo: everyone on the panel looks at the camera and poses, and the panel with your pets is saved with a caption in Pictures › Xenon-Edge. Click a thumbnail to show it in its folder.'],
        ['Trophies', 'Sixteen to win by playing together: treats, petting, catching the ball, throwing, hide and seek, naps, specials, tricks, pokes and time together.'],
      ]],
      ['h', 'Make your own pet'],
      ['p', 'A pet is one .edgepet file (JSON). Import it on the Pet page (Import pet…); Export saves any custom pet back to a file. The drawing is an SVG fragment on a 120 × 120 box, feet at y ≈ 110. It is cleaned on import to plain shapes: no scripts, links, images, styles that load anything, or event handlers.'],
      ['p', 'Name the parts with classes so the engine can animate them: pet-body, pet-head, pet-legL, pet-legR, pet-armL, pet-armR, pet-tail, pet-earL, pet-earR (the last five are optional). Colour with the classes c1, c2, c3 (the palette) and ink. Helpers fill in the face: {{eyes:lx,rx,y,rx,ry}}, {{brows:lx,rx,y}}, {{cheeks:lx,rx,y,r}} and {{mouth:x,y}}; with them the pet blinks, looks around, frowns and talks like the built-in ones.'],
      ['code', '{\n  "format": "edgepet/1",\n  "id": "pip", "name": "Pip", "kind": "Chick", "gender": "m",\n  "gait": "hop",                                  // prance march hop sneak glide fly scurry bounce waddle strut sway skip stomp trot\n  "special": "superhop",                          // any built-in special\n  "moves": ["salute", "peace", "twirl"],          // 3 to 7 signature moves\n  "traits": { "playful": 80, "lazy": 20, "grumpy": 10, "chatty": 60, "speed": 110 },\n  "palettes": [{ "id": "sun", "label": "Sunny", "c1": "#FFD23F", "c2": "#FFF3B0", "c3": "#FF8C42" }],\n  "svg": "<g class=\\"pet-body\\"><ellipse cx=\\"60\\" cy=\\"88\\" rx=\\"24\\" ry=\\"20\\" class=\\"c1\\"/></g><g class=\\"pet-head\\"><circle cx=\\"60\\" cy=\\"50\\" r=\\"22\\" class=\\"c1\\"/>{{eyes:52,68,48,4,5}}{{mouth:60,60}}</g> …",\n  "lines": { "hello": ["Peep!"], "special": ["Up, up!"] }\n}'],
      ['p', 'A complete example ships in the repository: docs/examples/pip.edgepet.'],
      ['p', 'Each pet comes with its own personality. Picking a pet sets the sliders to it; the “<name>’s own” quick mood puts them back.'],
      ['h', 'Playing with it'],
      ['dl', [
        ['Tap', 'A poke. It jumps and squeaks. A run of pokes makes it cross: steam, a stomp, then it walks off to sulk in a corner.'],
        ['Hold', 'Rest a finger on it for a moment: it leans into your hand and stays for as long as you hold. Asleep, it is tucked in and sleeps on.'],
        ['Rub', 'Back and forth over its head is a pat: eyes shut, hearts, and it forgives you. Lower down it tickles: it wriggles, and after enough of it hops away. In a duo the other one comes over for a pat too.'],
        ['Lift', 'Pull it up or away to pick it up and carry it. Put it down gently and it thanks you; let go fast and it tumbles through the air, bonks the top of the screen and lands dizzy (or grumpy). Thrown straight up it may land on its feet. If you throw it a lot it asks you to go easy.'],
        ['Double tap', 'Its special move.'],
        ['Treat and Ball', 'On the Pet page. It runs to a treat and munches it; it chases the ball and kicks it around.'],
        ['Trick', 'A backflip, a pose, a spin or its special move.'],
        ['Hide & seek', 'It vanishes and hides half off one edge of the panel. Tap it to find it; it counts how often you have.'],
        ['Zoomies and Sing', 'Flat-out laps across the screen, or a song with notes.'],
      ]],
      ['h', 'What it does on its own'],
      ['p', 'Besides walking, napping and dancing, it gets the zoomies, trips over nothing, sneezes, gets hiccups after eating, peeks in from the edge of the screen, scratches, meditates, sings, does backflips and poses. When it is very cross it throws a tantrum on its back. Now and then it sleepwalks a few steps.'],
      ['h', 'Friendship'],
      ['p', 'Petting, treats, games, hide and seek, tricks and days together raise your friendship level, from Strangers to Inseparable. The Pet page shows it in hearts.'],
      ['h', 'What it notices'],
      ['ul', [
        'The mouse: its eyes follow the cursor and a playful pet walks over to see. Moving the mouse fast right at it startles it.',
        'Music: when a player starts playing, it dances; when the track changes it may nod along.',
        'Heat: when the CPU or the graphics card passes the temperature you set, it sweats and fans itself.',
        'A busy machine: after the CPU has been flat out for a while it remarks on it. A new notification makes it look up (when the app is watching notifications); it never reads what the notification says.',
        'You: a touch on the panel or the cursor over it means you are there. It remembers which hours you usually come by, greets you after a long gap, says so when you are early or late, and comes to expect what you do with it most (a pat, a treat, the ball). This memory is a few counters in the pet’s own saved state on this PC; nothing is sent anywhere, and it never guesses anything about you beyond those counts.',
        'Nobody there: with no touch for a while and nothing to do it stands still between breaths, so the panel has nothing to redraw. While the pet window is hidden or the panel is switched off, nothing runs at all. The pet is drawn in steps, not at the full rate of the screen: 15 a second while it walks or performs, 24 in the air or in your hand, 5 while it only breathes or sleeps. Its window is as large as the panel and each step has all of it drawn again, so this is what keeps the pet cheap. Reduce motion in Settings (or in the system) turns off the idle motion, the eased poses and the little effects; it still walks and speaks.',
        'The time: in its sleeping hours it yawns and goes to bed, with z\'s, until morning or until you wake it.',
        'Being left alone: energy, tummy and fun slowly run down, so it gets sleepy, hungry or bored, and tells you.',
      ]],
      ['h', 'Making it yours'],
      ['p', 'On the Pet page: pick the character, give it a name, choose one of five colour sets or your own three colours, an accessory (bow, flower, crown, party hat, glasses, headphones, scarf), its size and speech bubble size. Personality sliders set how playful, lazy, grumpy and chatty it is, with quick moods (Sleepy, Hyper, Tsundere, Chill). Behaviour switches turn bubbles, effects, cursor following, picking up, special moves, music and heat reactions and night sleep on or off.'],
      ['p', 'Where it lives: on the dashboard only. It comes out when the dashboard opens and goes home in Desktop mode, so it never covers your desktop. The switch at the top of the page turns it off; its mood and counters are kept for next time.'],
    ],
  },
  {
    id: 'plugins', icon: 'fa-solid fa-puzzle-piece', title: 'Plugins and iCUE widgets',
    blocks: [
      ['p', 'Plugins add widgets to the panel. Each one runs in its own sandbox: it cannot reach the network, your files or other plugins except through what you allow, and a plugin that hangs cannot freeze the panel.'],
      ['h', 'Importing'],
      ['ol', [
        'Open Plugins in the sidebar (or Import plugin in the Dashboard\'s widget list).',
        'Drop a file or folder on the import box, or use Choose a file… / Choose a folder…. Accepted: .edgeplugin packages, iCUE .icuewidget files, a .zip of either, or a plugin folder.',
        'A sheet shows what the plugin is and every permission it asks for, each with a checkbox. Untick what you do not want to allow, then Install.',
        'The plugin appears in the Dashboard\'s widget list under Plugins (n). Drag it onto a page like any widget; its settings show in the inspector.',
      ]],
      ['p', 'Importing a newer version of an installed plugin updates it; tiles and their settings are kept.'],
      ['h', 'Permissions'],
      ['dl', [
        ['Read …', 'Live data: sensors, what is playing, notifications, busiest processes, panel pages, picture settings.'],
        ['Control … / Switch …', 'Actions on your behalf: playback, page on the panel, picture, notifications, profiles, mode.'],
        ['Connect to …', 'A web service (one domain, optionally one port). Requests go through Xenon-Edge, never from the tile directly.'],
        ['Store a secret', 'A token kept encrypted with your keyring. The plugin can set, test and clear it, never read it back; Xenon-Edge adds it to requests for the plugin.'],
        ['Keep data', 'Its own storage per tile (1 MB, or up to 50 MB if asked).'],
      ]],
      ['p', 'On the Plugins page, Permissions lists what each plugin may do: Revoke takes effect on its next request, Allow grants it. The switch turns a plugin off everywhere; Log shows its errors and anything it tried and was refused. Plugins that ship with Xenon-Edge can be turned off but not removed.'],
      ['h', 'iCUE widgets'],
      ['p', 'Widgets made for Corsair iCUE (the .icuewidget files of the Xeneon Edge widget store, or your own) run unchanged. Xenon-Edge gives them what iCUE would: their settings (as a form in the inspector, grouped like in iCUE), tr() translations, localStorage, and the Sensors and Media data providers, fed from Xenon-Edge\'s own sensors and MPRIS.'],
      ['ul', [
        'The import sheet lists the providers a widget needs and which exist on Linux. Others (FPS, Stream Deck, …) report themselves as unavailable, so the widget shows its own fallback.',
        'A widget\'s url permissions (for example a companion service on localhost) are honoured as in iCUE. Widgets that depend on a Windows-only helper show their own "offline" state.',
        'Sensor settings list Xenon-Edge\'s sensors: CPU package temperature, loads, GPU temperature, power, clock and fan, memory and disk.',
      ]],
      ['h', 'When a plugin misbehaves'],
      ['p', 'If a plugin stops responding for five seconds, its tile shows "not responding" with Reload and Turn off plugin. The other tiles keep working: every plugin runs in its own process.'],
    ],
  },
  {
    id: 'plugin-dev', icon: 'fa-solid fa-code', title: 'Writing a plugin',
    blocks: [
      ['p', 'A plugin is a folder with a manifest.json and an HTML page. The page draws its tile however it likes (HTML, CSS, canvas, SVG) and gets everything else from window.edgeline. No build step and nothing to install.'],
      ['h', 'Five-minute start'],
      ['code', 'edgeline-plugin new ~/my-plugin --name "My Plugin"\nedgeline-plugin dev ~/my-plugin'],
      ['ol', [
        'new writes a working template (a CPU meter) with manifest.json, index.html, main.js, style.css and icon.svg.',
        'dev links the folder into Xenon-Edge. Open Plugins, allow its permission once, then add it to a page from the Dashboard\'s widget list.',
        'Edit and save: its tiles reload within a second. edgeline-plugin dev --off <id> removes the link.',
        'edgeline-plugin validate checks the manifest and finds bridge calls your permissions do not cover; pack makes a .edgeplugin to share.',
      ]],
      ['p', 'The System Pulse example ships with Xenon-Edge (Plugins page) and is a complete plugin to copy.'],
      ['h', 'manifest.json'],
      ['code', '{\n  "id": "com.example.weather",      // a-z 0-9 . -, unique\n  "name": "Weather", "version": "1.0.0", "api": "1",\n  "author": "You", "description": "…", "category": "info",\n  "entry": "index.html", "icon": "icon.svg",\n  "size": { "min": [2, 2], "def": [4, 2], "max": [16, 6] },   // grid cells\n  "props": [\n    { "key": "city", "label": "City", "type": "text", "default": "Bucharest" },\n    { "key": "units", "label": "Units", "type": "select", "options": [["c", "Celsius"], ["f", "Fahrenheit"]], "default": "c" }\n  ],\n  "permissions": [\n    { "type": "url", "domain": "api.open-meteo.com" },\n    { "type": "topic", "name": "sensors" }\n  ]\n}'],
      ['dl', [
        ['props types', 'bool, select (options as [value, label] pairs), number and range (min, max, step, unit), text, textarea, color, image, sensor. Optional group puts settings under a heading. Keys starting with _ are reserved for tile looks.'],
        ['size', 'Smallest, default and largest size in grid cells (16 × 6 on a full page). Canvas pages scale it.'],
        ['category', 'system, media, productivity, social, gaming, dev, tools, info, controls or time.'],
        ['widgets', 'Optional: more than one widget from the same plugin (up to 16). Each is {"id", "name", "description", "icon", "size", "props", "defaults"}: props lists which of the plugin\'s settings that widget shows, defaults overrides their values. Every widget gets its own palette entry ("plugin:<id>#<widget id>") and the page receives props.view = the widget id, so one page can draw them all. Discord, Spotify and Docker work this way.'],
      ]],
      ['h', 'window.edgeline'],
      ['dl', [
        ['edgeline.ready(cb)', 'Runs cb once the host has connected (also returns a promise).'],
        ['props() / onProps(cb)', 'The tile\'s settings; cb runs at start and on every change in the editor.'],
        ['subscribe(topic, cb)', 'Live data, about once a second. Returns an unsubscribe function. Topics: sensors, media, notifications, processes, pages, display. Needs a topic permission.'],
        ['call(action, params)', 'media.control {action: playpause|next|previous}, pages.activate {id} or {step}, ddc.set {code, value}, notifications.clear, profiles.apply {name}, mode.toggle {mode}. Needs an action permission. Returns a promise.'],
        ['system.<domain>', 'The desktop, for network, power, bluetooth, audio, services, storage, session, desktop and printers: status() reads it once, watch(cb) follows it live (returns an unsubscribe function), and any of the domain\'s actions by name runs it, e.g. edgeline.system.network.setWifiEnabled({enabled: false}) or edgeline.system.audio.setVolume({target: "output", percent: 30}). The state and the actions are the agent\'s, listed in docs/DBUS.md. Reading needs {"type": "topic", "name": "system.network"}; changing needs {"type": "action", "name": "system.network.control"}. Every call is checked again in the main process; refused ones are logged.'],
        ['fetch(url, init)', 'HTTP(S) through Xenon-Edge: {method, headers, body, secret}. Resolves {status, headers, body}; 2 MB cap, 15 s timeout. With secret: "name", Xenon-Edge adds Authorization: Bearer <secret> (or secretHeader / secretFormat).'],
        ['storage.get/set/del/keys', 'Key-value storage, any JSON value. Per tile, or shared by every tile of the plugin with "storage": {"scope": "plugin"} in the manifest.'],
        ['storage.onChange(cb)', 'Runs cb({key}) when the stored data changed in another window or tile (the editor\'s preview and the panel share it). key is null when everything was replaced.'],
        ['secrets.set/has/clear', 'Store a token in the keyring. There is no get.'],
        ['theme() / onTheme(cb)', 'The panel\'s colours: bg, card, text, text2, accent, line, muted, track, font. Also set as CSS variables --edgeline-<name>.'],
        ['slot() / onSlot(cb)', 'Tile size: w and h in panel pixels, cols, rows, size S/M/L/XL, orientation.'],
        ['visible(), isPreview()', 'Whether the tile is shown, and whether it is the editor\'s preview (do not act in a preview).'],
        ['toast(msg), openExternal(url), log(level, msg)', 'A short message on the tile; open a web page after the user confirms; write to the plugin\'s log.'],
      ]],
      ['p', 'Touch: on the panel a finger on your tile arrives as ordinary mouse and pointer events (press, move, release, click), one finger at a time, so write for the mouse and use pointer events for drags. The panel window never takes keyboard focus, so a plugin that needs typing brings its own touch keyboard (see the Notes & Tasks plugin\'s keyboard.js).'],
      ['p', 'For the panel\'s look, link edgeline-plugin://kit/edgeline.css: it sets the font and colours from the theme and has .el-kicker, .el-value, .el-muted and .el-btn (touch-sized).'],
      ['h', 'Sandbox rules'],
      ['ul', [
        'No direct network: fetch, WebSocket, WebRTC, remote images and fonts are blocked. Use edgeline.fetch with a url permission.',
        'No access to the window around it, to other plugins, to cookies or to files outside its own folder; window.open is replaced by openExternal.',
        'localStorage is not available to Xenon-Edge plugins (it is emulated for iCUE widgets); use edgeline.storage.',
        'At most 50 requests a second per tile. Errors and refused requests appear in the plugin\'s log.',
      ]],
      ['h', 'Porting an iCUE widget'],
      ['p', 'Usually nothing to do: import the .icuewidget or its folder. Its x-icue-property meta tags become settings, x-icue-groups become headings, and plugins.Sensorsdataprovider, Mediadataprovider and Notificationsprovider (the number of notifications waiting) work as in iCUE. To go further, add edgeline.* calls; Xenon-Edge sets window.edgeline in iCUE widgets too.'],
    ],
  },
  {
    id: 'gestures', icon: 'fa-solid fa-hand', title: 'Panel gestures',
    blocks: [
      ['p', 'With the dashboard on the panel, Xenon-Edge owns touch and understands these gestures. They work the same with a mouse where a mouse makes sense (clicks, the quick settings button, Escape).'],
      ['dl', [
        ['Tap', 'Presses a button, switch or tile: everything that a click does with the mouse. A short pulse shows where the tap landed.'],
        ['Drag a slider', 'Volume, brightness and every other slider follow your finger; the value is applied as you move and once more when you let go.'],
        ['Scroll inside a plugin', 'One finger dragged up or down in a plugin tile (Discord channels and messages, Notes, Docker logs…) scrolls it, as on a phone.'],
        ['Two- or three-finger swipe left / right', 'Next / previous page of the running profile. The page follows your fingers while they move; let go past about an eighth of the width (or flick) and it slides on to the next page, otherwise it springs back.'],
        ['Swipe in from the left edge', 'Back: the page you were on before (like a phone’s back gesture). Start within a finger’s width of the left edge. A small arrow appears and turns orange once letting go will go back.'],
        ['Swipe in from the right edge', 'Forward: undoes a Back.'],
        ['Swipe down from the top edge', 'Opens quick settings (the control center). Start anywhere along the top edge, corners included, and pull down; the sheet follows your finger and opens once it is about half way.'],
        ['Hold a tile', 'Arranges the page right there on the glass. Tiles stand still with a dashed outline. Drag one to a free spot (the outline where it lands turns red where it cannot go) or onto a tile of the same size to swap the two. The − on a tile hides it from the panel; its place stays as a faint slot, and one tap on the slot or on its name in the bar at the bottom brings it back. The button on a tile’s other corner opens it full screen (the way in for tiles that use every tap themselves). Every change is saved at once, so the editor in the Xenon-Edge window shows it too. Done, Escape or 30 seconds untouched ends it. Not on plugin tiles (their own long presses come first), and off with Settings → Dashboard on the panel → Hold a tile to arrange.'],
        ['Swipe up on quick settings', 'Closes it. Tapping outside the sheet, the chevron, or pressing Escape does the same.'],
        ['Alt + `', 'From the keyboard, anywhere: a short press switches between Desktop and Dashboard; holding it shows the page menu on the panel.'],
      ]],
      ['h', 'Quick settings'],
      ['p', 'The control center has four tabs; switching tabs never closes it.'],
      ['dl', [
        ['Controls', 'Wi-Fi, Bluetooth, Do Not Disturb, Night Light, microphone and power mode switches; volume and brightness sliders; the sound output device; Back to desktop and Lock.'],
        ['Media', 'What is playing, with cover, progress (drag it to seek where the player allows), previous / play-pause / next, shuffle and repeat; system and player volume; a chip per player when several are open.'],
        ['Dashboards', 'The running profile’s pages (tap one to show it), every enabled profile (tap to run it), previous / next page and Edit pages, which opens the Dashboard editor in the Xenon-Edge window.'],
        ['Xenon-Edge', 'Auto brightness, whether the mouse may enter the panel, input lock, the pet, the mouse pointer and tap sound; brightness and contrast; buttons that open Xenon-Edge and its Settings.'],
      ]],
      ['p', 'Settings → Dashboard → Quick settings button adds a button in the panel’s top-right corner that opens the same sheet, for mouse users or when the top edge is hard to reach.'],
      ['p', 'Pages by app (Settings → Pages by app): rules that move the panel to a page when an app comes to the front, for example the Gaming page while Steam is in front or the Coding page with your editor. Type any part of the app’s name or window class (the box suggests what you used this week). The first matching rule wins; with Go back on, the panel returns to the page it was on when the app leaves. Pick a page by hand and the rule lets go, so it never fights you. Nothing changes while the screen is locked.'],
      ['p', 'Microphone muted: while your default microphone is muted the panel says so on every page, above everything (even a dimmed panel), as a red pill at the top or a banner across it that names the microphone. Muting flashes a big MUTED for a moment. Tap the pill or the banner to unmute. Settings → Dashboard → Microphone muted chooses Pill, Banner or Off.'],
      ['h', 'Your own gesture bindings'],
      ['p', 'Touch → Gestures binds gestures to actions of your choice. A binding you set there wins over the built-in meaning above: bind “three-finger swipe left” to, say, Next track and it no longer changes the page.'],
    ],
  },
  {
    id: 'touch', icon: 'fa-solid fa-hand-pointer', title: 'Touch',
    blocks: [
      ['p', 'The Edge has a 10-point touch screen. Who receives a touch depends on what the panel shows.'],
      ['dl', [
        ['Desktop', 'The Edge is an ordinary touchscreen for GNOME: tap, scroll, drag. Xenon-Edge maps it to the Edge (GNOME Settings stores which monitor a touchscreen belongs to), so a touch never lands on your other monitor.'],
        ['Dashboard', 'Xenon-Edge owns touch exclusively: taps press the dashboard’s buttons, gestures run their actions, the lock zone applies, and nothing reaches the desktop. If Xenon-Edge stops or crashes, the kernel gives touch back to the desktop at once.'],
      ]],
      ['p', 'The Touch page shows who owns touch right now and switches between the two.'],
      ['h', 'Gestures'],
      ['p', 'Turn Gestures on and bind each one (swipe left/right/up/down, two-finger swipes, long press, pinch, tap) to an action: next page, brightness up or down, play/pause, next track, and more. “Show more” lists every gesture. Gestures act while the dashboard is on the panel.'],
      ['h', 'Lock zone'],
      ['p', 'Pick an edge and a width: touches that start in that band are ignored, so a palm resting on the panel cannot press anything. Applies while the dashboard is on the panel.'],
      ['h', 'Touch test'],
      ['p', 'Touch the panel and every contact is drawn live in the box, with its coordinates.'],
      ['h', 'Permissions'],
      ['p', 'The .deb installs a udev rule giving the logged-in user access to the Edge’s touch controller (and nothing else). If the Touch page says “no digitizer”, unplug and replug the Edge’s USB cable once after installing.'],
      ['h', 'When touch misbehaves'],
      ['p', 'Run edgeline touch doctor in a terminal. It checks the controller on USB, its event node and your permission to read it, the udev rule, the agent, who owns the panel right now, the GNOME mapping, the calibration and the last touch seen, and prints a fix next to anything wrong.'],
      ['p', 'edgeline touch record take.jsonl --seconds 20 records your touches (in desktop mode) and lists the gestures it recognised; edgeline touch replay take.jsonl plays a recording back. Attach a recording to a bug report when a gesture is not recognised.'],
      ['note', 'X11 sessions also get the xinput pointer modes (Off, Main cursor, Own pointer, Ripple only) and 5-point matrix calibration, at the bottom of the Touch page.'],
    ],
  },
  {
    id: 'profiles', icon: 'fa-solid fa-layer-group', title: 'Profiles and per-app rules',
    blocks: [
      ['p', 'A profile is a named collection of pages. The panel steps through the running profile’s pages: next/previous page (swipes, Page Up/Down, the page buttons) and the Alt + ` hold menu all stay inside it. A page can belong to several profiles, and deleting a profile never deletes its pages.'],
      ['p', 'Five starter profiles come ready: Everyday (the pages you already had), Gaming, Work, Streaming and Night. Twelve more wait under Ready-made profiles on the Profiles page: Music, Focus, Developer, Team, System Control, Machine, Finance, Movie Night, Arcade, Weather & Sky, Fitness and Home. Each card lists the pages it brings; Add copies them in (pages you already have with the same name are reused) and makes the profile. Profiles you deleted come back there too. A profile is added whole or not at all: if its pages would pass the 69-page limit (32 profiles at most), it says so and adds nothing.'],
      ['ol', [
        'Profiles page → New profile (or Duplicate one). Click the name to rename it; click the icon to choose an icon and colour.',
        'Pages and options → Add a page: one of your pages, or a new one from a template. Arrows reorder; × takes a page out of the profile.',
        'Run it from its card, the title bar’s Profile menu, or the panel itself (hold Alt + `).',
        'The switch on a card turns a profile off: it leaves the menus and cannot run until switched back on.',
      ]],
      ['h', 'Picture snapshots'],
      ['p', 'Picture values, preset, RGB gain, touch mode and the calibration, saved under a name (Profiles page → Save the current picture). A profile can restore one whenever it starts running (Pages and options → Picture snapshot). Input source and panel power are never stored, so restoring one cannot switch your input or black out the panel.'],
      ['h', 'Per-app rules'],
      ['p', 'Picture page → Per-app rules → Edit rules. A rule applies a picture snapshot when a chosen window takes focus (matched by its app/WM_CLASS, or by a state such as fullscreen). The first matching rule wins. With no match and no fallback, the panel is left alone.'],
      ['note', 'Focus detection uses X11 window properties; on a Wayland desktop it sees X11 (XWayland) apps only.'],
    ],
  },
  {
    id: 'settings', icon: 'fa-solid fa-gear', title: 'Settings',
    blocks: [
      ['p', 'Everything on the Settings page applies straight away; nothing needs a restart.'],
      ['h', 'Dashboard screen'],
      ['p', 'Where the dashboard goes: the XENEON EDGE, any other monitor (whole, or a 32:9 strip at its top or bottom), or a normal window. Automatic picks the Edge when it is connected.'],
      ['h', 'Appearance'],
      ['dl', [
        ['Theme', 'Six window themes: Ubuntu, Fedora and NixOS, light and dark. “Match system” follows your distribution and the desktop’s light/dark setting live.'],
        ['Accent colour', 'Eight colours, your own (the last swatch opens a colour picker), or the theme’s own (the rainbow swatch).'],
        ['Interface size', 'Zoom for the control window, 70 to 160 %.'],
        ['Compact sidebar', 'Icons only; hover one to see its name.'],
        ['Language', 'English (the default) or Română. It applies at once to this window, the dashboard on the panel and the editor\'s previews, dates included. Text without a translation, plugin tiles and this Documentation page stay in English.'],
      ]],
      ['h', 'Accessibility'],
      ['p', 'Four settings that apply at once to this window and to the panel. They work on top of the theme and the panel skin you use, and they are part of a settings backup.'],
      ['dl', [
        ['Large touch targets', 'In this window buttons, chips, sliders, menus and the window buttons grow to at least 48 px; switches keep their shape and answer in a 48 px box. On the panel tiles keep their layout: a tap that lands within the 48 px box around a smaller button counts as a tap on it, and a tap that hits a button is never moved to another. Where two buttons touch (a game grid, a tight list) each keeps its own ground, so those answer in less than 48 px.'],
        ['Minimum text size', 'Off, 12, 14, 16 or 18 px. No text in a tile is drawn smaller than the size you pick. Tiles keep their size, so a long line in a small tile may end in an ellipsis; make the tile larger in the editor if that happens. Text inside drawings (dials, charts) and inside plugins that do not use the plugin kit is not changed.'],
        ['High contrast', 'Stronger text and borders. Secondary text reaches a contrast of at least 7:1 in this window and at least 4.5:1 on the panel, for all six themes and all nine skins; lines and borders reach 3:1. A few widgets that set their own colours (the chess and word games, the teleprompter) are not changed. With a skin of your own, each tile gets white or black text, whichever is stronger on its colour.'],
        ['Reduce motion', 'Follow the system (the default) reduces animations when your desktop asks for less motion. On reduces them always, in this window, on the panel and in plugins. Off lets them play. The pet keeps walking.'],
      ]],
      ['p', 'Always on, with no setting: a two-tone focus ring (white inside, black outside) on whatever has keyboard focus, so it shows on every theme; and warnings in numbers, bars and status dots that do not rely on colour (chart lines and coloured cells still do). A reading in the warning range gets a triangle after it and a striped bar; a critical one gets a filled circle with an exclamation mark and a tighter stripe. Status dots change shape: round is fine, a triangle warns, a diamond is critical.'],
      ['h', 'Dashboard on the panel'],
      ['dl', [
        ['Cycle pages', 'Moves to the next page of the running profile every few seconds or minutes. A touch pauses it for a minute.'],
        ['Dim when idle', 'Darkens the dashboard (to the level you choose) after some minutes without a touch or a mouse move over it. A touch wakes it. This dims the picture, not the backlight: use Auto brightness on the Picture page for that.'],
        ['Night dimming', 'Darker between two times you choose (for example 22:00 to 07:00).'],
        ['Burn-in protection', 'Moves the whole dashboard by a pixel or two every three minutes.'],
        ['Input lock', 'The mouse cannot press anything on the panel in dashboard mode; touch still works. Pages can override it in the editor.'],
        ['Hide the mouse pointer', 'Over the dashboard only.'],
        ['Tap sound', 'A soft click for every finger on the panel, at a volume you set.'],
      ]],
      ['h', 'Startup and window'],
      ['dl', [
        ['Start on login', 'Adds or removes the autostart entry. Xenon-Edge then starts in the tray.'],
        ['Start in the tray', 'No window at start even when you open it yourself; click the tray icon to show it.'],
        ['Panel at start', 'What the Edge shows when Xenon-Edge starts: your desktop, the dashboard, or “As I left it” (whichever it showed when you last switched).'],
        ['First page', 'The page this window opens on.'],
        ['Close button', 'Hide to the tray (the dashboard keeps running) or quit Xenon-Edge. Where the desktop shows no tray icons the choice reads “Keep running”: open Xenon-Edge again from the app menu to get the window back.'],
        ['Quit', 'Stops the app and takes the dashboard off the panel. The same as Quit in the tray menu, for desktops without one.'],
      ]],
      ['h', 'Keyboard and monitor'],
      ['p', 'Turns the Alt+` shortcut on or off and shows which monitor bus and ddcutil Xenon-Edge uses.'],
      ['h', 'Updates, backup and files'],
      ['dl', [
        ['Updates', 'Checks this project’s GitHub releases for a newer version, once a day if you leave it on.'],
        ['Export settings', 'A backup in one JSON file: these settings, the panel, every page and profile, the pet (and its mood), plugin data (notes, tasks…) and which plugins are on, picture snapshots, auto brightness, the monitor Xenon-Edge controls and the pointer fence. The file is not encrypted. Before saving, Export counts what in your widget settings looks like a password or token (a setting named password, token, API key, headers, webhook, SSID…) and every web address, and asks which kind of file you want.'],
        ['Everything', 'All of it, as it is, passwords included. For restoring on this PC or moving to another of yours. Keep the file private.'],
        ['Without secrets', 'The same, with those passwords, tokens, request headers and web addresses left empty, and without what plugins store themselves. Tiles stay where they are; after a restore the ones that lost a setting ask for it again. A private calendar link is a web address like any other, which is why every address is left out. Free text you typed into a note or a label stays in.'],
        ['Layout only', 'Which tiles sit where, and nothing else: no settings, page names become “Page 1”, “Page 2”. For showing someone your pages.'],
        ['Import settings', 'Replaces all of that with what the file holds, after asking. What you had is saved first in ~/.config/edgeline/backups/ (the last ten), so an import can be undone by importing that file.'],
        ['Not in a backup', 'Sign-ins and secrets (Discord, Spotify, Slack), plugin permissions and approved launcher commands. A file someone hands you cannot grant those; set them again on a new computer.'],
        ['Earlier versions of your pages', 'A card of its own, below Backup. Without you doing anything, the agent keeps your pages as they were before each of the last three changes, and as they stood at the end of each of the last 14 days they changed. Each is listed with its time, how many pages it holds and their names; Restore… brings that version back after asking. What you had becomes “Before the last change”, so a restore is undone the same way. A page file that could not be read is set aside, never deleted, and shown here as damaged. From a terminal: edgeline call pages.revisions.'],
        ['Default apps', 'The file manager and terminal the launcher uses: the Files and Terminal buttons, folder buttons and commands shown in a terminal. Automatic follows the system; or pick any installed one (Nemo, Nautilus, Tilix, Ptyxis…).'],
        ['Reset this page to defaults', 'In the Backup card’s ⋯ menu. The settings on this page only; pages, profiles and the pet stay.'],
        ['Files', 'Settings are kept in ~/.config/edgeline/. “Open the settings folder” shows the window’s own.'],
      ]],
    ],
  },
  {
    id: 'developer', icon: 'fa-solid fa-code', title: 'For developers',
    blocks: [
      ['p', 'Four ways to drive Xenon-Edge from your own code. They all talk to the same agent, so anything one can do the others can too.'],
      ['h', 'Command line'],
      ['code', '$ edgeline status\n$ edgeline mode toggle\n$ edgeline pages next\n$ edgeline set backlight 40\n$ edgeline call system.status\n$ edgeline methods'],
      ['p', 'The full list is under “Command line” below.'],
      ['h', 'Local socket'],
      ['p', 'JSON, one message per line, on the agent’s Unix socket in $XDG_RUNTIME_DIR (edgeline.sock). Ask once, or subscribe to pushed events.'],
      ['code', '{"id":1,"method":"ddc.set","params":{"code":16,"value":40}}\n{"id":2,"method":"subscribe","params":{"events":["sensors"]}}'],
      ['h', 'D-Bus'],
      ['p', 'dev.edgeline.Ctl on the session bus, for scripts, keyboard shortcuts and desktop tools. Methods include ToggleDashboard, ShowPage, NextPage, SetBrightness, Notify, GetNotifications and ClearNotifications; the full list, signals and the desktop integrations are in docs/DBUS.md.'],
      ['code', '$ gdbus call --session \\\n    --dest dev.edgeline.Ctl \\\n    --object-path /dev/edgeline/Ctl \\\n    --method dev.edgeline.Ctl1.ToggleDashboard'],
      ['h', 'Plugins'],
      ['p', 'HTML, CSS and JavaScript in a sandbox: manifest.json (id, size, props, permissions, widgets), index.html loading edgeline.js, then edgeline.subscribe("sensors", cb), edgeline.call("media.control", {…}), edgeline.props(), storage and toast. See “Writing a plugin”.'],
      ['h', 'Packaging'],
      ['dl', [
        ['Build and install', './install.sh builds the .deb into build/ and installs it. It updates an installed copy in place and keeps your settings.'],
        ['The package', 'packaging/deb/build.sh → build/*.deb'],
        ['Device access', 'The package installs /usr/lib/udev/rules.d/60-corsair-xeneon.rules. Picture control also needs your user in the i2c group; the package prints a reminder but cannot add you to a group itself.'],
        ['App icon', 'One SVG, drawn at 128, 64, 48, 32 and 22 pixels, with the corners tightening as it shrinks so the mark stays readable in the tray. Icon=dev.edgeline.Ctl, StartupWMClass=edgeline.'],
      ]],
    ],
  },
  {
    id: 'cli', icon: 'fa-solid fa-terminal', title: 'Command line',
    blocks: [
      ['p', 'Everything the window does is available from a terminal through the edgeline command.'],
      ['code', 'edgeline status                 # panel, DDC and touch at a glance\nedgeline get backlight\nedgeline set backlight 60\nedgeline gain 255 240 230       # RGB gain in one go\nedgeline profile save Evening\nedgeline profile apply Evening\nedgeline reset colour           # factory | brightness | colour\nedgeline perf --sample 10       # agent loop lag, CPU, memory\nedgeline mode toggle            # desktop <-> dashboard (Alt+`)\nedgeline watch sensors          # pushed events as JSON lines\nedgeline methods                # every method the agent answers\nedgeline call ddc.set \'{"code":16,"value":50}\''],
      ['p', 'Without the agent: edgeline list (find the Edge, check access), edgeline touch (touch stack report), edgeline gpus.'],
    ],
  },
  {
    id: 'trouble', icon: 'fa-solid fa-screwdriver-wrench', title: 'Troubleshooting',
    blocks: [
      ['h', 'Start with the Diagnostics page'],
      ['p', 'Diagnostics (in the sidebar) looks at everything in one go and says, for each thing, how it stands and what to do when it is not right: the app and its agent, the panel’s three links (USB control channel, display output, picture control), touch, the desktop around it (the companion extension, the pointer kept off the panel, the top bar icon) and which readings this machine has.'],
      ['dl', [
        ['Five states', 'Fine, Note (works, with something worth knowing), Problem (does not work), Off (turned off, or does not apply to this machine) and Not known (could not be looked at). Each has its own icon and word. Something that could not be checked is never counted as fine.'],
        ['Needs a look', 'The problems and notes again at the top, problems first, each with what to do.'],
        ['When it looks', 'When you open the page and when you press Check again. It does not keep checking while it is open.'],
        ['Copy report / Save report…', 'The same list as text, to paste into an issue. Your home folder, user name, computer name and network card addresses are taken out, and the panel’s serial number is cut to its last four characters. Nothing is sent anywhere by the page itself.'],
      ]],
      ['h', 'By hand'],
      ['dl', [
        ['“no panel” / DDC not ready', 'Picture control uses DDC/CI over the video cable, through /dev/i2c-*. Your user must be in the i2c group: run  sudo usermod -aG i2c $USER  and log out and in. Check with  ddcutil detect.'],
        ['No HID access (Brightness greyed out)', 'Run edgeline list. It shows the hidraw node and whether you can open it. The package’s udev rule grants it to the logged-in user; unplug and replug the panel once after installing.'],
        ['Touch not working', 'Run edgeline touch. The digitizer is the “wch.cn TouchScreen” device (USB 27c0:0859); the package’s udev rule gives the logged-in user access to it and nothing else.'],
        ['Dashboard on the wrong screen', 'Xenon-Edge identifies the Edge by its EDID (“XENEON EDGE”) through the desktop’s display configuration. Run edgeline call display.edge to see what it found.'],
        ['Something is slow', 'edgeline perf --sample 10 reports the agent’s event-loop lag; anything over a few milliseconds is a bug worth reporting.'],
        ['install.sh stops at “interface dependencies”', 'That step downloads the interface’s packages and Electron. The installer names the cause under npm’s message. “unable to get local issuer certificate” means something on the network re-signs HTTPS (a company proxy, VPN or antivirus software): Node keeps its own list of certificate authorities and does not know that one. The installer has Node trust the system’s certificates too; if the authority is not installed there either, add it (sudo cp your-authority.crt /usr/local/share/ca-certificates/ then sudo update-ca-certificates) or name the file for one run: NODE_EXTRA_CA_CERTS=/path/to/file.pem ./install.sh. Certificate checks are never turned off. Do not run the installer with sudo.'],
      ]],
      ['p', 'Found a bug or want a feature? Use “Open an issue” at the bottom of the sidebar.'],
    ],
  },
];

const docsUi = { query: '', section: 'start' };

function docsMatches(section, q) {
  if (!q) return true;
  const text = JSON.stringify(section.blocks).toLowerCase() + section.title.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}

function docsBlock([kind, body]) {
  switch (kind) {
    case 'p': return el('p', { class: 'doc-p' }, body);
    case 'h': return el('h3', { class: 'doc-h' }, body);
    case 'ul': return el('ul', { class: 'doc-list' }, ...body.map((t) => el('li', {}, t)));
    case 'ol': return el('ol', { class: 'doc-list' }, ...body.map((t) => el('li', {}, t)));
    case 'dl': return el('div', { class: 'doc-dl' },
      ...body.flatMap(([k, v]) => [el('div', { class: 'doc-dt' }, k), el('div', { class: 'doc-dd' }, v)]));
    case 'code': return el('pre', { class: 'doc-code mono' }, body);
    case 'note': return el('div', { class: 'doc-note' }, icon('fa-solid fa-circle-info'), el('span', {}, body));
    default: return null;
  }
}

PAGES.docs = (host) => {
  // The text is fixed: once drawn for a search it is not built again, however
  // many readings arrive while the page is open.
  const drawnFor = `${docsUi.query}\n${docsUi.section}`;
  if (host.firstChild && docsUi.drawn === drawnFor) return;
  docsUi.drawn = drawnFor;
  const shown = DOCS.filter((s) => docsMatches(s, docsUi.query));
  const toc = el('div', { class: 'doc-toc' },
    el('input', {
      type: 'search', class: 'doc-search', placeholder: 'Search the docs', 'aria-label': 'Search the docs', value: docsUi.query,
      spellcheck: 'false',
      oninput: (e) => {
        docsUi.query = e.target.value;
        // Re-render the body only; keep focus in the box.
        const body = host.querySelector('.doc-body');
        const list = host.querySelector('.doc-toc-list');
        const now = DOCS.filter((s) => docsMatches(s, docsUi.query));
        fill(body, ...docsSections(now));
        fill(list, ...docsTocItems(now, host));
      },
    }),
    el('div', { class: 'doc-toc-list' }, ...docsTocItems(shown, host)));
  // patch(), not fill(): nothing here changes with the readings, yet the page
  // was rebuilt on each of them, which took keyboard focus off the contents
  // list. A redraw with nothing new now touches nothing.
  patch(host,
    pageHead('Documentation', 'HOW EVERYTHING WORKS'),
    el('div', { class: 'doc-layout' }, toc, el('div', { class: 'doc-body' }, ...docsSections(shown))));
};

// Opens the Documentation page at one section (other pages link here).
function docsGo(id) {
  docsUi.section = id;
  docsUi.query = '';
  setTab('docs');
  setTimeout(() => {
    const t = document.querySelector(`#doc-${id}`);
    if (t) t.scrollIntoView({ block: 'start' });
    for (const b of document.querySelectorAll('.doc-toc-item')) b.classList.toggle('on', b.textContent === (DOCS.find((d) => d.id === id) || {}).title);
  }, 60);
}

function docsTocItems(sections, host) {
  if (!sections.length) return [el('div', { class: 'doc-empty' }, 'Nothing matches.')];
  return sections.map((s) => el('button', {
    class: `doc-toc-item${docsUi.section === s.id ? ' on' : ''}`, 'data-key': `toc:${s.id}`,
    onclick: (e) => {
      docsUi.section = s.id;
      const target = host.querySelector(`#doc-${s.id}`);
      if (target) target.scrollIntoView({ behavior: window.EdgeA11y && EdgeA11y.reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      for (const b of host.querySelectorAll('.doc-toc-item')) b.classList.toggle('on', b === e.currentTarget);
    },
  }, icon(s.icon), el('span', {}, s.title)));
}

function docsSections(sections) {
  if (!sections.length) return [el('div', { class: 'card doc-card' }, el('p', { class: 'doc-p' }, 'Nothing matches that search.'))];
  return sections.map((s) => el('section', { class: 'card doc-card', id: `doc-${s.id}`, 'data-key': `doc:${s.id}` },
    el('h2', { class: 'doc-title' }, icon(s.icon), el('span', {}, s.title)),
    ...s.blocks.map(docsBlock)));
}
