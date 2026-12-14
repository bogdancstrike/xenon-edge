// Xenon-Edge widgets (widgets-health). SPDX-License-Identifier: GPL-3.0-or-later
//
// The Health & wellbeing category: small, kind companions for a day at the
// desk. Eye rests, move breaks, a breathing coach, posture check-ins, a
// meditation timer, desk stretches, water, steps, sleep, mood, caffeine,
// vitamins, a food counter, a weight trend, gratitude, screen-time breaks
// (from the Time Tracker's data) and an evening wind-down.
//
// Everything works offline. What a tap records is saved in the tile's props
// (never from the editor's preview); timers that only matter while the panel
// runs live in K.state by tile. Previews with nothing recorded yet show
// example data, marked EXAMPLE. Nothing here gives medical advice: numbers
// are the person's own log or a plain estimate, worded as one.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, svg, none, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'health')) W.CATEGORIES.push({ id: 'health', label: 'Health & wellbeing', icon: 'fa-solid fa-heart-pulse' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const numOr = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const lines = (text, max = 40) => String(text || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, max);
  const pad2 = (n) => String(n).padStart(2, '0');

  // The tile in pixels: the real rect on the panel and in previews, the grid
  // cell size (143.6 x 101 with 14 px gaps) otherwise.
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 3) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 30);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  // Heights of the shared pieces, from the same clamps as the CSS.
  const headPx = (d) => clamp(0.62 * d.fs, 12, 19) * 1.35 + d.gap;
  // The smallest text: 12 px, or the minimum set in Settings › Accessibility.
  const minFont = () => Math.max(12, (root.EdgeA11y && root.EdgeA11y.minText()) || 0);
  const smallFont = (d) => clamp(0.62 * d.fs, minFont(), Math.max(19, minFont()));
  const rowFont = (d) => clamp(0.72 * d.fs, minFont(), Math.max(22, minFont()));
  const chipPx = (d) => rowFont(d) * 2.3;
  // The largest font (px) that fits text of n characters into w x hgt.
  // Plex Mono advances .6 em a character; Plex Sans averages about .56.
  const fitFont = (n, w, hgt, mono = true) => Math.max(minFont(), Math.min(hgt, w / (Math.max(1, n) * (mono ? 0.61 : 0.56))));
  const px = (v) => `${Math.round(v * 10) / 10}px`;
  // A font size: never under the minimum text size.
  const fpx = (v) => px(Math.max(v, (root.EdgeA11y && root.EdgeA11y.minText()) || 0));

  // --------------------------------------------------------------- dates
  const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const today = () => ymd(new Date());
  // The last n days as keys, oldest first, today last (calendar days, so a
  // clock change never skips or repeats one).
  function lastDays(n, end = new Date()) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(ymd(new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)));
    return out;
  }
  const keyDate = (k) => new Date(`${k}T12:00:00`);
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const minsNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  // "23:00", "7:30", "7.30" as minutes after midnight; NaN when it is not a time.
  function hm(s) {
    const m = /^\s*(\d{1,2})(?:[:.h](\d{2}))?\s*$/.exec(String(s || ''));
    if (!m) return NaN;
    const hh = Number(m[1]), mm = Number(m[2] || 0);
    return hh <= 24 && mm < 60 ? (hh * 60 + mm) % 1440 : NaN;
  }
  function clockOf(min, h24 = true) {
    const m = ((Math.round(min) % 1440) + 1440) % 1440;
    const hh = Math.floor(m / 60), mm = m % 60;
    if (h24) return `${pad2(hh)}:${pad2(mm)}`;
    return `${hh % 12 || 12}:${pad2(mm)}${hh < 12 ? 'am' : 'pm'}`;
  }
  // 75 → "1h 15m"; 45 → "45m"; 0.5 → "<1m".
  function span(min) {
    if (!(min >= 0)) return '—';
    if (min > 0 && min < 1) return '<1m';
    const m = Math.round(min);
    if (m < 60) return `${m}m`;
    return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  }
  // Seconds as m:ss (or h:mm:ss).
  function mmss(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
    return hh ? `${hh}:${pad2(mm)}:${pad2(s % 60)}` : `${mm}:${pad2(s % 60)}`;
  }
  const NF = new Map();
  function fmt(v, dp = 0) {
    if (!finite(v)) return '—';
    const k = `${K.locale() || ''}|${dp}`;
    if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat(K.locale(), { minimumFractionDigits: dp, maximumFractionDigits: dp })); } catch { NF.set(k, null); } }
    const f = NF.get(k);
    return (f ? f.format(v) : v.toFixed(dp)).replace(/-/g, '−');
  }

  // ----------------------------------------------------------- day logs
  // A log is a textarea prop of "YYYY-MM-DD value" lines, one per day, kept
  // automatically and trimmed to the last few months.
  function readLog(text) {
    const m = new Map();
    for (const l of lines(text, 2000)) {
      const x = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(l);
      if (x) m.set(x[1], x[2].trim());
    }
    return m;
  }
  function writeLog(map, keepDays = 120) {
    const cut = lastDays(keepDays)[0];
    return [...map].filter(([k, v]) => k >= cut && v !== '' && v !== null && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k} ${v}`).join('\n');
  }
  // A day's entries as "250+250+500": the parts and their sum.
  const partsOf = (v) => String(v || '').split('+').map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const sumOf = (v) => partsOf(v).reduce((a, b) => a + b, 0);

  // Saved settings with what a tap just changed laid over them for a few
  // seconds, so the tile answers at once instead of after the round trip.
  function persisted(ctx, key) {
    const st = state(`hl-over:${key}:${ctx.tile.id}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
      if (ctx.rerender) ctx.rerender();
    };
    // The same, from inside a render: no redraw (the one running shows it).
    const record = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
    };
    return { p, save, record };
  }
  // Runtime state for one tile, and a redraw that never runs in the preview.
  const tstate = (ctx, key, init) => state(`hl-${key}:${ctx.tile.id}`, init);
  const redraw = (ctx) => { if (ctx.rerender) ctx.rerender(); };

  // Updates part of a tile between full renders for as long as it is shown.
  function ticker(el, ms, fn) {
    const id = setInterval(() => {
      if (!el.isConnected) { clearInterval(id); return; }
      try { fn(); } catch { clearInterval(id); }
    }, ms);
    return id;
  }
  // A CSS animation that keeps its phase across the once-a-second redraws:
  // the delay is set from the wall clock, so each new element picks up
  // exactly where the old one was.
  function phase(el, periodS) {
    el.style.animationDelay = `-${((Date.now() / 1000) % periodS).toFixed(3)}s`;
    return el;
  }

  // ---------------------------------------------------------------- sound
  // Soft tones through WebAudio, made on the spot (no files). One context
  // for the whole panel; nothing plays in the editor's preview.
  const audio = { ac: null };
  function ac() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!audio.ac) audio.ac = new AC();
      if (audio.ac.state === 'suspended' && audio.ac.resume) { const r = audio.ac.resume(); if (r && r.catch) r.catch(() => {}); }
    } catch { return null; }
    return audio.ac;
  }
  function tone(a, t, freq, amp, decay, type = 'sine') {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + decay + 0.05);
  }
  // bell: a singing-bowl strike (inharmonic partials, long tail); soft: a
  // quiet ping; step: a short tick; done: two rising bells.
  function chime(kind = 'bell', vol = 1) {
    const a = ac();
    if (!a) return;
    try {
      const t = a.currentTime + 0.03;
      const v = clamp(vol, 0, 1);
      if (kind === 'bell' || kind === 'done') {
        const strike = (at, f0, amp) => [[1, 1, 5.5], [2.01, 0.45, 3.6], [2.76, 0.3, 2.6], [5.4, 0.12, 1.3]]
          .forEach(([r, a0, dec]) => tone(a, at, f0 * r, Math.max(0.0002, 0.22 * a0 * amp * v), dec));
        strike(t, 392, 1);
        if (kind === 'done') strike(t + 0.7, 523.25, 0.9);
      } else if (kind === 'soft') {
        tone(a, t, 660, 0.12 * v, 0.9);
        tone(a, t, 1320, 0.04 * v, 0.5);
      } else {
        tone(a, t, 880, 0.09 * v, 0.12);
      }
    } catch { /* no sound device */ }
  }
  // Plays a sound once when a tile moves into a new phase (due, done, ...).
  function cue(ctx, st, key, kind, on) {
    if (st.cued === key) return;
    const first = st.cued === undefined;
    st.cued = key;
    if (!first && on && !ctx.preview) chime(kind);
  }

  // ------------------------------------------------------------ the tile UI

  // A head row: kicker left; an EXAMPLE badge and the meta right.
  function top(c, kicker, meta, example, metaCls, w) {
    // On a narrow tile the meta gives way to the EXAMPLE badge.
    const iw = w || 1e9;
    if (meta && 13.6 * String(kicker).length + 8.4 * String(meta).length + (example ? 84 : 0) + 12 > iw) meta = null;
    const e = head(kicker, null);
    const right = add(h('span', 'hl-hr'), example ? h('span', 'hl-example', 'EXAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null);
    e.append(right);
    c.append(e);
    return e;
  }
  // A rounded button with an optional icon and label.
  function chip(cls, fa, text, onPress) {
    const b = button(`hl-chip${cls ? ` ${cls}` : ''}`, null, onPress);
    if (fa) add(b, icon(fa));
    if (text !== undefined && text !== null && text !== '') add(b, h('span', null, text));
    return b;
  }
  // A full ring, 0..1, sized in px, with nodes laid over its middle.
  // tick: an optional pace mark (0..1) on the track.
  function ring(frac, size, cls, inner, tick) {
    const box = h('div', `hl-ring${cls ? ` ${cls}` : ''}`);
    box.style.width = px(size);
    box.style.height = px(size);
    const r = 43, C = 2 * Math.PI * r;
    const s = svg('svg', { viewBox: '0 0 100 100' });
    s.append(svg('circle', { cx: 50, cy: 50, r, class: 'hl-rtrack' }));
    const f = clamp(finite(frac) ? frac : 0, 0, 1);
    if (f > 0.002) s.append(svg('circle', { cx: 50, cy: 50, r, class: 'hl-rval', 'stroke-dasharray': `${(C * f).toFixed(2)} ${C.toFixed(2)}`, transform: 'rotate(-90 50 50)' }));
    if (finite(tick) && tick > 0 && tick < 1) {
      const a = tick * 2 * Math.PI - Math.PI / 2;
      s.append(svg('line', { x1: 50 + 37 * Math.cos(a), y1: 50 + 37 * Math.sin(a), x2: 50 + 49 * Math.cos(a), y2: 50 + 49 * Math.sin(a), class: 'hl-rtick' }));
    }
    box.append(s);
    const mid = h('div', 'hl-rmid');
    for (const n of inner || []) if (n) mid.append(n);
    box.append(mid);
    return box;
  }
  // A span with a fixed font size (px), for numbers sized to the tile.
  function sized(cls, text, fontPx) {
    const e = h('span', cls, text);
    e.style.fontSize = fpx(fontPx);
    return e;
  }
  // One column per day, today last: a bar for the value, a day letter under
  // it, and an optional goal line. vals: [{ key, v }].
  function weekBars(vals, goal, o = {}) {
    const max = Math.max(goal > 0 ? goal * 1.08 : 0, ...vals.map((x) => (finite(x.v) ? x.v : 0)), o.floor || 1);
    const wrap = h('div', `hl-week${o.cls ? ` ${o.cls}` : ''}`);
    const plot = h('div', 'hl-wplot');
    if (goal > 0) {
      const g = h('div', 'hl-wgoal');
      g.style.bottom = `${((goal / max) * 100).toFixed(2)}%`;
      plot.append(g);
    }
    const t = today();
    vals.forEach((x) => {
      const col = h('div', `hl-wcol${x.key === t ? ' hl-today' : ''}${goal > 0 && x.v >= goal ? ' hl-met' : ''}`);
      const b = h('div', 'hl-wbar');
      const has = finite(x.v) && x.v > 0;
      b.style.height = has ? `${Math.max(3, (x.v / max) * 100).toFixed(2)}%` : '3px';
      if (!has) b.classList.add('hl-none');
      if (x.color) b.style.background = x.color;
      col.append(b);
      plot.append(col);
    });
    wrap.append(plot);
    if (o.labels !== false) {
      const row = h('div', 'hl-wdays');
      vals.forEach((x) => row.append(h('span', x.key === t ? 'hl-today' : '', DOW[keyDate(x.key).getDay()])));
      wrap.append(row);
    }
    return wrap;
  }
  // A friendly empty line under a head.
  const hint = (text) => h('div', 'hl-hint', text);

  // Deterministic example data, so previews do not flicker.
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  function exampleLog(days, seed, gen) {
    const r = rng(seed);
    const m = new Map();
    lastDays(days).forEach((k, i) => { const v = gen(r, i, days); if (v !== null && v !== undefined) m.set(k, String(v)); });
    return m;
  }

  // A row of buttons that fits its width: labels are dropped (icons kept)
  // from the least important buttons first when they would not fit.
  function chipsRow(width, fontPx0, specs) {
    // A little smaller first, rather than losing a label.
    let fontPx = fontPx0;
    const est = (s, withText) => fontPx * 1.7 + (s.fa ? fontPx * 1.15 : 0) + (withText && s.text ? String(s.text).length * 0.56 * fontPx + (s.fa ? fontPx * 0.45 : 0) : 0);
    const showText = specs.map((s) => !!s.text);
    const total = () => specs.reduce((a, s, i) => a + est(s, showText[i]), 0) + fontPx * 0.45 * (specs.length - 1);
    if (total() > width) fontPx = Math.max(12, fontPx0 * 0.8, fontPx0 * (width / total()));
    for (let i = specs.length - 1; i >= 0 && total() > width; i--) if (specs[i].fa && !specs[i].keep) showText[i] = false;
    for (let i = specs.length - 1; i >= 0 && total() > width; i--) if (specs[i].fa) showText[i] = false;
    // Still too wide: the optional ones go, from the end.
    for (let i = specs.length - 1; i >= 0 && total() > width; i--) if (specs[i].optional) { specs = specs.filter((_, j) => j !== i); showText.splice(i, 1); }
    const row = h('div', 'hl-chips');
    row.style.fontSize = fpx(fontPx);
    specs.forEach((s, i) => {
      const b = chip(s.cls, s.fa, showText[i] ? s.text : null, s.fn);
      if (!showText[i] && s.text) b.title = s.text;
      row.append(b);
    });
    return row;
  }

  // The common shape of a health tile: a head, a ring (or any square visual)
  // and a column with a title, a line of detail and buttons; optionally a
  // strip under them (a week chart, the hours of the day) when there is room.
  // Laid out from the tile's pixels so every piece fits.
  function ringCard(c, d, o) {
    top(c, o.kicker, o.meta, o.example, o.metaCls, d.IW);
    const hp = headPx(d);
    const extraH = o.extra ? clamp(o.extra.h(d), 0, 400) : 0;
    const useExtra = extraH > 0 && d.IH - hp - extraH - d.gap >= Math.max(120, d.fs * 5.4) && d.IW >= 250
      && (d.IH - hp) > d.IW * 0.42;
    const AH = d.IH - hp - (useExtra ? extraH + d.gap : 0);
    const cf = clamp(Math.min(AH * 0.09, d.fs * 1.05), 12, 30);
    const chipsH = o.chips && o.chips.length ? cf * 2.3 : 0;
    const gi = Math.max(3, d.gap * 0.5);
    const body = h('div', 'hl-body');
    body.style.height = px(AH);
    const aspect = o.aspect || 1;
    const stacked = AH > d.IW * 1.05 && d.IW < 420;
    let ringSize, infoW, infoH;
    if (stacked) {
      infoW = d.IW;
      infoH = Math.min(AH * 0.48, Math.max(chipsH + gi + 44, AH * 0.4));
      ringSize = Math.min(d.IW / aspect, AH - infoH - d.gap);
      body.classList.add('hl-stacked');
    } else {
      ringSize = Math.min(AH, (d.IW * 0.46) / aspect);
      infoW = d.IW - ringSize * aspect - d.gap * 2;
      infoH = AH;
      if (infoW < 118) { ringSize = Math.min(AH, d.IW / aspect); infoW = 0; }
    }
    // A wide tile with room to spare shows the strip (or a side panel) beside the text.
    let sideW = 0;
    const side = o.side || (!useExtra && o.extra);
    if (side && !stacked && infoW > 500) {
      const keep = clamp(infoW * 0.58, 330, 560);
      if (infoW - keep - d.gap * 2 >= 210) { sideW = infoW - keep - d.gap * 2; infoW = keep; }
    }
    const visual = o.visual ? o.visual(ringSize, !infoW) : ring(o.frac, ringSize, o.ringCls, o.inner ? o.inner(ringSize) : [], o.tick);
    if (o.onRing && (!infoW || !o.chips || !o.chips.length)) {
      visual.setAttribute('role', 'button');
      visual.classList.add('hl-tap');
      visual.addEventListener('click', (e) => { e.stopPropagation(); o.onRing(); });
    }
    body.append(visual);
    if (infoW) {
      const info = h('div', 'hl-info');
      info.style.width = px(infoW);
      // The largest title (and detail under it) that fills the column's
      // height above the buttons: few words read big, long ones wrap.
      const avail = infoH - chipsH - (chipsH ? gi * 2 : 0);
      const tlen = String(o.title || '').length;
      const slen = String(o.sub || '').length;
      const maxT = stacked ? 1 : 2;
      const maxS = stacked ? 2 : 3;
      const linesAt = (n, f) => Math.max(1, Math.ceil((n * 0.55 * f) / (infoW * 0.93)));
      let tf = 14, sf = 12, tl = 1, sl = 0;
      // Never so big that one word has to break.
      const word = Math.max(4, ...String(o.title || '').split(/\s+/).map((x) => x.length));
      const fMax = Math.min(AH * 0.2, 76, (infoW * 0.93) / (word * 0.58));
      for (let f = clamp(fMax, 14, 76); f >= 14; f -= 1) {
        const fs2 = clamp(f * 0.56, 12, 34);
        const t = o.title ? linesAt(tlen, f) : 0;
        if (t > maxT) continue;
        const sL = o.sub ? Math.min(maxS, linesAt(slen, fs2)) : 0;
        const need = t * f * 1.26 + (sL ? gi + sL * fs2 * 1.4 : 0);
        if (need <= avail || f === 14) { tf = f; sf = fs2; tl = t; sl = sL; break; }
      }
      if (o.title && linesAt(tlen, tf) > maxT) tf = Math.max(12, (infoW * 0.93 * maxT) / (tlen * 0.55));
      let room = avail;
      if (o.title && room >= tf * 1.26) {
        const t = sized(`hl-title${o.titleCls ? ` ${o.titleCls}` : ''}`, o.title, tf);
        const lines2 = Math.min(maxT, Math.floor(room / (tf * 1.26)));
        t.style.webkitLineClamp = String(lines2);
        info.append(t);
        room -= Math.min(tl, lines2) * tf * 1.26 + gi;
      }
      if (o.sub && sl && room >= sf * 1.4) {
        const s2 = sized(`hl-sub${o.subCls ? ` ${o.subCls}` : ''}`, o.sub, sf);
        s2.style.webkitLineClamp = String(Math.min(maxS, Math.floor(room / (sf * 1.4))));
        info.append(s2);
      }
      if (chipsH && infoH >= chipsH) {
        const row = chipsRow(infoW, cf, o.chips);
        row.style.marginTop = px(gi);
        info.append(row);
      }
      body.append(info);
    }
    if (sideW > 0) {
      const sp = o.side || o.extra;
      const sh = Math.min(AH, sp.sideH ? sp.sideH(AH) : Math.max(extraH, AH * 0.86));
      const ex = sp.node(sideW, sh);
      ex.style.width = px(sideW);
      ex.style.height = px(sh);
      ex.classList.add('hl-side');
      ex.style.fontSize = fpx(clamp(sh * 0.07, 12, 22));
      body.append(ex);
    }
    c.append(body);
    if (useExtra) {
      const ex = o.extra.node(d.IW, extraH);
      ex.style.height = px(extraH);
      ex.classList.add('hl-extra');
      ex.style.fontSize = fpx(clamp(extraH * 0.16, 12, 22));
      c.append(ex);
    }
    return { ringSize, infoW };
  }
  // A small panel of figures: [value, label] pairs side by side, sized to
  // the box they get, for the room beside or under a ring.
  function statPanel(pairs, w, hgt, extraNode) {
    const box = h('div', 'hl-stats');
    const n = Math.max(1, pairs.length);
    const cw = (w - (n - 1) * 12) / n;
    const lf = clamp(hgt * 0.11, 12, 22);
    const longest = Math.max(...pairs.map(([v]) => String(v).length), 2);
    const vf = Math.max(14, Math.min((hgt - lf * 1.6 - (extraNode ? hgt * 0.3 : 0)) * 0.8, fitFont(longest, cw, 96)));
    const row = h('div', 'hl-srow');
    for (const [v, l] of pairs) row.append(add(h('div', 'hl-stat'), sized('hl-sv', v, vf), sized('hl-sl', l, lf)));
    box.append(row);
    if (extraNode) box.append(extraNode);
    return box;
  }
  // The middle of a ring: a big number with a small line under it, sized to
  // the ring's inner circle.
  function ringText(size, big, small, bigCls) {
    const inner = size * 0.7;
    const bf = fitFont(String(big).length, inner, size * 0.3);
    const out = [sized(`hl-rbig${bigCls ? ` ${bigCls}` : ''}`, big, bf)];
    if (small && size >= 96) out.push(sized('hl-rsmall', small, clamp(Math.min(size * 0.1, (inner * 0.92) / (String(small).length * 0.75)), 12, 18)));
    return out;
  }
  const ringIcon = (size, fa) => { const i = icon(`${fa} hl-ricon`); i.style.fontSize = px(size * 0.3); return [i]; };

  // ================================================================ widgets

  // --------------------------------------------------------- eye rest 20-20-20
  W.define({
    id: 'hl-eye-rest', name: 'Eye rest (20-20-20)', category: 'health', icon: 'fa-solid fa-eye',
    desc: 'Every 20 minutes, a reminder to look at something about 6 m away for 20 seconds, with a gentle countdown.',
    size: { min: [2, 2], def: [4, 2], max: [8, 6] },
    live: 1000,
    props: [
      { key: 'every', label: 'Remind me every (minutes)', type: 'number', default: 20, min: 5, max: 90 },
      { key: 'rest', label: 'Rest for (seconds)', type: 'number', default: 20, min: 10, max: 120 },
      { key: 'auto', label: 'Start the rest by itself', type: 'bool', default: false },
      { key: 'sound', label: 'Soft chime', type: 'bool', default: true },
      { key: 'day', label: 'Day (kept automatically)', type: 'text', default: '' },
      { key: 'count', label: 'Rests today (kept automatically)', type: 'number', default: 0, min: 0, max: 999 },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-eye-rest');
      const { p, record } = persisted(ctx, 'eye');
      const d = dims(ctx.tile);
      const now = Date.now();
      const every = clamp(numOr(p.every, 20), 5, 90) * 60;
      const restS = clamp(numOr(p.rest, 20), 10, 120);
      const example = ctx.preview && p.day !== today();
      const st = tstate(ctx, 'eye', () => ({ anchor: example ? now - every * 620 : now, rest: 0, doneAt: 0 }));
      let count = p.day === today() ? Math.max(0, Math.round(numOr(p.count, 0))) : 0;
      if (example) count = 6;
      let phaseName = 'focus', left = 0;
      if (st.rest) {
        const el = (now - st.rest) / 1000;
        if (el >= restS) {
          st.rest = 0; st.anchor = now; st.doneAt = now;
          if (p.sound && !ctx.preview) chime('bell', 0.8);
          count += 1;
          record({ day: today(), count });
        } else { phaseName = 'rest'; left = restS - el; }
      }
      if (phaseName !== 'rest') {
        const due = st.anchor + every * 1000;
        if (now >= due) {
          if (p.auto && !ctx.preview) { st.rest = now; phaseName = 'rest'; left = restS; } else phaseName = 'due';
        } else left = (due - now) / 1000;
        if (phaseName === 'focus' && now - st.doneAt < 5000) phaseName = 'done';
      }
      cue(ctx, st, phaseName === 'due' || phaseName === 'rest' ? `go:${st.anchor}` : `f:${st.anchor}`, 'soft', p.sound && phaseName === 'due');
      const startRest = () => { if (ctx.preview) return; st.rest = Date.now(); redraw(ctx); };
      const later = () => { if (ctx.preview) return; st.anchor = Date.now() - Math.max(0, every - 300) * 1000; st.rest = 0; redraw(ctx); };
      const skip = () => { if (ctx.preview) return; st.rest = 0; st.anchor = Date.now(); redraw(ctx); };
      c.classList.toggle('hl-due', phaseName === 'due');
      c.classList.toggle('hl-resting', phaseName === 'rest');
      const T = {
        focus: ['Eyes on the screen', `Every ${Math.round(every / 60)} min, look about 6 m away for ${restS} s.`],
        due: ['Time to rest your eyes', 'Find something about 6 m (20 ft) away and let your eyes settle on it.'],
        rest: ['Look far away', 'Soft focus, slow blinks. Nothing to do but look.'],
        done: ['Nicely done', 'Your eyes thank you. Next rest in a while.'],
      }[phaseName];
      ringCard(c, d, {
        kicker: 'EYE REST', meta: `${count} TODAY`, example,
        frac: phaseName === 'rest' ? 1 - left / restS : phaseName === 'due' || phaseName === 'done' ? 1 : 1 - left / every,
        ringCls: `hl-${phaseName}`,
        inner: (s) => (phaseName === 'due' ? ringIcon(s, 'fa-solid fa-eye')
          : phaseName === 'done' ? ringIcon(s, 'fa-solid fa-check')
            : phaseName === 'rest' ? ringText(s, String(Math.ceil(left)), 'SECONDS') : ringText(s, mmss(left), 'TO REST')),
        title: T[0], sub: T[1],
        chips: phaseName === 'due' ? [{ cls: 'accent', fa: 'fa-solid fa-play', text: `Start ${restS} s`, fn: startRest, keep: true }, { fa: 'fa-solid fa-clock-rotate-left', text: 'In 5 min', fn: later }]
          : phaseName === 'rest' ? [{ fa: 'fa-solid fa-forward', text: 'Skip', fn: skip }]
            : [{ fa: 'fa-solid fa-eye', text: 'Rest now', fn: startRest }],
        onRing: phaseName === 'rest' ? skip : startRest,
        extra: { h: (dd) => clamp(dd.fs * 3, 56, 120), node: (w, hh) => statPanel([[String(count), 'RESTS TODAY'], [`${Math.round(every / 60)}m`, 'APART'], [`${restS}s`, 'EACH']], w, hh) },
      });
    },
  });

  // ------------------------------------------------------------ move break
  const MOVES = ['Walk to refill your water', 'Stand up and roll your shoulders', 'Step outside for a minute of air',
    'Ten slow calf raises', 'Reach both arms to the ceiling', 'Take the long way to the kitchen', 'March on the spot for a minute',
    'Stand for your next call'];
  // One cell per hour of the working day; filled when you moved in it.
  function hourStrip(from, to, done, h24) {
    const wrap = h('div', 'hl-hours');
    const nowH = new Date().getHours();
    const row = h('div', 'hl-hrow');
    for (let x = from; x < to; x++) {
      row.append(h('span', `hl-hcell${done.has(x) ? ' hl-on' : ''}${x === nowH ? ' hl-now' : ''}${x > nowH ? ' hl-later' : ''}`));
    }
    const lab = h('div', 'hl-hlab');
    lab.append(h('span', null, clockOf(from * 60, h24)), h('span', null, clockOf((to % 24) * 60, h24)));
    return add(wrap, row, lab);
  }
  W.define({
    id: 'hl-move', name: 'Move break', category: 'health', icon: 'fa-solid fa-person-walking',
    desc: 'How long you have been sitting, a kind nudge to get up every so often, and the hours you moved today.',
    size: { min: [2, 2], def: [5, 2], max: [10, 6] },
    live: 1000,
    props: [
      { key: 'every', label: 'Nudge me after sitting (minutes)', type: 'number', default: 45, min: 15, max: 180 },
      { key: 'from', label: 'Day starts at (hour)', type: 'number', default: 9, min: 0, max: 23 },
      { key: 'to', label: 'Day ends at (hour)', type: 'number', default: 18, min: 1, max: 24 },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
      { key: 'sound', label: 'Soft chime', type: 'bool', default: true },
      { key: 'last', label: 'Last moved (kept automatically)', type: 'text', default: '' },
      { key: 'log', label: 'Hours moved (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-move');
      const { p, save } = persisted(ctx, 'move');
      const d = dims(ctx.tile);
      const now = Date.now();
      const st = tstate(ctx, 'move', () => ({ seen: now }));
      const every = clamp(numOr(p.every, 45), 15, 180);
      const from = clamp(Math.round(numOr(p.from, 9)), 0, 23);
      const to = clamp(Math.round(numOr(p.to, 18)), from + 1, 24);
      const log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      let hours = new Set(String(log.get(today()) || '').split(',').map(Number).filter((x) => x >= 0 && x < 24));
      let sit = (now - Math.max(numOr(p.last, 0), st.seen)) / 60000;
      if (example) {
        const hr = new Date().getHours();
        hours = new Set([from, from + 1, from + 3, from + 4].filter((x) => x < Math.min(to, hr + 1)));
        sit = every * 0.7;
      }
      const due = sit >= every;
      cue(ctx, st, due ? `due:${p.last}` : `ok:${p.last}`, 'soft', p.sound && due);
      const moved = () => {
        const hr = new Date().getHours();
        const next = new Map(log);
        const set = new Set(String(next.get(today()) || '').split(',').filter((x) => x !== '').map(Number));
        set.add(hr);
        next.set(today(), [...set].sort((a, b) => a - b).join(','));
        save({ last: String(Date.now()), log: writeLog(next, 30) });
      };
      const tip = MOVES[(new Date().getHours() + new Date().getDate()) % MOVES.length];
      const inDay = [...hours].filter((x) => x >= from && x < to).length;
      c.classList.toggle('hl-due', due);
      ringCard(c, d, {
        kicker: 'MOVE', meta: `${inDay}/${to - from} HOURS`, example,
        frac: sit / every, ringCls: due ? 'hl-due' : '',
        inner: (s) => (due ? ringIcon(s, 'fa-solid fa-person-walking') : ringText(s, span(sit), 'SITTING')),
        title: due ? 'Time for a little walk' : sit < 3 ? 'Fresh start' : `Up again in ${span(every - sit)}`,
        sub: due ? `${tip}. A minute or two is plenty.` : `Sitting ${span(sit)}. A short walk every ${every} min keeps the day lighter.`,
        chips: [{ cls: due ? 'accent' : '', fa: 'fa-solid fa-check', text: 'I moved', fn: moved, keep: true }],
        onRing: moved,
        extra: { h: (dd) => clamp(dd.fs * 1.9, 30, 58), sideH: (ah) => clamp(ah * 0.5, 40, 260), node: () => hourStrip(from, to, hours, p.h24) },
      });
    },
  });

  // ------------------------------------------------------- breathing coach
  const BREATHS = {
    box: { label: 'Box breathing', short: 'Box 4·4·4·4', steps: [4, 4, 4, 4] },
    relax: { label: '4-7-8 relax', short: '4·7·8', steps: [4, 7, 8, 0] },
    even: { label: 'Even breathing', short: 'Even 5½·5½', steps: [5.5, 0, 5.5, 0] },
    calm: { label: 'Long out-breath', short: 'Calm 4·6', steps: [4, 0, 6, 0] },
  };
  const STEP_NAMES = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
  const STEP_SHORT = ['IN', 'HOLD', 'OUT', 'HOLD'];
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1));
  // Where in the pattern t seconds fall: the step, its progress and how full
  // the lungs are (0..1, eased so the shape moves like a breath).
  function breathAt(steps, t) {
    const total = steps.reduce((a, b) => a + b, 0);
    let x = ((t % total) + total) % total;
    for (let i = 0; i < 4; i++) {
      if (steps[i] <= 0) continue;
      if (x < steps[i]) {
        const fr = x / steps[i];
        const full = i === 0 ? ease(fr) : i === 1 ? 1 : i === 2 ? 1 - ease(fr) : 0;
        return { i, fr, full, left: steps[i] - x, cycle: Math.floor(t / total) };
      }
      x -= steps[i];
    }
    return { i: 0, fr: 0, full: 0, left: steps[0], cycle: 0 };
  }
  // The shape: a rounded square traced by a dot for box breathing, a soft
  // circle that grows and shrinks for the others.
  function breathShape(size, box) {
    const wrap = h('div', `hl-bshape${box ? ' hl-box' : ''}`);
    wrap.style.width = px(size);
    wrap.style.height = px(size);
    const s = svg('svg', { viewBox: '0 0 100 100' });
    const parts = {};
    if (box) {
      s.append(svg('rect', { x: 8, y: 8, width: 84, height: 84, rx: 14, class: 'hl-btrack' }));
      parts.fill = svg('rect', { x: 8, y: 8, width: 84, height: 84, rx: 14, class: 'hl-bfill' });
      parts.dot = svg('circle', { cx: 8, cy: 92, r: 4.2, class: 'hl-bdot' });
      s.append(parts.fill, parts.dot);
    } else {
      s.append(svg('circle', { cx: 50, cy: 50, r: 46, class: 'hl-btrack' }));
      parts.halo = svg('circle', { cx: 50, cy: 50, r: 30, class: 'hl-bhalo' });
      parts.fill = svg('circle', { cx: 50, cy: 50, r: 26, class: 'hl-bfill' });
      s.append(parts.halo, parts.fill);
    }
    wrap.append(s);
    const mid = h('div', 'hl-rmid');
    parts.word = sized('hl-bword', '', clamp(size * 0.085, 12, 22));
    parts.secs = sized('hl-rbig', '', fitFont(2, size * 0.4, size * 0.22));
    add(mid, parts.word, parts.secs);
    wrap.append(mid);
    // Draws the state b ({ i, fr, full, left }); word: the line over the number.
    parts.set = (b, word, secs) => {
      if (box) {
        const k = 0.5 + 0.5 * b.full;
        const side = 84 * k, o = 50 - side / 2;
        parts.fill.setAttribute('x', o.toFixed(2)); parts.fill.setAttribute('y', o.toFixed(2));
        parts.fill.setAttribute('width', side.toFixed(2)); parts.fill.setAttribute('height', side.toFixed(2));
        parts.fill.setAttribute('rx', (14 * k).toFixed(2));
        // Up the left side, across the top, down the right, back along the bottom.
        const f = b.fr;
        const [x, y] = b.i === 0 ? [8, 92 - 84 * f] : b.i === 1 ? [8 + 84 * f, 8] : b.i === 2 ? [92, 8 + 84 * f] : [92 - 84 * f, 92];
        parts.dot.setAttribute('cx', x.toFixed(2)); parts.dot.setAttribute('cy', y.toFixed(2));
      } else {
        parts.fill.setAttribute('r', (16 + 26 * b.full).toFixed(2));
        parts.halo.setAttribute('r', (20 + 26 * b.full).toFixed(2));
      }
      parts.word.textContent = word;
      parts.secs.textContent = secs;
    };
    return { wrap, parts };
  }
  // The pattern as bars: one per step, as tall as it is long.
  function patternBars(steps, cur, w, hgt, sessions) {
    const box = h('div', 'hl-pat');
    const lf = clamp(hgt * 0.12, 12, 17);
    const max = Math.max(...steps);
    const plot = h('div', 'hl-pplot');
    steps.forEach((sec, i) => {
      if (sec <= 0) return;
      const col = h('div', `hl-pcol${i === cur ? ' hl-cur' : ''}${i % 2 ? ' hl-hold' : ''}`);
      const b = h('div', 'hl-pbar');
      b.style.height = `${((sec / max) * 100).toFixed(1)}%`;
      b.append(sized('hl-psec', `${sec}s`, lf));
      col.append(b);
      plot.append(col);
    });
    const labs = h('div', 'hl-plabs');
    steps.forEach((sec, i) => { if (sec > 0) labs.append(sized(i === cur ? 'hl-cur' : '', STEP_SHORT[i], lf)); });
    box.append(plot, labs);
    if (sessions !== undefined && hgt > lf * 9) box.append(sized('hl-psess', `${sessions} session${sessions === 1 ? '' : 's'} today`, lf));
    return box;
  }
  W.define({
    id: 'hl-breath', name: 'Breathing coach', category: 'health', icon: 'fa-solid fa-lungs',
    desc: 'A guided breathing session (box, 4-7-8, even or long out-breath) with a shape to follow and a gentle end.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    live: 1000,
    props: [
      { key: 'pattern', label: 'Pattern', type: 'select', default: 'box', options: Object.entries(BREATHS).map(([k, v]) => [k, `${v.label} (${v.short.replace(/^\D+/, '')})`]) },
      { key: 'minutes', label: 'Session length (minutes)', type: 'number', default: 3, min: 1, max: 20 },
      { key: 'sound', label: 'Soft tone on each step', type: 'bool', default: false },
      { key: 'log', label: 'Sessions (kept automatically)', type: 'textarea', default: '' },
    ],
    breathAt,
    render(c, ctx) {
      c.classList.add('w-hl-breath');
      const { p, save, record } = persisted(ctx, 'breath');
      const d = dims(ctx.tile);
      const pat = BREATHS[p.pattern] || BREATHS.box;
      const mins = clamp(Math.round(numOr(p.minutes, 3)), 1, 20);
      const st = tstate(ctx, 'breath', { start: 0, doneAt: 0, lastStep: -1 });
      const log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      const sessions = example ? 2 : Math.round(numOr(log.get(today()), 0));
      const now = Date.now();
      if (st.start && now - st.start >= mins * 60000) {
        st.start = 0; st.doneAt = now;
        if (!ctx.preview) chime('done', 0.7);
        const next = new Map(log);
        next.set(today(), String(sessions + 1));
        record({ log: writeLog(next, 60) });
      }
      const running = !!st.start;
      const done = !running && now - st.doneAt < 8000;
      const tOf = () => (running ? (Date.now() - st.start) / 1000 : Date.now() / 1000);
      const b0 = breathAt(pat.steps, tOf());
      const go = () => { if (ctx.preview) return; st.start = st.start ? 0 : Date.now(); st.lastStep = -1; if (st.start) ac(); redraw(ctx); };
      const nextPat = () => { const ks = Object.keys(BREATHS); save({ pattern: ks[(ks.indexOf(p.pattern) + 1) % ks.length] }); };
      const remain = running ? mins * 60 - tOf() : mins * 60;
      let shape = null;
      ringCard(c, d, {
        kicker: 'BREATHE', meta: running ? mmss(remain) : `${sessions} TODAY`, example,
        visual: (size) => { shape = breathShape(size, pat.steps[1] > 0 && pat.steps[3] > 0); return shape.wrap; },
        title: running ? STEP_NAMES[b0.i] : done ? 'Well done' : pat.label,
        sub: running ? `${pat.short} · ${mins} min session` : done ? 'Notice how you feel. Come back any time.' : `${mins} min. Follow the shape as you breathe.`,
        chips: running ? [{ fa: 'fa-solid fa-stop', text: 'Stop', fn: go, keep: true }]
          : [{ cls: 'accent', fa: 'fa-solid fa-play', text: 'Start', fn: go, keep: true }, { fa: 'fa-solid fa-shuffle', text: pat.short, fn: nextPat, keep: true }],
        onRing: go,
        extra: { h: (dd) => clamp(dd.fs * 3.6, 64, 150), node: (w, hh) => patternBars(pat.steps, running ? b0.i : -1, w, hh, sessions) },
      });
      const paint = () => {
        const b = breathAt(pat.steps, tOf());
        if (running && b.i !== st.lastStep) {
          if (st.lastStep >= 0 && p.sound && !ctx.preview) chime('soft', 0.6);
          st.lastStep = b.i;
        }
        shape.parts.set(b, running ? STEP_SHORT[b.i] : done ? 'DONE' : 'READY', running ? String(Math.ceil(b.left)) : '');
      };
      paint();
      ticker(shape.wrap, 50, paint);
    },
  });

  // The check-ins from the current one on, as many as fit.
  function checklist(list, cur, w, hgt) {
    const box = h('div', 'hl-check');
    const longest = Math.max(...list.map((x) => x.length), 8);
    const rf = clamp(Math.min(hgt / 4.2, 22, w / (longest * 0.56 + 1.8)), 12, 22);
    const n = Math.max(1, Math.min(list.length, Math.floor(hgt / (rf * 1.75))));
    for (let i = 0; i < n; i++) {
      const k = (cur + i) % list.length;
      const row = add(h('div', `hl-crow${i === 0 ? ' hl-cur' : ''}`), icon(i === 0 ? 'fa-solid fa-circle-dot' : 'fa-regular fa-circle'), h('span', null, list[k]));
      row.style.fontSize = fpx(rf);
      box.append(row);
    }
    return box;
  }
  // --------------------------------------------------------- posture check
  W.define({
    id: 'hl-posture', name: 'Posture check', category: 'health', icon: 'fa-solid fa-person-rays',
    desc: 'A quiet check-in every half hour: one small thing to notice about how you sit, then carry on.',
    size: { min: [2, 2], def: [5, 2], max: [10, 6] },
    live: 1000,
    props: [
      { key: 'every', label: 'Check in every (minutes)', type: 'number', default: 30, min: 10, max: 120 },
      { key: 'checks', label: 'Check-ins (one per line)', type: 'textarea', default: 'Feet flat on the floor\nShoulders soft and down\nBack resting on the chair\nTop of the screen at eye level\nElbows by your sides, wrists straight\nUnclench your jaw\nOne slow, deep breath' },
      { key: 'sound', label: 'Soft chime', type: 'bool', default: false },
      { key: 'day', label: 'Day (kept automatically)', type: 'text', default: '' },
      { key: 'count', label: 'Check-ins today (kept automatically)', type: 'number', default: 0, min: 0, max: 999 },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-posture');
      const { p, save } = persisted(ctx, 'posture');
      const d = dims(ctx.tile);
      const now = Date.now();
      const every = clamp(numOr(p.every, 30), 10, 120);
      const example = ctx.preview && p.day !== today();
      const st = tstate(ctx, 'posture', () => ({ anchor: example ? now - every * 41000 : now, offset: 0 }));
      const list = lines(p.checks, 30);
      const count = example ? 4 : p.day === today() ? Math.max(0, Math.round(numOr(p.count, 0))) : 0;
      const el = (now - st.anchor) / 60000;
      const due = el >= every;
      cue(ctx, st, due ? `due:${st.anchor}` : `ok:${st.anchor}`, 'soft', p.sound && due);
      if (!list.length) { top(c, 'POSTURE', null, example); return none(c, 'No check-ins', 'Add a few lines in the tile’s settings.'); }
      const prompt = list[(count + st.offset) % list.length];
      const done = () => { if (ctx.preview) return; st.anchor = Date.now(); save({ day: today(), count: count + 1 }); };
      const another = () => { if (ctx.preview) return; st.offset += 1; redraw(ctx); };
      c.classList.toggle('hl-due', due);
      ringCard(c, d, {
        kicker: 'POSTURE', meta: `${count} TODAY`, example,
        frac: el / every, ringCls: due ? 'hl-due' : '',
        inner: (s) => (due ? ringIcon(s, 'fa-solid fa-person-rays') : ringText(s, span(every - el), 'NEXT')),
        title: prompt,
        sub: due ? 'Notice it, adjust if you like, carry on.' : `Next check-in in ${span(every - el)}.`,
        chips: [{ cls: due ? 'accent' : '', fa: 'fa-solid fa-check', text: 'Done', fn: done, keep: true }, { fa: 'fa-solid fa-forward', text: 'Another', fn: another }],
        onRing: done,
        extra: { h: (dd) => clamp(dd.fs * 4.2, 70, 200), node: (w, hh) => checklist(list, (count + st.offset) % list.length, w, hh) },
      });
    },
  });

  // ------------------------------------------------------------ meditation
  // Days in a row (ending today, or yesterday when today is still empty)
  // with a value above zero.
  function streak(log, pred = (v) => numOr(sumOf(v), 0) > 0) {
    const ds = lastDays(400);
    let i = ds.length - 1;
    if (!log.has(ds[i]) || !pred(log.get(ds[i]))) i--;
    let n = 0;
    for (; i >= 0 && log.has(ds[i]) && pred(log.get(ds[i])); i--) n++;
    return n;
  }
  W.define({
    id: 'hl-meditate', name: 'Meditation timer', category: 'health', icon: 'fa-solid fa-spa',
    desc: 'A quiet timer with a singing-bowl bell at the start and end, optional interval bells, and your minutes this week.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    live: 1000,
    props: [
      { key: 'minutes', label: 'Length (minutes)', type: 'number', default: 10, min: 1, max: 90 },
      { key: 'presets', label: 'Lengths to choose from (minutes)', type: 'text', default: '3, 5, 10, 15, 20' },
      { key: 'interval', label: 'Interval bell every (minutes, 0 = off)', type: 'number', default: 0, min: 0, max: 30 },
      { key: 'sound', label: 'Bells', type: 'bool', default: true },
      { key: 'log', label: 'Minutes per day (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-meditate');
      const { p, save, record } = persisted(ctx, 'med');
      const d = dims(ctx.tile);
      const now = Date.now();
      const dur = clamp(Math.round(numOr(p.minutes, 10)), 1, 90);
      const st = tstate(ctx, 'med', { start: 0, pausedAt: 0, off: 0, bells: 0, doneAt: 0 });
      let log = readLog(p.log);
      const example = ctx.preview && log.size === 0;
      if (example) log = exampleLog(14, 7, (r, i) => (r() < 0.75 || i === 13 ? [5, 10, 10, 15, 20][Math.floor(r() * 5)] : null));
      const elapsed = st.start ? ((st.pausedAt || now) - st.start - st.off) / 1000 : 0;
      const bell = (k) => { if (p.sound && !ctx.preview) chime(k); };
      if (st.start && elapsed >= dur * 60) {
        st.start = 0; st.doneAt = now;
        bell('bell');
        if (p.sound && !ctx.preview) { setTimeout(() => chime('bell', 0.8), 2600); setTimeout(() => chime('bell', 0.6), 5200); }
        const next = new Map(log);
        next.set(today(), String(Math.round(numOr(next.get(today()), 0)) + dur));
        record({ log: writeLog(next, 120) });
        log = next;
      }
      const iv = clamp(Math.round(numOr(p.interval, 0)), 0, 30);
      if (st.start && !st.pausedAt && iv > 0) {
        const k = Math.floor(elapsed / (iv * 60));
        if (k > st.bells) { st.bells = k; bell('soft'); }
      }
      const running = !!st.start;
      const done = !running && now - st.doneAt < 10000;
      const left = dur * 60 - elapsed;
      const todayMin = Math.round(numOr(log.get(today()), 0));
      const days = streak(log);
      const presets = String(p.presets || '').split(/[,\s]+/).map(Number).filter((x) => x >= 1 && x <= 90).slice(0, 8);
      const start = () => { if (ctx.preview) return; Object.assign(st, { start: Date.now(), pausedAt: 0, off: 0, bells: 0 }); ac(); bell('bell'); redraw(ctx); };
      const pause = () => {
        if (ctx.preview) return;
        if (st.pausedAt) { st.off += Date.now() - st.pausedAt; st.pausedAt = 0; } else st.pausedAt = Date.now();
        redraw(ctx);
      };
      const end = () => {
        if (ctx.preview) return;
        const m = Math.floor(elapsed / 60);
        st.start = 0;
        if (m >= 1) {
          const next = new Map(log);
          next.set(today(), String(todayMin + m));
          save({ log: writeLog(next, 120) });
        } else redraw(ctx);
      };
      const cyc = () => { const list = presets.length ? presets : [5, 10, 20]; const i = list.indexOf(dur); save({ minutes: list[(i + 1) % list.length] }); };
      ringCard(c, d, {
        kicker: 'MEDITATE', meta: `${todayMin} MIN TODAY`, example,
        frac: running ? elapsed / (dur * 60) : done ? 1 : 0, ringCls: st.pausedAt ? 'hl-paused' : '',
        inner: (s) => (running ? ringText(s, mmss(left), `OF ${dur} MIN`) : done ? ringIcon(s, 'fa-solid fa-spa') : ringText(s, String(dur), 'MINUTES')),
        title: running ? (st.pausedAt ? 'Paused' : 'Sitting quietly') : done ? 'Session complete' : 'Meditation',
        sub: running ? 'When the mind wanders, come back to the breath. That is the practice.'
          : `${days ? `${days}-day streak · ` : ''}${todayMin} min today${iv ? ` · bell every ${iv} min` : ''}`,
        chips: running ? [{ fa: st.pausedAt ? 'fa-solid fa-play' : 'fa-solid fa-pause', text: st.pausedAt ? 'Resume' : 'Pause', fn: pause, keep: true }, { fa: 'fa-solid fa-stop', text: 'End', fn: end }]
          : [{ cls: 'accent', fa: 'fa-solid fa-play', text: 'Begin', fn: start, keep: true }, { fa: 'fa-regular fa-clock', text: `${dur} min`, fn: cyc, keep: true }],
        onRing: running ? pause : start,
        extra: { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(lastDays(7).map((k) => ({ key: k, v: numOr(log.get(k), 0) })), 0, { floor: 10 }) },
      });
    },
  });

  // ------------------------------------------------------------- hydration
  const OZ = 29.5735;
  let gid = 0;
  // A glass that fills, with a slow wave on top and a mark for where you
  // would be by now at an even pace.
  function glass(size, frac, pace, label) {
    const wrap = h('div', 'hl-glass');
    wrap.style.width = px(size * 0.76);
    wrap.style.height = px(size);
    const s = svg('svg', { viewBox: '12 0 76 100' });
    const id = `hl-gl${++gid}`;
    const path = 'M21 5 L79 5 L72.5 90.5 Q72 95 67.5 95 L32.5 95 Q28 95 27.5 90.5 Z';
    const defs = svg('defs');
    defs.append(add(svg('clipPath', { id }), svg('path', { d: path })));
    const grad = svg('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(svg('stop', { offset: '0', class: 'hl-g0' }), svg('stop', { offset: '1', class: 'hl-g1' }));
    defs.append(grad);
    s.append(defs);
    const f = clamp(frac, 0, 1);
    const y = 95 - 88 * f;
    const water = svg('g', { 'clip-path': `url(#${id})` });
    if (f > 0.004) {
      water.append(svg('rect', { x: 0, y: y + 1.5, width: 100, height: 98.5 - y, fill: `url(#${id}g)` }));
      // Two periods of a gentle wave, slid sideways by CSS.
      let dpath = `M-100 ${y + 1.5}`;
      for (let x = -100; x < 100; x += 25) dpath += ` Q${x + 6.25} ${y - 1.6} ${x + 12.5} ${y + 1.5} T${x + 25} ${y + 1.5}`;
      dpath += ` L100 ${y + 6} L-100 ${y + 6} Z`;
      water.append(phase(svg('path', { d: dpath, class: 'hl-wave', fill: `url(#${id}g)` }), 4));
    }
    s.append(water);
    s.append(svg('path', { d: path, class: 'hl-gline' }));
    if (finite(pace) && pace > 0.02 && pace < 0.99 && f < 0.999) {
      const py = 95 - 88 * pace;
      const xr = 79 - (6.5 * (py - 5)) / 85.5;
      s.append(svg('line', { x1: xr + 3, x2: xr + 9, y1: py, y2: py, class: 'hl-pace' }));
    }
    wrap.append(s);
    if (label) {
      const mid = h('div', 'hl-rmid hl-gmid');
      mid.append(sized('hl-rbig', label, fitFont(label.length, size * 0.48, size * 0.2)));
      wrap.append(mid);
    }
    return wrap;
  }
  W.define({
    id: 'hl-water', name: 'Hydration', category: 'health', icon: 'fa-solid fa-bottle-water',
    desc: 'Water through the day in millilitres or ounces: a glass that fills, a gentle pace for the time of day and your week.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'goal', label: 'Daily goal (ml)', type: 'number', default: 2000, min: 250, max: 6000 },
      { key: 'cup', label: 'A glass (ml)', type: 'number', default: 250, min: 50, max: 1000 },
      { key: 'bottle', label: 'A bottle (ml)', type: 'number', default: 500, min: 100, max: 2000 },
      { key: 'unit', label: 'Show in', type: 'select', default: 'ml', options: [['ml', 'Millilitres'], ['oz', 'Fluid ounces']] },
      { key: 'from', label: 'Day starts at (hour)', type: 'number', default: 8, min: 0, max: 23 },
      { key: 'to', label: 'Day ends at (hour)', type: 'number', default: 20, min: 1, max: 24 },
      { key: 'log', label: 'Drinks per day (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-water');
      const { p, save } = persisted(ctx, 'water');
      const d = dims(ctx.tile);
      const goal = clamp(numOr(p.goal, 2000), 250, 6000);
      const cup = clamp(numOr(p.cup, 250), 50, 1000);
      const bottle = clamp(numOr(p.bottle, 500), 100, 2000);
      const oz = p.unit === 'oz';
      const show = (ml) => (oz ? `${fmt(ml / OZ, ml / OZ < 10 ? 1 : 0)} oz` : `${fmt(ml)} ml`);
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(7, 11, (r, i) => (i === 6 ? '250+500+250+250' : [250, 500, 250, 330, 500, 250, 500].slice(0, 3 + Math.floor(r() * 4)).join('+')));
      const parts = partsOf(log.get(today()));
      const amount = parts.reduce((a, b) => a + b, 0);
      const from = clamp(Math.round(numOr(p.from, 8)), 0, 23);
      const to = clamp(Math.round(numOr(p.to, 20)), from + 1, 24);
      const pace = clamp((minsNow() - from * 60) / ((to - from) * 60), 0, 1);
      const expected = goal * pace;
      const addMl = (ml) => {
        const next = new Map(log);
        next.set(today(), [...partsOf(next.get(today())), ml].join('+'));
        save({ log: writeLog(next, 60) });
      };
      const undo = () => {
        if (!parts.length) return;
        const next = new Map(log);
        next.set(today(), parts.slice(0, -1).join('+'));
        save({ log: writeLog(next, 60) });
      };
      const frac = amount / goal;
      const reached = amount >= goal;
      const status = reached ? 'Goal reached. Nicely done.'
        : amount + cup * 0.5 >= expected ? (amount === 0 ? 'A glass to start the day?' : 'Right on pace.')
          : 'A glass now would help you catch up.';
      ringCard(c, d, {
        kicker: 'WATER', meta: `${Math.round(frac * 100)}%`, metaCls: reached ? 'hl-ok' : '', example,
        aspect: 0.76,
        visual: (size, alone) => glass(size, frac, pace, alone ? show(amount).replace(/ (ml|oz)$/, '') : null),
        title: show(amount),
        sub: `of ${show(goal)} · ${status}`,
        chips: [{ cls: 'accent', fa: 'fa-solid fa-glass-water', text: `+${show(cup)}`, fn: () => addMl(cup), keep: true },
          { fa: 'fa-solid fa-bottle-water', text: `+${show(bottle)}`, fn: () => addMl(bottle), optional: true },
          { fa: 'fa-solid fa-rotate-left', fn: undo, optional: true }],
        onRing: () => addMl(cup),
        extra: { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(lastDays(7).map((k) => ({ key: k, v: sumOf(log.get(k)) })), goal) },
      });
    },
  });

  // ------------------------------------------------------- desk stretches
  const STRETCHES = [
    { g: 'neck', name: 'Neck tilt', cue: 'Ear towards shoulder, slowly. Switch sides halfway.', s: 30, fa: 'fa-solid fa-person' },
    { g: 'neck', name: 'Shoulder rolls', cue: 'Roll your shoulders back in big, slow circles.', s: 20, fa: 'fa-solid fa-arrows-rotate' },
    { g: 'neck', name: 'Chest opener', cue: 'Hands behind you, lift gently, open the chest.', s: 25, fa: 'fa-solid fa-child-reaching' },
    { g: 'neck', name: 'Upper back', cue: 'Arms forward, round your back, push your hands away.', s: 25, fa: 'fa-solid fa-person-praying' },
    { g: 'neck', name: 'Seated twist', cue: 'Sit tall, turn to one side using the chair. Switch halfway.', s: 30, fa: 'fa-solid fa-rotate' },
    { g: 'hands', name: 'Wrist stretch', cue: 'Arm out, palm up, ease the fingers back. Switch halfway.', s: 20, fa: 'fa-solid fa-hand' },
    { g: 'hands', name: 'Finger spread', cue: 'Make a fist, then spread your fingers wide. Repeat.', s: 15, fa: 'fa-solid fa-hand-sparkles' },
    { g: 'hands', name: 'Eye palming', cue: 'Rub your palms warm and rest them over closed eyes.', s: 20, fa: 'fa-solid fa-eye-slash' },
    { g: 'standing', name: 'Overhead reach', cue: 'Stand, interlace your fingers, press palms to the ceiling.', s: 20, fa: 'fa-solid fa-child-reaching' },
    { g: 'standing', name: 'Hip flexor', cue: 'Step one foot back, tuck the hips, breathe. Switch halfway.', s: 30, fa: 'fa-solid fa-person-walking' },
    { g: 'standing', name: 'Calf raises', cue: 'Rise slowly onto your toes and lower again, 15 times.', s: 30, fa: 'fa-solid fa-shoe-prints' },
    { g: 'standing', name: 'Side bend', cue: 'One arm overhead, lean gently the other way. Switch halfway.', s: 20, fa: 'fa-solid fa-person-arrow-up-from-line' },
  ];
  function routineOf(set) {
    if (set === 'neck') return STRETCHES.filter((x) => x.g === 'neck');
    if (set === 'hands') return STRETCHES.filter((x) => x.g === 'hands' || x.name === 'Shoulder rolls');
    if (set === 'standing') return STRETCHES.filter((x) => x.g === 'standing' || x.name === 'Chest opener');
    return STRETCHES;
  }
  // Segments, one per stretch, filled as the routine goes.
  function segs(n, idx, frac) {
    const row = h('div', 'hl-segs');
    for (let i = 0; i < n; i++) {
      const sgm = h('span', `hl-seg${i < idx ? ' hl-on' : ''}`);
      if (i === idx) { const f = h('i', 'hl-segf'); f.style.width = `${(clamp(frac, 0, 1) * 100).toFixed(1)}%`; sgm.append(f); sgm.classList.add('hl-cur'); }
      row.append(sgm);
    }
    return row;
  }
  // The stretches still to come, with their holds.
  function upNext(rest, secs, w, hgt) {
    const box = h('div', 'hl-next');
    const rf = clamp(Math.min(hgt / 5, 22), 12, 22);
    box.append(sized('hl-nhead', 'UP NEXT', clamp(rf * 0.7, 12, 15)));
    const n = Math.max(1, Math.min(rest.length, Math.floor((hgt - rf * 1.4) / (rf * 1.7))));
    for (const x of rest.slice(0, n)) {
      const row = add(h('div', 'hl-nrow'), icon(x.fa), h('span', 'hl-nn', x.name), h('span', 'hl-ns', `${secs(x)}s`));
      row.style.fontSize = fpx(rf);
      box.append(row);
    }
    return box;
  }
  W.define({
    id: 'hl-stretch', name: 'Desk stretches', category: 'health', icon: 'fa-solid fa-child-reaching',
    desc: 'A short guided stretch routine for neck, shoulders, wrists and legs: one card at a time with a hold timer.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    live: 1000,
    props: [
      { key: 'set', label: 'Routine', type: 'select', default: 'all', options: [['all', 'Full desk routine'], ['neck', 'Neck, shoulders and back'], ['hands', 'Wrists, hands and eyes'], ['standing', 'Standing stretches']] },
      { key: 'pace', label: 'Hold each stretch', type: 'select', default: 'normal', options: [['short', 'Shorter'], ['normal', 'As suggested'], ['long', 'Longer']] },
      { key: 'sound', label: 'Soft tone between stretches', type: 'bool', default: true },
      { key: 'log', label: 'Routines done (kept automatically)', type: 'textarea', default: '' },
    ],
    stretches: STRETCHES,
    render(c, ctx) {
      c.classList.add('w-hl-stretch');
      const { p, record } = persisted(ctx, 'stretch');
      const d = dims(ctx.tile);
      const list = routineOf(p.set);
      const k = { short: 0.67, normal: 1, long: 1.5 }[p.pace] || 1;
      const secs = (x) => Math.round(x.s * k);
      const st = tstate(ctx, 'stretch', { idx: 0, at: 0, pausedAt: 0, doneAt: 0 });
      const log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      const doneToday = example ? 1 : Math.round(numOr(log.get(today()), 0));
      if (st.idx >= list.length) st.idx = 0;
      const now = Date.now();
      // Running: advance through the cards as their holds end.
      if (st.at && !st.pausedAt) {
        while (st.at && now - st.at >= secs(list[st.idx]) * 1000) {
          st.at += secs(list[st.idx]) * 1000;
          if (st.idx + 1 >= list.length) {
            st.at = 0; st.idx = 0; st.doneAt = now;
            if (p.sound && !ctx.preview) chime('done', 0.7);
            const next = new Map(log);
            next.set(today(), String(doneToday + 1));
            record({ log: writeLog(next, 60) });
          } else {
            st.idx += 1;
            if (p.sound && !ctx.preview) chime('soft', 0.7);
          }
        }
      }
      const running = !!st.at;
      const done = !running && now - st.doneAt < 8000;
      const cur = list[st.idx];
      const el = running ? ((st.pausedAt || now) - st.at) / 1000 : 0;
      const left = secs(cur) - el;
      const total = Math.round(list.reduce((a, x) => a + secs(x), 0) / 60);
      const go = () => {
        if (ctx.preview) return;
        if (!st.at) { st.at = Date.now(); st.pausedAt = 0; ac(); } else if (st.pausedAt) { st.at += Date.now() - st.pausedAt; st.pausedAt = 0; } else st.pausedAt = Date.now();
        redraw(ctx);
      };
      const step = (n) => { if (ctx.preview) return; st.idx = (st.idx + n + list.length) % list.length; if (st.at) { st.at = Date.now(); st.pausedAt = 0; } redraw(ctx); };
      const stop = () => { if (ctx.preview) return; st.at = 0; st.pausedAt = 0; redraw(ctx); };
      ringCard(c, d, {
        kicker: 'STRETCH', meta: done ? 'DONE' : `${st.idx + 1}/${list.length}`, metaCls: done ? 'hl-ok' : '', example,
        frac: running ? el / secs(cur) : done ? 1 : 0, ringCls: st.pausedAt ? 'hl-paused' : '',
        inner: (s) => {
          const out = ringIcon(s, done ? 'fa-solid fa-check' : cur.fa);
          if (s >= 96) out.push(sized('hl-rsmall', running ? `${Math.ceil(left)} S` : done ? 'WELL DONE' : `${secs(cur)} S`, clamp(s * 0.09, 12, 18)));
          return out;
        },
        title: done ? 'Routine done' : `${cur.name}`,
        sub: done ? `${total} minutes well spent. ${doneToday} today.` : cur.cue,
        chips: running ? [{ fa: st.pausedAt ? 'fa-solid fa-play' : 'fa-solid fa-pause', text: st.pausedAt ? 'Resume' : 'Pause', fn: go, keep: true }, { fa: 'fa-solid fa-forward-step', text: 'Next', fn: () => step(1) }, { fa: 'fa-solid fa-stop', fn: stop, optional: true }]
          : [{ cls: 'accent', fa: 'fa-solid fa-play', text: `Start · ${total} min`, fn: go, keep: true }, { fa: 'fa-solid fa-backward-step', fn: () => step(-1), optional: true }, { fa: 'fa-solid fa-forward-step', fn: () => step(1) }],
        onRing: go,
        extra: { h: (dd) => clamp(dd.fs * 0.55, 8, 14), node: () => segs(list.length, running || st.idx ? st.idx : -1, running ? el / secs(cur) : 0) },
        side: { node: (w, hh) => upNext(list.slice(st.idx + 1).concat(list.slice(0, st.idx)).slice(0, 6), secs, w, hh) },
      });
    },
  });

  // ----------------------------------------------------------------- steps
  W.define({
    id: 'hl-steps', name: 'Step goal', category: 'health', icon: 'fa-solid fa-shoe-prints',
    desc: 'Steps you add by hand from your phone or watch: progress to your goal, distance, your week and a streak.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'goal', label: 'Daily goal (steps)', type: 'number', default: 8000, min: 500, max: 50000 },
      { key: 'step', label: 'Add per tap', type: 'number', default: 1000, min: 50, max: 10000 },
      { key: 'stride', label: 'Stride length (cm)', type: 'number', default: 75, min: 30, max: 150 },
      { key: 'miles', label: 'Distance in miles', type: 'bool', default: false },
      { key: 'log', label: 'Steps per day (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-steps');
      const { p, save } = persisted(ctx, 'steps');
      const d = dims(ctx.tile);
      const goal = clamp(Math.round(numOr(p.goal, 8000)), 500, 50000);
      const stepN = clamp(Math.round(numOr(p.step, 1000)), 50, 10000);
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(10, 5, (r, i) => (i === 9 ? 5400 : Math.round((5000 + r() * 6000) / 10) * 10));
      const n = Math.round(numOr(log.get(today()), 0));
      const setN = (v) => { const next = new Map(log); next.set(today(), String(clamp(Math.round(v), 0, 200000))); save({ log: writeLog(next, 120) }); };
      const km = (n * clamp(numOr(p.stride, 75), 30, 150)) / 100000;
      const dist = p.miles ? `${fmt(km / 1.609344, 1)} mi` : `${fmt(km, 1)} km`;
      const days = streak(log, (v) => numOr(v, 0) >= goal);
      const reached = n >= goal;
      ringCard(c, d, {
        kicker: 'STEPS', meta: `${Math.round((n / goal) * 100)}%`, metaCls: reached ? 'hl-ok' : '', example,
        frac: n / goal, inner: (s) => ringText(s, fmt(n), 'STEPS'),
        title: reached ? 'Goal reached' : `${fmt(goal - n)} to go`,
        sub: `≈ ${dist} today${days ? ` · ${days}-day streak` : ''}`,
        chips: [{ cls: 'accent', fa: 'fa-solid fa-plus', text: fmt(stepN), fn: () => setN(n + stepN), keep: true },
          { fa: 'fa-solid fa-plus', text: fmt(Math.max(50, Math.round(stepN / 10))), fn: () => setN(n + Math.max(50, Math.round(stepN / 10))), optional: true },
          { fa: 'fa-solid fa-minus', fn: () => setN(n - stepN), optional: true }],
        onRing: () => setN(n + stepN),
        extra: { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(lastDays(7).map((k) => ({ key: k, v: numOr(log.get(k), 0) })), goal) },
      });
    },
  });

  // ----------------------------------------------------------------- sleep
  const hoursText = (hrs) => { const m = Math.round(hrs * 60); return `${Math.floor(m / 60)}h ${pad2(m % 60)}m`; };
  W.define({
    id: 'hl-sleep', name: 'Sleep log', category: 'health', icon: 'fa-solid fa-moon',
    desc: 'How long you slept last night, set with − and + in quarter hours, against your goal, with a week chart and average.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'goal', label: 'Sleep goal (hours)', type: 'number', default: 8, min: 4, max: 12 },
      { key: 'log', label: 'Hours per night (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-sleep');
      const { p, save } = persisted(ctx, 'sleep');
      const d = dims(ctx.tile);
      const goal = clamp(numOr(p.goal, 8), 4, 12);
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(10, 3, (r, i) => (i === 9 ? 7.25 : Math.round((6 + r() * 2.5) * 4) / 4));
      const logged = log.has(today());
      const last = [...log.keys()].sort().pop();
      // Not logged yet: − and + set a draft (last night's guess), Log saves it.
      const st = tstate(ctx, 'sleep', { draft: null, day: '' });
      if (st.day !== today()) { st.draft = null; st.day = today(); }
      const shown = logged ? numOr(log.get(today()), goal) : st.draft !== null ? st.draft : last ? numOr(log.get(last), goal) : goal;
      const q = (v) => clamp(Math.round(v * 4) / 4, 0, 16);
      const setH = (v) => { const next = new Map(log); next.set(today(), String(q(v))); save({ log: writeLog(next, 120) }); };
      const draft = (v) => { if (ctx.preview) return; st.draft = q(v); redraw(ctx); };
      const week = lastDays(7).map((k) => ({ key: k, v: log.has(k) ? numOr(log.get(k), 0) : 0 }));
      const had = week.filter((x) => x.v > 0);
      const avg = had.length ? had.reduce((a, x) => a + x.v, 0) / had.length : 0;
      ringCard(c, d, {
        kicker: 'SLEEP', meta: had.length ? `AVG ${hoursText(avg)}` : `GOAL ${hoursText(goal)}`, example,
        frac: logged ? shown / goal : 0, ringCls: logged ? '' : 'hl-unset',
        inner: (s) => ringText(s, hoursText(shown), logged ? 'LAST NIGHT' : 'NOT LOGGED', logged ? '' : 'hl-dimmed'),
        title: logged ? (shown >= goal ? 'A full night' : `${hoursText(goal - shown)} under your goal`) : 'How did you sleep?',
        sub: logged ? (had.length > 1 ? `This week you averaged ${hoursText(avg)} a night.` : `Goal: ${hoursText(goal)} a night.`) : 'Set last night’s hours, then log them.',
        chips: logged
          ? [{ fa: 'fa-solid fa-minus', text: '15m', fn: () => setH(shown - 0.25) }, { fa: 'fa-solid fa-plus', text: '15m', fn: () => setH(shown + 0.25) }]
          : [{ cls: 'accent', fa: 'fa-solid fa-check', text: `Log ${hoursText(shown)}`, fn: () => setH(shown), keep: true }, { fa: 'fa-solid fa-minus', fn: () => draft(shown - 0.25) }, { fa: 'fa-solid fa-plus', fn: () => draft(shown + 0.25) }],
        onRing: () => setH(shown),
        extra: { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(week, goal, { floor: 6 }) },
      });
    },
  });

  // ------------------------------------------------------------------ mood
  const MOODS = [
    { v: 1, label: 'Rough', fa: 'fa-regular fa-face-sad-tear', color: '#8C9EFF', say: 'Be gentle with yourself today.' },
    { v: 2, label: 'Low', fa: 'fa-regular fa-face-frown', color: '#6FB7E8', say: 'Small steps count. Maybe a short walk?' },
    { v: 3, label: 'Okay', fa: 'fa-regular fa-face-meh', color: '#A8B3BF', say: 'Steady is good.' },
    { v: 4, label: 'Good', fa: 'fa-regular fa-face-smile', color: '#7BD389', say: 'Glad to hear it.' },
    { v: 5, label: 'Great', fa: 'fa-regular fa-face-grin-beam', color: '#FFC857', say: 'Lovely. Enjoy it.' },
  ];
  W.define({
    id: 'hl-mood', name: 'Mood', category: 'health', icon: 'fa-regular fa-face-smile',
    desc: 'Tap the face that fits today. Your week (and month, on a big tile) as a strip of colours. No judgement, just noticing.',
    size: { min: [2, 2], def: [5, 2], max: [10, 6] },
    props: [
      { key: 'log', label: 'Mood per day (kept automatically)', type: 'textarea', default: '' },
    ],
    moods: MOODS,
    render(c, ctx) {
      c.classList.add('w-hl-mood');
      const { p, save } = persisted(ctx, 'mood');
      const d = dims(ctx.tile);
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(28, 9, (r, i) => (i === 27 ? 4 : r() < 0.15 ? null : clamp(Math.round(2.6 + r() * 2.6), 1, 5)));
      const mood = MOODS.find((m) => String(m.v) === log.get(today())) || null;
      const pick = (m) => { const next = new Map(log); next.set(today(), String(m.v)); save({ log: writeLog(next, 120) }); };
      top(c, 'MOOD', mood ? mood.label.toUpperCase() : 'HOW ARE YOU?', example, '', d.IW);
      const AH = d.IH - headPx(d);
      const lf = smallFont(d);
      const wide = d.IW > AH * 2.7 && d.IW >= 560;
      const body = h('div', `hl-mbody${wide ? ' hl-wide' : ''}`);
      body.style.height = px(AH);
      const sayH = AH >= 120 ? lf * 1.45 : 0;
      const facesW = wide ? Math.min(d.IW * 0.62, (AH - sayH - d.gap) * 5 + 4 * d.gap) : d.IW;
      const weeks = AH >= 330 && d.IW >= 420 ? 4 : 1;
      const stripH = wide ? AH : AH >= 210 ? clamp(AH * (weeks > 1 ? 0.42 : 0.3), 44, 220) : 0;
      const facesH = wide ? AH - sayH - (sayH ? d.gap : 0) : AH - sayH - stripH - (sayH ? d.gap : 0) - (stripH ? d.gap : 0);
      const fb = Math.max(24, Math.min((facesW - 4 * d.gap) / 5, facesH));
      const showLabel = fb >= 74;
      const faces = h('div', 'hl-faces');
      faces.style.height = px(Math.min(facesH, fb));
      for (const m of MOODS) {
        const b = button(`hl-face${mood && mood.v === m.v ? ' hl-sel' : ''}`, null, () => pick(m));
        b.style.width = px(fb);
        b.style.setProperty('--mc', m.color);
        const ic = icon(m.fa);
        ic.style.fontSize = px(fb * (showLabel ? 0.46 : 0.58));
        b.append(ic);
        if (showLabel) b.append(sized('hl-flab', m.label, clamp(fb * 0.15, 12, 16)));
        b.title = m.label;
        faces.append(b);
      }
      const left = h('div', 'hl-mleft');
      left.style.width = px(facesW);
      left.append(faces);
      if (sayH) left.append(sized('hl-say', mood ? mood.say : 'Tap a face. There is no wrong answer.', lf));
      body.append(left);
      if (stripH) {
        const sw = wide ? d.IW - facesW - d.gap * 2 : d.IW;
        const strip = h('div', 'hl-mstrip');
        strip.style.height = px(stripH);
        strip.style.width = px(sw);
        const days = lastDays(weeks * 7);
        const rows = weeks;
        const cellH = (stripH - (rows - 1) * 4 - (rows === 1 ? lf * 1.3 : 0)) / rows;
        const cell = Math.max(10, Math.min(cellH, (sw - 6 * 6) / 7));
        for (let r = 0; r < rows; r++) {
          const row = h('div', 'hl-mrow');
          for (const k of days.slice(r * 7, r * 7 + 7)) {
            const m = MOODS.find((x) => String(x.v) === log.get(k));
            const col = h('div', `hl-mday${k === today() ? ' hl-today' : ''}`);
            const dot = h('span', `hl-mdot${m ? '' : ' hl-empty'}`);
            dot.style.width = px(cell);
            dot.style.height = px(cell);
            if (m) {
              dot.style.setProperty('--mc', m.color);
              if (cell >= 22) { const ic = icon(m.fa); ic.style.fontSize = px(cell * 0.62); dot.append(ic); }
            }
            col.append(dot);
            if (rows === 1) col.append(sized('hl-mlet', DOW[keyDate(k).getDay()], clamp(lf * 0.85, 12, 15)));
            row.append(col);
          }
          strip.append(row);
        }
        body.append(strip);
      }
      c.append(body);
    },
  });

  // -------------------------------------------------------------- caffeine
  // A plain one-compartment estimate: absorbed over about half an hour,
  // cleared with the half-life you set (often 4 to 6 hours; it varies a lot).
  function caffeineAt(doses, t, halfH) {
    const ke = Math.LN2 / (halfH * 3600e3);
    const ka = Math.LN2 / (0.25 * 3600e3);
    let sum = 0;
    for (const x of doses) {
      const dt = t - x.t;
      if (dt <= 0) continue;
      sum += ((x.mg * ka) / (ka - ke)) * (Math.exp(-ke * dt) - Math.exp(-ka * dt));
    }
    return sum;
  }
  function parseDrinks(text) {
    return lines(text, 8).map((l) => {
      const m = /^(.*?)\s*[|:=]\s*(\d{1,4})\s*(mg)?$/i.exec(l);
      return m && m[1] ? { name: m[1].slice(0, 20), mg: clamp(Number(m[2]), 1, 1000) } : null;
    }).filter(Boolean);
  }
  W.define({
    id: 'hl-caffeine', name: 'Caffeine', category: 'health', icon: 'fa-solid fa-mug-hot',
    desc: 'Log a coffee or tea with a tap: an estimate of the caffeine in you now, a curve for the day and what is left at bedtime.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    live: 60000,
    props: [
      { key: 'drinks', label: 'Drinks (name | mg, one per line)', type: 'textarea', default: 'Espresso | 63\nCoffee | 95\nTea | 47\nEnergy drink | 80' },
      { key: 'half', label: 'Half-life (hours)', type: 'number', default: 5, min: 2, max: 10 },
      { key: 'bedtime', label: 'Bedtime (HH:MM)', type: 'text', default: '23:00' },
      { key: 'limit', label: 'Your daily limit (mg)', type: 'number', default: 400, min: 50, max: 1000 },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
      { key: 'log', label: 'Drinks (kept automatically)', type: 'textarea', default: '' },
    ],
    caffeineAt,
    render(c, ctx) {
      c.classList.add('w-hl-caffeine');
      const { p, save } = persisted(ctx, 'caf');
      const d = dims(ctx.tile);
      const now = Date.now();
      const half = clamp(numOr(p.half, 5), 2, 10);
      const limit = clamp(numOr(p.limit, 400), 50, 1000);
      const drinks = parseDrinks(p.drinks);
      // "<ms since epoch> <mg>" lines, the last two days.
      let doses = lines(p.log, 200).map((l) => l.split(/\s+/).map(Number)).filter(([t, mg]) => t > now - 2 * 864e5 && t <= now + 6e4 && mg > 0 && mg <= 1000).map(([t, mg]) => ({ t, mg }));
      const day0 = new Date(); day0.setHours(0, 0, 0, 0);
      const example = ctx.preview && !doses.some((x) => x.t >= day0.getTime());
      if (example) doses = [[8, 30, 95], [11, 0, 63], [14, 30, 47]].map(([hh, mm, mg]) => ({ t: day0.getTime() + (hh * 60 + mm) * 60000, mg })).filter((x) => x.t <= now);
      const todayDoses = doses.filter((x) => x.t >= day0.getTime());
      const total = todayDoses.reduce((a, x) => a + x.mg, 0);
      const bedM = Number.isFinite(hm(p.bedtime)) ? hm(p.bedtime) : 23 * 60;
      const bedT = day0.getTime() + (bedM < 6 * 60 ? bedM + 1440 : bedM) * 60000;
      const level = caffeineAt(doses, now, half);
      const atBed = caffeineAt(doses, Math.max(now, bedT), half);
      const write = (list) => save({ log: list.map((x) => `${Math.round(x.t)} ${x.mg}`).join('\n') });
      const addD = (mg) => write([...doses.filter(() => !example), { t: Date.now(), mg }]);
      const undo = () => { if (todayDoses.length) write(doses.slice(0, -1)); };
      top(c, 'CAFFEINE', `${fmt(total)} / ${fmt(limit)} MG`, example, total > limit ? 'hl-warn' : '', d.IW);
      const AH = d.IH - headPx(d);
      const cf = clamp(Math.min(AH * 0.09, d.fs * 1.05), 12, 30);
      const chipsH = cf * 2.3;
      const MH = AH - chipsH - d.gap;
      const wide = d.IW >= MH * 2.2 && d.IW >= 480;
      const statW = wide ? clamp(d.IW * 0.32, 180, 520) : d.IW;
      const mid = h('div', `hl-cmid${wide ? ' hl-wide' : ''}`);
      mid.style.height = px(MH);
      // The numbers.
      const stat = h('div', 'hl-cstat');
      stat.style.width = px(statW);
      const bigTxt = `${fmt(Math.round(level))} mg`;
      const sf = clamp(Math.min(MH * 0.075, statW / 15, 30), 12, 30);
      const chartBelow = !wide && MH >= 170;
      const statH = wide ? MH : chartBelow ? Math.min(MH * 0.45, sf * 1.4 * 2 + MH * 0.25) : MH;
      const more = statH >= sf * 1.5 * 3 + 40;
      const bf = Math.min(fitFont(bigTxt.length, statW, 200), (statH - sf * 1.5 * (more ? 3 : 1) - 8) / 1.1);
      stat.append(sized('hl-cbig', bigTxt, Math.max(16, bf)));
      stat.append(sized('hl-csub', 'in you now · an estimate', sf));
      if (more) {
        const clear = atBed <= 50;
        stat.append(sized(`hl-cline${clear ? ' hl-ok' : ''}`, `≈ ${fmt(Math.round(atBed))} mg at ${clockOf(bedM, p.h24)}`, sf));
        stat.append(sized('hl-csub', clear ? 'Bedtime looks clear.' : 'Maybe make the next one decaf.', sf));
      }
      mid.append(stat);
      // The curve, from six in the morning to two hours after bedtime.
      const chartW = wide ? d.IW - statW - d.gap * 2 : d.IW;
      const chartH = wide ? MH : chartBelow ? MH - statH - d.gap : 0;
      if (chartW >= 160 && chartH >= 60) {
        const x0 = day0.getTime() + 6 * 3600e3, x1 = bedT + 2 * 3600e3;
        const N = 96;
        const pts = [];
        for (let i = 0; i <= N; i++) { const t = x0 + ((x1 - x0) * i) / N; pts.push([t, caffeineAt(doses, t, half)]); }
        const ymax = Math.max(100, ...pts.map((q) => q[1])) * 1.15;
        const X = (t) => ((t - x0) / (x1 - x0)) * 100;
        const Y = (v) => 100 - (v / ymax) * 100;
        const lf = clamp(sf * 0.75, 12, 20);
        const ch = h('div', 'hl-cchart');
        ch.style.width = px(chartW);
        ch.style.height = px(chartH);
        const plot = h('div', 'hl-cplot');
        const s = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
        const past = pts.filter((q) => q[0] <= now);
        const line = (arr) => arr.map((q) => `${X(q[0]).toFixed(2)},${Y(q[1]).toFixed(2)}`).join(' ');
        s.append(svg('polygon', { points: `0,100 ${line(pts)} 100,100`, class: 'hl-carea' }));
        if (past.length > 1) s.append(svg('polygon', { points: `${X(past[0][0]).toFixed(2)},100 ${line(past)} ${X(past[past.length - 1][0]).toFixed(2)},100`, class: 'hl-carea2' }));
        s.append(svg('polyline', { points: line(pts), class: 'hl-cline2', 'vector-effect': 'non-scaling-stroke' }));
        const y50 = Y(50);
        if (y50 > 0) s.append(svg('line', { x1: 0, x2: 100, y1: y50, y2: y50, class: 'hl-cref', 'vector-effect': 'non-scaling-stroke' }));
        plot.append(s);
        const mark = (t, cls) => { if (t < x0 || t > x1) return; const m = h('span', cls); m.style.left = `${X(t).toFixed(2)}%`; plot.append(m); };
        mark(now, 'hl-cnow');
        mark(bedT, 'hl-cbed');
        for (const x of todayDoses) { if (x.t < x0) continue; const dt = h('span', 'hl-cdose'); dt.style.left = `${X(x.t).toFixed(2)}%`; dt.style.top = '100%'; plot.append(dt); }
        ch.append(plot);
        const axis = h('div', 'hl-caxis');
        axis.style.fontSize = fpx(lf);
        const labs = [[x0, clockOf(360, p.h24)], [day0.getTime() + 12 * 3600e3, clockOf(720, p.h24)], [day0.getTime() + 18 * 3600e3, clockOf(1080, p.h24)], [bedT, clockOf(bedM, p.h24)]];
        let lastR = -1e9;
        for (const [t, txt] of labs) {
          const xp = (X(t) / 100) * chartW;
          const w = txt.length * lf * 0.62;
          const l = clamp(xp - w / 2, 0, chartW - w);
          if (l < lastR + lf * 0.6) continue;
          const e = sized('hl-calab', txt, lf);
          e.style.left = px(l);
          axis.append(e);
          lastR = l + w;
        }
        ch.append(axis);
        mid.append(ch);
      }
      c.append(mid);
      // One button per drink that fits, then undo.
      // Only the first carries an icon; the others go whole rather than as bare cups.
      const specs = drinks.map((x, i) => ({ cls: i === 0 ? 'accent' : '', fa: i === 0 ? 'fa-solid fa-mug-hot' : null, text: `${x.name} ${x.mg}`, fn: () => addD(x.mg), keep: i === 0, optional: i > 0 }));
      specs.push({ fa: 'fa-solid fa-rotate-left', fn: undo, optional: true });
      if (!drinks.length) c.append(hint('Add drinks like “Coffee | 95” in the tile’s settings.'));
      else c.append(chipsRow(d.IW, cf, specs));
    },
  });

  // ------------------------------------------------------ vitamins & meds
  function parseSchedule(text) {
    return lines(text, 16).map((l) => {
      const m = /^(\d{1,2}[:.]\d{2})\s+(.+)$/.exec(l);
      const at = m ? hm(m[1].replace('.', ':')) : NaN;
      return { at: Number.isFinite(at) ? at : null, name: (m ? m[2] : l).replace(/\|/g, '/').slice(0, 40) };
    }).sort((a, b) => (a.at === null ? 1e4 : a.at) - (b.at === null ? 1e4 : b.at));
  }
  W.define({
    id: 'hl-meds', name: 'Vitamins & meds', category: 'health', icon: 'fa-solid fa-pills',
    desc: 'Your daily vitamins or medicines with their times: tap each one when taken. A reminder list only; follow your own plan.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'schedule', label: 'Schedule (one per line: 08:00 Vitamin D)', type: 'textarea', default: '08:00 Vitamin D\n08:00 Omega-3\n13:00 Iron\n21:00 Magnesium' },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
      { key: 'log', label: 'Taken (kept automatically)', type: 'textarea', default: '' },
    ],
    parseSchedule,
    render(c, ctx) {
      c.classList.add('w-hl-meds');
      const { p, save } = persisted(ctx, 'meds');
      const d = dims(ctx.tile);
      const items = parseSchedule(p.schedule);
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(7, 4, (r, i) => (i === 6 ? items.filter((x) => x.at !== null && x.at < minsNow()).slice(0, 2).map((x) => x.name).join('|') : items.filter(() => r() < 0.85).map((x) => x.name).join('|')));
      const doneOf = (k) => new Set(String(log.get(k) || '').split('|').filter(Boolean));
      const done = doneOf(today());
      const n = items.length;
      const taken = items.filter((x) => done.has(x.name)).length;
      top(c, 'VITAMINS', n ? `${taken}/${n} TODAY` : null, example, n && taken === n ? 'hl-ok' : '', d.IW);
      if (!n) return none(c, 'Nothing scheduled', 'Add lines like “08:00 Vitamin D” in the tile’s settings.');
      const toggle = (x) => {
        const s2 = doneOf(today());
        if (s2.has(x.name)) s2.delete(x.name); else s2.add(x.name);
        const next = new Map(log);
        next.set(today(), [...s2].join('|'));
        save({ log: writeLog(next, 30) });
      };
      const AH = d.IH - headPx(d);
      const gap = Math.max(3, d.gap * 0.6);
      // Rows share the height: few items on a big tile get big rows.
      const per = (AH - gap * (Math.min(n, 8) - 1)) / Math.min(n, 8);
      const rf = clamp(Math.min(per / 2.2, d.IW / 22, 34), 12, 34);
      const rh = clamp(per, rf * 1.7, rf * 3);
      const fit = Math.max(1, Math.floor((AH + gap) / (rh + gap)));
      const nowM = minsNow();
      const nextIdx = items.findIndex((x) => !done.has(x.name));
      const start = n <= fit ? 0 : clamp(nextIdx < 0 ? n - fit : nextIdx, 0, n - fit);
      const week = d.IW >= 560 ? lastDays(7) : null;
      const list = h('div', 'hl-mlist');
      list.style.gap = px(gap);
      for (const x of items.slice(start, start + fit)) {
        const on = done.has(x.name);
        const late = !on && x.at !== null && nowM > x.at + 60;
        const row = button(`hl-mrow${on ? ' hl-on' : ''}${items.indexOf(x) === nextIdx ? ' hl-next' : ''}${late ? ' hl-late' : ''}`, null, () => toggle(x));
        row.style.height = px(rh);
        row.style.fontSize = fpx(rf);
        add(row, h('span', 'hl-mtime', x.at === null ? 'any' : clockOf(x.at, p.h24)), h('span', 'hl-mname', x.name));
        if (week) {
          const dots = h('span', 'hl-mweek');
          for (const k of week.slice(0, 6)) dots.append(h('i', doneOf(k).has(x.name) ? 'hl-on' : ''));
          row.append(dots);
        }
        const chk = h('span', 'hl-mchk');
        chk.style.width = px(rh * 0.62);
        chk.style.height = px(rh * 0.62);
        if (on) chk.append(icon('fa-solid fa-check'));
        row.append(chk);
        list.append(row);
      }
      c.append(list);
    },
  });

  // ---------------------------------------------------------- food counter
  const FOOD = {
    protein: { label: 'PROTEIN', unit: 'g', goal: 100, amounts: [10, 20, 30], fa: 'fa-solid fa-egg' },
    calories: { label: 'CALORIES', unit: 'kcal', goal: 2000, amounts: [100, 250, 500], fa: 'fa-solid fa-utensils' },
    fibre: { label: 'FIBRE', unit: 'g', goal: 30, amounts: [2, 5, 8], fa: 'fa-solid fa-wheat-awn' },
    veg: { label: 'FRUIT & VEG', unit: 'portions', goal: 5, amounts: [1], fa: 'fa-solid fa-apple-whole' },
  };
  W.define({
    id: 'hl-food', name: 'Food counter', category: 'health', icon: 'fa-solid fa-utensils',
    desc: 'Count protein, calories, fibre or fruit and veg portions with a tap, toward a goal you choose, with your week.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'track', label: 'Count', type: 'select', default: 'protein', options: [['protein', 'Protein (g)'], ['calories', 'Calories (kcal)'], ['fibre', 'Fibre (g)'], ['veg', 'Fruit & veg (portions)']] },
      { key: 'goal', label: 'Daily goal (0 = a common one)', type: 'number', default: 0, min: 0, max: 10000 },
      { key: 'amounts', label: 'Buttons (amounts, comma separated; empty = usual)', type: 'text', default: '' },
      { key: 'log', label: 'Per day (kept automatically)', type: 'textarea', default: '' },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-food');
      const { p, save } = persisted(ctx, 'food');
      const d = dims(ctx.tile);
      const F = FOOD[p.track] || FOOD.protein;
      const goal = numOr(p.goal, 0) > 0 ? numOr(p.goal, 0) : F.goal;
      const custom = String(p.amounts || '').split(/[,\s]+/).map(Number).filter((x) => x > 0 && x <= 5000).slice(0, 4);
      const amounts = custom.length ? custom : F.amounts;
      let log = readLog(p.log);
      const example = ctx.preview && !log.has(today());
      if (example) log = exampleLog(7, 21, (r, i) => (i === 6 ? amounts.slice(0, 3).concat(amounts[0]).join('+') : String(Math.round(goal * (0.6 + r() * 0.6)))));
      const parts = partsOf(log.get(today()));
      const sum = parts.reduce((a, b) => a + b, 0);
      const setParts = (arr) => { const next = new Map(log); next.set(today(), arr.join('+')); save({ log: writeLog(next, 90) }); };
      const unit = F.unit === 'portions' ? '' : ` ${F.unit}`;
      const reached = sum >= goal;
      ringCard(c, d, {
        kicker: F.label, meta: `${Math.round((sum / goal) * 100)}%`, metaCls: reached ? 'hl-ok' : '', example,
        frac: sum / goal, inner: (s) => ringText(s, fmt(sum), F.unit.toUpperCase()),
        title: reached ? 'Goal reached' : `${fmt(goal - sum)}${unit || ' portions'} to go`,
        sub: parts.length ? `Today: ${parts.slice(-6).map((x) => fmt(x)).join(' · ')}${parts.length > 6 ? ' …' : ''}` : `Goal ${fmt(goal)}${unit || ' portions'} a day.`,
        chips: [...amounts.map((a, i) => ({ cls: i === 0 ? 'accent' : '', fa: i === 0 ? 'fa-solid fa-plus' : null, text: `+${fmt(a)}`, fn: () => setParts([...parts, a]), keep: i === 0, optional: i > 0 })),
          { fa: 'fa-solid fa-rotate-left', fn: () => { if (parts.length) setParts(parts.slice(0, -1)); }, optional: true }],
        onRing: () => setParts([...parts, amounts[0]]),
        extra: { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(lastDays(7).map((k) => ({ key: k, v: sumOf(log.get(k)) })), goal) },
      });
    },
  });

  // ---------------------------------------------------------- weight trend
  const LB = 2.20462262;
  // A smoothed trend through the readings (each pulls it a little, more
  // after a gap), so one salty dinner does not move the line.
  function trendOf(entries) {
    let t = null, prev = null;
    return entries.map(([k, v]) => {
      const gap = prev ? Math.max(1, Math.round((keyDate(k) - keyDate(prev)) / 864e5)) : 1;
      t = t === null ? v : t + (1 - Math.pow(0.9, gap)) * (v - t);
      prev = k;
      return [k, t];
    });
  }
  W.define({
    id: 'hl-weight', name: 'Weight trend', category: 'health', icon: 'fa-solid fa-weight-scale',
    desc: 'Log your weight now and then; see a calm, smoothed trend over a month or more rather than daily ups and downs.',
    size: { min: [2, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'unit', label: 'Unit', type: 'select', default: 'kg', options: [['kg', 'Kilograms'], ['lb', 'Pounds']] },
      { key: 'range', label: 'Chart shows', type: 'select', default: '90', options: [['30', 'The last 30 days'], ['90', 'The last 90 days'], ['365', 'The last year']] },
      { key: 'goal', label: 'Goal (0 = none)', type: 'number', default: 0, min: 0, max: 1000 },
      { key: 'log', label: 'Readings in kg (kept automatically)', type: 'textarea', default: '' },
    ],
    trendOf,
    render(c, ctx) {
      c.classList.add('w-hl-weight');
      const { p, save } = persisted(ctx, 'wt');
      const d = dims(ctx.tile);
      const lb = p.unit === 'lb';
      const toU = (kg) => (lb ? kg * LB : kg);
      const fromU = (v) => (lb ? v / LB : v);
      let log = readLog(p.log);
      const example = ctx.preview && log.size === 0;
      if (example) log = exampleLog(90, 13, (r, i) => (i % 3 === 0 || i === 89 ? (74.2 - i * 0.018 + (r() - 0.5) * 1.1).toFixed(1) : null));
      const range = clamp(Number(p.range) || 90, 7, 365);
      const all = [...log].map(([k, v]) => [k, Number(v)]).filter(([, v]) => v > 20 && v < 400).sort(([a], [b]) => (a < b ? -1 : 1));
      const st = tstate(ctx, 'wt', { draft: null });
      const todays = log.has(today()) ? Number(log.get(today())) : null;
      const lastKg = all.length ? all[all.length - 1][1] : 70;
      const shownKg = st.draft !== null ? st.draft : todays !== null ? todays : lastKg;
      const step = lb ? 0.2 / LB : 0.1;
      const nudge = (dir) => { if (ctx.preview) return; st.draft = Math.round((shownKg + dir * step) * 100) / 100; redraw(ctx); };
      const logIt = () => { if (ctx.preview) return; const next = new Map(log); next.set(today(), shownKg.toFixed(2)); st.draft = null; save({ log: writeLog(next, 400) }); };
      const cut = lastDays(range)[0];
      const inRange = all.filter(([k]) => k >= cut);
      const trend = trendOf(all).filter(([k]) => k >= cut);
      const u = lb ? 'lb' : 'kg';
      let change = '';
      if (trend.length >= 2) {
        const dv = toU(trend[trend.length - 1][1]) - toU(trend[0][1]);
        change = `${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${fmt(Math.abs(dv), 1)} ${u} · ${range} D`;
      }
      top(c, 'WEIGHT', change || `${inRange.length} READINGS`, example, '', d.IW);
      const AH = d.IH - headPx(d);
      const wide = d.IW >= AH * 1.8 && d.IW >= 430;
      const colW = wide ? clamp(d.IW * 0.36, 200, 600) : d.IW;
      const cf = clamp(Math.min(AH * 0.09, d.fs * 1.05), 12, 30);
      const chipsH = cf * 2.3;
      const sf = clamp(Math.min(AH * 0.075, d.fs * 0.9), 12, 26);
      const chartBelow = !wide && AH >= 240;
      const colH = wide ? AH : chartBelow ? Math.min(AH * 0.55, chipsH + sf * 1.4 + AH * 0.28 + d.gap * 2) : AH;
      const body = h('div', `hl-wbody${wide ? ' hl-wide' : ''}`);
      body.style.height = px(AH);
      const col = h('div', 'hl-wcolm');
      col.style.width = px(colW);
      col.style.height = px(colH);
      const numTxt = fmt(toU(shownKg), 1);
      const bf = fitFont(numTxt.length + 1.2, colW, Math.max(18, colH - chipsH - sf * 1.4 - d.gap * 2));
      col.append(add(h('div', 'hl-wnum'), sized('hl-wbig', numTxt, bf), sized('hl-wunit', u, Math.max(12, bf * 0.32))));
      col.append(sized('hl-wsub', st.draft !== null ? 'Not saved yet' : todays !== null ? 'Logged today' : all.length ? `Last: ${DOW3[keyDate(all[all.length - 1][0]).getDay()]} ${keyDate(all[all.length - 1][0]).getDate()}` : 'No readings yet', sf));
      col.append(chipsRow(colW, cf, [
        { cls: st.draft !== null || todays === null ? 'accent' : '', fa: 'fa-solid fa-check', text: todays !== null && st.draft === null ? 'Logged' : 'Log', fn: logIt, keep: true },
        { fa: 'fa-solid fa-minus', fn: () => nudge(-1) },
        { fa: 'fa-solid fa-plus', fn: () => nudge(1) },
      ]));
      body.append(col);
      const cw = wide ? d.IW - colW - d.gap * 2 : d.IW;
      const chH = wide ? AH : chartBelow ? AH - colH - d.gap : 0;
      if (cw >= 150 && chH >= 60 && inRange.length >= 2) {
        const goal = numOr(p.goal, 0) > 0 ? fromU(numOr(p.goal, 0)) : null;
        const vals = inRange.map((x) => x[1]).concat(trend.map((x) => x[1]));
        let lo = Math.min(...vals), hi = Math.max(...vals);
        if (goal && Math.abs(goal - (lo + hi) / 2) < (hi - lo) * 2 + 3) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
        const padV = Math.max(0.4, (hi - lo) * 0.15);
        lo -= padV; hi += padV;
        const t0 = keyDate(cut).getTime(), t1 = keyDate(today()).getTime();
        const X = (k) => (((keyDate(k).getTime() - t0) / Math.max(1, t1 - t0)) * 100);
        const Y = (v) => 100 - ((v - lo) / (hi - lo)) * 100;
        const ch = h('div', 'hl-wchart');
        ch.style.width = px(cw);
        ch.style.height = px(chH);
        const s = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
        if (goal) s.append(svg('line', { x1: 0, x2: 100, y1: Y(goal), y2: Y(goal), class: 'hl-wgoalline', 'vector-effect': 'non-scaling-stroke' }));
        s.append(svg('polyline', { points: trend.map(([k, v]) => `${X(k).toFixed(2)},${Y(v).toFixed(2)}`).join(' '), class: 'hl-wtrend', 'vector-effect': 'non-scaling-stroke' }));
        ch.append(s);
        for (const [k, v] of inRange) { const dt = h('span', 'hl-wdot'); dt.style.left = `${X(k).toFixed(2)}%`; dt.style.top = `${Y(v).toFixed(2)}%`; ch.append(dt); }
        const lf = clamp(sf * 0.85, 12, 15);
        const lab = (txt, cls) => sized(`hl-wlab ${cls}`, txt, lf);
        ch.append(lab(fmt(toU(hi - padV), 1), 'hl-top'), lab(fmt(toU(lo + padV), 1), 'hl-bot'));
        body.append(ch);
      } else if (cw >= 150 && chH >= 60) {
        const e = h('div', 'hl-wchart hl-wempty');
        e.style.width = px(cw); e.style.height = px(chH);
        e.append(sized('hl-hint', 'Log a few readings and the trend appears here.', sf));
        body.append(e);
      }
      c.append(body);
    },
  });

  // ------------------------------------------------------------ gratitude
  const PROMPTS = [
    'Who made today a little easier?', 'What made you smile recently?', 'What is something small you are glad of today?',
    'What did your body let you do today?', 'Which problem did you solve this week?', 'What are you looking forward to?',
    'Who taught you something useful?', 'What sound, smell or view did you enjoy today?', 'What went better than expected?',
    'What is a comfort you often forget to notice?', 'Who would you like to thank, and for what?', 'What did you learn today?',
    'What is something you made or fixed lately?', 'Which moment today felt calm?', 'What kindness did you see or receive?',
    'What is a skill you are glad you have?', 'What in your home are you thankful for?', 'Who is someone you can always call?',
    'What food did you enjoy this week?', 'What made you laugh lately?', 'What was hard, and what helped?',
    'What do you like about where you live?', 'Which tool makes your work easier?', 'What is a good memory from this month?',
    'What did someone do that you appreciated?', 'What part of your routine do you enjoy?', 'What is going well right now?',
    'What did you do today just for you?', 'Which piece of music lifted you lately?', 'What are you proud of this week?',
  ];
  W.define({
    id: 'hl-gratitude', name: 'Gratitude', category: 'health', icon: 'fa-solid fa-hand-holding-heart',
    desc: 'A gentle prompt for each day, and the good things you write in the tile’s settings, kept in view.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'notes', label: 'Good things (one per line)', type: 'textarea', default: '' },
      { key: 'prompt', label: 'Show a prompt for the day', type: 'bool', default: true },
    ],
    prompts: PROMPTS,
    render(c, ctx) {
      c.classList.add('w-hl-gratitude');
      const d = dims(ctx.tile);
      const st = tstate(ctx, 'grat', { off: 0 });
      let notes = lines(ctx.props.notes, 12);
      const example = ctx.preview && !notes.length;
      if (example) notes = ['Coffee with an old friend', 'The build passed first time', 'A walk in the winter sun'];
      const now = new Date();
      const doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
      const prompt = PROMPTS[(doy + st.off) % PROMPTS.length];
      top(c, 'GRATITUDE', `${DOW3[now.getDay()].toUpperCase()} ${now.getDate()}`, example, '', d.IW);
      const AH = d.IH - headPx(d);
      const rf = clamp(Math.min(AH * 0.13, d.fs * 1.2), 13, 34);
      const cf = clamp(Math.min(AH * 0.09, d.fs * 1.05), 12, 30);
      const wide = d.IW >= AH * 2.4 && d.IW >= 560 && ctx.props.prompt;
      const body = h('div', `hl-gbody${wide ? ' hl-wide' : ''}`);
      body.style.height = px(AH);
      const qW = wide ? d.IW * 0.46 : d.IW;
      const listW = wide ? d.IW - qW - d.gap * 2 : d.IW;
      let room = AH;
      if (ctx.props.prompt) {
        const q = h('div', 'hl-gq');
        q.style.width = px(qW);
        const qH = wide ? AH - cf * 2.3 - d.gap : Math.min(AH * (notes.length ? 0.46 : 0.75), AH - (notes.length ? rf * 1.6 : 0) - cf * 2.3 - d.gap);
        // Up to three lines, as large as fits.
        const maxF = clamp(qH / 3.4, 13, 64);
        let qf = maxF;
        for (; qf > 13; qf -= 1) { const perLine = qW / (qf * 0.53); const need = Math.ceil(prompt.length / perLine); if (need * qf * 1.3 <= qH) break; }
        q.append(sized('hl-gtext', prompt, qf));
        q.append(chipsRow(qW, cf, [{ fa: 'fa-solid fa-shuffle', text: 'Another prompt', fn: () => { st.off += 1; redraw(ctx); } }]));
        body.append(q);
        room = wide ? AH : AH - qH - cf * 2.3 - d.gap * 2;
      }
      const list = h('div', 'hl-glist');
      list.style.width = px(listW);
      const rows = Math.floor(room / (rf * 1.55));
      if (notes.length && rows > 0) {
        const nf = clamp(Math.min(rf * 1.3, (wide ? AH : room) / Math.max(1, Math.min(rows, notes.length)) / 1.8, listW / 18), 13, 40);
        for (const n of notes.slice(0, Math.max(1, Math.min(rows, Math.floor(room / (nf * 1.55)))))) {
          list.append(add(h('div', 'hl-gnote'), icon('fa-solid fa-heart'), sized('hl-gn', n, nf)));
        }
        body.append(list);
      } else if (!notes.length && room > rf * 1.5) {
        list.append(sized('hl-hint', 'Write a few good things in the tile’s settings, one per line.', clamp(rf * 0.8, 12, 26)));
        body.append(list);
      }
      c.append(body);
    },
  });

  // --------------------------------------------------------- screen break
  const BREAKS = ['Look out of a window for a minute', 'Refill your water', 'Walk to another room and back', 'Stretch your back and shoulders',
    'Step outside for some daylight', 'Rest your eyes, palms over them', 'Make a cup of tea, slowly', 'Stand and shake out your arms'];
  W.define({
    id: 'hl-screen', name: 'Screen break', category: 'health', icon: 'fa-solid fa-display', system: ['activity'],
    desc: 'Time at the screen since your last real break, from the Time Tracker, and a kind idea for a pause when it is time.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    live: 5000,
    props: [
      { key: 'every', label: 'Suggest a break after (minutes)', type: 'number', default: 50, min: 15, max: 180 },
      { key: 'sound', label: 'Soft chime', type: 'bool', default: false },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-screen');
      const d = dims(ctx.tile);
      const every = clamp(numOr(ctx.props.every, 50), 15, 180);
      let a = ctx.extra && ctx.extra.activity;
      const example = ctx.preview && (!a || a.error);
      if (example) {
        const ds = lastDays(7);
        const r = rng(17);
        a = { current: { key: 'code', name: 'Code', idle: false, locked: false, sinceMs: Date.now() - 38 * 60000 },
          days: ds.map((k, i) => ({ date: k, total: i === 6 ? 4.6 * 3600 : (3 + r() * 5) * 3600 })) };
      }
      if (!a) { top(c, 'SCREEN TIME'); return K.skeleton(c, 2); }
      if (a.error) { top(c, 'SCREEN TIME'); return K.failed(c, 'Screen time not available', a.error, null); }
      const now = Date.now();
      const st = tstate(ctx, 'scr', { since: 0, awayAt: 0, breaks: 0 });
      const cur = a.current || {};
      const away = !!(cur.idle || cur.locked);
      if (away) { if (!st.awayAt) st.awayAt = now; st.since = 0; } else {
        if (st.awayAt) { st.breaks += 1; st.awayAt = 0; st.since = now; }
        if (!st.since) st.since = example ? cur.sinceMs : Math.min(now, Math.max(cur.sinceMs || now, now - 3 * 3600e3));
      }
      const mins = away ? 0 : (now - st.since) / 60000;
      const due = !away && mins >= every;
      cue(ctx, st, due ? `due:${st.since}` : `ok:${st.since}`, 'soft', ctx.props.sound && due);
      const days = (a.days || []).slice(-7);
      const todaySec = days.length ? numOr(days[days.length - 1].total, 0) : 0;
      const tookBreak = () => { if (ctx.preview) return; st.since = Date.now(); st.breaks += 1; redraw(ctx); };
      const tip = BREAKS[(Math.floor(st.since / 60000) + new Date().getHours()) % BREAKS.length];
      c.classList.toggle('hl-due', due);
      ringCard(c, d, {
        kicker: 'SCREEN TIME', meta: `${span(todaySec / 60)} TODAY`, example,
        frac: mins / every, ringCls: due ? 'hl-due' : '',
        inner: (s) => (away ? ringIcon(s, 'fa-solid fa-mug-hot') : due ? ringIcon(s, 'fa-solid fa-person-walking') : ringText(s, span(mins), 'ON SCREEN')),
        title: away ? 'Away: on a break' : due ? tip : `Break in ${span(every - mins)}`,
        sub: away ? 'The timer starts again when you are back.' : due ? `${span(mins)} at the screen. A few minutes away helps.` : `${span(mins)} since your last break.`,
        chips: away ? [] : [{ cls: due ? 'accent' : '', fa: 'fa-solid fa-mug-hot', text: 'I took a break', fn: tookBreak, keep: true }],
        onRing: tookBreak,
        extra: days.length ? { h: (dd) => clamp(dd.fs * 3.4, 54, 130), node: () => weekBars(days.map((x) => ({ key: x.date, v: numOr(x.total, 0) / 3600 })), 0, { floor: 4 }) } : null,
      });
    },
  });

  // ------------------------------------------------------------ wind-down
  const WIND_TIPS = ['Dim the lights', 'Screens down, phone on the charger', 'Jot down tomorrow’s top three', 'A warm shower',
    'Cool, dark, quiet room', 'A few pages of a paper book', 'Slow breaths, longer out than in'];
  W.define({
    id: 'hl-wind-down', name: 'Wind-down', category: 'health', icon: 'fa-solid fa-cloud-moon',
    desc: 'Your evening at a glance: the caffeine cut-off, when to start winding down, bedtime and how much sleep is left.',
    size: { min: [3, 2], def: [6, 2], max: [12, 6] },
    live: 30000,
    props: [
      { key: 'bed', label: 'Bedtime (HH:MM)', type: 'text', default: '23:00' },
      { key: 'wake', label: 'Wake time (HH:MM)', type: 'text', default: '07:00' },
      { key: 'wind', label: 'Wind down for (minutes)', type: 'number', default: 60, min: 15, max: 180 },
      { key: 'caffeine', label: 'Last caffeine before bed (hours, 0 = hide)', type: 'number', default: 8, min: 0, max: 12 },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
    ],
    render(c, ctx) {
      c.classList.add('w-hl-wind-down');
      const p = ctx.props;
      const d = dims(ctx.tile);
      const bedM = Number.isFinite(hm(p.bed)) ? hm(p.bed) : 1380;
      const wakeM = Number.isFinite(hm(p.wake)) ? hm(p.wake) : 420;
      const wind = clamp(numOr(p.wind, 60), 15, 180);
      const cafH = clamp(numOr(p.caffeine, 8), 0, 12);
      // Minutes on an axis that starts at noon, so the night is one stretch.
      const ax = (m) => (((m - 720) % 1440) + 1440) % 1440;
      const bedA = ax(bedM);
      let wakeA = ax(wakeM);
      if (wakeA <= bedA) wakeA += 1440;
      const windA = bedA - wind;
      const cutA = cafH ? bedA - cafH * 60 : null;
      let nowA = ax(minsNow());
      // After waking, the next evening is ahead: count from before noon.
      if (nowA >= wakeA) nowA -= 1440;
      let ph, big, lab, title, sub;
      const tip = WIND_TIPS[new Date().getDate() % WIND_TIPS.length];
      if (nowA >= bedA && nowA < wakeA) { ph = 'night'; big = span(wakeA - nowA); lab = 'UNTIL WAKE'; title = 'Past bedtime'; sub = 'Rest well. Lights low, phone away.'; }
      else if (nowA >= windA && nowA < bedA) { ph = 'wind'; big = span(bedA - nowA); lab = 'UNTIL BED'; title = 'Wind-down time'; sub = `${tip}.`; }
      else if (cutA !== null && nowA < cutA) { ph = 'day'; big = span(cutA - nowA); lab = 'TO LAST COFFEE'; title = `Caffeine cut-off at ${clockOf(cutA + 720, p.h24)}`; sub = `Wind-down starts at ${clockOf(windA + 720, p.h24)}.`; }
      else { ph = 'evening'; big = span(windA - nowA); lab = 'UNTIL WIND-DOWN'; title = 'Evening'; sub = `In bed by ${clockOf(bedM, p.h24)}: ${span(wakeA - bedA)} of sleep before ${clockOf(wakeM, p.h24)}.`; }
      c.classList.add(`hl-${ph}`);
      top(c, 'WIND-DOWN', `BED ${clockOf(bedM, p.h24)}`);
      const AH = d.IH - headPx(d);
      const sf = clamp(Math.min(AH * 0.11, d.fs * 0.85), 12, 24);
      const lineH = clamp(AH * 0.3, 44, 120);
      const showLine = AH - lineH - d.gap >= 76 && d.IW >= 300;
      const TH = showLine ? AH - lineH - d.gap : AH;
      const topRow = h('div', 'hl-dtop');
      topRow.style.height = px(TH);
      const numW = d.IW >= 520 ? clamp(d.IW * 0.42, 180, 760) : d.IW;
      const nb = h('div', 'hl-dnum');
      nb.style.width = px(numW);
      const bf = fitFont(big.length, numW, (TH - sf * 1.6) * 0.82);
      nb.append(sized('hl-dbig', big, bf), sized('hl-dlab', lab, clamp(sf * 0.8, 12, 22)));
      topRow.append(nb);
      if (numW < d.IW) {
        const tw = d.IW - numW - d.gap * 2;
        const tf = clamp(Math.min(TH * 0.2, d.fs * 2), 15, 64);
        const tx = h('div', 'hl-dtext');
        tx.style.width = px(tw);
        tx.append(sized('hl-title', title, Math.min(tf, (tw * 0.95) / (title.length * 0.55))));
        if (TH >= tf * 1.3 + sf * 1.5) { const s2 = sized('hl-sub', sub, sf); s2.style.webkitLineClamp = String(Math.max(1, Math.min(3, Math.floor((TH - tf * 1.3) / (sf * 1.4))))); tx.append(s2); }
        // A tall tile lists a few ideas for the evening too.
        const tipRows = Math.min(4, Math.floor((TH - tf * 1.3 - sf * 1.5 * 2) / (sf * 1.75)));
        if (tipRows >= 2) {
          const ul = h('div', 'hl-dtips');
          for (let i = 0; i < tipRows; i++) ul.append(add(h('div', 'hl-dtip'), icon('fa-solid fa-moon'), sized('', WIND_TIPS[(new Date().getDate() + i + 1) % WIND_TIPS.length], sf)));
          tx.append(ul);
        }
        topRow.append(tx);
      }
      c.append(topRow);
      if (showLine) {
        const a0 = Math.max(0, Math.min(cutA !== null ? cutA : windA, windA) - 60);
        const a1 = wakeA + 30;
        const X = (v) => clamp(((v - a0) / (a1 - a0)) * 100, 0, 100);
        const tl = h('div', 'hl-dline');
        tl.style.height = px(lineH);
        const track = h('div', 'hl-dtrack');
        const seg = (from, to, cls) => { const e = h('span', `hl-dseg ${cls}`); e.style.left = `${X(from)}%`; e.style.width = `${X(to) - X(from)}%`; track.append(e); };
        if (cutA !== null) seg(cutA, windA, 'hl-dcaf');
        seg(windA, bedA, 'hl-dwind');
        seg(bedA, wakeA, 'hl-dsleep');
        if (nowA >= a0 && nowA <= a1) { const n = h('span', 'hl-dnow'); n.style.left = `${X(nowA)}%`; track.append(n); }
        tl.append(track);
        const lf = clamp(sf * 0.8, 12, 20);
        const labs = h('div', 'hl-dlabs');
        // Bed and wake first; the others where they do not collide.
        const marks = [[bedA, 'Bed'], [wakeA, 'Wake'], [windA, 'Wind down'], [cutA, 'No caffeine']].filter(([v]) => v !== null);
        const placed = [];
        for (const [v, name] of marks) {
          const txt = `${name} ${clockOf(v + 720, p.h24)}`;
          const w = txt.length * lf * 0.62;
          const xp = (X(v) / 100) * d.IW;
          const l = clamp(v === wakeA ? xp - w : xp - w * 0.1, 0, d.IW - w);
          if (placed.some(([a, b]) => l < b + lf && l + w + lf > a)) continue;
          placed.push([l, l + w]);
          const e = sized('hl-dlab2', txt, lf);
          e.style.left = px(l);
          labs.append(e);
        }
        tl.append(labs);
        c.append(tl);
      }
    },
  });

  W.health = { dims, readLog, writeLog, lastDays, caffeineAt, breathAt, trendOf, parseSchedule, parseDrinks, hm, span };
})(typeof window !== 'undefined' ? window : globalThis);
