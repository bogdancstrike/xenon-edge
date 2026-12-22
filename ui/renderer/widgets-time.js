// EdgeLine widgets: time and date.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const { h, add, pad, button, svg, zoned, clockText, uptimeText, state } = W.kit;

  const TZ = { key: 'tz', label: 'Time zone', type: 'text', default: '',
    placeholder: 'local, or e.g. Europe/Bucharest' };

  W.define({
    id: 'clock', family: ['clocks', 1], name: 'Clock', category: 'time', icon: 'fa-regular fa-clock',
    desc: 'Large digital clock with date and uptime.',
    size: { min: [2, 2], def: [4, 4], max: [16, 6] },
    props: [
      { key: 'h24', label: '24-hour', type: 'bool', default: true },
      { key: 'seconds', label: 'Seconds', type: 'bool', default: true },
      { key: 'date', label: 'Date line', type: 'bool', default: true },
      { key: 'uptime', label: 'Uptime', type: 'bool', default: true },
      { key: 'label', label: 'Label', type: 'text', default: 'LOCAL TIME' },
      TZ,
    ],
    render(c, { s, props: p }) {
      c.classList.add('w-clock');
      const t = zoned(new Date(), p.tz);
      if (p.label) add(c, h('div', 'kicker', p.label.toUpperCase()));
      const row = add(h('div', 'row'), h('div', 'clock', clockText(t.h, t.m, p.h24)));
      if (p.seconds) add(row, h('div', 'secs', pad(t.s)));
      else if (!p.h24) add(row, h('div', 'secs', t.h < 12 ? 'AM' : 'PM'));
      add(c, row);
      const foot = h('div', 'foot');
      if (p.date) add(foot, h('span', null, W.kit.dateText(t.d, { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase()));
      if (p.uptime && s.uptimeSec >= 0) add(foot, h('span', 'up', `UP ${uptimeText(s.uptimeSec)}`));
      add(c, foot);
    },
  });

  W.define({
    id: 'analog-clock', family: ['clocks', 2], name: 'Analog clock', category: 'time', icon: 'fa-solid fa-clock',
    desc: 'A clock face with hands; optional numerals and seconds.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [
      { key: 'seconds', label: 'Second hand', type: 'bool', default: true },
      { key: 'numerals', label: 'Numerals', type: 'bool', default: true },
      { key: 'label', label: 'Caption', type: 'text', default: '' },
      TZ,
    ],
    render(c, { props: p }) {
      c.classList.add('w-analog');
      const t = zoned(new Date(), p.tz);
      const face = svg('svg', { viewBox: '0 0 200 200', class: 'face' });
      face.append(svg('circle', { cx: 100, cy: 100, r: 96, class: 'dial' }));
      for (let i = 0; i < 60; i++) {
        const a = (i * Math.PI) / 30;
        const big = i % 5 === 0;
        const r1 = big ? 80 : 86;
        face.append(svg('line', {
          x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1,
          x2: 100 + Math.sin(a) * 91, y2: 100 - Math.cos(a) * 91, class: big ? 'tick big' : 'tick',
        }));
        if (big && p.numerals) {
          const n = svg('text', { x: 100 + Math.sin(a) * 66, y: 100 - Math.cos(a) * 66 + 6, class: 'num' });
          n.textContent = String(i === 0 ? 12 : i / 5);
          face.append(n);
        }
      }
      const hand = (deg, len, cls) => face.append(svg('line', {
        x1: 100, y1: 100, x2: 100 + Math.sin((deg * Math.PI) / 180) * len,
        y2: 100 - Math.cos((deg * Math.PI) / 180) * len, class: cls }));
      hand((t.h % 12) * 30 + t.m / 2, 48, 'hand hour');
      hand(t.m * 6 + t.s / 10, 70, 'hand minute');
      if (p.seconds) hand(t.s * 6, 78, 'hand second');
      face.append(svg('circle', { cx: 100, cy: 100, r: 4, class: 'pin' }));
      add(c, face);
      if (p.label) add(c, h('div', 'caption', p.label));
    },
  });

  W.define({
    id: 'date', family: ['day', 1], name: 'Date', category: 'time', icon: 'fa-regular fa-calendar',
    desc: 'Weekday, day and month, set large.',
    size: { min: [2, 2], def: [3, 2], max: [8, 6] },
    props: [
      { key: 'week', label: 'Week number', type: 'bool', default: true },
      { key: 'year', label: 'Year', type: 'bool', default: false },
    ],
    render(c, { props: p }) {
      c.classList.add('w-date');
      const d = new Date();
      add(c, h('div', 'kicker', W.kit.dateText(d, { weekday: 'long' }).toUpperCase()));
      add(c, add(h('div', 'big'), h('span', 'day', d.getDate()),
        h('span', 'mon', W.kit.dateText(d, { month: 'short' }).toUpperCase())));
      const meta = [];
      if (p.year) meta.push(String(d.getFullYear()));
      if (p.week) {
        const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
        const wk = Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7);
        meta.push(`WEEK ${wk}`);
      }
      if (meta.length) add(c, h('div', 'meta', meta.join(' · ')));
    },
  });

  W.define({
    id: 'calendar', family: ['calendar', 1], name: 'Month calendar', category: 'time', icon: 'fa-solid fa-calendar-days',
    desc: 'This month at a glance, today marked.',
    size: { min: [3, 3], def: [4, 4], max: [8, 6] },
    props: [{ key: 'monday', label: 'Week starts Monday', type: 'bool', default: true }],
    render(c, { props: p }) {
      c.classList.add('w-calendar');
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      add(c, h('div', 'kicker', W.kit.dateText(now, { month: 'long', year: 'numeric' }).toUpperCase()));
      const grid = h('div', 'grid');
      const names = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(2024, 0, (p.monday ? 1 : 7) + i);   // 2024-01-01 was a Monday
        names.push(W.kit.dateText(d, { weekday: 'narrow' }));
      }
      for (const n of names) add(grid, h('div', 'dow', n));
      const offset = (first.getDay() + (p.monday ? 6 : 0)) % 7;
      for (let i = 0; i < offset; i++) add(grid, h('div', 'cell'));
      for (let d = 1; d <= days; d++) {
        const dow = (offset + d - 1) % 7;
        const weekend = p.monday ? dow >= 5 : dow === 0 || dow === 6;
        add(grid, h('div', `cell${d === now.getDate() ? ' today' : ''}${weekend ? ' we' : ''}`, d));
      }
      add(c, grid);
    },
  });

  W.define({
    id: 'world-clock', name: 'World clocks', category: 'time', icon: 'fa-solid fa-earth-europe',
    desc: 'Several cities side by side, with day/night.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'zones', label: 'Cities (one per line: Label = Zone)', type: 'textarea',
        default: 'London = Europe/London\nNew York = America/New_York\nTokyo = Asia/Tokyo' },
      { key: 'h24', label: '24-hour', type: 'bool', default: true },
    ],
    render(c, { props: p }) {
      c.classList.add('w-world');
      const now = new Date();
      const rows = String(p.zones || '').split('\n').map((l) => l.split('=').map((x) => x.trim()))
        .filter((x) => x[0]).slice(0, 8);
      const list = h('div', 'zones');
      for (const [label, zone] of rows) {
        const t = zoned(now, zone || label);
        const day = t.h >= 7 && t.h < 19;
        const local = zoned(now, '');
        const diff = Math.round(((t.d - local.d) / 3600000) * 2) / 2;
        add(list, add(h('div', 'zone'),
          h('div', 'city', label),
          h('div', 'time', clockText(t.h, t.m, p.h24)),
          h('div', 'sub', `${day ? '☀' : '☾'} ${diff === 0 ? 'local' : `${diff > 0 ? '+' : ''}${diff}h`}`)));
      }
      add(c, list);
    },
  });

  W.define({
    id: 'countdown', family: ['timers', 1], name: 'Countdown', category: 'time', icon: 'fa-solid fa-hourglass-half',
    desc: 'Days, hours and minutes to an event.',
    size: { min: [2, 2], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'label', label: 'Event', type: 'text', default: 'New Year' },
      { key: 'target', label: 'Date and time (YYYY-MM-DD HH:MM)', type: 'text', default: '' },
    ],
    render(c, { props: p }) {
      c.classList.add('w-countdown');
      let target = p.target ? new Date(String(p.target).replace(' ', 'T')) : null;
      if (!target || Number.isNaN(target.getTime())) target = new Date(new Date().getFullYear() + 1, 0, 1);
      const ms = target - Date.now();
      add(c, h('div', 'kicker', (p.label || 'COUNTDOWN').toUpperCase()));
      if (ms <= 0) {
        add(c, h('div', 'done', 'Now!'));
        return;
      }
      const d = Math.floor(ms / 86400000);
      const hh = Math.floor((ms % 86400000) / 3600000);
      const mm = Math.floor((ms % 3600000) / 60000);
      const ss = Math.floor((ms % 60000) / 1000);
      const unit = (v, u) => add(h('div', 'unit'), h('div', 'v', v), h('div', 'u', u));
      add(c, add(h('div', 'units'), unit(d, 'DAYS'), unit(pad(hh), 'HRS'), unit(pad(mm), 'MIN'), unit(pad(ss), 'SEC')));
      add(c, h('div', 'meta', W.kit.dateTimeText(target, { dateStyle: 'medium', timeStyle: 'short' })));
    },
  });

  function fmtDuration(ms, tenths) {
    const t = Math.max(0, ms);
    const hh = Math.floor(t / 3600000);
    const mm = Math.floor((t % 3600000) / 60000);
    const ss = Math.floor((t % 60000) / 1000);
    const body = hh > 0 ? `${hh}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;
    return tenths ? `${body}.${Math.floor((t % 1000) / 100)}` : body;
  }

  W.define({
    id: 'stopwatch', family: ['timers', 3], name: 'Stopwatch', category: 'time', icon: 'fa-solid fa-stopwatch',
    desc: 'Tap to start and stop, with laps.',
    size: { min: [2, 2], def: [4, 2], max: [8, 6] },
    props: [],
    render(c, { tile, preview, rerender }) {
      c.classList.add('w-stopwatch');
      const st = state(tile.id, { running: false, start: 0, acc: 0, laps: [] });
      const elapsed = st.acc + (st.running ? Date.now() - st.start : 0);
      add(c, h('div', 'kicker', 'STOPWATCH'));
      add(c, h('div', 'big', fmtDuration(elapsed, true)));
      const btns = h('div', 'btns');
      add(btns,
        button(`pill${st.running ? '' : ' accent'}`, st.running ? 'Stop' : 'Start', () => {
          if (preview) return;
          if (st.running) { st.acc += Date.now() - st.start; st.running = false; } else { st.start = Date.now(); st.running = true; }
          rerender();
        }),
        button('pill', st.running ? 'Lap' : 'Reset', () => {
          if (preview) return;
          if (st.running) st.laps.unshift(elapsed); else { st.acc = 0; st.laps = []; }
          rerender();
        }));
      add(c, btns);
      if (st.laps.length) add(c, h('div', 'meta', st.laps.slice(0, 3).map((l, i) => `L${st.laps.length - i} ${fmtDuration(l, true)}`).join('   ')));
    },
    live: 100,   // re-render faster while running
  });

  W.define({
    id: 'timer', family: ['timers', 2], name: 'Timer', category: 'time', icon: 'fa-solid fa-bell',
    desc: 'A countdown timer with presets; flashes when done.',
    size: { min: [2, 2], def: [4, 2], max: [8, 6] },
    props: [
      { key: 'presets', label: 'Presets (minutes, comma separated)', type: 'text', default: '5, 10, 25' },
      { key: 'label', label: 'Label', type: 'text', default: 'TIMER' },
    ],
    render(c, { tile, props: p, preview, rerender }) {
      c.classList.add('w-timer');
      const st = state(tile.id, { end: 0, total: 0, paused: 0 });
      const left = st.paused || (st.end ? st.end - Date.now() : 0);
      const done = st.end && !st.paused && left <= 0;
      if (done) c.classList.add('alarm');
      add(c, h('div', 'kicker', (p.label || 'TIMER').toUpperCase()));
      add(c, h('div', 'big', done ? '00:00' : fmtDuration(left || 0, false)));
      if (st.total > 0) add(c, W.kit.bar(1 - Math.max(0, left) / st.total));
      const btns = h('div', 'btns');
      if (st.end || st.paused) {
        add(btns,
          button('pill accent', done ? 'Done' : st.paused ? 'Resume' : 'Pause', () => {
            if (preview) return;
            if (done) { st.end = 0; st.total = 0; }
            else if (st.paused) { st.end = Date.now() + st.paused; st.paused = 0; }
            else { st.paused = st.end - Date.now(); }
            rerender();
          }),
          button('pill', 'Cancel', () => { if (!preview) { st.end = 0; st.paused = 0; st.total = 0; rerender(); } }));
      } else {
        for (const m of String(p.presets || '').split(',').map((x) => parseFloat(x)).filter((x) => x > 0).slice(0, 4))
          add(btns, button('pill', `${m}m`, () => {
            if (preview) return;
            st.total = m * 60000;
            st.end = Date.now() + st.total;
            rerender();
          }));
      }
      add(c, btns);
    },
    live: 250,
  });

  W.define({
    id: 'pomodoro', family: ['timers', 4], name: 'Pomodoro', category: 'time', icon: 'fa-solid fa-seedling',
    desc: 'Focus and break cycles with a progress ring.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [
      { key: 'focus', label: 'Focus minutes', type: 'number', default: 25, min: 1, max: 120 },
      { key: 'short', label: 'Short break', type: 'number', default: 5, min: 1, max: 60 },
      { key: 'long', label: 'Long break', type: 'number', default: 15, min: 1, max: 60 },
    ],
    render(c, { tile, props: p, preview, rerender }) {
      c.classList.add('w-pomodoro');
      const st = state(tile.id, { phase: 'focus', round: 1, end: 0, paused: 0 });
      const len = { focus: p.focus, short: p.short, long: p.long }[st.phase] * 60000;
      let left = st.paused || (st.end ? st.end - Date.now() : len);
      if (st.end && !st.paused && left <= 0) {
        // Next phase: every fourth focus earns the long break.
        if (st.phase === 'focus') st.phase = st.round % 4 === 0 ? 'long' : 'short';
        else { st.phase = 'focus'; st.round += 1; }
        st.end = 0;
        left = { focus: p.focus, short: p.short, long: p.long }[st.phase] * 60000;
      }
      const label = st.phase === 'focus' ? `FOCUS · ${st.round}` : st.phase === 'short' ? 'SHORT BREAK' : 'LONG BREAK';
      add(c, h('div', 'kicker', label));
      const r = W.kit.ring(1 - left / len, fmtDuration(left, false), null);
      r.classList.add(st.phase === 'focus' ? 'focus' : 'rest');
      add(c, r);
      add(c, add(h('div', 'btns'),
        button('pill accent', st.end && !st.paused ? 'Pause' : 'Start', () => {
          if (preview) return;
          if (st.end && !st.paused) st.paused = st.end - Date.now();
          else { st.end = Date.now() + (st.paused || left); st.paused = 0; }
          rerender();
        }),
        button('pill', 'Skip', () => {
          if (preview) return;
          st.end = Date.now() - 1; st.paused = 0; rerender();
        })));
    },
    live: 500,
  });
})(typeof window !== 'undefined' ? window : globalThis);
