// Xenon-Edge widgets: more time, system, media and control widgets.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, button, svg, spark, ring, bar, none, head, zoned, clockText, uptimeText, history, state, METRICS } = K;

  const TZ = { key: 'tz', label: 'Time zone', type: 'text', default: '', placeholder: 'local, or e.g. Asia/Tokyo' };
  const metricSelect = (key, label, def, only) => ({
    key, label, type: 'select', default: def,
    options: Object.entries(METRICS).filter(([id]) => !only || only.includes(id)).map(([id, m]) => [id, m.label]),
  });
  const tone = (frac, m) => (m && m.hot && frac >= m.hot ? 'hot' : m && m.warn && frac >= m.warn ? 'warn' : '');
  const valueText = (m, v) => K.metricValueText(m, v);

  // ===================================================================== time

  W.define({
    id: 'binary-clock', family: ['clocks', 5], name: 'Binary clock', category: 'time', icon: 'fa-solid fa-microchip',
    desc: 'Hours, minutes and seconds as columns of lit dots (binary-coded decimal).',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'seconds', label: 'Seconds', type: 'bool', default: true }, { key: 'digits', label: 'Digits under the dots', type: 'bool', default: true }, TZ],
    render(c, { props: p }) {
      c.classList.add('w-binary');
      const t = zoned(new Date(), p.tz);
      const groups = [pad(t.h), pad(t.m)].concat(p.seconds ? [pad(t.s)] : []);
      const grid = h('div', 'bgrid');
      for (const g of groups) {
        const grp = h('div', 'bgrp');
        for (const ch of g) {
          const col = h('div', 'bcol');
          const n = Number(ch);
          for (const bit of [8, 4, 2, 1]) add(col, h('i', n & bit ? 'on' : ''));
          if (p.digits) add(col, h('span', 'bd', ch));
          add(grp, col);
        }
        add(grid, grp);
      }
      add(c, grid);
    },
  });

  const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
  function fuzzyTime(hh, mm) {
    const m5 = Math.round(mm / 5) * 5;
    let hr = hh % 12;
    const next = HOURS[(hr + 1) % 12];
    const cur = HOURS[hr];
    const words = {
      0: `${cur} o’clock`, 5: `five past ${cur}`, 10: `ten past ${cur}`, 15: `quarter past ${cur}`, 20: `twenty past ${cur}`,
      25: `twenty-five past ${cur}`, 30: `half past ${cur}`, 35: `twenty-five to ${next}`, 40: `twenty to ${next}`,
      45: `quarter to ${next}`, 50: `ten to ${next}`, 55: `five to ${next}`, 60: `${next} o’clock`,
    };
    return words[m5];
  }
  W.define({
    id: 'word-clock', family: ['clocks', 4], name: 'Word clock', category: 'time', icon: 'fa-solid fa-font',
    desc: 'The time in words, to the nearest five minutes: “twenty past ten”.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [{ key: 'prefix', label: 'Start with “It’s”', type: 'bool', default: true }, { key: 'part', label: 'Part of the day', type: 'bool', default: true }, TZ],
    render(c, { props: p, tile }) {
      c.classList.add('w-words');
      const t = zoned(new Date(), p.tz);
      const part = t.h < 5 ? 'at night' : t.h < 12 ? 'in the morning' : t.h < 18 ? 'in the afternoon' : t.h < 22 ? 'in the evening' : 'at night';
      const words = fuzzyTime(t.h, t.m);
      const sentence = add(h('div', 'sentence'), p.prefix ? h('span', 'dim', 'It’s ') : null, h('span', null, words));
      // The sentence fills the tile (measured after layout).
      W.kit.fitText(sentence, `${p.prefix ? 'It’s ' : ''}${words}`, tile, { minusH: p.part ? 34 : 0, fill: 0.6, lh: 1.12, max: 200, share: 0.94 });
      add(c, sentence);
      if (p.part) add(c, h('div', 'part', part));
    },
  });

  W.define({
    id: 'flip-clock', family: ['clocks', 3], name: 'Flip clock', category: 'time', icon: 'fa-solid fa-table-cells-large',
    desc: 'Big split-flap digits that flip as the time changes.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'h24', label: '24-hour', type: 'bool', default: true }, { key: 'seconds', label: 'Seconds', type: 'bool', default: false }, TZ],
    render(c, { props: p, tile }) {
      c.classList.add('w-flip');
      const t = zoned(new Date(), p.tz);
      const hh = p.h24 ? t.h : ((t.h + 11) % 12) + 1;
      const digits = `${pad(hh)}${pad(t.m)}${p.seconds ? pad(t.s) : ''}`;
      const st = state(`flip:${tile ? tile.id : ''}`, { last: '' });
      const row = h('div', 'flips');
      [...digits].forEach((d, i) => {
        if (i && i % 2 === 0) add(row, h('span', 'colon', ':'));
        const card = add(h('div', `flap${st.last && st.last[i] !== d ? ' turn' : ''}`), h('span', null, d));
        add(row, card);
      });
      st.last = digits;
      add(c, row);
      if (!p.h24) add(c, h('div', 'ampm', t.h < 12 ? 'AM' : 'PM'));
    },
  });

  W.define({
    id: 'day-progress', family: ['day', 2], name: 'Progress of time', category: 'time', icon: 'fa-solid fa-bars-progress',
    desc: 'How much of the day, week, month and year has gone, as bars.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'day', label: 'Day', type: 'bool', default: true }, { key: 'week', label: 'Week', type: 'bool', default: true },
      { key: 'month', label: 'Month', type: 'bool', default: true }, { key: 'year', label: 'Year', type: 'bool', default: true },
      { key: 'workday', label: 'Work day (9 to 17)', type: 'bool', default: false },
    ],
    render(c, { props: p }) {
      c.classList.add('w-progress');
      const now = new Date();
      const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const dayF = (now - startDay) / 864e5;
      const wd = (now.getDay() + 6) % 7;
      const rows = [];
      if (p.day) rows.push(['DAY', dayF]);
      if (p.workday) rows.push(['WORK', Math.max(0, Math.min(1, (dayF * 24 - 9) / 8))]);
      if (p.week) rows.push(['WEEK', (wd + dayF) / 7]);
      if (p.month) {
        const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        rows.push(['MONTH', (now.getDate() - 1 + dayF) / dim]);
      }
      if (p.year) {
        const y0 = new Date(now.getFullYear(), 0, 1), y1 = new Date(now.getFullYear() + 1, 0, 1);
        rows.push([String(now.getFullYear()), (now - y0) / (y1 - y0)]);
      }
      for (const [label, f] of rows)
        add(c, add(h('div', 'prow'), h('span', 'kicker', label), bar(f), h('span', 'pct', `${Math.floor(f * 100)}%`)));
    },
  });

  // The moon's age from a known new moon (6 Jan 2000 18:14 UTC).
  function moon(date) {
    const syn = 29.530588853;
    const age = ((((date - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % syn) + syn) % syn;
    const illum = (1 - Math.cos((2 * Math.PI * age) / syn)) / 2;
    const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    const name = names[Math.floor(((age / syn) * 8) + 0.5) % 8];
    const toFull = (syn / 2 - age + syn) % syn;
    const toNew = syn - age;
    return { age, illum, name, waxing: age < syn / 2, toFull, toNew };
  }
  W.define({
    id: 'moon-phase', family: ['day', 4], name: 'Moon phase', category: 'time', icon: 'fa-solid fa-moon',
    desc: 'Tonight’s moon, how much of it is lit and the days to the next full and new moon.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'details', label: 'Next full and new moon', type: 'bool', default: true }],
    render(c, { props: p }) {
      c.classList.add('w-moon');
      const m = moon(Date.now());
      const s = svg('svg', { viewBox: '-50 -50 100 100', class: 'moon' });
      s.append(svg('circle', { r: 46, class: 'dark' }));
      // The lit part: a half disc plus (or minus) an ellipse for the terminator.
      const rx = Math.abs(1 - 2 * m.illum) * 46;
      const side = m.waxing ? 1 : 0;
      // Waxing: lit limb on the right; a crescent's terminator bulges the same way, a gibbous one the other.
      const bulge = m.illum > 0.5 ? side : 1 - side;
      s.append(svg('path', { class: 'lit', d: `M0,-46 A46,46 0 0,${side} 0,46 A${rx.toFixed(2)},46 0 0,${bulge} 0,-46 Z` }));
      add(c, add(h('div', 'pic'), s));
      const info = add(h('div', 'info'), h('div', 'name', m.name), h('div', 'kicker', `${Math.round(m.illum * 100)}% LIT`));
      if (p.details) add(info, h('div', 'dim', `full in ${Math.round(m.toFull)} d · new in ${Math.round(m.toNew)} d`));
      add(c, info);
    },
  });

  W.define({
    id: 'alarm', name: 'Alarm', category: 'time', icon: 'fa-solid fa-bell',
    desc: 'A daily alarm: the time left until it, and a flashing tile when it goes off. Tap to stop or snooze.',
    size: { min: [2, 2], def: [4, 2], max: [8, 6] },
    props: [
      { key: 'time', label: 'Time (hh:mm)', type: 'text', default: '07:30' },
      { key: 'label', label: 'Label', type: 'text', default: 'Wake up' },
      { key: 'weekdays', label: 'Weekdays only', type: 'bool', default: false },
      { key: 'snooze', label: 'Snooze (minutes)', type: 'number', default: 9, min: 1, max: 60 },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-alarm');
      const st = state(`alarm:${tile ? tile.id : ''}`, { stoppedFor: '', snoozeUntil: 0 });
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(p.time || '').trim());
      if (!m) return none(c, 'no alarm time', 'write it as hh:mm in the tile’s settings');
      const now = new Date();
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +m[1], +m[2]);
      const dayKey = now.toDateString();
      const workday = now.getDay() > 0 && now.getDay() < 6;
      const ringing = (now >= at && now - at < 30 * 60000 && st.stoppedFor !== dayKey && (!p.weekdays || workday)) && Date.now() >= st.snoozeUntil;
      let next = at;
      while (next <= now || (p.weekdays && (next.getDay() === 0 || next.getDay() === 6))) next = new Date(next.getTime() + 864e5);
      const left = Math.round((next - now) / 60000);
      add(c, head((p.label || 'ALARM').toUpperCase(), `${pad(+m[1])}:${m[2]}${p.weekdays ? ' · MON–FRI' : ''}`));
      if (ringing) {
        c.classList.add('ringing');
        add(c, add(h('div', 'btns ring-btns'),
          button('big-btn play', 'Stop', () => { if (preview) return; st.stoppedFor = dayKey; rerender(); }),
          button('big-btn', `+${p.snooze}′`, () => { if (preview) return; st.snoozeUntil = Date.now() + p.snooze * 60000; rerender(); })));
      } else {
        add(c, add(h('div', 'left'), h('span', 'n', left >= 60 ? `${Math.floor(left / 60)}h ${pad(left % 60)}m` : `${left}m`), h('span', 'dim', ' to go')));
      }
    },
  });

  function isoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 864e5 + 1) / 7);
  }
  W.define({
    id: 'week-number', family: ['day', 5], name: 'Week number', category: 'time', icon: 'fa-solid fa-calendar-week',
    desc: 'The ISO week, the day of the year and the days left in it.',
    size: { min: [2, 1], def: [3, 2], max: [8, 6] },
    props: [],
    render(c) {
      c.classList.add('w-bignum', 'w-week');
      const now = new Date();
      const y0 = new Date(now.getFullYear(), 0, 1);
      const doy = Math.floor((now - y0) / 864e5) + 1;
      const days = (new Date(now.getFullYear() + 1, 0, 1) - y0) / 864e5;
      add(c, h('div', 'kicker', 'WEEK'));
      const wk = isoWeek(now);
      add(c, add(h('div', 'n'), h('span', null, wk)));
      // The year as 52 weeks: past ones filled, this one lit.
      const strip = h('div', 'wk-strip');
      for (let i = 1; i <= 52; i += 1) add(strip, h('span', i < wk ? 'past' : i === wk ? 'now' : ''));
      add(c, strip);
      add(c, h('div', 'dim small', `day ${doy} of ${days} · ${days - doy} left`));
    },
  });

  W.define({
    id: 'unix-time', name: 'Unix time', category: 'time', icon: 'fa-solid fa-code',
    desc: 'Seconds since 1970, UTC time and ISO date: for developers.',
    size: { min: [3, 1], def: [5, 2], max: [16, 4] },
    props: [{ key: 'ms', label: 'Milliseconds', type: 'bool', default: false }],
    render(c, { props: p }) {
      c.classList.add('w-unix');
      const now = Date.now();
      add(c, head('UNIX', 'UTC'));
      add(c, h('div', 'epoch', p.ms ? String(now) : String(Math.floor(now / 1000))));
      add(c, h('div', 'dim iso', new Date(now).toISOString().replace('T', '  ').slice(0, 21) + 'Z'));
    },
  });

  W.define({
    id: 'interval-timer', family: ['timers', 5], name: 'Interval timer', category: 'time', icon: 'fa-solid fa-person-running',
    desc: 'Work and rest rounds for training or focus sprints. Tap to start, pause and reset.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [
      { key: 'work', label: 'Work (seconds)', type: 'number', default: 40, min: 5, max: 3600 },
      { key: 'rest', label: 'Rest (seconds)', type: 'number', default: 20, min: 0, max: 3600 },
      { key: 'rounds', label: 'Rounds', type: 'number', default: 8, min: 1, max: 99 },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-interval');
      const st = state(`intv:${tile ? tile.id : ''}`, { started: 0, pausedAt: 0, offset: 0 });
      const cycle = p.work + p.rest;
      const elapsed = st.started ? ((st.pausedAt || Date.now()) - st.started - st.offset) / 1000 : 0;
      const total = cycle * p.rounds - p.rest;
      const done = st.started && elapsed >= total;
      const round = Math.min(p.rounds, Math.floor(elapsed / cycle) + 1);
      const inCycle = elapsed % cycle;
      const working = inCycle < p.work;
      const left = Math.max(0, Math.ceil(working ? p.work - inCycle : cycle - inCycle));
      c.classList.toggle('rest', !!st.started && !working && !done);
      add(c, head(done ? 'DONE' : !st.started ? 'READY' : working ? 'WORK' : 'REST', `ROUND ${st.started ? round : 1}/${p.rounds}`));
      add(c, h('div', 'n', done ? '✓' : st.started ? `${Math.floor(left / 60)}:${pad(left % 60)}` : `${Math.floor(p.work / 60)}:${pad(p.work % 60)}`));
      add(c, bar(st.started ? Math.min(1, elapsed / total) : 0));
      add(c, add(h('div', 'btns'),
        button('pill accent', !st.started || done ? 'Start' : st.pausedAt ? 'Resume' : 'Pause', () => {
          if (preview) return;
          if (!st.started || done) Object.assign(st, { started: Date.now(), pausedAt: 0, offset: 0 });
          else if (st.pausedAt) { st.offset += Date.now() - st.pausedAt; st.pausedAt = 0; } else st.pausedAt = Date.now();
          rerender();
        }),
        button('pill', 'Reset', () => { if (preview) return; Object.assign(st, { started: 0, pausedAt: 0, offset: 0 }); rerender(); })));
    },
    live: 250,
  });

  // =================================================================== system

  function tempRing(c, s, metricId, label) {
    const r = K.reading(metricId, s);
    const m = r.m, v = r.v;
    add(c, head(label, v >= 0 ? (metricId === 'cpuTemp' ? (s.cpuLoadPct >= 0 ? `LOAD ${Math.round(s.cpuLoadPct)}%` : '') : (s.gpuUtilPct >= 0 ? `LOAD ${Math.round(s.gpuUtilPct)}%` : '')) : ''));
    // No sensor: say so and why. Dropped out of one sample: the ring, empty.
    if (r.state === 'absent' || r.state === 'waiting') return K.noReading(c, r);
    add(c, ring(v >= 0 ? v / 100 : -1, v >= 0 ? `${Math.round(v)}°` : '—', v >= 0 ? 'CELSIUS' : r.word, { warnAt: m.warn, hotAt: m.hot }));
    add(c, add(h('div', 'mini-chart'), spark(history(`m:${metricId}`).slice(-60), metricId === 'gpuTemp' ? 'gpu' : '', 40)));
    return c;
  }
  W.define({
    id: 'cpu-temp', family: 'cpu', name: 'CPU temperature', category: 'system', icon: 'fa-solid fa-temperature-half',
    readings: true,
    desc: 'The processor’s temperature as a ring, coloured as it heats up, with the last minute.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [],
    render(c, { s }) { c.classList.add('w-temp'); tempRing(c, s, 'cpuTemp', 'CPU TEMP'); },
  });
  W.define({
    id: 'gpu-temp', family: 'gpu', name: 'GPU temperature', category: 'system', icon: 'fa-solid fa-temperature-three-quarters',
    readings: true,
    desc: 'The graphics card’s temperature as a ring, coloured as it heats up, with the last minute.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [],
    render(c, { s }) { c.classList.add('w-temp'); tempRing(c, s, 'gpuTemp', 'GPU TEMP'); },
  });

  W.define({
    id: 'vram', charts: ['vram', 'gpu'], family: 'gpu', name: 'GPU memory', category: 'system', icon: 'fa-solid fa-sd-card',
    readings: true,
    desc: 'Video memory in use: a ring and the used / total gigabytes.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [],
    render(c, { s }) {
      c.classList.add('w-temp');
      const used = s.gpuMemUsedGiB, total = s.gpuMemTotalGiB;
      add(c, head('VRAM', s.gpuName ? String(s.gpuName).replace(/^NVIDIA |GeForce |Radeon /g, '').slice(0, 18).toUpperCase() : ''));
      if (!(total > 0)) return K.noReading(c, K.reading('vram', s));
      add(c, ring(used / total, `${Math.round((100 * used) / total)}%`, `${used.toFixed(1)} / ${total.toFixed(0)} ${K.UNITS.size.G}`, { warnAt: 0.85, hotAt: 0.95 }));
    },
  });

  function dualGraph(c, s, a, b, title) {
    const ra = K.reading(a, s), rb = K.reading(b, s);
    const ma = ra.m, mb = rb.m;
    const va = ra.v, vb = rb.v;
    // Neither can be read on this computer: the reason, not an empty chart.
    if (ra.state === 'absent' && rb.state === 'absent') { add(c, head(title)); return K.noReading(c, ra); }
    add(c, add(h('div', 'head'), h('span', 'kicker', title),
      add(h('span', 'pair'), h('span', 'a', `${ma.short} ${valueText(ma, va)}`), h('span', 'b', `${mb.short} ${valueText(mb, vb)}`), h('span', 'dim', ` ${ma.unit}`))));
    const ha = history(`m:${a}`).slice(-90), hb = history(`m:${b}`).slice(-90);
    const floor = Math.max(1, ...ha.filter((v) => v >= 0), ...hb.filter((v) => v >= 0));
    const chart = h('div', 'chart dual');
    add(chart, spark(ha, '', floor, true), spark(hb, 'gpu', floor, true));
    add(c, chart);
  }
  W.define({
    id: 'net-graph', charts: ['netRx', 'netTx'], family: 'network', name: 'Network graph', category: 'system', icon: 'fa-solid fa-arrow-down-up-across-line',
    readings: true,
    desc: 'Download and upload on one chart, for the last minute and a half.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [],
    render(c, { s }) { c.classList.add('w-dual'); dualGraph(c, s, 'netRx', 'netTx', 'NETWORK'); },
  });
  W.define({
    id: 'disk-graph', charts: ['diskRead', 'diskWrite'], family: ['disks', 3], name: 'Disk graph', category: 'system', icon: 'fa-solid fa-hard-drive',
    readings: true,
    desc: 'Disk reads and writes on one chart, for the last minute and a half.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [],
    render(c, { s }) { c.classList.add('w-dual'); dualGraph(c, s, 'diskRead', 'diskWrite', 'DISK'); },
  });

  W.define({
    id: 'temps', charts: ['cpuTemp', 'gpuTemp'], family: ['many-readings', 5], name: 'Temperatures', category: 'system', icon: 'fa-solid fa-fire',
    readings: true,
    desc: 'Every temperature the machine reports (CPU, each GPU) as bars.',
    size: { min: [3, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'max', label: 'Full scale (°C)', type: 'number', default: 100, min: 50, max: 120 }],
    render(c, { s, props: p }) {
      c.classList.add('w-rows');
      const rows = [];
      if (s.cpuTempC >= 0) rows.push(['CPU', s.cpuTempC]);
      const gpus = (s.gpus || []).filter((g) => g.tempC >= 0);
      if (gpus.length) gpus.forEach((g, i) => rows.push([gpus.length > 1 ? `GPU ${i + 1}` : 'GPU', g.tempC, g.name]));
      else if (s.gpuTempC >= 0) rows.push(['GPU', s.gpuTempC]);
      add(c, head('TEMPERATURES', rows.length ? `MAX ${Math.round(Math.max(...rows.map((r) => r[1])))}°` : ''));
      if (!rows.length) return none(c, 'no readings', 'no temperature sensors found');
      for (const [label, v] of rows) {
        const f = v / p.max;
        add(c, add(h('div', 'mrow'), h('span', 'kicker', label), bar(f, f >= 0.88 ? 'hot' : f >= 0.75 ? 'warn' : ''), h('span', 'v', `${Math.round(v)}°`)));
      }
    },
  });

  const BAR_METRICS = ['cpu', 'gpu', 'ram', 'vram', 'disk', 'cpuTemp', 'gpuTemp'];
  W.define({
    id: 'metric-bars', charts: ['cpu', 'gpu', 'ram', 'vram'], family: ['many-readings', 2], name: 'Readings as bars', category: 'system', icon: 'fa-solid fa-chart-bar',
    readings: true,
    desc: 'Several readings at once as horizontal bars; pick which.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: BAR_METRICS.map((id) => ({ key: `show_${id}`, label: METRICS[id].label, type: 'bool', default: ['cpu', 'gpu', 'ram', 'disk'].includes(id) })),
    render(c, { s, props: p }) {
      c.classList.add('w-rows');
      add(c, head('SYSTEM'));
      for (const id of BAR_METRICS.filter((x) => p[`show_${x}`])) {
        const r = K.reading(id, s);
        const m = r.m, v = r.v;
        const f = v >= 0 ? v / (m.max || 100) : 0;
        const val = h('span', v >= 0 ? 'v' : 'v m-word', v >= 0 ? `${valueText(m, v)}${m.unit === '%' ? '%' : '°'}` : r.word);
        if (r.why) val.title = r.why;
        add(c, add(h('div', 'mrow'), h('span', 'kicker', m.short), bar(f, tone(f, m)), val));
      }
    },
  });

  W.define({
    id: 'multi-stat', charts: ['cpu', 'gpu', 'ram', 'cpuTemp'], family: ['many-readings', 3], name: 'Four numbers', category: 'system', icon: 'fa-solid fa-table-columns',
    readings: true,
    desc: 'Four readings of your choice side by side, as large figures.',
    size: { min: [4, 1], def: [8, 2], max: [16, 4] },
    props: [metricSelect('m1', 'First', 'cpu'), metricSelect('m2', 'Second', 'gpu'), metricSelect('m3', 'Third', 'ram'), metricSelect('m4', 'Fourth', 'netRx')],
    render(c, { s, props: p }) {
      c.classList.add('w-multi');
      for (const k of ['m1', 'm2', 'm3', 'm4']) {
        const r = K.reading(p[k], s);
        const m = r.m, v = r.v;
        const f = m.max && v >= 0 ? v / m.max : 0;
        // The kind of number, short, when it is a sum or an estimate; a
        // reading this computer does not give says so under its dash.
        // A long unit (Mbit/s, MiB/s) goes up beside the name: next to a wide
        // figure it would be cut off.
        const long = m.unit.length > 3;
        const cell = add(h('div', `cell ${tone(f, m)}`),
          add(h('div', 'kicker'), h('span', null, m.short), long ? h('span', 'm-unit', m.unit) : null, K.qualityTag(r.quality, { short: true, label: m.short })),
          add(h('div', 'n'), h('span', null, r.text), v >= 0 ? (long ? null : h('span', 'unit', m.unit)) : h('span', 'unit m-word', r.word)));
        if (r.why) cell.title = r.why;
        add(c, cell);
      }
    },
  });

  W.define({
    id: 'uptime', name: 'Uptime', category: 'system', icon: 'fa-solid fa-hourglass-start',
    readings: true,
    desc: 'How long the machine has been running, and when it started.',
    size: { min: [2, 1], def: [3, 2], max: [8, 4] },
    props: [],
    render(c, { s }) {
      c.classList.add('w-bignum');
      add(c, h('div', 'kicker', 'UPTIME'));
      if (!(s.uptimeSec >= 0)) return none(c, 'no reading');
      add(c, add(h('div', 'n'), h('span', null, uptimeText(s.uptimeSec))));
      const boot = new Date(Date.now() - s.uptimeSec * 1000);
      add(c, h('div', 'dim small', `since ${K.dateText(boot, { weekday: 'short', day: 'numeric', month: 'short' })} ${pad(boot.getHours())}:${pad(boot.getMinutes())}`));
    },
  });

  W.define({
    id: 'speedometer', family: ['readings', 6], name: 'Speedometer', category: 'system', icon: 'fa-solid fa-gauge-simple-high',
    readings: true,
    desc: 'Any reading on a half-dial with a needle and a red zone.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [metricSelect('metric', 'Reading', 'cpu'), { key: 'label', label: 'Label (empty = automatic)', type: 'text', default: '' },
      { key: 'max', label: 'Full scale (auto when 0)', type: 'number', default: 0, min: 0, max: 100000 }],
    render(c, { s, props: p }) {
      c.classList.add('w-speedo');
      const r = K.reading(p.metric, s);
      const m = r.m, v = r.v;
      if (r.state === 'absent' || r.state === 'waiting') { add(c, K.readingHead((p.label || m.short).toUpperCase(), r)); return K.noReading(c, r); }
      const max = p.max > 0 ? p.max : m.max || Math.max(1, ...history(`m:${r.id}`).filter((x) => x >= 0)) * 1.2;
      const f = Math.max(0, Math.min(1, v >= 0 ? v / max : 0));
      const d = svg('svg', { viewBox: '-55 -52 110 62', class: 'dial' });
      const arc = (a0, a1, cls) => {
        const p0 = [Math.cos(Math.PI * (1 - a0)) * 44, -Math.sin(Math.PI * (1 - a0)) * 44];
        const p1 = [Math.cos(Math.PI * (1 - a1)) * 44, -Math.sin(Math.PI * (1 - a1)) * 44];
        d.append(svg('path', { d: `M${p0[0].toFixed(2)},${p0[1].toFixed(2)} A44,44 0 0,1 ${p1[0].toFixed(2)},${p1[1].toFixed(2)}`, class: cls }));
      };
      arc(0, 1, 'track');
      if (m.hot) arc(m.hot, 1, 'zone');
      arc(0, Math.max(0.001, f), `value ${tone(f, m)}`);
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (1 - i / 10);
        d.append(svg('line', { x1: Math.cos(a) * 34, y1: -Math.sin(a) * 34, x2: Math.cos(a) * 38, y2: -Math.sin(a) * 38, class: 'tick' }));
      }
      const na = Math.PI * (1 - f);
      d.append(svg('line', { x1: 0, y1: 0, x2: (Math.cos(na) * 36).toFixed(2), y2: (-Math.sin(na) * 36).toFixed(2), class: 'needle' }));
      d.append(svg('circle', { r: 4, class: 'hub' }));
      add(c, K.readingHead((p.label || m.short).toUpperCase(), r, v >= 0 ? `${r.text} ${m.unit}` : r.word));
      add(c, add(h('div', 'dialbox'), d));
    },
  });

  W.define({
    id: 'thermometer', family: ['readings', 7], name: 'Thermometer', category: 'system', icon: 'fa-solid fa-temperature-full',
    readings: true,
    desc: 'A temperature as a classic thermometer with a mercury column.',
    size: { min: [1, 2], def: [2, 4], max: [4, 6] },
    props: [metricSelect('metric', 'Reading', 'cpuTemp', ['cpuTemp', 'gpuTemp'])],
    render(c, { s, props: p }) {
      c.classList.add('w-thermo');
      const r = K.reading(METRICS[p.metric] ? p.metric : 'cpuTemp', s);
      const m = r.m, v = r.v;
      const f = v >= 0 ? Math.min(1, v / 100) : 0;
      add(c, h('div', 'kicker', m.short.replace(' TEMP', '')));
      const tube = add(h('div', `tube ${tone(f, m)}`), (() => { const x = h('div', 'mercury'); x.style.height = `${(f * 100).toFixed(1)}%`; return x; })());
      add(c, add(h('div', 'thermo'), tube, h('div', `bulb ${tone(f, m)}`)));
      // No sensor: the words, with the reason on a tile wide enough for it.
      const val = h('div', v >= 0 ? 'v' : 'v m-word', v >= 0 ? `${Math.round(v)}°` : r.word);
      if (r.why) val.title = r.why;
      add(c, val);
    },
  });

  W.define({
    id: 'health', fill: '.units', charts: ['cpuTemp', 'gpuTemp', 'cpu', 'gpu'], name: 'Health light', category: 'system', icon: 'fa-solid fa-traffic-light',
    readings: true,
    desc: 'One light for six checks: CPU and GPU temperature, memory, root disk, GPU memory and failed services. Green only when all six have a reading and are normal; it says how many it could check, and a tall tile lists each one.',
    size: { min: [2, 1], def: [4, 2], max: [10, 6] },
    props: [],
    render(c, { s, tile }) {
      c.classList.add('w-health');
      const H = K.health(s);
      const level = { normal: 'ok', warning: 'warn', critical: 'hot', unknown: 'unknown' }[H.level];
      // A check without a reading never counts as passed: the verdict says
      // how many of the checks it rests on.
      const rows = (tile?.h || 2) >= 3;
      add(c, add(h('div', 'light-row'), h('div', `light ${level}`),
        add(h('div', 'txt'), add(h('div', 'state'), h('span', null, H.title), h('span', 'hc-cover', ` · ${H.coverage}`)),
          h('div', 'dim', H.detail(rows)))));
      if (rows) add(c, K.healthRows(H, (tile?.w || 4) >= 8 ? 2 : 1));
    },
  });

  W.define({
    id: 'sparklines', charts: ['cpu', 'gpu', 'ram', 'netRx'], family: ['many-readings', 4], name: 'Sparklines', category: 'system', icon: 'fa-solid fa-wave-square',
    readings: true,
    desc: 'Small live charts for CPU, GPU, memory, network and power in one tile.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'span', label: 'Time span', type: 'select', default: '60', options: [['30', '30 s'], ['60', '1 min'], ['120', '2 min']] }],
    render(c, { s, props: p }) {
      c.classList.add('w-sparks');
      for (const id of ['cpu', 'gpu', 'ram', 'netRx', K.power(s).key]) {
        const r = K.reading(id, s);
        const m = r.m, v = r.v;
        const val = h('span', v >= 0 ? 'v' : 'v m-word', v >= 0 ? `${r.text}${m.unit === '%' ? '%' : ` ${m.unit}`}` : r.word);
        if (r.why) val.title = r.why;
        add(c, add(h('div', 'srow'), h('span', 'kicker', m.short),
          add(h('div', 'sp'), spark(history(`m:${id}`).slice(-Number(p.span)), id === 'gpu' ? 'gpu' : id === 'power' ? 'power' : '', m.max || 1)), val));
      }
    },
  });

  // ==================================================================== media

  function hue(str) { let x = 0; for (const ch of String(str || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; }

  W.define({
    id: 'track-card', family: ['now-playing', 2], name: 'Track card', category: 'media', icon: 'fa-solid fa-record-vinyl',
    desc: 'The playing track on a colourful cover made from its album, with a spinning record while it plays.',
    size: { min: [2, 2], def: [4, 4], max: [10, 6] },
    props: [{ key: 'spin', label: 'Spinning record', type: 'bool', default: true }],
    render(c, { s, props: p, act }) {
      c.classList.add('w-trackcard');
      const np = s.nowPlaying || {};
      if (!np.valid) return none(c, 'Nothing playing', 'start a player and it appears here');
      const hh = hue(np.album || np.title);
      c.style.setProperty('--h1', `hsl(${hh} 70% 45%)`);
      c.style.setProperty('--h2', `hsl(${(hh + 60) % 360} 70% 30%)`);
      const cover = add(h('div', `cover${p.spin && np.status === 'Playing' ? ' spin' : ''}`), h('div', 'disc'), h('div', 'letter', (np.album || np.title || '♪').trim().charAt(0).toUpperCase()));
      add(c, cover);
      add(c, add(h('div', 'meta2'), h('div', 'title', np.title || 'Untitled'), h('div', 'dim', np.artist || np.player || '')));
      cover.setAttribute('role', 'button');
      cover.addEventListener('click', (e) => { e.stopPropagation(); act('media', 'playpause'); });
    },
  });

  W.define({
    id: 'visualizer', family: ['now-playing', 8], name: 'Decorative bars', category: 'media', icon: 'fa-solid fa-chart-simple',
    desc: 'Decoration: bars that move while something plays and rest when it is paused. They do not follow the sound; Audio visualizer does.',
    size: { min: [2, 1], def: [6, 2], max: [16, 6] },
    props: [{ key: 'bars', label: 'Bars', type: 'range', default: 24, min: 8, max: 64 }, { key: 'title', label: 'Show the track', type: 'bool', default: true }],
    render(c, { s, props: p }) {
      c.classList.add('w-viz');
      const np = s.nowPlaying || {};
      const playing = np.valid && np.status === 'Playing';
      c.classList.toggle('playing', playing);
      if (p.title) add(c, head(playing ? 'PLAYING · DECORATIVE' : 'PAUSED · DECORATIVE', np.valid ? (np.title || '').slice(0, 40) : ''));
      const row = h('div', 'vbars');
      row.title = 'Decoration: these bars do not follow the sound';
      for (let i = 0; i < p.bars; i++) {
        const b = h('i');
        b.style.animationDelay = `${-((i * 137) % 900) / 1000}s`;
        b.style.animationDuration = `${0.6 + ((i * 53) % 50) / 100}s`;
        // At rest (paused): a still, dimmed skyline rather than a flat line.
        b.style.setProperty('--rest', `${14 + Math.round(30 * Math.abs(Math.sin(i * 0.55)) * (0.6 + 0.4 * Math.abs(Math.cos(i * 0.21))))}%`);
        add(row, b);
      }
      add(c, row);
    },
  });

  W.define({
    id: 'track-progress', family: ['now-playing', 5], name: 'Track progress', category: 'media', icon: 'fa-solid fa-sliders',
    desc: 'Elapsed and remaining time of the playing track, large.',
    size: { min: [3, 1], def: [6, 2], max: [16, 4] },
    props: [],
    render(c, { s }) {
      c.classList.add('w-trackprog');
      const np = s.nowPlaying || {};
      if (!np.valid || !(np.lengthUs > 0)) return none(c, 'Nothing playing');
      const fmt = (us) => { const t = Math.max(0, Math.round(us / 1e6)); return `${Math.floor(t / 60)}:${pad(t % 60)}`; };
      add(c, head((np.title || '').toUpperCase().slice(0, 40), np.artist || ''));
      add(c, bar(np.positionUs / np.lengthUs));
      add(c, add(h('div', 'times'), h('span', null, fmt(np.positionUs)), h('span', 'dim', `−${fmt(np.lengthUs - np.positionUs)}`)));
    },
  });

  W.define({
    id: 'notify-count', name: 'Notification count', category: 'media', icon: 'fa-solid fa-envelope',
    desc: 'How many notifications are waiting, and the latest app. Tap to clear.',
    size: { min: [1, 1], def: [2, 2], max: [6, 4] },
    props: [],
    render(c, { s, act }) {
      c.classList.add('w-bignum', 'w-ncount');
      const list = s.notifications || [];
      add(c, h('div', 'kicker', 'ALERTS'));
      add(c, add(h('div', `n${list.length ? ' accent' : ''}`), h('span', null, list.length)));
      add(c, h('div', 'dim small', list.length ? `latest: ${list[0].app || 'app'}` : 'all clear'));
      if (list.length) { c.setAttribute('role', 'button'); c.addEventListener('click', () => act('notifications-clear')); }
    },
  });

  W.define({
    id: 'media-mini', family: ['now-playing', 3], name: 'Media strip', category: 'media', icon: 'fa-solid fa-music',
    desc: 'One slim row: the track and three small buttons. Fits a one-row tile.',
    size: { min: [3, 1], def: [6, 1], max: [16, 2] },
    props: [],
    render(c, { s, act }) {
      c.classList.add('w-mini');
      const np = s.nowPlaying || {};
      add(c, add(h('div', 'txt'), h('span', 'title', np.valid ? np.title || 'Untitled' : 'Nothing playing'), np.valid && np.artist ? h('span', 'dim', ` · ${np.artist}`) : null));
      add(c, add(h('div', 'btns'), button('pill', '‹‹', () => act('media', 'previous')),
        button('pill accent', np.status === 'Playing' ? '❙❙' : '▶', () => act('media', 'playpause')), button('pill', '››', () => act('media', 'next'))));
    },
  });

  // ================================================================= controls

  function ddcValue(extra, code) {
    const v = extra.ddc && extra.ddc.values && extra.ddc.values[code];
    return v && v.value >= 0 ? { cur: v.value, max: v.max > 0 ? v.max : 100 } : null;
  }

  W.define({
    id: 'brightness-presets', name: 'Brightness presets', category: 'controls', icon: 'fa-solid fa-circle-half-stroke',
    desc: 'One-tap brightness levels for the panel (for example 10, 40, 70, 100 %).',
    size: { min: [2, 1], def: [6, 1], max: [16, 3] },
    props: [{ key: 'levels', label: 'Levels in % (comma separated)', type: 'text', default: '10, 40, 70, 100' }],
    render(c, { props: p, act, extra }) {
      c.classList.add('w-bpre');
      const v = ddcValue(extra, '10');
      const levels = String(p.levels || '').split(/[\s,]+/).map(Number).filter((n) => n >= 0 && n <= 100).slice(0, 8);
      const pct = v ? Math.round((v.cur / v.max) * 100) : -1;
      // One big button per level filling the tile; the sun grows with the
      // level and the level the panel is at now is lit.
      const grid = h('div', 'bp-grid');
      for (const l of levels) {
        const b = button(`bp-btn${Math.abs(pct - l) <= 2 ? ' on' : ''}`, null, () => v && act('ddc', { code: 16, value: Math.round((l / 100) * v.max) }));
        const sun = h('i', `fa-solid ${l <= 15 ? 'fa-moon' : 'fa-sun'} bp-sun`);
        sun.style.setProperty('--k', String(0.62 + (l / 100) * 0.5));
        add(b, add(h('span', 'bp-in'), sun, add(h('span', 'bp-pct'), h('span', null, String(l)), h('span', 'bp-u', '%'))));
        b.setAttribute('aria-label', `Brightness ${l}%`);
        grid.append(b);
      }
      add(c, grid);
    },
  });

  W.define({
    id: 'contrast', name: 'Panel contrast', category: 'controls', icon: 'fa-solid fa-circle-half-stroke',
    desc: 'The Edge’s contrast with − and + buttons.',
    size: { min: [2, 1], def: [4, 2], max: [16, 4] },
    props: [{ key: 'step', label: 'Step', type: 'number', default: 5, min: 1, max: 50 }],
    render(c, { props: p, act, extra }) {
      c.classList.add('w-bright');
      const v = ddcValue(extra, '12');
      add(c, add(h('div', 'head'), h('span', 'kicker', 'CONTRAST'), h('span', 'meta', v ? `${Math.round((v.cur / v.max) * 100)}%` : '—')));
      add(c, add(h('div', 'row'),
        button('big-btn', '−', () => v && act('ddc', { code: 18, value: Math.max(0, v.cur - p.step) })),
        add(h('div', 'level'), bar(v ? v.cur / v.max : 0)),
        button('big-btn', '+', () => v && act('ddc', { code: 18, value: Math.min(v.max, v.cur + p.step) }))));
    },
  });

  W.define({
    id: 'page-dots', name: 'Page arrows', category: 'controls', icon: 'fa-solid fa-ellipsis',
    desc: 'Previous and next page buttons with a dot for each page of the running profile.',
    size: { min: [2, 1], def: [4, 1], max: [16, 2] },
    props: [],
    render(c, { act, extra }) {
      c.classList.add('w-dots');
      const doc = extra.pages || { pages: [] };
      const prof = (doc.profiles || []).find((x) => x.id === doc.profile);
      const ids = prof && prof.pages && prof.pages.length ? prof.pages : (doc.pages || []).map((x) => x.id);
      add(c, button('big-btn', '‹', () => act('page-step', -1)));
      const dots = h('div', 'dots');
      for (const id of ids) {
        const d = button(id === doc.active ? 'on' : '', '', () => act('page', id));
        add(dots, d);
      }
      add(c, dots, button('big-btn', '›', () => act('page-step', 1)));
    },
  });

  function linkLines(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [a, b] = l.includes('|') ? l.split('|').map((x) => x.trim()) : [l.replace(/^https?:\/\//, '').replace(/\/.*$/, ''), l];
      return { label: a, url: /^https?:\/\//i.test(b) ? b : `https://${b}` };
    }).filter((x) => /^https?:\/\/[^\s]+$/i.test(x.url));
  }
  W.define({
    id: 'link-button', name: 'Link button', category: 'controls', icon: 'fa-solid fa-link',
    desc: 'One big button that opens a website in your browser.',
    size: { min: [1, 1], def: [2, 2], max: [8, 6] },
    props: [{ key: 'url', label: 'Address', type: 'text', default: 'https://github.com' }, { key: 'label', label: 'Label', type: 'text', default: 'GitHub' },
      { key: 'color', label: 'Colour', type: 'color', default: '#ff5b1e' }],
    render(c, { props: p, act, extra }) {
      c.classList.add('w-link');
      const url = /^https?:\/\//i.test(p.url || '') ? p.url : `https://${p.url || ''}`;
      const ic = extra.icon ? extra.icon(`url:${url}`) : null;
      const b = button('linkbtn', '', () => act('launch', { kind: 'url', target: url }));
      b.style.setProperty('--c', p.color || '#ff5b1e');
      if (ic) { const img = h('img'); img.src = ic; add(b, img); } else add(b, h('span', 'glyph', '↗'));
      add(b, h('span', 'lbl', p.label || url.replace(/^https?:\/\//, '')));
      add(c, b);
    },
  });

  W.define({
    id: 'quick-links', name: 'Quick links', category: 'controls', icon: 'fa-solid fa-bookmark',
    desc: 'A grid of website buttons with their icons: one per line, “Label | address”.',
    size: { min: [2, 1], def: [6, 2], max: [16, 6] },
    props: [{ key: 'links', label: 'Links (Label | address, one per line)', type: 'textarea', default: 'YouTube | youtube.com\nGitHub | github.com\nGmail | mail.google.com\nReddit | reddit.com' }],
    render(c, { props: p, act, extra, tile }) {
      c.classList.add('w-qlinks');
      const links = linkLines(p.links).slice(0, 12);
      if (!links.length) return none(c, 'no links', 'add some in the tile’s settings');
      // As square-ish buttons as the tile allows, filling it (like the Launcher).
      const ratio = tile && tile.px ? tile.px.width / Math.max(1, tile.px.height) : (tile ? tile.w / Math.max(1, tile.h) * 1.4 : 3);
      const cols = Math.max(1, Math.min(links.length, Math.round(Math.sqrt(links.length * ratio))));
      c.style.setProperty('--qc', String(cols));
      c.style.setProperty('--qr', String(Math.ceil(links.length / cols)));
      for (const l of links) {
        const ic = extra.icon ? extra.icon(`url:${l.url}`) : null;
        const b = button('ql', '', () => act('launch', { kind: 'url', target: l.url }));
        if (ic) { const img = h('img'); img.src = ic; add(b, img); } else add(b, h('span', 'glyph', l.label.charAt(0).toUpperCase()));
        add(b, h('span', 'lbl', l.label));
        add(c, b);
      }
    },
  });

  W.define({
    id: 'night-mode', name: 'Night switch', category: 'controls', icon: 'fa-solid fa-moon',
    desc: 'One tap dims the panel to a low level; another puts the brightness back where it was.',
    size: { min: [1, 1], def: [2, 2], max: [6, 4] },
    props: [{ key: 'level', label: 'Night level (%)', type: 'number', default: 8, min: 0, max: 60 }, { key: 'prev', label: 'Saved level', type: 'number', default: -1, min: -1, max: 100000 }],
    render(c, { props: p, act, extra }) {
      c.classList.add('w-action', 'w-night');
      const v = ddcValue(extra, '10');
      const on = p.prev >= 0;
      add(c, button(`action${on ? ' on' : ''}`, on ? '☾ Night' : '☀ Day', () => {
        if (!v) return;
        if (on) { act('ddc', { code: 16, value: p.prev }); act('props', { prev: -1 }); } else {
          act('props', { prev: v.cur });
          act('ddc', { code: 16, value: Math.round((p.level / 100) * v.max) });
        }
      }));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
