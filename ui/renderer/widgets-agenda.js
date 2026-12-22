// Xenon-Edge widgets (widgets-agenda). SPDX-License-Identifier: GPL-3.0-or-later
//
// Your calendars on the panel: the next meeting as a countdown with a Join
// button (it pulses as the meeting nears and flashes when it starts; a tap
// quiets it), an agenda, today as a timeline, the week ahead, and how much
// free time is left. Calendars are ICS or webcal addresses (Google, Outlook,
// iCloud, Nextcloud, Proton "secret addresses"), .ics files, or this
// computer's own calendars, read by the cal_agenda feed in feeds-agenda.js.
// Events stay on this machine. Previews show sample days marked SAMPLE.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, none, head, state } = K;
  // Appends child to parent and returns the child (add returns the parent).
  const put = (parent, child) => { parent.append(child); return child; };

  const MIN = 60000;
  const HOUR = 3600000;
  const DAY = 86400000;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const COLORS = ['var(--accent)', '#4c9aff', '#36b37e', '#ffab00', '#a77bfa', '#ff5c8a', '#00c7e6', '#f97316'];

  // ------------------------------------------------------------ settings

  const CAL = [
    { key: 'feeds', label: 'Calendars: one ICS or webcal address per line, or a path to an .ics file (Google: Settings → your calendar → Secret address in iCal format)', type: 'textarea', default: '' },
    { key: 'local', label: 'Include this computer\'s calendars (GNOME Calendar, Evolution)', type: 'bool', default: true },
    { key: 'names', label: 'Calendar names, one per line, in the same order (optional)', type: 'textarea', default: '' },
    { key: 'h24', label: '24-hour times', type: 'bool', default: true },
  ];
  const ALLDAY = { key: 'allDay', label: 'Show all-day events', type: 'bool', default: true };

  // ------------------------------------------------------------ formatting

  const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  function hhmm(t, h24) {
    const d = new Date(t);
    return K.clockText(d.getHours(), d.getMinutes(), h24 !== false) + (h24 === false ? (d.getHours() < 12 ? ' am' : ' pm') : '');
  }
  function span(ms) {
    const m = Math.max(0, Math.round(ms / MIN));
    if (m < 1) return 'now';
    if (m < 60) return `${m} min`;
    const hrs = Math.floor(m / 60); const r = m % 60;
    if (hrs < 24) return r ? `${hrs} h ${pad(r)} m` : `${hrs} h`;
    const d = Math.floor(hrs / 24);
    return `${d} d${hrs % 24 ? ` ${hrs % 24} h` : ''}`;
  }
  function dayLabel(t, now) {
    const d = Math.round((startOfDay(t) - startOfDay(now)) / DAY);
    if (d === 0) return 'Today';
    if (d === 1) return 'Tomorrow';
    if (d === -1) return 'Yesterday';
    return K.dateText(new Date(t), d < 7 && d > 0 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const range = (e, h24) => (e.all ? 'All day' : `${hhmm(e.s, h24)} – ${hhmm(e.e, h24)}`);

  function calNames(p, f) {
    const custom = String(p.names || '').split('\n').map((s) => s.trim());
    return (f.cals || []).map((c, i) => custom[i] || c.name || `Calendar ${i + 1}`);
  }
  const colorOf = (e) => COLORS[(e.cal || 0) % COLORS.length];

  // ------------------------------------------------------------ data

  function setup(c, why) {
    c.append(head('CALENDAR', null));
    return none(c, 'Connect a calendar', why && !/add a calendar/.test(why) ? why
      : 'Paste your calendar\'s secret ICS address in this tile\'s settings. Google: Settings → your calendar → "Secret address in iCal format". Outlook: Settings → Shared calendars → Publish → ICS.');
  }
  // A sample week, laid out around now, for previews.
  function sample() {
    const now = Date.now();
    const at = (dayOff, hh, mm) => new Date(startOfDay(now) + dayOff * DAY).setHours(hh, mm, 0, 0);
    const q = Math.ceil(now / (5 * MIN)) * 5 * MIN;
    const ev = (t, s, mins, cal, extra = {}) => ({ id: `s:${t}:${s}`, t, s, e: s + mins * MIN, all: false, cal, loc: '', link: '', ...extra });
    const events = [
      ev('Stand-up', q - 95 * MIN, 15, 0, { link: 'https://meet.google.com/abc-defg-hij' }),
      ev('Design review', q + 10 * MIN, 45, 0, { link: 'https://meet.google.com/xyz-abcd-efg', loc: 'Google Meet' }),
      ev('Lunch with Ana', q + 80 * MIN, 60, 1, { loc: 'Corner bistro' }),
      ev('1:1 with Maria', q + 160 * MIN, 30, 0, { link: 'https://acme.zoom.us/j/123456789', loc: 'Zoom' }),
      ev('Focus: release notes', q + 220 * MIN, 90, 0),
      ev('Stand-up', at(1, 9, 30), 15, 0, { link: 'https://meet.google.com/abc-defg-hij' }),
      ev('Sprint planning', at(1, 11, 0), 60, 0, { link: 'https://teams.microsoft.com/l/meetup-join/x', loc: 'Teams' }),
      ev('Dentist', at(1, 15, 0), 45, 1, { loc: 'Dr. Ionescu' }),
      ev('Stand-up', at(2, 9, 30), 15, 0),
      ev('Customer demo', at(2, 14, 0), 60, 0, { link: 'https://acme.zoom.us/j/987654321' }),
      ev('Gym', at(2, 18, 30), 60, 1),
      { id: 's:offsite', t: 'Team offsite', s: at(3, 0, 0), e: at(4, 0, 0), all: true, cal: 0, loc: 'Brașov', link: '' },
      ev('Stand-up', at(4, 9, 30), 15, 0),
      ev('Board games night', at(4, 19, 0), 180, 1),
      ev('Retro', at(5, 16, 0), 60, 0),
    ];
    return { cals: [{ name: 'Work', n: 12 }, { name: 'Personal', n: 4 }], events, days: 14 };
  }
  const SETUP_ERR = /add a calendar|no calendars on this computer|refused this address|not a calendar|each line is|must be in your home|must end in \.ics|no such file/;
  function calData(c, ctx, draw) {
    const p = ctx.props;
    const feeds = String(p.feeds || '').trim();
    const extra = ctx.extra || {};
    if (!ctx.preview && !feeds && !p.local) return setup(c);
    const params = { feeds, local: !!p.local, days: 14 };
    const f = typeof extra.feed === 'function' ? extra.feed('cal_agenda', params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    if (f && !f.ok && SETUP_ERR.test(f.error || '')) return setup(c, f.error);
    return K.withFeed(c, extra, 'cal_agenda', params, (x) => draw(x, false), { rows: 3, failText: 'Calendar not available' });
  }
  function top(c, kicker, meta, sample, metaCls) {
    const e = head(kicker, null);
    const right = add(h('span', 'cal-hr'), sample ? h('span', 'cal-sample', 'SAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null);
    e.append(right);
    c.append(e);
  }
  // Calendars that failed but still showed their last copy: a note in the head.
  function calWarn(f) {
    const bad = (f.cals || []).filter((x) => x.error).length;
    return bad ? `${bad} calendar${bad > 1 ? 's' : ''} not updating` : '';
  }

  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  function joinButton(ctx, e, cls = '') {
    if (!e.link) return null;
    const b = button(`cal-join${cls ? ` ${cls}` : ''}`, '', (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); opener(ctx)(e.link); });
    add(b, h('i', 'fa-solid fa-video'), h('span', null, 'Join'));
    b.setAttribute('aria-label', `Join ${e.t}`);
    return b;
  }
  const timed = (f) => (f.events || []).filter((e) => !e.all && !e.free && e.e > e.s);
  function px(tile) {
    const r = tile && tile.px;
    return { TW: r && r.width > 0 ? r.width : ((tile && tile.w) || 4) * 157.6 - 14, TH: r && r.height > 0 ? r.height : ((tile && tile.h) || 2) * 115 - 14 };
  }

  // ============================================================ Next meeting

  W.define({
    id: 'cal-next', family: ['calendar', 2], name: 'Next meeting', category: 'time', icon: 'fa-solid fa-calendar-check',
    desc: 'The meeting you are in (time left) or the next one (a countdown), with a Join button for Meet, Zoom, Teams, Webex and more. It pulses as the meeting nears and flashes when it starts; a tap quiets it.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    live: 1000,
    props: [...CAL,
      { key: 'alert', label: 'Pulse this many minutes before', type: 'select', default: '5', options: [['0', 'Never'], ['2', '2 min'], ['5', '5 min'], ['10', '10 min'], ['15', '15 min']] },
    ],
    render(c, ctx) {
      const { props: p, tile, rerender } = ctx;
      c.classList.add('cal', 'w-cal-next');
      const st = state(`cal-next:${tile ? tile.id : ''}`, { quiet: '' });
      calData(c, ctx, (f, smp) => {
        const now = Date.now();
        const names = calNames(p, f);
        const evs = timed(f).filter((e) => e.e > now);
        const cur = evs.find((e) => e.s <= now);
        const nxt = evs.find((e) => e.s > now);
        const focus = cur || nxt;
        if (!focus) {
          top(c, 'NEXT MEETING', calWarn(f), smp, 'warn');
          return none(c, 'Nothing coming up', 'Your calendars are clear for the next two weeks.');
        }
        const startsIn = focus.s - now;
        const alertMs = (Number(p.alert) || 0) * MIN;
        const quiet = st.quiet === focus.id;
        if (cur && now - cur.s < 2 * MIN && !quiet) c.classList.add('cal-start');
        else if (!cur && alertMs && startsIn <= alertMs && !quiet) c.classList.add('cal-soon');
        top(c, cur ? 'NOW' : 'NEXT', calWarn(f) || names[focus.cal] || '', smp, calWarn(f) ? 'warn' : '');
        const body = add(h('div', 'cal-next-body'));
        const left = add(h('div', 'cal-next-main'));
        const sameDay = startOfDay(focus.s) === startOfDay(now);
        const hero = cur ? `${span(cur.e - now)} left` : startsIn < 12 * HOUR || sameDay ? `in ${span(startsIn)}` : `${dayLabel(focus.s, now)} ${hhmm(focus.s, p.h24)}`;
        add(left, add(h('div', 'cal-hero'), h('span', 'cal-dot'), h('span', 'cal-hero-t', hero)));
        add(left, h('div', 'cal-title', focus.t));
        add(left, h('div', 'cal-sub', `${range(focus, p.h24)}${focus.loc && !/^https?:/.test(focus.loc) ? ` · ${focus.loc}` : ''}`));
        if (cur) {
          const fill = h('i');
          fill.style.width = `${clamp((now - cur.s) / (cur.e - cur.s), 0, 1) * 100}%`;
          add(left, add(h('div', 'cal-prog'), fill));
        }
        add(body, left);
        const j = joinButton(ctx, focus);
        if (j) add(body, j);
        add(c, body);
        const after = cur ? nxt : evs.find((e) => e.s > focus.s);
        if (after && startOfDay(after.s) === startOfDay(now)) {
          add(c, add(h('div', 'cal-then'), h('span', 'k', 'THEN'), h('span', 't', `${hhmm(after.s, p.h24)}  ${after.t}`), h('span', 'in', `in ${span(after.s - now)}`)));
        }
        c.style.setProperty('--cal-c', colorOf(focus));
        if (c.classList.contains('cal-soon') || c.classList.contains('cal-start')) {
          c.setAttribute('role', 'button');
          c.title = 'Tap to quiet the alert';
          c.addEventListener('click', () => { st.quiet = focus.id; if (rerender) rerender(); });
        }
      });
    },
  });

  // ============================================================ Agenda

  W.define({
    id: 'cal-agenda', rows: '.cal-list', family: ['calendar', 3], name: 'Agenda', category: 'time', icon: 'fa-solid fa-calendar-days',
    desc: 'Your coming events from every calendar, grouped by day, in each calendar\'s colour. The meeting you are in is lit with its progress; Join opens its call.',
    size: { min: [3, 2], def: [5, 4], max: [12, 6] },
    live: 30000,
    props: [...CAL, ALLDAY,
      { key: 'days', label: 'Days ahead', type: 'select', default: '7', options: [['1', 'Today'], ['2', 'Today and tomorrow'], ['3', '3 days'], ['7', 'A week'], ['14', 'Two weeks']] },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('cal', 'w-cal-agenda');
      calData(c, ctx, (f, smp) => {
        const now = Date.now();
        const names = calNames(p, f);
        const end = startOfDay(now) + (Number(p.days) || 7) * DAY;
        const evs = (f.events || []).filter((e) => e.e > now && e.s < end && (p.allDay !== false || !e.all));
        top(c, 'AGENDA', calWarn(f) || (names.length > 1 ? `${names.length} calendars` : names[0] || ''), smp, calWarn(f) ? 'warn' : '');
        if (!evs.length) return none(c, Number(p.days) === 1 ? 'Nothing else today' : 'A clear schedule', 'No events in the days you chose.');
        const { TH, TW } = px(tile);
        const avail = TH - 52;
        const rows = [];
        let lastDay = null;
        for (const e of evs) {
          const dk = startOfDay(Math.max(e.s, now));
          if (dk !== lastDay) { rows.push({ day: dk }); lastDay = dk; }
          rows.push({ e });
        }
        const cols = TW > 1150 && rows.length > Math.floor(avail / 40) ? 2 : 1;
        const tall = (avail * cols) / Math.max(1, rows.length) > 62;
        const fit = Math.max(2, Math.floor(avail / (tall ? 56 : 34)) * cols);
        const shown = rows.slice(0, fit);
        if (shown.length && shown[shown.length - 1].day) shown.pop();
        const nextId = (evs.find((e) => !e.all && e.s > now) || {}).id;
        const l = h('div', `cal-list${tall ? ' tall' : ''}${TW > 900 ? ' wide' : ''}${cols > 1 ? ' two' : ''}`);
        l.style.setProperty('--n', String(Math.max(1, Math.ceil(shown.length / cols))));
        for (const r of shown) {
          if (r.day) {
            add(l, add(h('div', 'cal-day-h'), h('span', null, dayLabel(r.day, now)), h('span', 'd', K.dateText(new Date(r.day), { day: 'numeric', month: 'short' }))));
            continue;
          }
          const e = r.e;
          const live = !e.all && e.s <= now && e.e > now;
          const row = h('div', `cal-row${live ? ' live' : ''}${e.all ? ' all' : ''}`);
          row.style.setProperty('--cal-c', colorOf(e));
          if (live) row.style.setProperty('--p', `${clamp((now - e.s) / (e.e - e.s), 0, 1) * 100}%`);
          const sub = [e.all ? '' : range(e, p.h24), e.loc && !/^https?:/.test(e.loc) ? e.loc : '', names.length > 1 ? names[e.cal] : ''].filter(Boolean).join(' · ');
          add(row, h('span', 'cal-bar'),
            h('span', 'when', e.all ? 'All day' : hhmm(e.s, p.h24)),
            add(h('span', 'what'), h('span', 't', e.t), tall && sub ? h('span', 'loc', sub) : null));
          if (live) add(row, h('span', 'tag now', `${span(e.e - now)} left`));
          else if (e.id === nextId && e.s - now < 3 * HOUR) add(row, h('span', 'tag', `in ${span(e.s - now)}`));
          const j = joinButton(ctx, e, 'sm');
          if (j && (live || e.s - now < 30 * MIN)) add(row, j);
          add(l, row);
        }
        add(c, l);
      });
    },
  });

  // ============================================================ Day timeline

  W.define({
    id: 'cal-day', family: ['calendar', 4], name: 'Day timeline', category: 'time', icon: 'fa-solid fa-timeline',
    desc: 'Today as a strip of hours with every event as a block in its calendar\'s colour, overlaps stacked, and a line for now. Made for the Edge\'s long shape; tap a block to join its call.',
    size: { min: [6, 2], def: [16, 2], max: [16, 6] },
    live: 30000,
    props: [...CAL, ALLDAY,
      { key: 'from', label: 'Day starts at (hour)', type: 'number', default: 8, min: 0, max: 12 },
      { key: 'to', label: 'Day ends at (hour)', type: 'number', default: 20, min: 13, max: 24 },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('cal', 'w-cal-day');
      calData(c, ctx, (f, smp) => {
        const now = Date.now();
        const d0 = startOfDay(now);
        const evs = timed(f).filter((e) => e.s < d0 + DAY && e.e > d0);
        const allDay = (f.events || []).filter((e) => e.all && e.s < d0 + DAY && e.e > d0);
        let h0 = clamp(Number(p.from) || 8, 0, 23);
        let h1 = clamp(Number(p.to) || 20, h0 + 1, 24);
        for (const e of evs) {
          h0 = Math.min(h0, new Date(Math.max(e.s, d0)).getHours());
          h1 = Math.max(h1, Math.min(24, Math.ceil((Math.min(e.e, d0 + DAY) - d0) / HOUR)));
        }
        const t0 = d0 + h0 * HOUR; const t1 = d0 + h1 * HOUR;
        const pos = (t) => clamp((t - t0) / (t1 - t0), 0, 1) * 100;
        const busy = evs.reduce((a, e) => a + Math.max(0, Math.min(e.e, t1) - Math.max(e.s, t0)), 0);
        top(c, K.dateText(new Date(now), { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase(),
          calWarn(f) || `${evs.length} event${evs.length === 1 ? '' : 's'} · ${span(busy)} booked`, smp, calWarn(f) ? 'warn' : '');
        if (p.allDay !== false && allDay.length) {
          const chips = put(c, h('div', 'cal-alld'));
          for (const e of allDay.slice(0, 4)) { const ch = put(chips, h('span', 'chip', e.t)); ch.style.setProperty('--cal-c', colorOf(e)); }
        }
        const lanes = [];
        const placed = evs.map((e) => {
          let lane = lanes.findIndex((end) => end <= e.s);
          if (lane < 0) { lanes.push(e.e); lane = lanes.length - 1; } else lanes[lane] = e.e;
          return { e, lane };
        });
        const nL = Math.max(1, Math.min(lanes.length, 4));
        const wrap = put(c, h('div', 'cal-tl'));
        const hours = put(wrap, h('div', 'cal-hours'));
        const track = put(wrap, h('div', 'cal-track'));
        track.style.setProperty('--lanes', String(nL));
        const step = (h1 - h0) > 12 && px(tile).TW < 1400 ? 2 : 1;
        for (let hh = h0; hh <= h1; hh += step) {
          const x = `${pos(d0 + hh * HOUR)}%`;
          const tk = put(hours, h('span', 'hr', hh === 24 ? '' : p.h24 === false ? `${hh % 12 || 12}${hh < 12 ? 'a' : 'p'}` : pad(hh)));
          tk.style.left = x;
          put(track, h('i', 'grid')).style.left = x;
        }
        for (const { e, lane } of placed) {
          if (lane >= nL) continue;
          const past = e.e <= now; const live = e.s <= now && e.e > now;
          const b = put(track, h('div', `blk${past ? ' past' : ''}${live ? ' live' : ''}`));
          b.style.left = `${pos(e.s)}%`;
          b.style.width = `calc(${Math.max(0.4, pos(e.e) - pos(e.s))}% - 3px)`;
          b.style.top = `calc(${(lane / nL) * 100}% + 2px)`;
          b.style.height = `calc(${100 / nL}% - 4px)`;
          b.style.setProperty('--cal-c', colorOf(e));
          const s = h('span', 's', hhmm(e.s, p.h24));
          if (e.link) add(s, h('i', 'fa-solid fa-video'));
          add(b, h('span', 't', e.t), s);
          if (e.link && !past) { b.setAttribute('role', 'button'); b.addEventListener('click', () => opener(ctx)(e.link)); }
        }
        if (now >= t0 && now <= t1) put(track, h('i', 'now')).style.left = `${pos(now)}%`;
        if (!evs.length) add(track, h('div', 'cal-clear', 'Nothing scheduled today'));
      });
    },
  });

  // ============================================================ Week ahead

  W.define({
    id: 'cal-week', family: ['calendar', 5], name: 'Week ahead', category: 'time', icon: 'fa-solid fa-calendar-week',
    desc: 'The next five or seven days side by side, each with its events in calendar colours and a bar for how booked it is.',
    size: { min: [6, 3], def: [10, 4], max: [16, 6] },
    live: 60000,
    props: [...CAL, ALLDAY,
      { key: 'span', label: 'Days', type: 'select', default: '7', options: [['5', '5 days'], ['7', '7 days']] },
      { key: 'weekends', label: 'Show weekends', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('cal', 'w-cal-week');
      calData(c, ctx, (f, smp) => {
        const now = Date.now();
        const want = Number(p.span) || 7;
        const days = [];
        for (let i = 0; days.length < want && i < 14; i++) {
          const d = startOfDay(startOfDay(now) + i * DAY + 3 * HOUR);
          const wd = new Date(d).getDay();
          if (p.weekends === false && (wd === 0 || wd === 6)) continue;
          days.push(d);
        }
        const inRange = (f.events || []).filter((e) => e.s < days[days.length - 1] + DAY && e.e > days[0]);
        top(c, 'WEEK AHEAD', calWarn(f) || `${inRange.length} event${inRange.length === 1 ? '' : 's'}`, smp, calWarn(f) ? 'warn' : '');
        const { TH } = px(tile);
        const fitMax = Math.max(1, Math.floor((TH - 100) / 42));
        const perDay = days.map((d) => inRange.filter((e) => e.s < d + DAY && e.e > d && (p.allDay !== false || !e.all) && e.e > now).length);
        const fit = Math.max(1, Math.min(fitMax, Math.max(3, ...perDay)));
        const grid = put(c, h('div', 'cal-week'));
        grid.style.setProperty('--cols', String(days.length));
        for (const d of days) {
          const evs = inRange.filter((e) => e.s < d + DAY && e.e > d && (p.allDay !== false || !e.all) && e.e > now);
          const booked = evs.filter((e) => !e.all).reduce((a, e) => a + Math.min(e.e, d + DAY) - Math.max(e.s, d), 0);
          const col = put(grid, h('div', `col${d === startOfDay(now) ? ' today' : ''}`));
          add(col, add(h('div', 'ch'), h('span', 'wd', K.dateText(new Date(d), { weekday: 'short' }).toUpperCase()), h('span', 'dn', String(new Date(d).getDate()))));
          const fill = h('i');
          fill.style.width = `${clamp(booked / (8 * HOUR), 0, 1) * 100}%`;
          add(col, add(h('div', 'load'), fill));
          const box = put(col, h('div', 'evs'));
          const n = evs.length > fit ? fit - 1 : evs.length;
          box.style.setProperty('--n', String(Math.max(1, fit)));
          for (const e of evs.slice(0, n)) {
            const ch = put(box, add(h('div', `ev${e.all ? ' all' : ''}${e.s <= now && e.e > now ? ' live' : ''}`), h('span', 'tm', e.all ? 'All day' : hhmm(e.s, p.h24)), h('span', 't', e.t)));
            ch.style.setProperty('--cal-c', colorOf(e));
          }
          if (evs.length > n) add(box, h('div', 'ev more', `+${evs.length - n} more`));
          if (!evs.length) add(box, h('div', 'free', 'Free'));
        }
      });
    },
  });

  // ============================================================ Free time

  W.define({
    id: 'cal-free', family: ['calendar', 6], name: 'Free time', category: 'time', icon: 'fa-solid fa-mug-hot',
    desc: 'Whether you are free or busy right now and until when, the time booked in your working day, and the next free stretch long enough to focus.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    live: 30000,
    props: [...CAL,
      { key: 'workFrom', label: 'Working day starts (hour)', type: 'number', default: 9, min: 0, max: 14 },
      { key: 'workTo', label: 'Working day ends (hour)', type: 'number', default: 17, min: 12, max: 24 },
      { key: 'focus', label: 'Shortest focus block', type: 'select', default: '30', options: [['15', '15 min'], ['30', '30 min'], ['60', '1 hour'], ['90', '90 min']] },
    ],
    render(c, ctx) {
      const { props: p } = ctx;
      c.classList.add('cal', 'w-cal-free');
      calData(c, ctx, (f, smp) => {
        const now = Date.now();
        const d0 = startOfDay(now);
        const w0 = d0 + clamp(Number(p.workFrom) || 9, 0, 23) * HOUR;
        const w1 = Math.max(w0 + HOUR, d0 + clamp(Number(p.workTo) || 17, 1, 24) * HOUR);
        // Today's busy stretches, overlaps merged.
        const iv = timed(f).filter((e) => e.e > d0 && e.s < d0 + DAY).map((e) => [e.s, e.e]).sort((a, b) => a[0] - b[0]);
        const merged = [];
        for (const x of iv) { const last = merged[merged.length - 1]; if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else merged.push([...x]); }
        const curB = merged.find((x) => x[0] <= now && x[1] > now);
        const nextB = merged.find((x) => x[0] > now);
        const booked = merged.reduce((a, x) => a + Math.max(0, Math.min(x[1], w1) - Math.max(x[0], w0)), 0);
        const minFocus = (Number(p.focus) || 30) * MIN;
        let slot = null;
        let t = Math.max(now, w0);
        for (const x of merged) {
          if (x[1] <= t) continue;
          if (x[0] - t >= minFocus && t < w1) { slot = [t, Math.min(x[0], w1)]; break; }
          t = Math.max(t, x[1]);
        }
        if (!slot && w1 - t >= minFocus) slot = [t, w1];
        c.classList.add(curB ? 'busy' : 'free');
        top(c, 'TODAY', calWarn(f), smp, 'warn');
        const big = curB ? `until ${hhmm(curB[1], p.h24)}` : nextB && startOfDay(nextB[0]) === d0 ? `for ${span(nextB[0] - now)}` : 'for the rest of the day';
        add(c, add(h('div', 'cal-free-big'), h('span', 'state', curB ? 'Busy' : 'Free'), h('span', 'for', big)));
        // On a tall tile, what is still ahead today.
        const { TH } = px(ctx.tile);
        let later = null;
        const ahead = timed(f).filter((e) => e.e > now && e.s < d0 + DAY);
        if (TH > 330 && ahead.length) {
          const n = Math.min(ahead.length, Math.max(1, Math.floor((TH - 300) / 46)));
          const l = h('div', 'cal-free-list');
          later = l;
          l.style.setProperty('--n', String(n));
          for (const e of ahead.slice(0, n)) {
            const r = put(l, add(h('div', `it${e.s <= now ? ' live' : ''}`), h('span', 'tm', hhmm(e.s, p.h24)), h('span', 't', e.t), h('span', 'len', span(e.e - e.s))));
            r.style.setProperty('--cal-c', colorOf(e));
          }
        }
        const bar = put(c, h('div', 'cal-wday'));
        for (const x of merged) {
          const a = Math.max(x[0], w0); const b = Math.min(x[1], w1);
          if (b <= a) continue;
          const seg = put(bar, h('i', 'b'));
          seg.style.left = `${((a - w0) / (w1 - w0)) * 100}%`;
          seg.style.width = `${((b - a) / (w1 - w0)) * 100}%`;
        }
        if (now > w0 && now < w1) put(bar, h('i', 'n')).style.left = `${((now - w0) / (w1 - w0)) * 100}%`;
        if (later) c.append(later);
        add(c, add(h('div', 'cal-free-foot'),
          h('span', null, booked ? `${span(booked)} booked of ${span(w1 - w0)}` : 'Working hours are free'),
          h('span', 'slot', slot ? `Focus ${hhmm(slot[0], p.h24)} – ${hhmm(slot[1], p.h24)}` : 'No free block left today')));
      });
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
