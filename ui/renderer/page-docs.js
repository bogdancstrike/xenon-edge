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
      ['h', 'Customise'],
      ['dl', [
        ['Page', 'System (all tiles) or Media (now playing and notifications get the room).'],
        ['Theme', 'Night, Daylight, Porcelain, Sage, or User: pick background, card and text colours yourself (picker or hex).'],
        ['Tiles', '“Tiles on this page” shows or hides each tile.'],
        ['GPU tile', 'Choose which card it shows: one, the other, or both. Automatic is the card with the most VRAM. NVIDIA is read through NVML, AMD from the amdgpu driver.'],
        ['Network tile', 'Automatic takes the busiest physical interface with a link; or pin any interface, including a bridge or VPN.'],
      ]],
      ['note', 'Coming next: a layout editor (drag tiles, resize them, add new widgets) and a gallery of ready-made pages you can copy and edit.'],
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
