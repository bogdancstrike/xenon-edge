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
      ['p', 'EdgeLine drives the Corsair Xeneon Edge (2560 × 720, 14.5″) on Linux: picture settings, a live dashboard on the panel, touch, profiles and per-app rules. Two parts work together: this window, and a small background agent (edgeline-agent) that talks to the hardware. The agent keeps running when the window is closed, so schedules and rules keep working.'],
      ['h', 'Connecting the panel'],
      ['ul', [
        'Video: one USB-C cable with DisplayPort Alt Mode, or HDMI. USB-C also carries touch and the panel\'s HID channel.',
        'The status dot in the title bar turns on when the agent finds the panel over DDC/CI; the sidebar footer says “detect ok”.',
        'If the panel shows “no panel”, see Troubleshooting below.',
      ]],
      ['h', 'Start at login'],
      ['p', 'Settings → Start on login adds an autostart entry. At login EdgeLine restores your last picture values and dashboard, then stays in the tray.'],
      ['h', 'The tray'],
      ['ul', [
        'Profile: apply a saved profile in one click.',
        'Dashboard on panel: show or hide the dashboard on the Edge.',
        'Blank panel: turn the picture off and on (the panel stays connected).',
        'Quit EdgeLine: closes the window and the tray; the panel keeps its last settings.',
      ]],
    ],
  },
  {
    id: 'home', icon: 'fa-solid fa-house', title: 'Home',
    blocks: [
      ['p', 'Where EdgeLine opens. It shows whether everything is working and puts the common actions one click away.'],
      ['dl', [
        ['Status', 'The Edge (connector, resolution, scale), picture control (DDC/CI), touch, the dashboard, auto brightness and the agent, each green, amber or red. Anything not working says why and has a button that goes to the fix.'],
        ['Quick actions', 'Dashboard on/off, next page on the panel, edit the layout, auto brightness on/off, and backlight presets (Night 15 %, Low 35 %, Day 60 %, Bright 90 %).'],
        ['This machine', 'CPU, GPU, memory, disk, network and power at a glance, live.'],
        ['Panel pages', 'Every page; click one to show it on the panel.'],
        ['Profiles', 'Apply a saved picture profile with one click.'],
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
        ['Input source', 'USB-C or HDMI. USB-C video is DisplayPort Alt Mode, so the panel reports it as “DisplayPort-1”; EdgeLine shows it as USB-C. “+5 codes” reveals the scaler\'s generic list (VGA, DVI …): the Edge has none of those sockets, and choosing one blanks the panel until you switch back.'],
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
        ['Alt + `', 'Installed as a GNOME keyboard shortcut the first time EdgeLine starts. GNOME normally uses Alt + ` for “switch windows of an app”; that one moves to Super + ` only, and comes back if you turn the shortcut off in Settings.'],
        ['From a terminal', 'edgeline mode toggle, edgeline mode dashboard, edgeline mode desktop. Bind any of them to another key in GNOME Settings → Keyboard → Custom Shortcuts if you prefer.'],
      ]],
      ['note', 'GNOME ignores custom shortcuts on the lock screen, so Alt + ` works only once you are logged in.'],
      ['h', 'Pages'],
      ['p', 'The panel shows one page at a time; you can have up to 32. The strip at the top of the Dashboard page shows them all as live thumbnails. The page marked LIVE is the one on the panel.'],
      ['dl', [
        ['Edit a page', 'Click its thumbnail. Editing does not change what the panel shows, so you can rework a page in peace.'],
        ['Deploy it', 'Show on panel (or double-click the thumbnail) makes it the panel’s page. To flip pages by touch, bind a swipe to “next dashboard page” under Touch → Gestures; on Home, Next page and the page buttons do the same.'],
        ['New page', 'The “New page” card opens the gallery: 14 ready-made pages (Command Center, System Monitor, Media & Music, Gaming, Streaming, Coding & AI, Productivity, Discord Focus, Macro Deck, Minimal Clock, Ambient, Night, and the two classic pages), a blank grid or a blank canvas. A template is copied, so change anything.'],
        ['Rename, reorder, copy, delete', 'Name field under the preview; the arrows, copy and bin buttons next to Show on panel. Delete asks for a second click, and the last page cannot be deleted.'],
        ['Flip while editing', 'Page Up / Page Down.'],
      ]],
      ['h', 'Widgets'],
      ['p', '43 widgets in five groups: Time & date (clocks, calendar, world clocks, countdown, stopwatch, timer, pomodoro), System (CPU, per-core load, GPU with a card picker, temperatures, memory, disks, network, power, fans, processes, failed services, battery, and generic gauge / graph / stat tiles for any sensor), Media & alerts (now playing, media controls, notifications), Controls (brightness, page switcher, back-to-desktop, app launcher, profiles) and Notes & info (note, to-do, picture, weather, spacer).'],
      ['ol', [
        'Find a widget in the list (search, or pick a group; the number in brackets is how many it holds).',
        'Drag it onto the preview where you want it, or click it to drop it in the first free space.',
        'Drag the tile to move it; drag an edge or corner handle to resize it.',
        'With the tile selected, change its Widget settings and its Personalization (background, opacity, accent and text colour, corner radius, border) on the right.',
      ]],
      ['dl', [
        ['Keyboard', 'Arrows move the selected tile, Shift + arrows resize it, Delete removes it, Ctrl + D duplicates it, Esc deselects, Ctrl + Z / Ctrl + Shift + Z undo and redo (60 steps).'],
        ['Sizes', 'S, M, L and XL presets under Size; every widget has a smallest size it still reads well at.'],
        ['Weather', 'Uses Open-Meteo. Only the city name you type is sent, no account or key; results are kept 15 minutes.'],
        ['Launcher', 'See “Launcher” below.'],
      ]],
      ['h', 'Launcher'],
      ['p', 'A tile of buttons that start things. Select the tile, and its buttons are listed under Widget settings: click one to edit it, use the arrows to reorder, ✕ to remove, and the chips underneath to add more.'],
      ['dl', [
        ['App', 'Any installed app (the list comes from your .desktop files, including Flatpak and Snap). Its own icon is used.'],
        ['Website', 'An address, opened in your default browser or a browser you choose. The site’s own icon is fetched from the site itself (never through a third-party icon service) and kept for a month.'],
        ['Script', 'Choose a file: an executable, or a .sh or .py script. Optional arguments; “Show in a terminal” opens it in your terminal and waits for Enter at the end.'],
        ['Command', 'A command line, run with sh -c, e.g. “code ~/projects/site”.'],
        ['Multi-launch', 'One button that starts several apps, sites, scripts or commands in order, with a pause between them (400 ms by default). Good for “start my work setup”.'],
        ['Folder', 'A button that opens more buttons in place, with a back arrow. Its icon shows a preview of what is inside.'],
        ['EdgeLine action', 'Back to desktop, next / previous page, play/pause and tracks, brighter / dimmer, clear notifications.'],
        ['Import saved sites', 'Reads bookmarks from Chrome, Chromium, Brave, Edge, Vivaldi and Firefox (including Snap and Flatpak). Search, tick the ones you want, and add them here or as a folder.'],
      ]],
      ['p', 'Each button can have its own label, icon (automatic, a symbol, an emoji or a picture) and colour. The tile has a title, layout (grid, one row, list, dock), columns, button style (tiles, glass, outline, icons only, coloured), icon shape and size, labels below, beside or hidden, and a flash when tapped.'],
      ['note', 'Safety: scripts, commands and multi-launches need a second tap on the panel (turn that off per tile if you prefer). A script or command runs only after it has been approved on this computer: choosing a file or typing a command in EdgeLine approves it; one that arrived inside an imported page shows a shield and an Approve button until you check it.'],
      ['h', 'Grid or canvas'],
      ['p', 'Each page has a Layout, chosen next to its skin.'],
      ['dl', [
        ['Grid', 'Tiles snap to cells (16 × 6 by default; 4 to 16 columns, 4 to 8 rows) with even gutters, and can never overlap. The quickest way to a tidy page.'],
        ['Canvas', 'Place and size tiles freely, to the pixel, anywhere on the 2560 × 720 panel. Tiles may overlap: Front / Back (or [ and ]) change which is on top. Smart guides line a tile up with the panel’s edges and centre and with other tiles; Snap sets the step (8 to 64 px); hold Alt while dragging to place freely. The inspector shows exact X, Y, W and H in panel pixels.'],
      ]],
      ['note', 'Switching a page to Canvas keeps every tile where it was. Switching back to Grid fits tiles to the nearest cells; any that overlap and cannot fit are listed first, and Undo brings them back.'],
      ['h', 'Look'],
      ['dl', [
        ['Skins', 'Night, Ember, Ocean, Neon, OLED black, Midnight, Daylight, Porcelain, Sage, or Custom with your own ground, card, text and accent colours.'],
        ['Per tile', 'Personalization overrides the skin for one tile.'],
        ['GPU and network sources', 'Data sources at the bottom: which graphics card(s) the GPU widgets read (NVIDIA through NVML, AMD from amdgpu) and which network interface the network widgets follow.'],
      ]],
    ],
  },
  {
    id: 'touch', icon: 'fa-solid fa-hand-pointer', title: 'Touch',
    blocks: [
      ['p', 'The Edge has a 10-point touch screen. Who receives a touch depends on what the panel shows.'],
      ['dl', [
        ['Desktop', 'The Edge is an ordinary touchscreen for GNOME: tap, scroll, drag. EdgeLine maps it to the Edge (GNOME Settings stores which monitor a touchscreen belongs to), so a touch never lands on your other monitor.'],
        ['Dashboard', 'EdgeLine owns touch exclusively: taps press the dashboard’s buttons, gestures run their actions, the lock zone applies, and nothing reaches the desktop. If EdgeLine stops or crashes, the kernel gives touch back to the desktop at once.'],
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
      ['note', 'X11 sessions also get the xinput pointer modes (Off, Main cursor, Own pointer, Ripple only) and 5-point matrix calibration, at the bottom of the Touch page.'],
    ],
  },
  {
    id: 'profiles', icon: 'fa-solid fa-layer-group', title: 'Profiles and per-app rules',
    blocks: [
      ['p', 'A profile stores picture values, preset, RGB gain, touch mode and the calibration. It never stores input source or panel power, so applying one cannot switch your input or black out the panel.'],
      ['ol', [
        'Set the picture the way you want it.',
        'Profiles page → Save, and give it a name.',
        'Apply it from the Profiles page, the title bar’s Profile menu, or the tray.',
      ]],
      ['h', 'Per-app rules'],
      ['p', 'Picture page → Per-app rules → Edit rules. A rule applies a profile when a chosen window takes focus (matched by its app/WM_CLASS, or by a state such as fullscreen). The first matching rule wins. With no match and no fallback, the panel is left alone.'],
      ['note', 'Focus detection uses X11 window properties; on a Wayland desktop it sees X11 (XWayland) apps only.'],
    ],
  },
  {
    id: 'settings', icon: 'fa-solid fa-gear', title: 'Settings',
    blocks: [
      ['dl', [
        ['Theme', 'Six window themes: Ubuntu, Fedora and NixOS, light and dark. “Match system” follows your distribution and the desktop’s light/dark setting live.'],
        ['Start on login', 'Adds or removes the autostart entry.'],
        ['Updates', 'Checks this project’s GitHub releases for a newer version.'],
        ['Config', 'Where settings are stored (~/.config/edgeline/).'],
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
      ['dl', [
        ['“no panel” / DDC not ready', 'Picture control uses DDC/CI over the video cable, through /dev/i2c-*. Your user must be in the i2c group: run  sudo usermod -aG i2c $USER  and log out and in. Check with  ddcutil detect.'],
        ['No HID access (Brightness greyed out)', 'Run edgeline list. It shows the hidraw node and whether you can open it. The package’s udev rule grants it to the logged-in user; unplug and replug the panel once after installing.'],
        ['Touch not working', 'Run edgeline touch. The digitizer is the “wch.cn TouchScreen” device (USB 27c0:0859); the package’s udev rule gives the logged-in user access to it and nothing else.'],
        ['Dashboard on the wrong screen', 'EdgeLine identifies the Edge by its EDID (“XENEON EDGE”) through the desktop’s display configuration. Run edgeline call display.edge to see what it found.'],
        ['Something is slow', 'edgeline perf --sample 10 reports the agent’s event-loop lag; anything over a few milliseconds is a bug worth reporting.'],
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
  const shown = DOCS.filter((s) => docsMatches(s, docsUi.query));
  const toc = el('div', { class: 'doc-toc' },
    el('input', {
      type: 'search', class: 'doc-search', placeholder: 'Search the docs', value: docsUi.query,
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
  fill(host,
    pageHead('Documentation', 'HOW EVERYTHING WORKS'),
    el('div', { class: 'doc-layout' }, toc, el('div', { class: 'doc-body' }, ...docsSections(shown))));
};

function docsTocItems(sections, host) {
  if (!sections.length) return [el('div', { class: 'doc-empty' }, 'Nothing matches.')];
  return sections.map((s) => el('button', {
    class: `doc-toc-item${docsUi.section === s.id ? ' on' : ''}`,
    onclick: (e) => {
      docsUi.section = s.id;
      const target = host.querySelector(`#doc-${s.id}`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      for (const b of host.querySelectorAll('.doc-toc-item')) b.classList.toggle('on', b === e.currentTarget);
    },
  }, icon(s.icon), el('span', {}, s.title)));
}

function docsSections(sections) {
  if (!sections.length) return [el('div', { class: 'card doc-card' }, el('p', { class: 'doc-p' }, 'Nothing matches that search.'))];
  return sections.map((s) => el('section', { class: 'card doc-card', id: `doc-${s.id}` },
    el('h2', { class: 'doc-title' }, icon(s.icon), el('span', {}, s.title)),
    ...s.blocks.map(docsBlock)));
}
