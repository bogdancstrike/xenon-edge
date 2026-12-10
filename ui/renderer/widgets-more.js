// EdgeLine widgets: media, notifications, panel controls, notes and info.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, bar, none, head, agoText } = K;

  // ------------------------------------------------------------------ media

  W.define({
    id: 'now-playing', name: 'Now playing', category: 'media', icon: 'fa-solid fa-compact-disc',
    desc: 'Title, artist, progress and transport buttons for any MPRIS player.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'controls', label: 'Buttons', type: 'bool', default: true },
      { key: 'progress', label: 'Progress bar', type: 'bool', default: true },
    ],
    render(c, { s, props: p, act }) {
      c.classList.add('w-media');
      const np = s.nowPlaying || {};
      const art = h('div', 'art', np.valid ? (np.player || '').slice(0, 10).toUpperCase() : '♪');
      add(c, art);
      const body = h('div', 'body');
      if (!np.valid) {
        add(body, h('div', 'title', 'Nothing playing'), h('div', 'by', s.sessionBusOk === false ? 'no session bus' : 'start a player and it appears here'));
        add(c, body);
        return;
      }
      add(body, h('div', 'title', np.title || 'Untitled'), h('div', 'by', [np.artist, np.album].filter(Boolean).join(' — ')));
      if (p.progress && np.lengthUs > 0 && np.positionUs >= 0) add(body, bar(np.positionUs / np.lengthUs));
      add(c, body);
      if (p.controls) {
        const btn = (cls, label, action) => {
          const b = button(`btn${cls ? ` ${cls}` : ''}`, label, () => act('media', action));
          b.dataset.action = action;
          return b;
        };
        add(c, add(h('div', 'ctl'), btn('', '‹‹', 'previous'),
          btn('play', np.status === 'Playing' ? '❙❙' : '▶', 'playpause'), btn('', '››', 'next')));
      }
    },
  });

  W.define({
    id: 'media-controls', name: 'Media buttons', category: 'media', icon: 'fa-solid fa-forward',
    desc: 'Large previous, play/pause and next buttons for touch.',
    size: { min: [2, 1], def: [3, 1], max: [8, 3] },
    props: [],
    render(c, { s, act }) {
      c.classList.add('w-mediactl');
      const playing = (s.nowPlaying || {}).status === 'Playing';
      for (const [label, action, cls] of [['⏮', 'previous', ''], [playing ? '⏸' : '▶', 'playpause', ' play'], ['⏭', 'next', '']]) {
        const b = button(`big-btn${cls}`, label, () => act('media', action));
        b.dataset.action = action;
        add(c, b);
      }
    },
  });

  W.define({
    id: 'notifications', name: 'Notifications', category: 'media', icon: 'fa-regular fa-bell',
    desc: 'The latest desktop notifications, newest first.',
    size: { min: [3, 2], def: [4, 6], max: [8, 6] },
    props: [{ key: 'clear', label: 'Clear button', type: 'bool', default: true }],
    render(c, { s, props: p, act }) {
      c.classList.add('w-notify');
      const list = s.notifications || [];
      const hd = add(h('div', 'head'), h('span', 'kicker', 'NOTIFICATIONS'));
      if (list.length) add(hd, h('span', 'badge', list.length));
      add(c, hd);
      if (!s.notifyActive) return none(c, 'not listening', s.notifyError || 'the session bus refused a monitor');
      const wrap = h('div', 'list');
      if (!list.length) add(wrap, h('div', 'empty', 'All caught up'));
      for (const n of list.slice(0, 8)) {
        add(wrap, add(h('div', 'item'),
          add(h('div', 'top'), h('span', 'app', (n.app || '').toUpperCase()), h('span', 'when', agoText(n.whenMs))),
          h('div', 'title', n.summary), n.body ? h('div', 'text', n.body) : null));
      }
      add(c, wrap);
      if (p.clear && list.length) add(c, add(h('div', 'actions'), button('', 'CLEAR ALL', () => act('notifications-clear'))));
    },
  });

  // --------------------------------------------------------------- controls

  W.define({
    id: 'brightness', name: 'Panel brightness', category: 'controls', icon: 'fa-solid fa-sun',
    desc: 'The Edge’s backlight: big − and + buttons and a level bar.',
    size: { min: [2, 1], def: [4, 2], max: [16, 4] },
    props: [{ key: 'step', label: 'Step', type: 'number', default: 10, min: 1, max: 50 }],
    render(c, { props: p, act, extra }) {
      c.classList.add('w-bright');
      const v = extra.ddc && extra.ddc.values && extra.ddc.values['10'];
      const cur = v && v.value >= 0 ? v.value : -1;
      const max = v && v.max > 0 ? v.max : 100;
      add(c, add(h('div', 'head'), h('span', 'kicker', 'BRIGHTNESS'), h('span', 'meta', cur >= 0 ? `${Math.round((cur / max) * 100)}%` : '—')));
      const row = h('div', 'row');
      add(row,
        button('big-btn', '−', () => cur >= 0 && act('ddc', { code: 16, value: Math.max(0, cur - p.step) })),
        add(h('div', 'level'), bar(cur >= 0 ? cur / max : 0)),
        button('big-btn', '+', () => cur >= 0 && act('ddc', { code: 16, value: Math.min(max, cur + p.step) })));
      add(c, row);
    },
  });

  W.define({
    id: 'page-switcher', name: 'Page switcher', category: 'controls', icon: 'fa-solid fa-table-columns',
    desc: 'A button per dashboard page; the current one highlighted.',
    size: { min: [2, 1], def: [6, 1], max: [16, 2] },
    props: [],
    render(c, { act, extra }) {
      c.classList.add('w-pages');
      const doc = extra.pages || { pages: [] };
      for (const pg of doc.pages || [])
        add(c, button(`pill${pg.id === doc.active ? ' accent' : ''}`, pg.name, () => act('page', pg.id)));
    },
  });

  W.define({
    id: 'desktop-button', name: 'Back to desktop', category: 'controls', icon: 'fa-solid fa-display',
    desc: 'One tap gives the panel back to the desktop (same as Alt+`).',
    size: { min: [1, 1], def: [2, 1], max: [6, 3] },
    props: [{ key: 'label', label: 'Label', type: 'text', default: 'Desktop' }],
    render(c, { props: p, act }) {
      c.classList.add('w-action');
      add(c, button('action', `⇱ ${p.label || 'Desktop'}`, () => act('mode', 'desktop')));
    },
  });

  W.define({
    id: 'launcher', name: 'Launcher', category: 'controls', icon: 'fa-solid fa-rocket',
    desc: 'Buttons that open apps or web pages.',
    size: { min: [2, 1], def: [6, 2], max: [16, 6] },
    props: [{ key: 'items', label: 'Buttons (one per line: Label | app id or https:// link)', type: 'launcher',
      default: 'Files | org.gnome.Nautilus.desktop\nTerminal | org.gnome.Terminal.desktop\nGitHub | https://github.com' }],
    render(c, { props: p, act }) {
      c.classList.add('w-launcher');
      const items = String(p.items || '').split('\n').map((l) => l.split('|').map((x) => x.trim()))
        .filter((x) => x[0] && x[1]).slice(0, 12);
      if (!items.length) return none(c, 'no buttons yet', 'add some in the tile’s settings');
      for (const [label, target] of items) {
        const web = /^https?:\/\//i.test(target);
        add(c, button('launch', '', () => act('launch', { target })))
          .append(h('span', 'glyph', web ? '↗' : label.slice(0, 1).toUpperCase()), h('span', 'label', label));
      }
    },
  });

  W.define({
    id: 'profiles', name: 'Picture profiles', category: 'controls', icon: 'fa-solid fa-layer-group',
    desc: 'Apply a saved picture profile with one tap.',
    size: { min: [2, 1], def: [4, 2], max: [16, 4] },
    props: [],
    render(c, { act, extra }) {
      c.classList.add('w-pages');
      const list = (extra.profiles && extra.profiles.profiles) || [];
      const active = extra.profiles && extra.profiles.active;
      if (!list.length) return none(c, 'no profiles', 'save one on the Profiles page');
      for (const pr of list.slice(0, 10))
        add(c, button(`pill${pr.name === active ? ' accent' : ''}`, pr.name, () => act('profile', pr.name)));
    },
  });

  // ------------------------------------------------------------------- info

  W.define({
    id: 'note', name: 'Note', category: 'info', icon: 'fa-regular fa-note-sticky',
    desc: 'Your own text: a reminder, a heading, a quote.',
    size: { min: [1, 1], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'text', label: 'Text', type: 'textarea', default: 'Write something here' },
      { key: 'title', label: 'Title', type: 'text', default: '' },
      { key: 'size', label: 'Text size', type: 'select', default: 'm', options: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Huge']] },
      { key: 'align', label: 'Align', type: 'select', default: 'left', options: [['left', 'Left'], ['center', 'Centre']] },
      { key: 'tone', label: 'Colour', type: 'select', default: 'card', options: [['card', 'Card'], ['accent', 'Accent'], ['sticky', 'Sticky note']] },
    ],
    render(c, { props: p }) {
      c.classList.add('w-note', `size-${p.size}`, `align-${p.align}`, `tone-${p.tone}`);
      if (p.title) add(c, h('div', 'kicker', p.title.toUpperCase()));
      add(c, h('div', 'text', p.text));
    },
  });

  W.define({
    id: 'todo', name: 'To-do', category: 'info', icon: 'fa-regular fa-square-check',
    desc: 'A checklist you tick by touch; saved with the page.',
    size: { min: [2, 2], def: [4, 3], max: [8, 6] },
    props: [
      { key: 'title', label: 'Title', type: 'text', default: 'TO DO' },
      { key: 'items', label: 'Items (one per line, [x] for done)', type: 'textarea', default: 'Water the plants\n[x] Back up photos\nCall mum' },
    ],
    render(c, { props: p, act }) {
      c.classList.add('w-todo');
      const lines = String(p.items || '').split('\n').filter((l) => l.trim());
      const done = lines.filter((l) => /^\[x\]/i.test(l.trim())).length;
      add(c, head((p.title || 'TO DO').toUpperCase(), lines.length ? `${done}/${lines.length}` : ''));
      const list = h('div', 'items');
      lines.slice(0, 10).forEach((line, i) => {
        const isDone = /^\[x\]/i.test(line.trim());
        const text = line.trim().replace(/^\[x\]\s*/i, '');
        add(list, add(button(`item${isDone ? ' done' : ''}`, '', () => {
          const next = lines.map((l, j) => (j !== i ? l : isDone ? text : `[x] ${text}`));
          act('props', { items: next.join('\n') });
        }), h('span', 'box', isDone ? '✓' : ''), h('span', 'label', text)));
      });
      add(c, list);
    },
  });

  W.define({
    id: 'image', name: 'Picture', category: 'info', icon: 'fa-regular fa-image',
    desc: 'A photo or artwork of your choosing.',
    size: { min: [1, 1], def: [4, 4], max: [16, 6] },
    props: [
      { key: 'src', label: 'Picture', type: 'image', default: '' },
      { key: 'fit', label: 'Fit', type: 'select', default: 'cover', options: [['cover', 'Fill the tile'], ['contain', 'Show all']] },
      { key: 'caption', label: 'Caption', type: 'text', default: '' },
    ],
    render(c, { props: p }) {
      c.classList.add('w-image');
      if (!p.src) return none(c, 'no picture', 'choose one in the tile’s settings');
      const img = h('img');
      img.src = p.src;
      img.style.objectFit = p.fit === 'contain' ? 'contain' : 'cover';
      add(c, img);
      if (p.caption) add(c, h('div', 'caption', p.caption));
    },
  });

  const WMO = {
    0: ['Clear', '☀'], 1: ['Mostly clear', '🌤'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁'],
    45: ['Fog', '🌫'], 48: ['Rime fog', '🌫'], 51: ['Light drizzle', '🌦'], 53: ['Drizzle', '🌦'], 55: ['Heavy drizzle', '🌧'],
    61: ['Light rain', '🌦'], 63: ['Rain', '🌧'], 65: ['Heavy rain', '🌧'], 66: ['Freezing rain', '🌧'], 67: ['Freezing rain', '🌧'],
    71: ['Light snow', '🌨'], 73: ['Snow', '🌨'], 75: ['Heavy snow', '❄'], 77: ['Snow grains', '🌨'],
    80: ['Showers', '🌦'], 81: ['Showers', '🌧'], 82: ['Violent showers', '⛈'], 85: ['Snow showers', '🌨'], 86: ['Snow showers', '❄'],
    95: ['Thunderstorm', '⛈'], 96: ['Thunderstorm, hail', '⛈'], 99: ['Thunderstorm, hail', '⛈'],
  };

  W.define({
    id: 'weather', name: 'Weather', category: 'info', icon: 'fa-solid fa-cloud-sun',
    desc: 'Current conditions and the next days, from Open-Meteo (no account needed).',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'city', label: 'City', type: 'text', default: 'Bucharest' },
      { key: 'units', label: 'Units', type: 'select', default: 'c', options: [['c', '°C'], ['f', '°F']] },
      { key: 'days', label: 'Forecast days', type: 'number', default: 3, min: 0, max: 6 },
    ],
    render(c, { props: p, extra }) {
      c.classList.add('w-weather');
      const wx = extra.weather ? extra.weather(p.city, p.units) : null;
      add(c, head((p.city || 'WEATHER').toUpperCase(), wx && wx.ok ? wx.place : ''));
      if (!wx) return none(c, 'loading…');
      if (!wx.ok) return none(c, 'no weather', wx.error);
      const [label, glyph] = WMO[wx.code] || ['—', '·'];
      add(c, add(h('div', 'now'), h('span', 'glyph', glyph),
        add(h('span', 'temp'), h('span', null, Math.round(wx.temp)), h('span', 'unit', `°${p.units === 'f' ? 'F' : 'C'}`)),
        add(h('span', 'desc'), h('span', null, label), h('span', 'dim', `feels ${Math.round(wx.feels)}° · wind ${Math.round(wx.wind)} km/h`))));
      const days = (wx.daily || []).slice(1, 1 + p.days);
      if (days.length) {
        const row = h('div', 'days');
        for (const d of days)
          add(row, add(h('div', 'day'), h('span', 'dn', new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })),
            h('span', 'g', (WMO[d.code] || ['', '·'])[1]), h('span', 'hl', `${Math.round(d.max)}° / ${Math.round(d.min)}°`)));
        add(c, row);
      }
    },
  });

  W.define({
    id: 'spacer', name: 'Spacer', category: 'info', icon: 'fa-regular fa-square',
    desc: 'An empty or tinted block to balance a layout.',
    size: { min: [1, 1], def: [2, 2], max: [16, 6] },
    props: [{ key: 'style', label: 'Look', type: 'select', default: 'clear', options: [['clear', 'Invisible'], ['card', 'Empty card'], ['accent', 'Accent band']] }],
    render(c, { props: p }) {
      c.classList.add('w-spacer', `look-${p.style}`);
    },
  });

  // A plugin a template names but which is not installed (yet).
  W.placeholder = function placeholder(c, pluginId) {
    c.classList.add('w-missing');
    add(c, h('div', 'kicker', 'PLUGIN'));
    add(c, h('div', 'name', W.PLUGIN_NAMES[pluginId] || pluginId));
    add(c, h('div', 'why', 'not installed yet'));
  };
})(typeof window !== 'undefined' ? window : globalThis);
