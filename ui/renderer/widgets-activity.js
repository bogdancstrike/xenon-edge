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
  function weekBars(days, goalSec) {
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
      add(col, h('div', 'val', d.total ? dur(d.total) : ''), add(h('div', 'track'), stack),
        add(h('div', 'day'), h('span', 'long', i === days.length - 1 ? 'Today' : WEEKDAY[day.getDay()]), h('span', 'short', WEEKDAY[day.getDay()].slice(0, 2))));
      add(wrap, col);
    });
    return wrap;
  }

  function legend(cats, total, rows) {
    const l = h('div', 'tt-legend');
    const order = CATS.filter((c) => cats[c.id] > 0).sort((a, b) => cats[b.id] - cats[a.id]);
    for (const cat of order.slice(0, rows)) {
      const pct = total ? cats[cat.id] / total : 0;
      const fill = h('div', 'fill');
      fill.style.width = `${(pct * 100).toFixed(1)}%`;
      fill.style.background = cat.color;
      const dot = h('span', 'dot');
      dot.style.background = cat.color;
      add(l, add(h('div', 'row'), dot, add(h('span', 'name'), h('span', 'long', cat.label), h('span', 'short', cat.short)), h('span', 'pct', `${Math.round(pct * 100)}%`),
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
    const cat = CAT[categoryOf(cur, overrides)];
    const dot = h('span', 'pulse');
    dot.style.background = cat.color;
    const since = cur.sinceMs ? dur((Date.now() - cur.sinceMs) / 1000) : '';
    return add(h('div', 'tt-now'), dot, h('span', 'n', cur.name || cur.key), h('span', 'c', cat.short), since ? h('span', 't', since) : null);
  }

  // A note when the tracker can see only part of the desktop.
  function sourceNote(c, activity, act) {
    if (!activity || activity.source === 'companion') return;
    if (activity.companionPending) {
      add(c, add(h('div', 'tt-note'), h('i', 'fa-solid fa-right-from-bracket'),
        h('span', '', 'Companion turned on: log out and in once, then every app is counted.')));
      return;
    }
    const note = add(h('div', 'tt-note'), h('i', 'fa-solid fa-circle-info'),
      h('span', '', activity.source === 'x11'
        ? 'Only XWayland apps are seen. Turn on the Xenon-Edge Companion to count every app.'
        : 'App focus is not visible. Turn on the Xenon-Edge Companion.'));
    add(note, button('tt-fix', 'TURN ON', () => act('companion-enable')));
    add(c, note);
  }

  // The same note squeezed into the tile's heading.
  function sourcePill(hd, activity, act, narrow) {
    if (!hd || !activity || activity.source === 'companion') return;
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

  // ----------------------------------------------------------------- widget

  W.define({
    id: 'time-tracker', name: 'Time Tracker', category: 'info', icon: 'fa-solid fa-hourglass-half', system: ['activity'],
    desc: 'Where your day goes: time in development tools, browsers, games, chat and design apps, counted from the app in focus while you are at the machine. Today as a donut, the week as bars, top apps, a daily goal.',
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

      const kicker = view === 'week' ? 'THIS WEEK' : view === 'apps' ? 'TOP APPS TODAY' : 'TIME TRACKER';
      const meta = view === 'week' ? `${dur(weekTotal)} · avg ${dur(weekTotal / active)}` : dur(today.total, true);
      c.classList.toggle('tt-tiny', view === 'ring');
      c.classList.toggle('tt-stacked', view === 'stack');
      const hd = view === 'ring' ? null : head(kicker, meta);
      if (hd) add(c, hd);
      const goalSec = p.goalCategory === 'all' ? (Number(p.goalHours) || 0) * 3600 : 0;

      if (view === 'ring') {
        add(c, donut(today.cats, today.total, 'today'));
      } else if (view === 'today') {
        add(c, add(h('div', 'tt-today'), donut(today.cats, today.total, 'today'), legend(today.cats, today.total, Math.min(p.rows, 4))));
      } else if (view === 'stack') {
        add(c, add(h('div', 'tt-today'), donut(today.cats, today.total, 'today')), legend(today.cats, today.total, Math.min(p.rows, TH >= 520 ? 5 : 3)));
      } else if (view === 'week') {
        add(c, weekBars(week, goalSec));
        add(c, keyRow(week));
      } else if (view === 'apps') {
        add(c, topApps(today.apps, Math.min(p.rows, Math.max(1, Math.floor((TH - 70) / 42)))));
      } else if (view === 'split') {
        add(c, add(h('div', 'tt-split'), add(h('div', 'tt-today'), donut(today.cats, today.total, 'today')), weekBars(week, goalSec)));
        add(c, keyRow([today]));
      } else {
        add(c, add(h('div', 'tt-full'),
          add(h('div', 'tt-today tt-col'), donut(today.cats, today.total, 'today'), legend(today.cats, today.total, Math.min(p.rows, Math.max(1, Math.floor((TH - 470) / 46))))),
          add(h('div', 'tt-right'), add(h('div', 'tt-sub'), h('span', '', 'THIS WEEK'), h('span', 'm', `${dur(weekTotal)} · avg ${dur(weekTotal / active)}/day`)),
            weekBars(week, goalSec), add(h('div', 'tt-sub'), h('span', '', 'TOP APPS TODAY')), topApps(today.apps, Math.min(p.rows, Math.max(1, Math.floor((TH - 400) / 46)))))));
      }
      if (view === 'ring') return;
      // The extras below take room from the charts: each is added only
      // while the tile has height to spare, most useful first.
      const need = { today: 190, stack: 300, week: 250, apps: 130, split: 250, full: 560 }[view] || 200;
      let spare = TH - 56 - need;
      const goal = goalBar(today, p);
      if (goal && spare >= 46) { add(c, goal); spare -= 46; }
      if (p.now && spare >= 44) { add(c, nowLine(activity, overrides)); spare -= 44; }
      if (spare >= 66 && TW >= 480) sourceNote(c, activity, act);
      else sourcePill(hd, activity, act, TW < 460);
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
