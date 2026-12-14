// Xenon-Edge: the Time Tracker widgets (time per app category, today and this week).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The agent counts the seconds each app has focus while someone is at the
// machine (activity.get, the "activity" event). This file sorts apps into
// categories and draws them: a donut for today, stacked bars for the week,
// the top apps, the app in focus now, and an optional daily goal.
(function activityWidgets(root) {
  const W = root.EdgeWidgets;
  const { h, add, svg, button, head, none } = W.kit;

  // ------------------------------------------------------------ categories

  const CATS = [
    { id: 'dev', label: 'Development', short: 'Dev', color: '#4F8CFF', icon: 'fa-solid fa-code' },
    { id: 'browser', label: 'Browsers', short: 'Web', color: '#FFB020', icon: 'fa-solid fa-globe' },
    { id: 'games', label: 'Games', short: 'Games', color: '#FF5C7A', icon: 'fa-solid fa-gamepad' },
    { id: 'comms', label: 'Communication', short: 'Chat', color: '#2BC48A', icon: 'fa-solid fa-comments' },
    { id: 'design', label: 'Design', short: 'Design', color: '#B57BFF', icon: 'fa-solid fa-pen-nib' },
    { id: 'other', label: 'Other', short: 'Other', color: '#8A93A6', icon: 'fa-solid fa-shapes' },
  ];
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));

  // Matched against "key wmClass name", lower case. First match wins.
  const RULES = [
    ['games', /steam_app_|\bsteam\b|lutris|heroic|minecraft|prismlauncher|retroarch|bottles|itch|gamescope|\.exe\b|faugus|osu|dolphin-emu|pcsx|rpcs3|yuzu|ryujinx|cemu|supertuxkart|0ad|openttd/],
    ['comms', /discord|vesktop|webcord|slack|teams|zoom|telegram|signal|whatsapp|element|thunderbird|evolution|geary|skype|mattermost|rocket\.chat|zulip|fractal|polari|hexchat|mailspring|betterbird|chatterino/],
    ['design', /gimp|inkscape|krita|blender|figma|penpot|darktable|rawtherapee|kdenlive|shotcut|resolve|davinci|pinta|scribus|freecad|openscad|lunacy|akira|mypaint|synfig|natron|digikam|audacity|ardour|lmms|obs\b|com\.obsproject|pitivi|flowblade|aseprite|pixelorama/],
    ['dev', /\bcode\b|code-oss|vscodium|codium|cursor|windsurf|jetbrains|intellij|idea|pycharm|webstorm|clion|goland|rider|rubymine|phpstorm|datagrip|android-studio|sublime|zed|neovim|nvim|gvim|\bvim\b|emacs|gnome-terminal|kgx|ptyxis|console|terminal|kitty|alacritty|wezterm|konsole|tilix|terminator|ghostty|foot\b|gitkraken|github desktop|postman|insomnia|bruno|dbeaver|beekeeper|pgadmin|gnome-builder|kate|qtcreator|meld|sourcegit|lazygit|docker|podman|boxes|virt-manager|gnome-text-editor|gedit/],
    ['browser', /firefox|chrome|chromium|brave|vivaldi|opera|microsoft-edge|msedge|epiphany|zen\b|zen-browser|librewolf|floorp|waterfox|torbrowser|tor browser|falkon|qutebrowser|midori|thorium|helium|orion/],
  ];

  // "obsidian=dev" lines from the tile's settings beat the built-in rules.
  function parseOverrides(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
      const m = line.trim().match(/^(.+?)\s*[=:]\s*(dev|development|browser|browsers|web|games?|comms?|chat|communication|design|other)$/i);
      if (!m) continue;
      const v = m[2].toLowerCase();
      const cat = v.startsWith('dev') ? 'dev' : v.startsWith('brow') || v === 'web' ? 'browser' : v.startsWith('game') ? 'games'
        : v.startsWith('com') || v === 'chat' ? 'comms' : v;
      out.push([m[1].toLowerCase(), cat]);
    }
    return out;
  }

  function categoryOf(app, overrides) {
    const text = `${app.key || ''} ${app.wmClass || ''} ${app.name || ''}`.toLowerCase();
    for (const [needle, cat] of overrides || []) if (text.includes(needle)) return cat;
    for (const [cat, re] of RULES) if (re.test(text)) return cat;
    return 'other';
  }

  // Per day: { date, total, cats: {id: s}, apps: [{name, seconds, cat}] }.
  function summarise(activity, overrides) {
    return ((activity && activity.days) || []).map((d) => {
      const cats = Object.fromEntries(CATS.map((c) => [c.id, 0]));
      const apps = (d.apps || []).map((a) => ({ ...a, cat: categoryOf(a, overrides) }));
      for (const a of apps) cats[a.cat] += a.seconds;
      return { date: d.date, total: d.total || 0, cats, apps };
    });
  }

  function dur(sec, long) {
    const s = Math.max(0, Math.round(sec || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    if (hh) return long ? `${hh}h ${String(mm).padStart(2, '0')}m` : (mm ? `${hh}h ${mm}m` : `${hh}h`);
    if (mm) return `${mm}m`;
    return s ? '<1m' : '0m';
  }

  // ----------------------------------------------------------------- charts

  // A donut of category shares, total in the middle.
  function donut(cats, total, label) {
    const wrap = h('div', 'tt-donut');
    const s = svg('svg', { viewBox: '0 0 100 100' });
    const r = 40;
    const c = 2 * Math.PI * r;
    s.append(svg('circle', { cx: 50, cy: 50, r, class: 'track' }));
    let off = 0;
    const gap = total > 0 && CATS.filter((x) => cats[x.id] > 0).length > 1 ? 1.2 : 0;
    for (const cat of CATS) {
      const v = cats[cat.id];
      if (!total || v <= 0) continue;
      const len = (v / total) * c;
      s.append(svg('circle', {
        cx: 50, cy: 50, r, class: 'seg', stroke: cat.color,
        'stroke-dasharray': `${Math.max(0.01, len - gap)} ${c}`,
        'stroke-dashoffset': String(-off), transform: 'rotate(-90 50 50)',
      }));
      off += len;
    }
    add(wrap, s, add(h('div', 'mid'), h('div', 'v', total ? dur(total) : '0m'), h('div', 'l', label)));
    return wrap;
  }

  const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // One stacked bar per day, today last and marked.
  // o.vals: 'full' (3h 51m), 'short' (3.9h) or 'none' above each bar;
  // o.shortDays: two-letter days. The tile picks by the room a column has.
  const durShort = (sec) => (sec >= 3600 ? `${(sec / 3600).toFixed(1)}h` : dur(sec));
  function weekBars(days, goalSec, o = {}) {
    const max = Math.max(goalSec || 0, ...days.map((d) => d.total), 3600);
    const wrap = h('div', 'tt-week');
    if (goalSec) {
      const line = h('div', 'goal');
      line.style.bottom = `${(goalSec / max) * 100}%`;
      add(wrap, line);
    }
    days.forEach((d, i) => {
      const col = h('div', `col${i === days.length - 1 ? ' today' : ''}`);
      const stack = h('div', 'stack');
      stack.style.height = `${Math.max(d.total ? 3 : 0, (d.total / max) * 100)}%`;
      for (const cat of CATS) {
        const v = d.cats[cat.id];
        if (v <= 0) continue;
        const seg = h('div', 'seg');
        seg.style.flexGrow = String(v);
        seg.style.background = cat.color;
        add(stack, seg);
      }
      const day = new Date(`${d.date}T12:00:00`);
      const two = WEEKDAY[day.getDay()].slice(0, 2);
      const val = h('div', 'val', !d.total || o.vals === 'none' ? '' : o.vals === 'short' ? durShort(d.total) : dur(d.total));
      if (d.total) val.title = dur(d.total);
      add(col, val, add(h('div', 'track'), stack),
        add(h('div', 'day'), h('span', 'long', o.shortDays ? two : i === days.length - 1 ? 'Today' : WEEKDAY[day.getDay()]), h('span', 'short', two)));
      add(wrap, col);
    });
    return wrap;
  }

  // narrow: the short names and no share, for a list with little width (the
  // style sheet does the same by itself under 250 px, whatever the font).
  function legend(cats, total, rows, narrow) {
    const l = h('div', 'tt-legend');
    const order = CATS.filter((c) => cats[c.id] > 0).sort((a, b) => cats[b.id] - cats[a.id]);
    for (const cat of order.slice(0, rows)) {
      const pct = total ? cats[cat.id] / total : 0;
      const fill = h('div', 'fill');
      fill.style.width = `${(pct * 100).toFixed(1)}%`;
      fill.style.background = cat.color;
      const dot = h('span', 'dot');
      dot.style.background = cat.color;
      const name = add(h('span', 'name'), h('span', 'long', narrow ? cat.short : cat.label), h('span', 'short', cat.short));
      name.title = `${cat.label} ${Math.round(pct * 100)}%`;
      add(l, add(h('div', 'row'), dot, name, narrow ? null : h('span', 'pct', `${Math.round(pct * 100)}%`),
        h('span', 'time', dur(cats[cat.id])), add(h('div', 'bar'), fill)));
    }
    if (!order.length) add(l, h('div', 'tt-empty', 'Nothing counted yet today'));
    return l;
  }

  function topApps(apps, rows) {
    const l = h('div', 'tt-apps');
    const max = Math.max(1, ...apps.map((a) => a.seconds));
    for (const a of apps.slice(0, rows)) {
      const cat = CAT[a.cat];
      const fill = h('div', 'fill');
      fill.style.width = `${((a.seconds / max) * 100).toFixed(1)}%`;
      fill.style.background = cat.color;
      const ic = h('i', `${cat.icon} ic`);
      ic.style.color = cat.color;
      add(l, add(h('div', 'row'), ic, h('span', 'name', a.name || a.key), h('span', 'time', dur(a.seconds)), add(h('div', 'bar'), fill)));
    }
    if (!apps.length) add(l, h('div', 'tt-empty', 'No apps yet'));
    return l;
  }

  function nowLine(activity, overrides) {
    const cur = activity && activity.current;
    if (!cur) return null;
    if (cur.locked || cur.idle) {
      return add(h('div', 'tt-now away'), h('i', 'fa-solid fa-mug-hot'), h('span', 'n', cur.locked ? 'Locked: not counting' : 'Away: not counting'));
    }
    if (!cur.key) return add(h('div', 'tt-now'), h('i', 'fa-regular fa-circle'), h('span', 'n', 'No app in focus'));
    const idleMin = Number(activity.idleMinutes) || 0;
    const cat = CAT[categoryOf(cur, overrides)];
    const dot = h('span', 'pulse');
    dot.style.background = cat.color;
    const since = cur.sinceMs ? dur((Date.now() - cur.sinceMs) / 1000) : '';
    const line = add(h('div', 'tt-now'), dot, h('span', 'n', cur.name || cur.key), h('span', 'c', cat.short), since ? h('span', 't', since) : null);
    line.title = idleBlind(activity) ? IDLE_BLIND : idleMin > 0 ? `Counting stops after ${idleMin} min without keyboard or mouse, and while the screen is locked` : '';
    return line;
  }

  // Whether time away from the keyboard can be told apart. The agent says
  // idleAvailable: false when the desktop gives it no idle time; then only
  // a locked screen stops the count, and the tile must not hide that.
  const idleBlind = (activity) => !!activity && activity.idleAvailable === false;
  const IDLE_BLIND = 'Time away is counted too: this desktop does not report idle time. Only a locked screen stops the count.';

  // A note when the tracker can see only part of the desktop, or cannot
  // tell time away. One note at a time (the tile has room for one): what it
  // says is returned, and the other one goes into the heading as a pill.
  // Returns { kind, el, chars, button } without adding it: the tile adds it
  // only where it fits, and says the same in the heading where it does not.
  function sourceNote(activity, act) {
    const make = (kind, icon, text, fix) => {
      const el = add(h('div', 'tt-note'), h('i', icon), h('span', '', text));
      if (fix) add(el, button('tt-fix', 'TURN ON', () => act('companion-enable')));
      return { kind, el, chars: text.length, button: !!fix };
    };
    if (!activity) return null;
    if (activity.source === 'companion') return idleBlind(activity) ? make('idle', 'fa-solid fa-user-clock', IDLE_BLIND) : null;
    if (activity.companionPending) return make('source', 'fa-solid fa-right-from-bracket', 'Companion turned on: log out and in once, then every app is counted.');
    return make('source', 'fa-solid fa-circle-info', activity.source === 'x11'
      ? 'Only XWayland apps are seen. Turn on the Xenon-Edge Companion to count every app.'
      : 'App focus is not visible. Turn on the Xenon-Edge Companion.', true);
  }

  // The same note squeezed into the tile's heading.
  function sourcePill(hd, activity, act, narrow, noted) {
    if (hd && idleBlind(activity) && noted !== 'idle') {
      const pill = add(h('span', 'tt-pill'), h('i', 'fa-solid fa-user-clock'), narrow ? null : h('span', '', 'NO IDLE CHECK'));
      pill.title = IDLE_BLIND;
      add(hd, pill);
    }
    if (!hd || !activity || activity.source === 'companion' || noted === 'source') return;
    if (activity.companionPending) {
      add(hd, add(h('span', 'tt-pill'), h('i', 'fa-solid fa-right-from-bracket'), narrow ? null : h('span', '', 'LOG IN AGAIN')));
      return;
    }
    add(hd, add(button('tt-pill', null, () => act('companion-enable')), h('i', 'fa-solid fa-eye'), narrow ? null : h('span', '', 'SEE ALL APPS')));
  }

  function goalBar(today, p) {
    const goalSec = (Number(p.goalHours) || 0) * 3600;
    if (!goalSec) return null;
    const cat = p.goalCategory === 'all' ? null : CAT[p.goalCategory];
    const done = cat ? today.cats[cat.id] : today.total;
    const f = Math.min(1, done / goalSec);
    const fill = h('div', 'fill');
    fill.style.width = `${(f * 100).toFixed(1)}%`;
    if (cat) fill.style.background = cat.color;
    return add(h('div', `tt-goal${f >= 1 ? ' met' : ''}`),
      add(h('div', 'top'), h('span', 'l', `${cat ? cat.label : 'Screen time'} goal`),
        h('span', 'v', f >= 1 ? `${dur(done)} · done` : `${dur(done)} / ${dur(goalSec)}`)),
      add(h('div', 'bar'), fill));
  }

  // ----------------------------------------------------------------- layout
  // The heights of the tile's parts, in em of the tile's font (the sizes in
  // dashboard.css under .w-tt). The tile's font grows with the tile, so a
  // count in pixels holds at one size only: these hold at every size. What is
  // wanted is added up in em, and the font is the largest at which it fits.
  const EM = { gap: 0.55, chart: 5, row: 1.47, rowGap: 0.45, sub: 0.9, now: 1.85, goal: 1.6, pill: 1.3 };
  const HEAD_PX = 22;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const listEm = (n) => (n > 0 ? n * EM.row + (n - 1) * EM.rowGap : 0);
  const sidesEm = (o) => [EM.chart + 0.8 + listEm(o.legend), 2 * EM.sub + 1.5 + EM.chart + listEm(o.apps)];
  function bodyEm(view, o) {
    return view === 'today' ? Math.max(EM.chart, listEm(o.legend))
      : view === 'stack' ? EM.chart + EM.gap + listEm(o.legend)
      : view === 'apps' ? listEm(o.apps)
      : view === 'full' ? Math.max(...sidesEm(o))
      : EM.chart + EM.gap + o.key;                // week, split: the bars and their key
  }
  const extraEm = (o) => (o.pill ? EM.pill : 0) + EM.gap + (o.goal ? EM.gap + EM.goal : 0) + (o.now ? EM.gap + EM.now : 0) + (o.note ? EM.gap + o.note : 0);
  // One thing less, least useful first; false when nothing is left to drop.
  function shrink(view, o) {
    const [left, right] = view === 'full' ? sidesEm(o) : [1, 0];
    if (view === 'full' && right >= left && o.apps > 2) o.apps -= 1;
    else if (o.legend > 2) o.legend -= 1;
    else if (o.apps > 2) o.apps -= 1;
    else if (o.now) o.now = false;
    else if (o.goal) o.goal = false;
    else if (o.apps > 1) o.apps -= 1;
    else if (o.legend > 1) o.legend -= 1;
    else return false;
    return true;
  }
  // A key of n entries on a line `em` wide: how tall it is.
  function keyEm(n, em) {
    const lines = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((em + 0.65) / 6.1))));
    return lines * 0.9 + (lines - 1) * 0.25;
  }
  // The page's text size (Look › Text), which scales every tile's font.
  function textScale() {
    try {
      const b = root.document && root.document.getElementById('board');
      const k = b ? parseFloat(b.style.getPropertyValue('--text-k')) : 1;
      return k > 0 ? k : 1;
    } catch (_) { return 1; }
  }

  // ----------------------------------------------------------------- widget

  W.define({
    id: 'time-tracker', name: 'Time Tracker', category: 'info', icon: 'fa-solid fa-hourglass-half', system: ['activity'],
    desc: 'Where your day goes: time in development tools, browsers, games, chat and design apps, counted from the app in focus. Counting stops after a few minutes without keyboard or mouse and while the screen is locked; the tile says so when the desktop cannot tell it that. Today as a donut, the week as bars, top apps, a daily goal.',
    size: { min: [2, 2], def: [6, 4], max: [12, 6] },
    props: [
      { key: 'view', label: 'Show', type: 'select', default: 'auto',
        options: [['auto', 'Fit the tile'], ['today', 'Today'], ['week', 'This week'], ['apps', 'Top apps']] },
      { key: 'rows', label: 'Rows in lists', type: 'number', default: 5, min: 1, max: 12 },
      { key: 'now', label: 'App in focus now', type: 'bool', default: true },
      { key: 'goalHours', label: 'Daily goal (hours, 0 = off)', type: 'number', default: 0, min: 0, max: 16 },
      { key: 'goalCategory', label: 'Goal counts', type: 'select', default: 'dev',
        options: [['dev', 'Development'], ['design', 'Design'], ['browser', 'Browsers'], ['comms', 'Communication'], ['games', 'Games (a limit)'], ['all', 'All screen time']] },
      { key: 'rules', label: 'Your categories (app = dev, browser, games, comms, design or other; one per line)', type: 'textarea', default: '', placeholder: 'obsidian = dev\nspotify = other' },
    ],
    render(c, { props: p, extra, act, tile }) {
      c.classList.add('w-tt');
      const activity = extra.activity;
      const overrides = parseOverrides(p.rules);
      if (activity === null || activity === undefined) {
        add(c, head('TIME TRACKER'));
        W.kit.skeleton(c, 3);
        return;
      }
      if (activity.error) return none(add(c, head('TIME TRACKER')), 'not counting', activity.error);
      const days = summarise(activity, overrides);
      const today = days[days.length - 1] || { total: 0, cats: Object.fromEntries(CATS.map((x) => [x.id, 0])), apps: [] };
      const week = days.slice(-7);
      const weekTotal = week.reduce((a, d) => a + d.total, 0);
      const active = week.filter((d) => d.total > 0).length || 1;

      // Pixel size of the tile (the editor's previews have it too); the
      // grid size stands in for it in tests.
      const px = tile && tile.px;
      const TW = px ? px.width : ((tile && tile.w) || 6) * 160;
      const TH = px ? px.height : ((tile && tile.h) || 4) * 120;
      let view = p.view;
      if (Math.min(TW, TH) < 200) view = 'ring';
      else if (view === 'auto') {
        // Everything at once needs six rows of the grid: five (561 px) cut
        // the app list off.
        view = TW >= 700 && TH >= 600 ? 'full' : TW >= 640 ? 'split' : TW < 420 ? (TH >= 330 ? 'stack' : 'ring') : 'today';
      }

      // The tile's box and the font it would have (dashboard.css: .card).
      const m = Math.min(TW, TH);
      const k = textScale();
      const cardFs = clamp(0.09 * m, 14, 50) * k;
      const pad = Math.min(22, 0.18 * m);
      const IW = TW - 2 * pad, IH = TH - 2 * pad;
      const goal = goalBar(today, p);
      const nowEl = p.now ? nowLine(activity, overrides) : null;
      const ncat = Math.max(1, CATS.filter((x) => today.cats[x.id] > 0).length);
      const nkey = Math.max(1, CATS.filter((x) => (view === 'week' ? week : [today]).some((d) => d.cats[x.id] > 0)).length);
      const napp = Math.max(1, today.apps.length);
      const rowsWanted = Math.max(1, Number(p.rows) || 5);
      const note = sourceNote(activity, act);
      const pills = (noted) => (idleBlind(activity) && noted !== 'idle') || (!!activity && activity.source !== 'companion' && noted !== 'source');
      // What fits, and at which font: everything wanted first, then with less.
      const plan = (v, withNote) => {
        const o = {
          legend: v === 'today' ? Math.min(rowsWanted, 4, ncat) : v === 'stack' ? Math.min(rowsWanted, 5, ncat) : v === 'full' ? Math.min(rowsWanted, ncat) : 0,
          apps: v === 'apps' || v === 'full' ? Math.min(rowsWanted, napp) : 0,
          key: keyEm(nkey, IW / cardFs), goal: !!goal, now: !!nowEl, note: 0,
          pill: pills(withNote ? note.kind : ''),
        };
        if (withNote) {
          // The note's lines at this width: its text is 0.7 em, about half as wide as tall.
          const perLine = Math.max(8, ((IW / cardFs) - 1.6 - (note.button ? 5.2 : 0)) / (0.7 * 0.5));
          o.note = 0.7 * (Math.ceil(note.chars / perLine) * 1.3 + 0.9) + 0.1;
        }
        const headPx = o.pill ? 0 : HEAD_PX * k;
        const font = () => (IH - headPx) / (bodyEm(v, o) + extraEm(o));
        // A large tile may come down to six tenths of its font; a small one
        // keeps its font (19 px is where the smallest text in here reaches 12)
        // and shows less instead.
        const floor = Math.min(cardFs, Math.max(cardFs * 0.6, 19 * k));
        // A note is not worth losing the charts' own lines for.
        if (withNote) return font() >= floor ? { o, fs: Math.min(cardFs, font()), headPx } : null;
        while (font() < floor && shrink(v, o));
        return { o, fs: Math.min(cardFs, font()), headPx };
      };
      // The ring beside its list needs width for both: a tile too narrow for
      // that at its font stacks them (as does one about as tall as it is
      // wide, where the list then has the whole width), or keeps the ring alone.
      const SIDE = EM.chart + 1.1 + 7.6;
      if (view === 'today') {
        const narrow = IW / plan('today').fs < SIDE;
        if (TH >= 330 && (narrow || IH >= IW * 0.85)) view = 'stack';
        else if (narrow) view = 'ring';
      }
      if (view === 'ring') { c.classList.add('tt-tiny'); add(c, donut(today.cats, today.total, 'today')); return; }
      const noted = note && TW >= 480 && plan(view, true);
      const { o, fs, headPx } = noted || plan(view, false);
      // Set outright: every height above was counted at this font.
      c.style.fontSize = `${fs.toFixed(1)}px`;
      const wEm = IW / fs;
      const room = (IH - headPx) / fs - extraEm(o);            // what the charts and lists get, in em
      const chartEm = room - (bodyEm(view, o) - EM.chart);    // the ring's or the bars' share of it

      const kicker = view === 'week' ? 'THIS WEEK' : view === 'apps' ? 'TOP APPS TODAY' : 'TIME TRACKER';
      const meta = view === 'week' ? `${dur(weekTotal)} · avg ${dur(weekTotal / active)}` : dur(today.total, true);
      c.classList.toggle('tt-stacked', view === 'stack');
      const hd = head(kicker, meta);
      add(c, hd);
      const goalSec = p.goalCategory === 'all' ? (Number(p.goalHours) || 0) * 3600 : 0;
      // The ring never takes the width its list needs, nor more height than there is.
      const ring = (maxEm) => { const d = donut(today.cats, today.total, 'today'); d.style.maxHeight = `${Math.max(3, maxEm).toFixed(2)}em`; d.style.minHeight = `${Math.min(4.5, Math.max(3, maxEm)).toFixed(2)}em`; return d; };
      // Seven bars in `em` of width: full times above them, short ones, or none.
      const bars = (em) => { const pitch = (em + 0.55) / 7; return weekBars(week, goalSec, { vals: pitch >= 2.5 ? 'full' : pitch >= 1.75 ? 'short' : 'none', shortDays: pitch < 2.5 }); };

      if (view === 'today') {
        const side = Math.min(9.5, room, wEm - 1.1 - 7.6);
        add(c, add(h('div', 'tt-today'), ring(side), legend(today.cats, today.total, o.legend, wEm - side - 1.1 < 11.5)));
      } else if (view === 'stack') {
        add(c, add(h('div', 'tt-today'), ring(Math.min(8.5, wEm, chartEm))), legend(today.cats, today.total, o.legend, wEm < 11.5));
      } else if (view === 'week') {
        add(c, bars(wEm));
        add(c, keyRow(week));
      } else if (view === 'apps') {
        add(c, topApps(today.apps, o.apps));
      } else if (view === 'split') {
        const side = Math.min(9.5, chartEm, wEm * 0.4);
        add(c, add(h('div', 'tt-split'), add(h('div', 'tt-today'), ring(side)), bars(wEm - side - 1.2)));
        add(c, keyRow([today]));
      } else {
        const leftEm = (wEm - 1.4) * 0.4, rightEm = (wEm - 1.4) * 0.6;
        add(c, add(h('div', 'tt-full'),
          add(h('div', 'tt-today tt-col'), ring(Math.min(8.5, leftEm, room - 0.8 - listEm(o.legend))), legend(today.cats, today.total, o.legend, leftEm < 11.5)),
          add(h('div', 'tt-right'), add(h('div', 'tt-sub'), h('span', '', 'THIS WEEK'), h('span', 'm', `${dur(weekTotal)} · avg ${dur(weekTotal / active)}/day`)),
            bars(rightEm), add(h('div', 'tt-sub'), h('span', '', 'TOP APPS TODAY')), topApps(today.apps, o.apps))));
      }
      // The extras the plan found room for, most useful first.
      if (o.goal) add(c, goal);
      if (o.now) add(c, nowEl);
      if (noted) add(c, note.el);
      sourcePill(hd, activity, act, TW < 460, noted ? note.kind : '');
    },
  });

  function keyRow(week) {
    const totals = Object.fromEntries(CATS.map((x) => [x.id, 0]));
    for (const d of week) for (const k of Object.keys(totals)) totals[k] += d.cats[k];
    const row = h('div', 'tt-key');
    for (const cat of CATS) {
      if (!totals[cat.id]) continue;
      const dot = h('span', 'dot');
      dot.style.background = cat.color;
      add(row, add(h('span', 'k'), dot, h('span', '', `${cat.short} ${dur(totals[cat.id])}`)));
    }
    return row;
  }

  W.activity = { CATS, categoryOf, parseOverrides, summarise, dur };
})(typeof window !== 'undefined' ? window : globalThis);
