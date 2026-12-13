// EdgeLine: the widget kit shared by the panel and the layout editor.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Everything lives under window.EdgeWidgets so the control window, whose
// renderer scripts are global, gets no name clashes. A widget is a plain
// definition: metadata for the palette, a settings schema the editor turns
// into a form, the sizes it supports, and a render(card, ctx) that builds its
// DOM from ctx.s (the agent's sensor snapshot) and ctx.props (its settings).
//
// Rendering happens once a second, from scratch. Widgets keep no DOM between
// renders; what must survive (a running stopwatch) lives in kit.state by tile.
(function (root) {
  'use strict';

  const W = root.EdgeWidgets = root.EdgeWidgets || {};
  const registry = W.registry = W.registry || {};
  W.order = W.order || [];

  W.CATEGORIES = [
    { id: 'time', label: 'Time & date', icon: 'fa-regular fa-clock' },
    { id: 'system', label: 'System', icon: 'fa-solid fa-microchip' },
    { id: 'media', label: 'Media & alerts', icon: 'fa-solid fa-music' },
    { id: 'controls', label: 'Controls', icon: 'fa-solid fa-sliders' },
    { id: 'desktop', label: 'Desktop control', icon: 'fa-solid fa-house-laptop' },
    { id: 'info', label: 'Notes & info', icon: 'fa-regular fa-note-sticky' },
  ];

  // Plugins templates may name before they exist. Shown as a labelled
  // placeholder, never as a gap (pages spec, template gallery).
  W.PLUGIN_NAMES = {
    'discord-voice': 'Discord voice',
    'discord-status': 'Discord status',
    'steam-library': 'Steam library',
    'ai-usage': 'AI usage rings (now the Codenotch plugin)',
    'ai-sessions': 'AI agent sessions (now the Codenotch plugin)',
    'ai-approvals': 'AI approvals',
    'codenotch': 'Codenotch (now a plugin)',
    'obs-control': 'OBS control',
    'clipboard': 'Clipboard history',
  };

  W.define = function define(def) {
    const d = {
      category: 'info', icon: 'fa-solid fa-square', desc: '', props: [], needs: {},
      size: { min: [2, 2], def: [4, 2], max: [16, 6] },
      ...def,
    };
    if (!registry[d.id]) W.order.push(d.id);
    registry[d.id] = d;
    return d;
  };

  // Settings with every default filled in, so render never checks for undefined.
  W.propsOf = function propsOf(def, props) {
    const out = {};
    for (const p of (def && def.props) || []) out[p.key] = p.default;
    return { ...out, ...(props || {}) };
  };

  // ------------------------------------------------------------- DOM helpers

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function add(parent, ...kids) {
    for (const k of kids) if (k) parent.append(k);
    return parent;
  }
  const pad = (n) => String(n).padStart(2, '0');

  // A number in a right-aligned box a fixed number of characters wide, so the
  // unit after it does not shuffle as the value goes from 7 to 44 to 310.
  function fixed(text, chars, cls) {
    const e = h('span', `fixed${cls ? ` ${cls}` : ''}`, text);
    e.style.width = `${chars}ch`;
    return e;
  }

  // A press: a click, with the role marked so stage-touch finds it by finger.
  function button(cls, label, onPress) {
    const b = h('div', cls, label);
    b.setAttribute('role', 'button');
    b.addEventListener('click', (e) => { e.stopPropagation(); onPress(e); });
    return b;
  }

  const SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v));
    return e;
  }

  // A sparkline over the history. floor is the smallest full scale, so an idle
  // machine draws a flat line near the bottom instead of amplified noise.
  function spark(hist, cls, floor, fillArea) {
    const n = Math.max(hist.length, 2);
    const max = Math.max(floor || 1, ...hist.filter((v) => v >= 0));
    const s = svg('svg', { class: `spark${cls ? ` ${cls}` : ''}`, viewBox: `0 0 ${n - 1} 100`, preserveAspectRatio: 'none' });
    // A missing sample breaks the line. It is not a measurement of zero.
    let points = [];
    for (let i = 0; i <= hist.length; i++) {
      if (valid(hist[i])) {
        points.push(`${i},${(98 - hist[i] / max * 96).toFixed(2)}`);
      } else if (points.length) {
        const pts = points.join(' ');
        if (fillArea && points.length > 1)
          s.append(svg('polygon', { points: `${i - points.length},100 ${pts} ${i - 1},100`, class: 'area' }));
        s.append(svg('polyline', { points: pts, 'vector-effect': 'non-scaling-stroke' }));
        points = [];
      }
    }
    return s;
  }

  // A ring gauge, 0..1. Thresholds colour the arc: warnAt / hotAt as fractions.
  function ring(frac, label, sub, opts = {}) {
    const f = Math.max(0, Math.min(1, frac >= 0 ? frac : 0));
    const sweep = opts.sweep || 270;
    const r = 42;
    const c = 2 * Math.PI * r;
    const arc = (c * sweep) / 360;
    const rot = 90 + (360 - sweep) / 2;
    const wrap = h('div', 'ring');
    const s = svg('svg', { viewBox: '0 0 100 100' });
    s.append(svg('circle', { cx: 50, cy: 50, r, class: 'track',
      'stroke-dasharray': `${arc} ${c}`, transform: `rotate(${rot} 50 50)` }));
    let tone = '';
    if (opts.hotAt !== undefined && f >= opts.hotAt) tone = ' hot';
    else if (opts.warnAt !== undefined && f >= opts.warnAt) tone = ' warn';
    if (frac >= 0)
      s.append(svg('circle', { cx: 50, cy: 50, r, class: `value${tone}`,
        'stroke-dasharray': `${arc * f} ${c}`, transform: `rotate(${rot} 50 50)` }));
    wrap.append(s);
    add(wrap, add(h('div', 'ring-label'), h('div', 'ring-value', label), sub ? h('div', 'ring-sub', sub) : null));
    return wrap;
  }

  function bar(frac, cls) {
    const b = h('div', `bar${cls ? ` ${cls}` : ''}`);
    const f = h('div', 'fill');
    f.style.width = `${Math.max(0, Math.min(100, (frac >= 0 ? frac : 0) * 100)).toFixed(1)}%`;
    return add(b, f);
  }

  // A tile with no source says so. Nothing here invents a plausible figure.
  // Nothing to show (no battery, service off, empty list): one block that
  // takes the tile's free space, with the widget's own icon, what is missing
  // and why, so the tile reads as deliberate rather than broken or empty.
  function none(card, what, why) {
    const box = h('div', 'empty-state');
    const ic = card && card.dataset ? card.dataset.icon : '';
    if (ic && /^[a-z0-9 -]+$/.test(ic)) box.append(h('i', `${ic} empty-ic`));
    add(box, h('div', 'none', what));
    if (why) add(box, h('div', 'why', why));
    add(card, box);
    return card;
  }

  // ------------------------------------------------------------ data states
  // Every tile fed from the network looks and behaves the same way:
  //   waiting  → a skeleton in the tile's colours (never a bare "loading…"),
  //   failed   → what failed, why, and Try again,
  //   stale    → the last good data stays, with a small chip saying how old
  //              it is (and that the last refresh failed), so a blip in the
  //              network never blanks a tile.
  function skeleton(card, rows = 3) {
    card.classList.add('is-waiting');
    const s = h('div', 'skel');
    s.setAttribute('aria-label', 'Loading');
    add(s, h('div', 'skel-line skel-head'));
    for (let i = 0; i < rows; i++) add(s, h('div', `skel-line${i === rows - 1 ? ' short' : ''}`));
    return add(card, s);
  }
  // Source errors in words a person can act on; the raw reason stays in the title.
  function plainReason(why) {
    const w = String(why || '');
    if (/\b404\b|not found/i.test(w)) return 'Not found. Check the name in this widget\'s settings.';
    if (/\b(401|403)\b|unauthori[sz]ed|forbidden|token/i.test(w)) return 'The source refused the request. Check the account or key in the settings.';
    if (/\b429\b|rate.?limit|too many/i.test(w)) return 'The source is busy (rate limit). Trying again in a minute.';
    if (/\b5\d\d\b/.test(w)) return 'The source is having trouble. Trying again in a minute.';
    if (/timed? ?out|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNRE|network|offline|fetch failed/i.test(w)) return 'No connection to the source. Trying again in a minute.';
    return w ? w.charAt(0).toUpperCase() + w.slice(1) : 'No answer from the source.';
  }
  function failed(card, what, why, retry) {
    card.classList.add('is-failed');
    card.title = String(why || '');
    why = plainReason(why);
    const box = add(h('div', 'fail'), add(h('div', 'fail-what'), h('i', 'fa-solid fa-circle-exclamation'), h('span', null, what)),
      why ? h('div', 'fail-why', String(why).slice(0, 160)) : null);
    if (retry) {
      const b = add(button('fail-retry', null, (e) => { b.classList.add('busy'); retry(e); }), h('i', 'fa-solid fa-rotate-right'), h('span', null, 'Try again'));
      add(box, b);
    }
    return add(card, box);
  }
  function staleChip(card, at, offline) {
    const mins = at > 0 ? Math.max(1, Math.round((Date.now() - at) / 60000)) : 0;
    const t = mins >= 120 ? `${Math.round(mins / 60)} h` : `${mins} min`;
    const chip = add(h('div', `stale-chip${offline ? ' offline' : ''}`), h('i', offline ? 'fa-solid fa-cloud-bolt' : 'fa-regular fa-clock'), h('span', null, mins ? t : 'old'));
    chip.title = offline ? `Could not refresh; showing data from ${t} ago` : `Data from ${t} ago`;
    card.classList.add('is-stale');
    return add(card, chip);
  }
  // The one way a widget reads a named feed. draw(f) gets the answer.
  function withFeed(card, extra, name, params, draw, opts = {}) {
    const f = extra && extra.feed ? extra.feed(name, params) : null;
    if (!f) return skeleton(card, opts.rows || 3);
    const retry = extra && extra.feedRetry ? () => extra.feedRetry(name, params) : null;
    if (!f.ok) return failed(card, opts.failText || 'Not available', f.error || 'No answer from the source', retry);
    const out = draw(f);
    const meta = extra && extra.feedMeta ? extra.feedMeta(name, params) : null;
    if (meta && (meta.stale || meta.offline)) staleChip(card, meta.at, meta.offline);
    return out;
  }

  // A level set by tap or drag (mouse, or a finger on the panel through
  // stage-touch's 'slide' events). onSet(frac, final) is throttled while
  // dragging; final is true on release. While one is held the panel skips
  // full redraws (W.kit.sliding), so the bar under the finger stays put.
  function slider(frac, onSet, opts = {}) {
    const b = h('div', `slider${opts.cls ? ` ${opts.cls}` : ''}`);
    b.dataset.slide = '1';
    b.setAttribute('role', 'slider');
    const fill = h('div', 'fill');
    const knob = h('div', 'knob');
    const show = (f) => {
      const pct = `${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%`;
      fill.style.width = pct;
      knob.style.left = pct;
    };
    show(frac >= 0 ? frac : 0);
    if (!(frac >= 0)) b.classList.add('unknown');
    add(b, fill, knob);
    const at = (x) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 ? Math.max(0, Math.min(1, (x - r.left) / r.width)) : 0;
    };
    let last = 0, timer = 0, dragging = false, justDragged = false;
    const send = (f, final) => {
      show(f);
      clearTimeout(timer);
      const now = Date.now();
      if (final || now - last > 140) { last = now; onSet(f, !!final); }
      else timer = setTimeout(() => { last = Date.now(); onSet(f, false); }, 140);
    };
    const hold = (on) => {
      b.classList.toggle('dragging', on);
      W.kit.sliding = Math.max(0, (W.kit.sliding || 0) + (on ? 1 : -1));
      if (!on && !W.kit.sliding && typeof root.dispatchEvent === 'function') root.dispatchEvent(new Event('slider-release'));
    };
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (justDragged) { justDragged = false; return; }
      send(at(e.clientX), true);
    });
    b.addEventListener('slide', (e) => {
      const d = e.detail || {};
      if (d.phase === 'begin') hold(true);
      send(at(d.x), d.phase === 'end');
      if (d.phase === 'end') hold(false);
    });
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      dragging = true;
      try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      hold(true);
      send(at(e.clientX), false);
    });
    b.addEventListener('pointermove', (e) => { if (dragging) send(at(e.clientX), false); });
    const release = (e) => {
      if (!dragging) return;
      dragging = false;
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      send(at(e.clientX), true);
      hold(false);
    };
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    return b;
  }

  // An on/off switch.
  function toggle(on, onPress, cls) {
    const t = button(`switch${on ? ' on' : ''}${cls ? ` ${cls}` : ''}`, null, onPress);
    t.setAttribute('role', 'switch');
    t.setAttribute('aria-checked', on ? 'true' : 'false');
    add(t, h('span', 'thumb'));
    return t;
  }

  // A press that asks first: the first tap arms it ("Tap again"), a second
  // within 4 s runs it. The armed state lives in the tile's state, so it
  // survives the panel redrawing in between.
  function confirmButton(cls, label, armedLabel, st, key, onPress) {
    const armed = st.armed === key && Date.now() < (st.armedUntil || 0);
    const b = button(`${cls}${armed ? ' armed' : ''}`, armed ? armedLabel : label, () => {
      if (st.armed === key && Date.now() < (st.armedUntil || 0)) {
        st.armed = '';
        b.classList.remove('armed');
        onPress();
        return;
      }
      st.armed = key;
      st.armedUntil = Date.now() + 4000;
      b.classList.add('armed');
      if (typeof label === 'string') b.textContent = armedLabel;
      setTimeout(() => {
        if (st.armed === key && Date.now() >= st.armedUntil) {
          st.armed = '';
          b.classList.remove('armed');
          if (typeof label === 'string') b.textContent = label;
        }
      }, 4100);
    });
    return b;
  }

  // An icon (Font Awesome classes).
  function icon(cls) { return h('i', cls); }

  function head(kicker, meta) {
    return add(h('div', 'head'), h('span', 'kicker', kicker), meta ? h('span', 'meta', meta) : null);
  }

  // ------------------------------------------------------------- formatting

  const whole = (v) => (v >= 0 ? String(Math.round(v)) : '—');
  function gib(v) {
    if (!valid(v)) return '—';
    if (v >= 1024) return `${(v / 1024).toFixed(1)} TiB`;
    if (v >= 100) return `${Math.round(v)} GiB`;
    return `${v.toFixed(1)} GiB`;
  }
  // A byte rate from the agent (MiB/s) in bits, the way network gear is quoted.
  function netRate(mbs) {
    if (!(mbs >= 0)) return ['—', 'Mb/s'];
    const mbit = mbs * 8 * 1.048576;
    if (mbit >= 1000) return [(mbit / 1000).toFixed(1), 'Gb/s'];
    if (mbit >= 10) return [Math.round(mbit).toString(), 'Mb/s'];
    if (mbit >= 1) return [mbit.toFixed(1), 'Mb/s'];
    return [Math.round(mbit * 1000).toString(), 'kb/s'];
  }
  function diskRate(mbs) {
    if (!(mbs >= 0)) return ['—', 'MiB/s'];
    if (mbs >= 1024) return [(mbs / 1024).toFixed(1), 'GiB/s'];
    if (mbs >= 10) return [Math.round(mbs).toString(), 'MiB/s'];
    return [mbs.toFixed(1), 'MiB/s'];
  }
  function uptimeText(sec) {
    if (!(sec >= 0)) return '—';
    const d = Math.floor(sec / 86400);
    const hh = Math.floor((sec % 86400) / 3600);
    const mm = Math.floor((sec % 3600) / 60);
    return d > 0 ? `${d}d ${hh}h` : hh > 0 ? `${hh}h ${pad(mm)}m` : `${mm}m`;
  }
  function agoText(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
  }
  // The time in a chosen IANA zone, or local. A bad zone falls back to local.
  function zoned(date, tz) {
    if (!tz) return { h: date.getHours(), m: date.getMinutes(), s: date.getSeconds(), d: date };
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(date);
      const get = (t) => Number((parts.find((p) => p.type === t) || {}).value);
      const d = new Date(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
      return { h: get('hour'), m: get('minute'), s: get('second'), d };
    } catch {
      return { h: date.getHours(), m: date.getMinutes(), s: date.getSeconds(), d: date };
    }
  }
  function clockText(hh, mm, use24) {
    if (use24) return `${pad(hh)}:${pad(mm)}`;
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}:${pad(mm)}`;
  }

  // ---------------------------------------------------------------- history

  // One sample per sensor event, per metric, kept here so every widget that
  // draws a line shares one history and survives page switches.
  const hist = new Map();
  const HIST_KEEP = 120;
  function history(key) { return hist.get(key) || []; }
  function pushHist(key, v) {
    if (!hist.has(key)) hist.set(key, []);
    const a = hist.get(key);
    a.push(valid(v) ? v : -1);
    while (a.length > HIST_KEEP) a.shift();
  }

  // Anything a generic gauge, graph or stat tile can show. max is the full
  // scale; null means auto (the graph scales to its history).
  const valid = (v) => Number.isFinite(v) && v >= 0;
  // What the estimate of the whole PC assumes when the owner has not said:
  // watts for everything without a sensor (board, memory, drives, fans, USB)
  // and how much of the wall's power the supply passes on.
  const POWER_DEFAULTS = Object.freeze({ rest: 60, efficiency: 90, cpuRated: 120 });
  // The CPU's draw guessed from how busy it is, for machines whose package
  // counter cannot be read (the kernel keeps it to root on most desktops):
  // a rated power scaled by load, with a floor for an idle chip. A guess, and
  // every caller labels it as one. null when even the load is unknown.
  function cpuFromLoad(s, rated) {
    if (!valid(s.cpuLoadPct)) return null;
    const load = Math.min(1, Math.max(0, s.cpuLoadPct / 100));
    return within(rated, 15, 600, POWER_DEFAULTS.cpuRated) * (0.18 + 0.82 * load);
  }
  // An unset field (null, '') is not zero: it means "use the default".
  const within = (v, lo, hi, def) => {
    const n = v === null || v === undefined || v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
  };
  const gpuLabel = (name) => `GPU ${String(name || '').replace(/^(NVIDIA |AMD |Intel )?(GeForce |Radeon )?/, '')}`.trim();

  // One power reading, by source:
  //   auto      the CPU package, or the GPU when the package cannot be read
  //   cpu, gpu  one component (gpu: the card shown, or the one pinned)
  //   gpus      every graphics card added up
  //   subtotal  the CPU package plus one card
  //   system    an ESTIMATE of the whole PC at the wall: the components that
  //             can be read, plus opts.rest watts for everything that cannot,
  //             divided by the supply's efficiency (opts.efficiency, percent).
  //             A CPU whose package cannot be read is guessed from its load
  //             and opts.cpuRated, and marked as a guess.
  // quality says what kind of number it is: measured (one sensor), calculated
  // (sensors added up), estimated (includes assumptions) or unavailable.
  // parts lists what went into it, each with its own quality ("assumed" for
  // the owner's settings), so a tile can show its working.
  function power(s, mode = 'auto', card = 'auto', opts = {}) {
    const pinned = card && card !== 'auto';
    const gpu = (s.gpus || []).find((g) => g.id === (pinned ? card : s.gpuIdsShown?.[0]));
    const gpuW = pinned ? gpu?.powerW : s.gpuPowerW;
    const gpuName = gpu?.name || (pinned ? card : s.gpuName);
    const id = gpu?.id || (pinned ? card : s.gpuIdsShown?.[0] || gpuName);
    const cpu = s.packageWatts;
    const domain = s.packageDomain || 'package';
    if (mode === 'gpus' || mode === 'system') {
      const listed = (s.gpus || []).filter((g) => valid(g.powerW))
        .map((g) => ({ id: g.id, label: gpuLabel(g.name || g.id), value: g.powerW, quality: 'measured' }));
      const cards = listed.length ? listed
        : valid(s.gpuPowerW) ? [{ id: s.gpuIdsShown?.[0] || 'gpu', label: gpuLabel(s.gpuName), value: s.gpuPowerW, quality: 'measured' }] : [];
      const gpuSum = cards.reduce((a, g) => a + g.value, 0);
      const ids = cards.map((g) => g.id).join('+');
      if (mode === 'gpus') {
        return { value: cards.length ? gpuSum : -1, key: 'gpusPower', identity: `gpus:${ids}`, history: 'm:gpusPower', parts: cards,
          source: cards.length === 1 ? cards[0].label : `${cards.length} GPUs`,
          quality: !cards.length ? 'unavailable' : cards.length > 1 ? 'calculated' : 'measured' };
      }
      const guess = valid(cpu) ? null : cpuFromLoad(s, opts.cpuRated);
      const cpuPart = valid(cpu) ? { id: 'cpu', label: `CPU ${domain}`, value: cpu, quality: 'measured' }
        : guess !== null ? { id: 'cpu', label: 'CPU, from its load', value: guess, quality: 'estimated' } : null;
      const parts = cpuPart ? [cpuPart, ...cards] : [...cards];
      const missing = [cpuPart ? '' : 'CPU', cards.length ? '' : 'GPU'].filter(Boolean);
      const rest = within(opts.rest, 0, 2000, POWER_DEFAULTS.rest);
      const eff = within(opts.efficiency, 50, 100, POWER_DEFAULTS.efficiency) / 100;
      const rated = within(opts.cpuRated, 15, 600, POWER_DEFAULTS.cpuRated);
      const identity = `system:${valid(cpu) ? domain : guess !== null ? `load${rated}` : ''}/${ids}/${rest}/${eff}`;
      // With no component readable the number would be the owner's settings
      // and nothing else: that is not an estimate of anything.
      if (!parts.length) return { value: -1, key: 'systemPower', identity, history: 'm:systemPower', parts: [], missing, source: 'Whole PC, estimated', quality: 'unavailable' };
      const dc = parts.reduce((a, x) => a + x.value, 0) + rest;
      const wall = dc / eff;
      parts.push({ id: 'rest', label: 'Everything else', value: rest, quality: 'assumed' });
      if (wall - dc >= 0.5) parts.push({ id: 'loss', label: `Supply loss at ${Math.round(eff * 100)}%`, value: wall - dc, quality: 'assumed' });
      return { value: wall, key: 'systemPower', identity, history: 'm:systemPower', parts, missing, guessed: guess !== null ? ['CPU'] : [],
        source: 'Whole PC, estimated', quality: 'estimated' };
    }
    const both = mode === 'subtotal';
    const useCpu = mode === 'cpu' || (mode === 'auto' && valid(cpu));
    const value = both ? (valid(cpu) && valid(gpuW) ? cpu + gpuW : -1) : useCpu ? cpu : gpuW;
    const source = both ? 'CPU + GPU subtotal' : useCpu ? `CPU ${domain}` : `GPU ${gpuName || 'board'}`;
    const key = both ? 'subtotal' : useCpu ? 'cpuPower' : 'gpuPower';
    const parts = !valid(value) ? [] : both
      ? [{ id: 'cpu', label: `CPU ${domain}`, value: cpu, quality: 'measured' }, { id, label: gpuLabel(gpuName), value: gpuW, quality: 'measured' }]
      : [{ id: useCpu ? 'cpu' : id, label: source, value, quality: 'measured' }];
    return { value: valid(value) ? value : -1, source, key, parts,
      quality: !valid(value) ? 'unavailable' : both ? 'calculated' : 'measured',
      identity: both ? `${domain}/${id}` : useCpu ? domain : `gpu:${id}`,
      history: pinned && !useCpu ? `${key}:${card}` : `m:${key}` };
  }

  const METRICS = {
    cpu: { label: 'CPU load', short: 'CPU', unit: '%', max: 100, warn: 0.75, hot: 0.92, get: (s) => s.cpuLoadPct },
    cpuTemp: { label: 'CPU temperature', short: 'CPU TEMP', unit: '°C', max: 100, warn: 0.75, hot: 0.88, get: (s) => s.cpuTempC },
    gpu: { label: 'GPU load', short: 'GPU', unit: '%', max: 100, warn: 0.8, hot: 0.95, get: (s) => s.gpuUtilPct },
    gpuTemp: { label: 'GPU temperature', short: 'GPU TEMP', unit: '°C', max: 100, warn: 0.75, hot: 0.87, get: (s) => s.gpuTempC },
    vram: { label: 'GPU memory', short: 'VRAM', unit: '%', max: 100, warn: 0.85, hot: 0.95,
      get: (s) => (s.gpuMemTotalGiB > 0 ? (100 * s.gpuMemUsedGiB) / s.gpuMemTotalGiB : -1) },
    gpuPower: { label: 'GPU power', short: 'GPU W', unit: 'W', max: null, get: (s) => s.gpuPowerW },
    ram: { label: 'Memory', short: 'RAM', unit: '%', max: 100, warn: 0.8, hot: 0.92, get: (s) => s.ramPct },
    swap: { label: 'Swap', short: 'SWAP', unit: '%', max: 100, warn: 0.5, hot: 0.8,
      get: (s) => (s.swapTotalGiB > 0 ? (100 * s.swapUsedGiB) / s.swapTotalGiB : -1) },
    disk: { label: 'Root disk used', short: 'DISK', unit: '%', max: 100, warn: 0.85, hot: 0.95, get: (s) => s.diskUsedPct },
    netRx: { label: 'Download', short: 'DOWN', unit: 'Mb/s', max: null, get: (s) => (s.netRxMBs >= 0 ? s.netRxMBs * 8.388608 : -1) },
    netTx: { label: 'Upload', short: 'UP', unit: 'Mb/s', max: null, get: (s) => (s.netTxMBs >= 0 ? s.netTxMBs * 8.388608 : -1) },
    diskRead: { label: 'Disk read', short: 'READ', unit: 'MiB/s', max: null, get: (s) => s.diskReadMBs },
    diskWrite: { label: 'Disk write', short: 'WRITE', unit: 'MiB/s', max: null, get: (s) => s.diskWriteMBs },
    cpuPower: { label: 'CPU package power', short: 'CPU W', unit: 'W', max: null, get: (s) => s.packageWatts },
    subtotal: { label: 'CPU + GPU subtotal', short: 'CPU+GPU', unit: 'W', max: null, get: (s) => power(s, 'subtotal').value },
    gpusPower: { label: 'All GPUs power', short: 'GPUS W', unit: 'W', max: null, get: (s) => power(s, 'gpus').value },
    systemPower: { label: 'Whole PC power (estimate)', short: 'PC EST', unit: 'W', max: null, get: (s) => power(s, 'system').value },
    power: { label: 'Component power (CPU or GPU)', short: 'CPU/GPU', unit: 'W', max: null,
      get: (s) => power(s).value },
    load1: { label: 'Load average (1 min)', short: 'LOAD', unit: '', max: null, get: (s) => s.load1 },
    fan: { label: 'Fan speed', short: 'FAN', unit: 'rpm', max: null, get: (s) => s.fanRpm },
  };
  function measure(id, s) {
    const m = METRICS[id];
    const v = m.get(s);
    const mode = { power: 'auto', cpuPower: 'cpu', gpuPower: 'gpu', subtotal: 'subtotal', gpusPower: 'gpus', systemPower: 'system' }[id];
    const reading = mode && power(s, mode);
    const source = reading ? reading.source : /^(gpu|vram)/.test(id) ? s.gpuName
      : /^net/.test(id) ? s.netInterface : /^disk[RW]/.test(id) ? s.diskDevice
        : id === 'fan' ? s.fanChip : id === 'disk' ? '/' : '';
    return { value: valid(v) ? v : null, unit: m.unit, source: source || m.label,
      identity: reading?.identity || (/^(gpu|vram)/.test(id) && s.gpuIdsShown?.[0]) || source || id,
      at: s.sampledAtMs || null, available: valid(v),
      quality: !valid(v) ? 'unavailable' : reading ? reading.quality : 'measured' };
  }

  function health(s) {
    const issues = [], missing = [];
    for (const id of ['cpuTemp', 'gpuTemp', 'ram', 'disk', 'vram']) {
      const m = METRICS[id], v = m.get(s);
      if (!valid(v)) missing.push(m.short);
      else if (v >= m.warn * m.max)
        issues.push([v >= m.hot * m.max ? 'bad' : 'warn', `${m.short} ${Math.round(v)}${m.unit}`]);
    }
    if (!valid(s.failedUnits)) missing.push('services');
    else if (s.failedUnits) issues.push(['bad', `${s.failedUnits} failed service${s.failedUnits === 1 ? '' : 's'}`]);
    return { issues, missing, checked: 6 - missing.length };
  }

  const metricOptions = () => Object.entries(METRICS).map(([id, m]) => [id, m.label]);
  function metricValueText(m, v) {
    if (!valid(v)) return '—';
    if (m.unit === 'Mb/s' || m.unit === 'MiB/s') return v >= 100 ? String(Math.round(v)) : v.toFixed(1);
    if (m.unit === '') return v.toFixed(2);
    return String(Math.round(v));
  }

  // A slower history for the detail view: one sample every 10 s for a day.
  const histLong = new Map();
  const LONG_EVERY = 10000;
  const LONG_KEEP = 8640;
  let lastLong = 0;
  let longSince = 0;
  function historyLong(key) { return histLong.get(key) || []; }
  const identities = new Map();
  let lastSample = 0;
  // The newest snapshot, for views that ask "can this be read at all?".
  let lastSnapshot = null;
  function sample(s) {
    const now = s.sampledAtMs || Date.now();
    if (s.sampledAtMs && now === lastSample) return;
    const gap = now - lastSample > 5000 || now < lastSample;
    for (const id of Object.keys(METRICS)) {
      const key = `m:${id}`;
      const { identity } = measure(id, s);
      if (identity !== identities.get(key)) {
        hist.delete(key);
        histLong.delete(key);
        identities.set(key, identity);
      }
    }
    if (gap && lastSample) {
      for (const key of hist.keys()) pushHist(key, -1);
      const n = Math.min(LONG_KEEP, Math.max(0, Math.floor((now - lastLong) / LONG_EVERY) - 1));
      for (const a of histLong.values()) a.push(...Array(n).fill(-1));
      if (now < lastSample) lastLong = 0;
    }
    lastSample = now;
    lastSnapshot = s;
    if (now - lastLong >= LONG_EVERY) {
      lastLong = now;
      if (!longSince) longSince = now;
      for (const [id, m] of Object.entries(METRICS)) {
        const v = m.get(s);
        if (!histLong.has(`m:${id}`)) histLong.set(`m:${id}`, []);
        const a = histLong.get(`m:${id}`);
        a.push(valid(v) ? v : -1);
        if (a.length > LONG_KEEP) a.splice(0, a.length - LONG_KEEP);
      }
    }
    for (const [id, m] of Object.entries(METRICS)) pushHist(`m:${id}`, m.get(s));
    for (const g of s.gpus || []) {
      pushHist(`gpu:${g.id}`, g.utilPct);
      pushHist(`gpuPower:${g.id}`, g.powerW);
      pushHist(`subtotal:${g.id}`, power(s, 'subtotal', g.id).value);
    }
    for (const disk of s.disks || []) pushHist(`diskRead:${disk.name}`, disk.read);
    for (const fan of s.fans || []) pushHist(`fan:${fan.id}`, fan.rpm);
  }

  // Per-tile runtime state (a running stopwatch), never persisted.
  const tileState = new Map();
  function state(id, init) {
    if (!tileState.has(id)) tileState.set(id, typeof init === 'function' ? init() : { ...(init || {}) });
    return tileState.get(id);
  }

  // ------------------------------------------------------------- fit text
  // The font size at which `text` fills a tile's free box: large for a
  // short line, smaller for a long one, never under 12 px. The box is the
  // tile less its padding, less what else the tile shows (o.minusH / o.minusW
  // in px). o.fill is how much of the box the text should cover (0..1).
  function fitText(el, text, tile, o = {}) {
    const px = tile && tile.px;
    const W0 = px ? px.width : (tile ? tile.w * 77 : 300);
    const H0 = px ? px.height : (tile ? tile.h * 54 : 108);
    const pad = 2 * Math.min(22, Math.max(8, 0.18 * Math.min(W0, H0)));
    const Wb = Math.max(40, W0 - pad - (o.minusW || 0));
    const Hb = Math.max(16, H0 - pad - (o.minusH || 0));
    const n = Math.max(4, String(text || '').length);
    const lh = o.lh || 1.3;
    let fs = Math.sqrt((Wb * Hb * (o.fill || 0.6)) / ((o.cw || 0.5) * lh * n));
    fs = Math.min(fs, Hb / lh, o.max || 72);
    // Never under the minimum text size of Settings › Accessibility.
    el.style.fontSize = `${Math.max(o.min || 12, (root.EdgeA11y && root.EdgeA11y.minText()) || 0, fs).toFixed(1)}px`;
    el.style.lineHeight = String(lh);
    // On the panel the size is then measured after layout (stage.js): the
    // element takes the free height and the text grows until it fills it.
    el.classList.add('fit-text');
    el.dataset.fitMax = String(o.max || 200);
    if (o.share) el.dataset.fitShare = String(o.share);
    return el;
  }

  W.kit = {
    h, add, pad, fixed, button, svg, spark, ring, bar, none, head, slider, toggle, confirmButton, icon,
    skeleton, failed, staleChip, withFeed, plainReason, fitText,
    whole, gib, netRate, diskRate, uptimeText, agoText, zoned, clockText,
    history, sample, METRICS, power, POWER_DEFAULTS, cpuFromLoad, measure, health, valid, metricOptions, metricValueText, state,
    historyLong, longInfo: () => ({ since: longSince, every: LONG_EVERY }), latest: () => lastSnapshot,
  };
})(typeof window !== 'undefined' ? window : globalThis);
