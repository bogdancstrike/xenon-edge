// Xenon-Edge widgets (widgets-faces). SPDX-License-Identifier: GPL-3.0-or-later
//
// From the iCUE parity work (M7):
//   Clock face   one widget, fourteen faces (neon, LCD, nixie, dot matrix,
//                rings, three analog dials and more), each with seconds,
//                12/24 hours, a time zone and a date; a wide tile gets a
//                side panel with the day, the zone and how far the day has
//                gone, so the tile is never half empty.
//   Sensor list  many readings, one per row, sized to the tile
//   Sensor pair  two readings at a glance
//   Sensor chart one reading large, its lowest and highest since the page
//                opened, and an area chart of the last two minutes
//   Week weather up to ten days: range bars on one scale, rain chance,
//                wind or UV, and today's sunrise and sunset
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, svg, zoned, head, none, state, history, METRICS, metricValueText } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // A track with one fill inside, the fill styled (width, height, left...).
  function meter(cls, style, tag = 'div') {
    const fill = h('span');
    Object.assign(fill.style, style);
    return add(h(tag, cls), fill);
  }

  // The tile's content box in pixels (the real rect when known).
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const padPx = Math.min(22, 0.18 * m);
    return { TW, TH, IW: TW - 2 * padPx, IH: TH - 2 * padPx, ratio: TW / TH };
  }

  // ================================================================ clocks

  const FACES = [
    ['neon', 'Neon'], ['minimal', 'Minimal'], ['bold', 'Bold'], ['outline', 'Outline'], ['lcd', 'LCD segments'],
    ['nixie', 'Nixie tubes'], ['dots', 'Dot matrix'], ['terminal', 'Terminal'], ['split', 'Split blocks'],
    ['stacked', 'Stacked'], ['rings', 'Rings'], ['progress', 'Day progress'],
    ['analog-min', 'Analog: minimal'], ['analog-classic', 'Analog: Roman'], ['analog-sport', 'Analog: sport'],
  ];
  const ANALOG = new Set(['analog-min', 'analog-classic', 'analog-sport']);

  function zoneName(tz) {
    if (!tz) {
      try { return (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local').split('/').pop().replace(/_/g, ' '); } catch (e) { return 'Local'; }
    }
    return String(tz).split('/').pop().replace(/_/g, ' ');
  }
  function offsetText(tz) {
    try {
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, timeZoneName: 'shortOffset' }).formatToParts(new Date());
      return ((p.find((x) => x.type === 'timeZoneName') || {}).value || '').replace('GMT', 'UTC');
    } catch (e) { return ''; }
  }

  // 7-segment digits: segments a..g on, per digit.
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  const SEG_PATH = {
    a: [[8, 4], [52, 4], [46, 10], [14, 10]], b: [[54, 6], [54, 48], [48, 44], [48, 12]], c: [[54, 52], [54, 94], [48, 88], [48, 56]],
    d: [[8, 96], [52, 96], [46, 90], [14, 90]], e: [[6, 52], [12, 56], [12, 88], [6, 94]], f: [[6, 6], [12, 12], [12, 44], [6, 48]],
    g: [[8, 50], [14, 46], [46, 46], [52, 50], [46, 54], [14, 54]],
  };
  function lcd(text) {
    let x = 0;
    const parts = [];
    for (const ch of text) {
      if (ch === ':') { parts.push({ colon: true, x }); x += 22; continue; }
      if (ch === ' ') { x += 30; continue; }
      parts.push({ d: ch, x }); x += 66;
    }
    const s = svg('svg', { class: 'cf-lcd', viewBox: `-4 0 ${x + 4} 100`, preserveAspectRatio: 'xMidYMid meet' });
    for (const p of parts) {
      if (p.colon) {
        s.append(svg('rect', { x: p.x + 4, y: 28, width: 9, height: 9, rx: 2, class: 'on' }), svg('rect', { x: p.x + 4, y: 63, width: 9, height: 9, rx: 2, class: 'on' }));
        continue;
      }
      const on = SEG[p.d] || '';
      for (const [k, pts] of Object.entries(SEG_PATH))
        s.append(svg('polygon', { points: pts.map(([a, b]) => `${a + p.x},${b}`).join(' '), class: on.includes(k) ? 'on' : 'off' }));
    }
    return s;
  }

  // 5x7 dot matrix digits.
  const DOTS = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ':': ['0', '0', '1', '0', '1', '0', '0'],
  };
  function dotMatrix(text) {
    let x = 0;
    const cols = [];
    for (const ch of text) {
      const g = DOTS[ch];
      if (!g) { x += 2; continue; }
      cols.push({ g, x });
      x += g[0].length + 1;
    }
    const s = svg('svg', { class: 'cf-dots', viewBox: `-0.6 -0.6 ${x} 8.2`, preserveAspectRatio: 'xMidYMid meet' });
    for (const { g, x: gx } of cols)
      g.forEach((row, y) => [...row].forEach((b, i) => s.append(svg('circle', { cx: gx + i + 0.5, cy: y + 0.5, r: 0.42, class: b === '1' ? 'on' : 'off' }))));
    return s;
  }

  function analogFace(kind, t, p) {
    const f = svg('svg', { viewBox: '0 0 200 200', class: `cf-dial dial-${kind}`, preserveAspectRatio: 'xMidYMid meet' });
    f.append(svg('circle', { cx: 100, cy: 100, r: 96, class: 'rim' }));
    const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 60; i++) {
      const a = (i * Math.PI) / 30;
      const big = i % 5 === 0;
      if (kind === 'analog-min' && !big) continue;
      const r1 = kind === 'analog-min' ? (i % 15 === 0 ? 74 : 82) : big ? 80 : 87;
      f.append(svg('line', { x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1, x2: 100 + Math.sin(a) * 91, y2: 100 - Math.cos(a) * 91, class: big ? 'tk big' : 'tk' }));
      if (big && kind === 'analog-classic') {
        const n = svg('text', { x: 100 + Math.sin(a) * 64, y: 100 - Math.cos(a) * 64 + 5, class: 'num roman' });
        n.textContent = ROMAN[i / 5];
        f.append(n);
      }
      if (big && kind === 'analog-sport' && i % 15 === 0 && i !== 15) {
        const n = svg('text', { x: 100 + Math.sin(a) * 64, y: 100 - Math.cos(a) * 64 + 7, class: 'num sport' });
        n.textContent = String(i === 0 ? 12 : i / 5);
        f.append(n);
      }
    }
    if (kind === 'analog-sport') {
      // Date window at three o'clock and a seconds arc on the rim.
      f.append(svg('rect', { x: 128, y: 91, width: 26, height: 18, rx: 3, class: 'win' }));
      const d = svg('text', { x: 141, y: 105, class: 'win-t' });
      d.textContent = String(t.d.getDate());
      f.append(d);
      const a = (t.s / 60) * Math.PI * 2;
      const large = t.s >= 30 ? 1 : 0;
      if (t.s > 0) f.append(svg('path', { d: `M100 6 A94 94 0 ${large} 1 ${100 + Math.sin(a) * 94} ${100 - Math.cos(a) * 94}`, class: 'sarc' }));
    }
    const hand = (deg, len, cls, tail = 0) => f.append(svg('line', {
      x1: 100 - Math.sin((deg * Math.PI) / 180) * tail, y1: 100 + Math.cos((deg * Math.PI) / 180) * tail,
      x2: 100 + Math.sin((deg * Math.PI) / 180) * len, y2: 100 - Math.cos((deg * Math.PI) / 180) * len, class: cls }));
    hand((t.h % 12) * 30 + t.m / 2, 50, 'hd hour', 8);
    hand(t.m * 6 + t.s / 10, 74, 'hd minute', 10);
    if (p.seconds) hand(t.s * 6, 82, 'hd second', 18);
    f.append(svg('circle', { cx: 100, cy: 100, r: 4.5, class: 'pin' }));
    return f;
  }

  function ringsFace(t, p, timeText) {
    const f = svg('svg', { viewBox: '0 0 200 200', class: 'cf-rings', preserveAspectRatio: 'xMidYMid meet' });
    const arc = (r, frac, cls) => {
      f.append(svg('circle', { cx: 100, cy: 100, r, class: 'track' }));
      if (frac <= 0) return;
      if (frac >= 0.999) { f.append(svg('circle', { cx: 100, cy: 100, r, class: `arc ${cls}` })); return; }
      const a = frac * Math.PI * 2;
      f.append(svg('path', { d: `M100 ${100 - r} A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${100 + Math.sin(a) * r} ${100 - Math.cos(a) * r}`, class: `arc ${cls}` }));
    };
    arc(90, (p.h24 ? t.h : t.h % 12) / (p.h24 ? 24 : 12) + t.m / 60 / (p.h24 ? 24 : 12), 'rh');
    arc(76, t.m / 60 + t.s / 3600, 'rm');
    if (p.seconds) arc(62, t.s / 60, 'rs');
    const tx = svg('text', { x: 100, y: 110, class: 'rt' });
    tx.textContent = timeText;
    f.append(tx);
    return f;
  }

  const FACE_STYLES = FACES.map(([face]) => ({ face }));
  W.define({
    id: 'clock-face', family: ['clocks', 6, FACE_STYLES], name: 'Clock face', category: 'time', icon: 'fa-solid fa-stopwatch',
    desc: 'Fifteen faces in one widget: neon, LCD segments, nixie tubes, dot matrix, rings, terminal, three analog dials and more. Seconds, 12/24 hours, a time zone and the date; wide tiles add the day and how much of it has gone.',
    size: { min: [2, 1], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'face', label: 'Face', type: 'select', default: 'neon', options: FACES },
      { key: 'seconds', label: 'Seconds', type: 'bool', default: true },
      { key: 'h24', label: '24-hour', type: 'bool', default: true },
      { key: 'date', label: 'Date', type: 'bool', default: true },
      { key: 'side', label: 'Day panel on wide tiles', type: 'bool', default: true },
      { key: 'label', label: 'Label (empty = the zone on wide tiles)', type: 'text', default: '' },
      { key: 'tz', label: 'Time zone', type: 'text', default: '', placeholder: 'local, or e.g. Asia/Tokyo' },
    ],
    render(c, { tile, props: p }) {
      const face = FACES.some(([id]) => id === p.face) ? p.face : 'neon';
      c.classList.add('w-cface', `face-${face}`);
      const t = zoned(new Date(), p.tz);
      const H = p.h24 ? t.h : (t.h % 12 === 0 ? 12 : t.h % 12);
      const hh = p.h24 ? pad(H) : String(H);
      const timeText = `${hh}:${pad(t.m)}`;
      const ampm = p.h24 ? '' : (t.h < 12 ? 'AM' : 'PM');
      const d = dims(tile);
      const dateText = K.dateText(t.d, { weekday: 'long', day: 'numeric', month: 'long' });
      // A side panel when the face alone would leave a third of a wide tile empty.
      const analog = ANALOG.has(face) || face === 'rings';
      const faceW = analog ? d.IH : d.IH * (face === 'stacked' ? 1.1 : 3.2);
      const side = p.side && d.IW - faceW > Math.max(150, d.IW * 0.3) && d.IH >= 60;
      const body = h('div', `cf-body${side ? ' with-side' : ''}`);
      const main = h('div', 'cf-main');
      const mainW = side ? Math.max(faceW, d.IW * 0.55) : d.IW;
      const footH = !side && p.date && d.IH >= 90 ? clamp(d.IH * 0.1, 12, 44) : 0;
      const availH = d.IH - footH - (footH ? 6 : 0) - (p.label && !side && d.IH >= 120 ? 22 : 0);
      main.style.setProperty('--avail-h', `${Math.floor(availH)}px`);

      const fit = (chars, k = 0.62) => clamp(Math.min(availH * 0.86, mainW / (chars * k)), 14, 900);
      const secInline = p.seconds && !['stacked', 'progress', 'split'].includes(face);
      const chars = timeText.length + (secInline ? 1.5 : 0) + (ampm ? 1.4 : 0);
      if (face === 'lcd') {
        add(main, lcd(`${timeText}${p.seconds ? ` ${pad(t.s)}` : ''}`));
        if (ampm) add(main, h('span', 'cf-ampm', ampm));
      } else if (face === 'dots') {
        add(main, dotMatrix(`${timeText}${p.seconds ? `:${pad(t.s)}` : ''}`));
      } else if (face === 'nixie') {
        const row = h('div', 'cf-tubes');
        const s = `${timeText}${p.seconds ? `:${pad(t.s)}` : ''}`;
        const tubeH = Math.min(availH, mainW / ([...s].filter((x) => x !== ':').length * 0.62 + 0.3 * (s.split(':').length - 1)));
        row.style.fontSize = `${Math.round(tubeH * 0.78)}px`;
        for (const ch of s) add(row, ch === ':' ? h('span', 'cf-sep', ':') : add(h('span', 'cf-tube'), h('span', null, ch)));
        add(main, row);
        if (ampm) add(main, h('span', 'cf-ampm', ampm));
      } else if (ANALOG.has(face)) {
        add(main, analogFace(face, t, p));
      } else if (face === 'rings') {
        add(main, ringsFace(t, p, timeText));
      } else if (face === 'stacked') {
        const fs = clamp(Math.min(availH / 2.05, mainW / (2 * 0.66)), 14, 700);
        const st = add(h('div', 'cf-stack'), h('span', 'cf-h', hh.padStart(2, '0')), h('span', 'cf-m', pad(t.m)));
        st.style.fontSize = `${Math.round(fs)}px`;
        add(main, st);
        if (p.seconds) add(main, meter('cf-sbar', { height: `${(t.s / 59) * 100}%` }));
      } else if (face === 'split') {
        const fs = clamp(Math.min((availH - (p.seconds ? 14 : 0)) * 0.78, mainW / (2 * 1.75 + 0.1)), 14, 700);
        const wrap = h('div', 'cf-splitw');
        wrap.style.fontSize = `${Math.round(fs)}px`;
        add(wrap, add(h('div', 'cf-split'), add(h('div', 'cf-blk a'), h('span', null, hh.padStart(2, '0'))), add(h('div', 'cf-blk b'), h('span', null, pad(t.m)))));
        if (p.seconds) add(wrap, meter('cf-hbar', { width: `${(t.s / 59) * 100}%` }));
        add(main, wrap);
        if (ampm) add(main, h('span', 'cf-ampm', ampm));
      } else if (face === 'terminal') {
        const fs = fit(chars + 1, 0.62);
        const box = h('div', 'cf-term');
        box.style.fontSize = `${Math.round(Math.min(fs, availH * (availH >= 70 ? 0.6 : 0.86)))}px`;
        if (availH >= 70) add(box, h('div', 'cf-prompt', `$ date +%T${p.tz ? ` # ${zoneName(p.tz)}` : ''}`));
        add(box, add(h('div', 'cf-out'), h('span', null, `${timeText}${p.seconds ? `:${pad(t.s)}` : ''}${ampm ? ` ${ampm}` : ''}`), h('span', 'cf-cursor')));
        add(main, box);
      } else if (face === 'progress') {
        const fs = clamp(Math.min(availH * 0.58, mainW / (chars * 0.6)), 14, 700);
        const big = add(h('div', 'cf-text'), h('span', null, timeText), ampm ? h('span', 'cf-ampm', ampm) : null);
        big.style.fontSize = `${Math.round(fs)}px`;
        const dayFrac = (t.h * 3600 + t.m * 60 + t.s) / 86400;
        const bar = meter('cf-day', { width: `${(dayFrac * 100).toFixed(2)}%` });
        const dt = h('div', 'cf-daytxt', `${Math.round(dayFrac * 100)}% of the day · ${Math.floor((86400 - dayFrac * 86400) / 3600)} h left`);
        dt.style.fontSize = `${Math.round(clamp(fs * 0.16, 12, 40))}px`;
        bar.style.height = `${Math.round(clamp(fs * 0.06, 5, 18))}px`;
        add(main, big, bar, dt);
      } else {
        const fs = fit(chars);
        const tx = add(h('div', 'cf-text'), h('span', 'cf-hm', timeText), secInline ? h('span', 'cf-s', pad(t.s)) : null, ampm ? h('span', 'cf-ampm', ampm) : null);
        tx.style.fontSize = `${Math.round(fs)}px`;
        add(main, tx);
      }
      add(body, main);

      if (side) {
        const sd = h('div', 'cf-side');
        const dayFrac = (t.h * 3600 + t.m * 60 + t.s) / 86400;
        const fs = clamp(Math.min(d.IH * 0.2, (d.IW - mainW) * 0.09), 14, 90);
        sd.style.fontSize = `${Math.round(fs)}px`;
        add(sd, h('div', 'cf-wd', K.dateText(t.d, { weekday: 'long' })));
        if (d.IH >= 90) add(sd, h('div', 'cf-dt', K.dateText(t.d, { day: 'numeric', month: 'long', year: 'numeric' })));
        add(sd, h('div', 'cf-zone', `${p.label || zoneName(p.tz)} · ${offsetText(p.tz)}`));
        if (d.IH >= 120) {
          add(sd, meter('cf-day', { width: `${(dayFrac * 100).toFixed(2)}%` }));
        }
        add(body, sd);
      }
      add(c, body);
      if (!side && footH) {
        const foot = add(h('div', 'cf-foot'), h('span', null, dateText), p.label ? h('span', 'cf-lbl', p.label) : (p.tz ? h('span', 'cf-lbl', zoneName(p.tz)) : null));
        if (d.IW > 900) foot.classList.add('center');
        foot.style.fontSize = `${Math.round(footH)}px`;
        add(c, foot);
      }
    },
  });

  // ================================================================ sensors

  const OPT_NONE = [['', '— none —']];
  const SETS = {
    all: ['cpu', 'cpuTemp', 'gpu', 'gpuTemp', 'ram', 'vram', 'disk', 'netRx', 'netTx', 'power'],
    cpu: ['cpu', 'cpuTemp', 'load1', 'cpuPower', 'fan'],
    gpu: ['gpu', 'gpuTemp', 'vram', 'gpuPower'],
    memory: ['ram', 'swap', 'disk', 'diskRead', 'diskWrite'],
    network: ['netRx', 'netTx'],
    temps: ['cpuTemp', 'gpuTemp', 'fan'],
  };
  const SLOTS = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'];
  const level = (m, v) => {
    if (!(v >= 0) || !m.max) return '';
    const f = v / m.max;
    return f >= (m.hot || 2) ? 'hot' : f >= (m.warn || 2) ? 'warn' : '';
  };
  // A metric's scale for bars and charts: its own full scale, or its history.
  const scaleOf = (id, m) => m.max || Math.max(1, ...history(`m:${id}`).filter((x) => x >= 0)) * 1.15;

  function areaChart(values, max, cls) {
    const n = Math.max(values.length, 2);
    const s = svg('svg', { class: `sx-chart${cls ? ` ${cls}` : ''}`, viewBox: `0 0 ${n - 1} 100`, preserveAspectRatio: 'none' });
    if (values.length < 2) return s;
    const y = (v) => (100 - (Math.max(0, v) / max) * 94 - 3).toFixed(2);
    const pts = values.map((v, i) => `${i},${y(v)}`).join(' ');
    for (const g of [25, 50, 75]) s.append(svg('line', { x1: 0, x2: n - 1, y1: g, y2: g, class: 'grid' }));
    s.append(svg('polygon', { points: `0,100 ${pts} ${values.length - 1},100`, class: 'area' }));
    s.append(svg('polyline', { points: pts, class: 'line' }));
    return s;
  }

  W.define({
    id: 'sensor-list', family: ['many-readings', 1], name: 'Sensor list', category: 'system', icon: 'fa-solid fa-list-ol',
    readings: true,
    desc: 'Many readings at once, one per row with a bar or a line, sized to the tile; two columns on wide tiles. Pick a set or your own eight.',
    size: { min: [2, 2], def: [4, 3], max: [16, 6] },
    props: [
      { key: 'set', label: 'Readings', type: 'select', default: 'all', options: [['all', 'The essentials'], ['cpu', 'Processor'], ['gpu', 'Graphics'], ['memory', 'Memory and disks'], ['network', 'Network'], ['temps', 'Temperatures and fan'], ['custom', 'My own choice']] },
      ...SLOTS.map((k, i) => ({ key: k, label: `Row ${i + 1}`, type: 'select', default: '', options: [...OPT_NONE, ...K.metricOptions()], when: { key: 'set', is: 'custom' } })),
      { key: 'style', label: 'Each row shows', type: 'select', default: 'bar', options: [['bar', 'A bar'], ['line', 'The last minute'], ['none', 'Only the value']] },
      { key: 'label', label: 'Title', type: 'text', default: 'SENSORS' },
    ],
    render(c, { tile, s, props: p }) {
      c.classList.add('w-sensors');
      let ids = p.set === 'custom' ? SLOTS.map((k) => p[k]).filter((id) => METRICS[id]) : (SETS[p.set] || SETS.all);
      if (!ids.length) ids = SETS.all.slice(0, 4);
      // Readings this machine does not have are left out, unless that empties the list.
      const have = ids.filter((id) => METRICS[id].get(s || {}) >= 0);
      if (have.length) ids = have;
      const d = dims(tile);
      const headH = p.label ? 26 : 0;
      const availH = d.IH - headH;
      // Columns of about 300 px or more, never so many that a column has under three rows.
      const cols = clamp(Math.floor(d.IW / 300), 1, Math.max(1, Math.ceil(ids.length / 3)));
      const fitRows = Math.max(1, Math.floor(availH / 28));
      const shown = ids.slice(0, fitRows * cols);
      const rowH = availH / Math.ceil(shown.length / cols);
      if (p.label) add(c, head(p.label.toUpperCase(), shown.length < ids.length ? `${shown.length} of ${ids.length}` : ''));
      const list = h('div', 'sx-list');
      list.style.setProperty('--cols', String(cols));
      list.style.fontSize = `${clamp(Math.min(rowH * 0.46, (d.IW / cols) * 0.06), 16, 44).toFixed(1)}px`;
      for (const id of shown) {
        const r = K.reading(id, s || {});
        const m = r.m, v = r.v;
        const row = h('div', `sx-row ${level(m, v)}`);
        // A sum or an estimate says so beside its name; a reading that is
        // not there says so instead of a unit.
        add(row, add(h('span', 'sx-name'), h('span', null, m.short), K.qualityTag(r.quality, { short: true, label: m.short })),
          h('span', v >= 0 ? 'sx-val' : 'sx-val m-word', v >= 0 ? r.text : r.word), h('span', 'sx-unit', v >= 0 ? m.unit : ''));
        if (r.why) row.title = r.why;
        if (p.style === 'bar') {
          add(row, meter('sx-bar', { width: `${v >= 0 ? clamp((v / scaleOf(id, m)) * 100, 0, 100) : 0}%` }, 'span'));
        } else if (p.style === 'line') {
          add(row, add(h('span', 'sx-line'), K.spark(history(`m:${id}`).slice(-60), 'cpu', m.max || 1, true)));
        }
        add(list, row);
      }
      add(c, list);
    },
  });

  W.define({
    id: 'sensor-pair', family: ['readings', 5], name: 'Sensor pair', category: 'system', icon: 'fa-solid fa-table-columns',
    readings: true,
    desc: 'Two readings side by side, large, with the last minute faint behind each: CPU and its temperature, download and upload, GPU and its power…',
    size: { min: [2, 1], def: [4, 2], max: [16, 6] },
    props: [
      { key: 'a', label: 'First reading', type: 'select', default: 'cpu', options: K.metricOptions() },
      { key: 'b', label: 'Second reading', type: 'select', default: 'cpuTemp', options: K.metricOptions() },
      { key: 'graph', label: 'History behind the numbers', type: 'bool', default: true },
    ],
    render(c, { tile, s, props: p }) {
      c.classList.add('w-spair');
      const d = dims(tile);
      const tall = d.ratio < 1.05;
      const box = h('div', `sp-box${tall ? ' tall' : ''}`);
      const cellW = tall ? d.IW : d.IW / 2;
      const cellH = tall ? d.IH / 2 : d.IH;
      for (const id of [p.a, p.b]) {
        const r = K.reading(id, s || {});
        const m = r.m, key = r.id, v = r.v;
        const txt = r.text;
        const fs = clamp(Math.min(cellH * 0.6, cellW / ((txt.length + m.unit.length * 0.55) * 0.62 + 0.4)), 14, 460);
        const cell = h('div', `sp-cell ${level(m, v)}`);
        if (p.graph) {
          const past = history(`m:${key}`).slice(-60);
          if (past.length > 2) add(cell, add(h('div', 'sp-back'), K.spark(past, 'cpu', m.max || 1, true)));
        }
        const k = add(h('div', 'sp-k'), h('span', null, m.short), K.qualityTag(r.quality, { short: true, label: m.short }));
        add(cell, k);
        k.style.fontSize = `${Math.round(clamp(fs * 0.18, 12, 34))}px`;
        const n = add(h('div', 'sp-n'), h('span', null, txt), h('span', v >= 0 ? 'sp-u' : 'sp-u m-word', v >= 0 ? m.unit : r.word));
        if (r.why) cell.title = r.why;
        n.style.fontSize = `${Math.round(fs)}px`;
        add(cell, n);
        add(box, cell);
      }
      add(c, box);
    },
  });

  W.define({
    id: 'sensor-chart', family: ['readings', 4], name: 'Sensor chart', category: 'system', icon: 'fa-solid fa-chart-area',
    readings: true,
    desc: 'One reading large with its unit, the lowest and highest since the page opened, and an area chart of the last two minutes.',
    size: { min: [3, 2], def: [5, 2], max: [16, 6] },
    props: [
      { key: 'metric', label: 'Shows', type: 'select', default: 'cpuTemp', options: K.metricOptions() },
      { key: 'label', label: 'Label (empty = automatic)', type: 'text', default: '' },
      { key: 'span', label: 'Chart span', type: 'select', default: '120', options: [['30', '30 s'], ['60', '1 min'], ['120', '2 min']] },
    ],
    render(c, { tile, s, props: p }) {
      c.classList.add('w-schart');
      const r = K.reading(METRICS[p.metric] ? p.metric : 'cpuTemp', s || {});
      const id = r.id, m = r.m, v = r.v;
      if (r.state === 'absent') { add(c, K.readingHead((p.label || m.short).toUpperCase(), r)); return K.noReading(c, r); }
      // Lowest and highest since this tile was first drawn.
      const st = state(`sx:${tile.id}:${id}`, () => ({ lo: Infinity, hi: -Infinity, since: Date.now() }));
      if (v >= 0) { st.lo = Math.min(st.lo, v); st.hi = Math.max(st.hi, v); }
      const d = dims(tile);
      const wide = d.ratio >= 2.2;
      const vals = history(`m:${id}`).slice(-Number(p.span || 120)).filter((x) => x >= 0);
      const max = m.max || Math.max(1, ...vals) * 1.2;
      add(c, K.readingHead((p.label || m.short).toUpperCase(), r, `${p.span >= 120 ? '2 MIN' : p.span >= 60 ? '1 MIN' : '30 S'}`));
      const body = h('div', `sc-body${wide ? ' wide' : ''}`);
      const numW = wide ? d.IW * 0.36 : d.IW;
      const numH = wide ? d.IH - 26 : Math.min((d.IH - 26) * 0.5, 160);
      const txt = r.text;
      const fs = clamp(Math.min(numH * 0.62, numW / ((txt.length + m.unit.length * 0.5) * 0.6 + 0.3)), 14, 420);
      const big = add(h('div', 'sc-n'), h('span', null, txt), h('span', v >= 0 ? 'sc-u' : 'sc-u m-word', v >= 0 ? m.unit : r.word));
      big.style.fontSize = `${Math.round(fs)}px`;
      const num = add(h('div', `sc-num ${level(m, v)}`), big);
      const mm = (x) => (Number.isFinite(x) ? metricValueText(m, x) : '—');
      const mmRow = add(h('div', 'sc-mm'), add(h('span', null), h('b', null, 'LOW '), h('span', null, mm(st.lo))), add(h('span', null), h('b', null, 'HIGH '), h('span', null, mm(st.hi))));
      mmRow.style.fontSize = `${Math.round(clamp(fs * 0.2, 13, 40))}px`;
      add(num, mmRow);
      add(body, num, add(h('div', 'sc-chart'), areaChart(vals, max, level(m, v))));
      add(c, body);
    },
  });

  // ================================================================ weather

  const WX = {
    0: ['Clear', '☀'], 1: ['Mostly clear', '🌤'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁'], 45: ['Fog', '🌫'], 48: ['Rime fog', '🌫'],
    51: ['Drizzle', '🌦'], 53: ['Drizzle', '🌦'], 55: ['Drizzle', '🌧'], 56: ['Freezing drizzle', '🌧'], 57: ['Freezing drizzle', '🌧'],
    61: ['Light rain', '🌦'], 63: ['Rain', '🌧'], 65: ['Heavy rain', '🌧'], 66: ['Freezing rain', '🌧'], 67: ['Freezing rain', '🌧'],
    71: ['Light snow', '🌨'], 73: ['Snow', '🌨'], 75: ['Heavy snow', '❄'], 77: ['Snow grains', '🌨'], 80: ['Showers', '🌦'], 81: ['Showers', '🌧'],
    82: ['Violent showers', '⛈'], 85: ['Snow showers', '🌨'], 86: ['Snow showers', '❄'], 95: ['Thunderstorm', '⛈'], 96: ['Thunderstorm, hail', '⛈'], 99: ['Thunderstorm, hail', '⛈'],
  };
  const hm = (iso) => (iso && iso.length >= 16 ? iso.slice(11, 16) : '—');

  W.define({
    id: 'week-weather', family: ['weather', 2], name: 'Week weather', category: 'info', icon: 'fa-solid fa-calendar-week',
    desc: 'Up to ten days from Open-Meteo: each day’s high and low on one shared scale, rain chance, wind or UV, and today’s sunrise and sunset. As many days as the tile can show well.',
    size: { min: [3, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'city', label: 'City', type: 'text', default: 'Bucharest' },
      { key: 'units', label: 'Units', type: 'select', default: 'c', options: [['c', '°C'], ['f', '°F']] },
      { key: 'days', label: 'Days', type: 'select', default: '10', options: [['5', '5'], ['7', '7'], ['10', '10']] },
      { key: 'extra', label: 'Under each day', type: 'select', default: 'rain', options: [['rain', 'Chance of rain'], ['wind', 'Wind'], ['uv', 'UV index'], ['none', 'Nothing']] },
    ],
    render(c, { tile, props: p, extra }) {
      c.classList.add('w-wweek');
      if (!String(p.city || '').trim()) { add(c, head('WEEK WEATHER')); none(c, 'Add a city', 'Set the city in this tile’s settings'); return; }
      const wx = extra && extra.weather ? extra.weather(p.city, p.units) : null;
      if (!wx) { add(c, head('WEEK WEATHER')); K.skeleton(c, 2); return; }
      if (!wx.ok) { add(c, head('WEEK WEATHER')); K.failed(c, 'No weather', wx.error, extra.weatherRetry ? () => extra.weatherRetry(p.city, p.units) : null); return; }
      const meta = extra.weatherMeta ? extra.weatherMeta(p.city, p.units) : null;
      if (meta && (meta.stale || meta.offline)) K.staleChip(c, meta.at, meta.offline);
      const all = (wx.daily || []).slice(0, Number(p.days) || 10);
      const today = all[0] || {};
      const d = dims(tile);
      const rows = d.ratio < 1.2;
      const minCell = rows ? 34 : 76;
      const n = clamp(Math.floor((rows ? d.IH - 30 : d.IW) / minCell), 1, all.length || 1);
      const days = all.slice(0, n);
      add(c, head(String(wx.place || p.city).toUpperCase(), `☀ ${hm(today.sunrise)} · ☾ ${hm(today.sunset)}`));
      const lo = Math.min(...days.map((x) => x.min));
      const hi = Math.max(...days.map((x) => x.max));
      const span = Math.max(1, hi - lo);
      const list = h('div', `ww-list${rows ? ' rows' : ''}`);
      list.style.setProperty('--n', String(days.length));
      const cellW = rows ? d.IW : d.IW / days.length;
      const cellH = rows ? (d.IH - 30) / days.length : d.IH - 30;
      list.style.fontSize = `${clamp(rows ? cellH * 0.42 : Math.min(cellW * 0.19, cellH * 0.1), 15, 40).toFixed(1)}px`;
      days.forEach((x, i) => {
        const [label, glyph] = WX[x.code] || ['—', '·'];
        const dn = i === 0 ? 'Today' : K.dateText(new Date(`${x.date}T12:00`), { weekday: 'short' });
        const cell = h('div', `ww-day${i === 0 ? ' today' : ''}`);
        cell.title = `${label}, ${Math.round(x.max)}° / ${Math.round(x.min)}°`;
        const a = ((x.min - lo) / span) * 100;
        const b = ((x.max - lo) / span) * 100;
        const bar = meter('ww-range', rows ? { left: `${a}%`, width: `${Math.max(4, b - a)}%` } : { bottom: `${a}%`, height: `${Math.max(4, b - a)}%` });
        let ex = '';
        if (p.extra === 'rain' && x.rain >= 0) ex = `${Math.round(x.rain)}%`;
        else if (p.extra === 'wind' && x.wind >= 0) ex = `${Math.round(x.wind)} km/h`;
        else if (p.extra === 'uv' && x.uv >= 0) ex = `UV ${Math.round(x.uv)}`;
        add(cell, h('span', 'ww-dn', dn), h('span', 'ww-g', glyph), h('span', 'ww-hi', `${Math.round(x.max)}°`), bar, h('span', 'ww-lo', `${Math.round(x.min)}°`),
          ex ? h('span', `ww-ex${p.extra === 'rain' && x.rain >= 50 ? ' wet' : ''}`, ex) : null);
        add(list, cell);
      });
      add(c, list);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
