// Xenon-Edge widgets (widgets-community). SPDX-License-Identifier: GPL-3.0-or-later
//
// Ideas the iCUE community sells or shares, made ours (docs/COMMUNITY-RESEARCH.md):
//   Doodle pad          finger drawing, eight colours, three saved pages (#12)
//   Energy cost         watts now, kWh and cost today and this month (#13)
//   Cooling health      idle temperature against a clean baseline (#14)
//   Fan noise coach     how loud the fans are, and why (#15)
//   Device batteries    mouse, headset, controller... from UPower (#16)
//   Teleprompter        a script that scrolls at your pace (#27)
//   Art gallery         public-domain masterpieces in a frame (#29)
//   Speed test          download, upload, ping, jitter and loss (#35)
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, none, head, button, confirmButton, state, spark, bar } = K;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    get(key, def) {
      try { const v = root.localStorage && JSON.parse(root.localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : def; } catch { return def; }
    },
    set(key, v) { try { if (root.localStorage) root.localStorage.setItem(key, JSON.stringify(v)); } catch { /* full or blocked */ } },
  };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const monthKey = (d = new Date()) => dayKey(d).slice(0, 7);
  const fix = (v, n = 1) => (v >= 0 ? Number(v).toFixed(n) : '—');
  const ico = (cls) => h('i', `fa-solid ${cls}`);
  // The kit's button takes text; these take an icon or a group too.
  const btn = (cls, content, fn) => {
    const b = button(cls, typeof content === 'string' ? content : '', fn);
    if (content && typeof content !== 'string') b.append(content);
    return b;
  };
  const confirmIcon = (cls, icon, armedLabel, st, key, fn) => {
    const b = confirmButton(cls, '', armedLabel, st, key, fn);
    if (!b.classList.contains('armed')) b.append(ico(icon));
    return b;
  };

  // A widget whose card lives across the panel's redraws (a canvas, a
  // scrolling script, a picture): built once per `keyOf(tile)`, then given
  // update(ctx) each tick. build(card, props, tile, ctx) → { update?, stop?, pause? }.
  function persistent(def, build, keyOf) {
    const key = keyOf || ((t) => JSON.stringify([t.props || {}, t.w, t.h]));
    W.define({
      ...def, persistent: true,
      sync(el, raw, ctx) {
        const tile = W.resolveTile ? W.resolveTile(raw) : raw;
        const k = key(tile);
        if (!el._media || el._media.key !== k) {
          if (el._unmount) el._unmount();
          const card = h('div', `card w-${def.id}`);
          if (def.icon) card.dataset.icon = def.icon;
          el.replaceChildren(card);
          const props = W.propsOf(W.registry[def.id], tile.props);
          const m = build(card, props, tile, ctx) || {};
          if (W.personalise) W.personalise(card, tile.props || {});
          const off = W.onBackgroundsPaused ? W.onBackgroundsPaused((v) => m.pause && m.pause(v)) : () => {};
          el._plugin = def.id;
          el._media = { key: k, m };
          el._unmount = () => { off(); if (m.stop) m.stop(); el._media = null; el._unmount = null; };
        }
        if (el._media.m.update) el._media.m.update(ctx, tile);
      },
      render(c, ctx) {
        c.classList.add(`w-${def.id}`);
        const m = build(c, ctx.props, ctx.tile || {}, { ...ctx, still: true }) || {};
        if (m.update) m.update({ ...ctx, still: true }, ctx.tile || {});
        if (m.stop) setTimeout(() => m.stop(), 0);
      },
    });
  }

  // ================================================================ doodle
  const INKS = ['#F5F5F7', 'var(--accent)', '#FF5A5F', '#FFB020', '#3DDC84', '#39C6F4', '#9B7BFF', '#FF6FB5'];
  const SIZES = [4, 9, 18];
  const PAGES = ['d1', 'd2', 'd3'];
  const MAX_PAGE_CHARS = 150000;

  function inkColour(card, i) {
    const v = INKS[i] || INKS[0];
    if (!v.startsWith('var(')) return v;
    const c = (root.getComputedStyle ? root.getComputedStyle(card).getPropertyValue('--accent').trim() : '') || '#FF5B1E';
    // A white or grey accent would repeat the first ink: use gold instead.
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) {
      const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
      if (Math.max(r, g, b) - Math.min(r, g, b) < 40) return '#FFD60A';
    }
    return c;
  }
  // A page is JSON: [[ink, size, x0, y0, x1, y1, ...], ...], points 0..1000.
  function parsePage(s) {
    try {
      const a = JSON.parse(s || '[]');
      return Array.isArray(a) ? a.filter((st) => Array.isArray(st) && st.length >= 4 && st.every((n) => Number.isFinite(n))) : [];
    } catch { return []; }
  }
  function packPage(strokes) {
    let out = strokes.slice();
    let s = JSON.stringify(out);
    while (s.length > MAX_PAGE_CHARS && out.length > 1) { out = out.slice(1); s = JSON.stringify(out); }
    return s;
  }

  persistent({
    id: 'doodle', name: 'Doodle pad', category: 'tools', icon: 'fa-solid fa-pen-nib',
    desc: 'Draw with a finger or the mouse: eight inks, three brush sizes, an eraser, undo and three pages that stay drawn.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'glow', label: 'Glow ink (neon on black)', type: 'bool', default: false },
      { key: 'paper', label: 'Paper', type: 'select', default: 'card', options: [['card', 'The card'], ['black', 'Black'], ['dots', 'Dot grid'], ['lines', 'Lined']] },
    ],
  }, (card, p, tile, ctx) => {
    const raw = tile.props || {};
    const st = state(`doodle:${tile.id || 'x'}`, () => ({ page: 0, ink: 1, size: 1, eraser: false, pages: PAGES.map((k) => parsePage(raw[k])), redo: [[], [], []] }));
    card.classList.toggle('dd-glow', !!p.glow);
    card.dataset.paper = p.glow ? 'black' : p.paper;
    const canvas = h('canvas', 'dd-canvas');
    const pad = add(h('div', 'dd-pad'), canvas);
    pad.dataset.slide = '1';
    const tools = h('div', 'dd-tools');
    add(card, pad, tools);
    let g = null, cw = 0, chh = 0, dpr = 1, live = null, saveTimer = 0;

    function drawStroke(s, glowOn) {
      const [ink, size, ...pts] = s;
      if (pts.length < 2) return;
      g.save();
      g.globalCompositeOperation = ink < 0 ? 'destination-out' : 'source-over';
      const col = ink < 0 ? '#000' : inkColour(card, ink);
      g.strokeStyle = col; g.fillStyle = col;
      g.lineWidth = (SIZES[size] || 9) * dpr * (ink < 0 ? 2.2 : 1);
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (glowOn && ink >= 0) { g.shadowColor = col; g.shadowBlur = 14 * dpr; }
      const X = (v) => (v / 1000) * cw, Y = (v) => (v / 1000) * chh;
      g.beginPath();
      g.moveTo(X(pts[0]), Y(pts[1]));
      if (pts.length === 2) g.lineTo(X(pts[0]) + 0.1, Y(pts[1]));
      for (let i = 2; i + 1 < pts.length; i += 2) {
        // Smooth through the midpoints, so a quick stroke is a curve, not a polyline.
        const mx = (X(pts[i - 2]) + X(pts[i])) / 2, my = (Y(pts[i - 1]) + Y(pts[i + 1])) / 2;
        g.quadraticCurveTo(X(pts[i - 2]), Y(pts[i - 1]), mx, my);
      }
      g.lineTo(X(pts[pts.length - 2]), Y(pts[pts.length - 1]));
      g.stroke();
      g.restore();
    }
    function redraw() {
      if (!g) return;
      g.clearRect(0, 0, cw, chh);
      for (const s of st.pages[st.page]) drawStroke(s, p.glow);
      if (live) drawStroke(live, p.glow);
    }
    function fit() {
      if (!pad.getBoundingClientRect) return;
      const r = pad.getBoundingClientRect();
      if (!r.width || !r.height) return;
      dpr = root.devicePixelRatio || 1;
      cw = Math.round(r.width * dpr); chh = Math.round(r.height * dpr);
      if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; }
      g = canvas.getContext ? canvas.getContext('2d') : null;
      redraw();
    }
    const dirty = new Set();
    function flush() {
      clearTimeout(saveTimer);
      if (!dirty.size) return;
      const patch = {};
      for (const i of dirty) patch[PAGES[i]] = packPage(st.pages[i]);
      dirty.clear();
      ctx.act('props', patch);
    }
    function save() {
      if (ctx.still || ctx.preview || !ctx.act) return;
      dirty.add(st.page);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flush, 900);
    }
    function point(x, y) {
      const r = pad.getBoundingClientRect();
      return [Math.round(clamp((x - r.left) / r.width, 0, 1) * 1000), Math.round(clamp((y - r.top) / r.height, 0, 1) * 1000)];
    }
    function begin(x, y) { live = [st.eraser ? -1 : st.ink, st.size, ...point(x, y)]; W.kit.sliding = (W.kit.sliding || 0) + 1; redraw(); }
    function move(x, y) {
      if (!live) return;
      const [px, py] = point(x, y);
      const n = live.length;
      if (Math.abs(live[n - 2] - px) + Math.abs(live[n - 1] - py) < 3) return;
      live.push(px, py);
      redraw();
    }
    function end() {
      if (!live) return;
      st.pages[st.page].push(live);
      st.redo[st.page] = [];
      live = null;
      W.kit.sliding = Math.max(0, (W.kit.sliding || 1) - 1);
      redraw(); drawTools(); save();
    }
    pad.addEventListener('slide', (e) => {
      const d = e.detail || {};
      if (d.phase === 'begin') begin(d.x, d.y);
      else if (d.phase === 'end') { move(d.x, d.y); end(); } else move(d.x, d.y);
    });
    pad.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      begin(e.clientX, e.clientY);
      const mv = (ev) => move(ev.clientX, ev.clientY);
      const up = () => { root.removeEventListener('pointermove', mv); root.removeEventListener('pointerup', up); end(); };
      root.addEventListener('pointermove', mv);
      root.addEventListener('pointerup', up);
    });
    pad.addEventListener('click', (e) => e.stopPropagation());

    function tool(cls, label, on, fn, title) {
      const b = btn(`dd-t ${cls}${on ? ' on' : ''}`, label, fn);
      if (title) b.title = title;
      return b;
    }
    function drawTools() {
      tools.replaceChildren();
      const inks = h('div', 'dd-inks');
      INKS.forEach((_, i) => {
        const b = tool('dd-ink', null, !st.eraser && st.ink === i, () => { st.ink = i; st.eraser = false; drawTools(); });
        b.style.setProperty('--ink', inkColour(card, i));
        inks.append(b);
      });
      const size = tool('dd-size', h('span', 'dd-dot'), false, () => { st.size = (st.size + 1) % SIZES.length; drawTools(); }, 'Brush size');
      size.style.setProperty('--d', `${[6, 11, 18][st.size]}px`);
      const page = st.pages[st.page];
      const cs = state(`doodle-clear:${tile.id || 'x'}`, {});
      add(tools, inks,
        tool('dd-erase', ico('fa-eraser'), st.eraser, () => { st.eraser = !st.eraser; drawTools(); }, 'Eraser'),
        size,
        tool(`dd-undo${page.length ? '' : ' off'}`, ico('fa-rotate-left'), false, () => {
          if (!page.length) return;
          st.redo[st.page].push(page.pop()); redraw(); drawTools(); save();
        }, 'Undo'),
        tool(`dd-redo${st.redo[st.page].length ? '' : ' off'}`, ico('fa-rotate-right'), false, () => {
          if (!st.redo[st.page].length) return;
          page.push(st.redo[st.page].pop()); redraw(); drawTools(); save();
        }, 'Redo'),
        add(h('div', 'dd-pages'), ...PAGES.map((_, i) => tool(`dd-pg${st.pages[i].length ? ' has' : ''}`, String(i + 1), st.page === i, () => { st.page = i; redraw(); drawTools(); }, `Page ${i + 1}`))),
        confirmIcon(`dd-t dd-clear${page.length ? '' : ' off'}`, 'fa-trash-can', 'Clear page?', cs, 'clear', () => {
          if (!page.length) return;
          st.redo[st.page] = page.splice(0).reverse(); redraw(); drawTools(); save();
        }));
    }
    drawTools();
    let ro = null;
    if (root.ResizeObserver && !ctx.still) { ro = new root.ResizeObserver(fit); ro.observe(pad); }
    if (root.requestAnimationFrame) root.requestAnimationFrame(fit); else fit();
    return {
      stop() { if (ro) ro.disconnect(); flush(); if (live) { live = null; W.kit.sliding = Math.max(0, (W.kit.sliding || 1) - 1); } },
    };
  // The drawing itself (d1..d3) is saved into the tile but must not rebuild it.
  }, (t) => { const { d1, d2, d3, ...rest } = t.props || {}; return JSON.stringify([rest, t.w, t.h]); });

  // ================================================================ energy
  // Watts from the GPU's own meter (NVML), the CPU package (RAPL) when the
  // agent can read it, otherwise the CPU's rated power scaled by its load,
  // plus a fixed base for the rest of the machine.
  //
  // Today's and this month's energy come from the agent's ledger
  // (energy.history): the watt-hours it measured for the CPU package and the
  // graphics cards, and for how long it was sampling. What has no meter is
  // added here over that same time. An agent that does not know the call (an
  // older one still running after an update) leaves the tile on what it did
  // before: adding up every second in this page, kept on this computer.
  //
  // Each tile keeps its own history (xe-energy-v3:<tile id>). Before that
  // there was one total per combination of settings (xe-energy-v2:…), shared
  // by every tile set up the same way and started again from zero when a
  // setting changed: the first tile on the pages takes that total over, once.
  const ENERGY_KEY = 'xe-energy-v2';
  const ENERGY_TILE = 'xe-energy-v3';
  const energyKeyOf = (tileId) => `${ENERGY_TILE}:${tileId}`;
  const adopted = new Set();
  function energyAdopt(tileId, legacyKey) {
    const key = energyKeyOf(tileId);
    if (adopted.has(key)) return key;
    adopted.add(key);
    if (!store.get(key, null)) {
      const old = store.get(legacyKey, null);
      if (old && !old.movedTo) {
        store.set(key, { ...old });
        store.set(legacyKey, { ...old, movedTo: tileId });
      }
    }
    return key;
  }
  // What each part of the figure is: read from a sensor, worked out from the
  // CPU's load, or the watts the owner typed in.
  const PART_WORD = { measured: 'measured', modelled: 'modelled from load', assumed: 'assumed' };
  function energyNow(s, p) {
    const gpuAll = (s.gpus || []).reduce((a, g) => a + (g.powerW > 0 ? g.powerW : 0), 0) || (s.gpuPowerW > 0 ? s.gpuPowerW : 0);
    const gpuW = p.gpu === false ? 0 : gpuAll;
    const measured = K.valid(s.packageWatts);
    const tdp = Math.max(15, Number(p.cpuW) || 120);
    // The same guess the Power tile makes: one model, in the kit.
    // Worked out even while the meter answers: its average is what the
    // totals use for the time the meter did not (energyFromLedger).
    const modelW = K.cpuFromLoad(s, tdp);
    const guess = measured ? null : modelW;
    const cpuW = measured ? s.packageWatts : guess;
    const base = Math.max(0, Number(p.baseW) || 0);
    const key = `${ENERGY_KEY}:${tdp}:${base}:${p.gpu !== false}`;
    const available = measured || guess !== null;
    const incomplete = p.gpu !== false && ((s.gpus || []).length
      ? s.gpus.some((g) => !K.valid(g.powerW)) : !K.valid(s.gpuPowerW));
    const parts = !available ? [] : [
      { id: 'cpu', label: 'CPU', w: cpuW, quality: measured ? 'measured' : 'modelled' },
      { id: 'gpu', label: 'GPU', w: gpuW, quality: 'measured', partial: incomplete },
      { id: 'rest', label: 'Rest', w: base, quality: 'assumed' },
    ].filter((x) => x.w > 0);
    // One sensor is a measurement, several are a sum; anything modelled or
    // typed in makes the whole figure an estimate.
    const quality = !available ? 'unavailable' : parts.some((x) => x.quality !== 'measured') ? 'estimated'
      : parts.length > 1 ? 'calculated' : 'measured';
    return { key, cpuW, gpuW, base, modelW, total: available ? cpuW + gpuW + base : null, measured, incomplete, parts, quality };
  }
  function energyTick(e, now = Date.now(), ownKey) {
    const key = ownKey || e.key || ENERGY_KEY;
    const d = store.get(key, {});
    const today = dayKey(new Date(now)), month = monthKey(new Date(now));
    if (d.day !== today) { d.day = today; d.dayWh = 0; d.daySeconds = 0; d.dayModelWh = 0; d.dayModelSeconds = 0; }
    if (d.month !== month) { d.month = month; d.monthWh = 0; d.monthSeconds = 0; d.monthModelWh = 0; d.monthModelSeconds = 0; }
    const dt = d.at ? (now - d.at) / 1000 : 0;
    // Gaps (the panel was closed, the machine slept) are not counted; and
    // two tiles in one second count once.
    if (!K.valid(e.total)) {
      d.at = 0;
      store.set(key, d);
      return d;
    }
    if (dt >= 0 && dt < 0.5 && d.at) return d;
    if (dt > 0 && dt <= 15) {
      d.daySeconds = (d.daySeconds || 0) + dt;
      d.monthSeconds = (d.monthSeconds || 0) + dt;
      const wh = (e.total * dt) / 3600;
      d.dayWh = (d.dayWh || 0) + wh;
      d.monthWh = (d.monthWh || 0) + wh;
      // The CPU as worked out from its load, kept apart whether or not its
      // meter answers: the average of it is what stands in for the time the
      // agent's ledger has no CPU reading (a steady figure, not one that
      // follows the load of the moment).
      if (e.modelW > 0) {
        d.dayModelSeconds = (d.dayModelSeconds || 0) + dt;
        d.monthModelSeconds = (d.monthModelSeconds || 0) + dt;
        d.dayModelWh = (d.dayModelWh || 0) + (e.modelW * dt) / 3600;
        d.monthModelWh = (d.monthModelWh || 0) + (e.modelW * dt) / 3600;
      }
    }
    d.at = now;
    store.set(key, d);
    return d;
  }

  // ---- the agent's ledger -------------------------------------------------
  // One answer for every Energy cost tile, asked for when a tile is first
  // drawn and then at most once a minute. No answer (a preview, an agent
  // that does not know the call) is not an error: the tile's own count shows.
  const LEDGER_EVERY = 60000;
  const LEDGER_KEEP = 5 * 60000;      // a late answer is still better than none, for this long
  const ledger = { askedAt: 0, asking: false, settled: false, v: null, at: 0 };
  function ledgerNow(now = Date.now()) {
    const api = root.edgeline;
    if (!api || typeof api.call !== 'function') return null;
    if (!ledger.asking && (!ledger.askedAt || now - ledger.askedAt >= LEDGER_EVERY || now < ledger.askedAt - LEDGER_EVERY)) {
      ledger.asking = true;
      ledger.askedAt = now;
      let asked;
      try { asked = Promise.resolve(api.call('energy.history', { days: 31 })); } catch (err) { asked = Promise.reject(err); }
      asked.then((v) => {
        if (v && Array.isArray(v.days)) { ledger.v = v; ledger.at = Date.now(); } else if (Date.now() - ledger.at > LEDGER_KEEP) ledger.v = null;
      }).catch(() => { if (Date.now() - ledger.at > LEDGER_KEEP) ledger.v = null; })
        .then(() => { ledger.asking = false; ledger.settled = true; });
    }
    return ledger.v;
  }
  // "6 h 20 min", "45 min", "212 h": how long a figure covers (from ten hours on, whole hours).
  function coverText(sec) {
    const m = Math.floor(Math.max(0, Number(sec) || 0) / 60);
    if (m < 1) return '<1 min';
    if (m < 60) return `${m} min`;
    const hh = Math.floor(m / 60);
    return hh >= 10 || m % 60 === 0 ? `${hh} h` : `${hh} h ${m % 60} min`;
  }
  // Today and this month for one tile, from the ledger. Measured and
  // estimated stay apart: the CPU and the cards as the agent measured them;
  // the watts set for the rest of the machine over the time the agent was
  // sampling (coveredSec); and the CPU worked out from its load for the time
  // it had no reading (coveredSec less cpuSec), at the average this tile has
  // seen for that. A card with no reading adds nothing.
  function energyFromLedger(hist, p, local = {}, now = new Date(), modelNowW = null) {
    const base = Math.max(0, Number(p.baseW) || 0);
    const gpuOn = p.gpu !== false;
    const today = dayKey(now), month = monthKey(now);
    const avg = (wh, sec) => (sec >= 30 && wh > 0 ? (wh / sec) * 3600 : null);
    const dayModelW = (local.day === today ? avg(local.dayModelWh, local.dayModelSeconds) : null);
    const monthModelW = (local.month === month ? avg(local.monthModelWh, local.monthModelSeconds) : null);
    const blank = () => ({ cpuWh: 0, gpuWh: 0, restWh: 0, cpuEstWh: 0, coveredSec: 0, cpuSec: 0, gpuSec: 0, cpuBlindSec: 0, cpuLostSec: 0, days: 0 });
    const day = blank(), mon = blank();
    for (const d of hist.days || []) {
      const date = String(d.date || '');
      if (date.slice(0, 7) !== month) continue;
      const covered = Math.max(0, Number(d.coveredSec) || 0);
      if (!(covered > 0)) continue;
      const cpuSec = Math.min(covered, Math.max(0, Number(d.cpuSec) || 0));
      const blind = covered - cpuSec;
      const isToday = date === today;
      const modelW = (isToday ? dayModelW : null) ?? monthModelW ?? dayModelW ?? (modelNowW > 0 ? modelNowW : null);
      for (const t of isToday ? [day, mon] : [mon]) {
        t.days += 1;
        t.coveredSec += covered;
        t.cpuSec += cpuSec;
        t.gpuSec += Math.min(covered, Math.max(0, Number(d.gpuSec) || 0));
        t.cpuWh += Math.max(0, Number(d.cpuWh) || 0);
        if (gpuOn) t.gpuWh += Math.max(0, Number(d.gpuWh) || 0);
        t.restWh += (base * covered) / 3600;
        // Under a minute without a reading is the agent starting, not a missing meter.
        if (blind >= 60) {
          t.cpuBlindSec += blind;
          if (modelW === null) t.cpuLostSec += blind; else t.cpuEstWh += (modelW * blind) / 3600;
        }
      }
    }
    for (const t of [day, mon]) {
      t.measuredWh = t.cpuWh + t.gpuWh;
      t.estimatedWh = t.restWh + t.cpuEstWh;
      t.wh = t.measuredWh + t.estimatedWh;
    }
    // The month's pace counts from the first day on record, not from the 1st.
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const since = /^\d{4}-\d{2}-\d{2}$/.test(hist.since || '') ? new Date(`${hist.since}T00:00:00`).getTime() : monthStart;
    const from = Math.max(monthStart, Math.min(since, now.getTime()));
    const onRecordDays = Math.max(0.25, (now.getTime() - from) / 864e5);
    const leftDays = Math.max(0, (new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() - now.getTime()) / 864e5);
    return { day, month: mon, since: hist.since || '', onRecordDays, projectedWh: mon.wh + (mon.wh / onRecordDays) * leftDays };
  }

  // One update per sensor event, including while another page is visible.
  W.sampleEnergy = (s, doc) => {
    const seen = new Set();
    for (const page of doc.pages || []) for (const t of page.tiles || []) {
      if (t.plugin !== 'energy-cost' || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      const e = energyNow(s, W.propsOf(W.registry[t.plugin], t.props || {}));
      energyTick(e, s.sampledAtMs || Date.now(), energyAdopt(t.id, e.key));
    }
  };

  W.define({
    id: 'energy-cost', name: 'Energy cost', category: 'system', icon: 'fa-solid fa-plug-circle-bolt',
    readings: true,
    desc: 'An estimate of what the PC costs to run. The agent counts the measured energy of the CPU and the graphics cards whenever it runs; the tile adds the watts you set for everything else over the same time (and the CPU worked out from its load while its meter cannot be read), says which part is which and how much of the day the figure covers.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    props: [
      { key: 'tariff', label: 'Price per kWh', type: 'number', default: 0.25, min: 0, max: 100, step: 0.01 },
      { key: 'currency', label: 'Currency sign', type: 'text', default: '€' },
      { key: 'baseW', label: 'Rest of the machine and screens (W)', type: 'number', default: 70, min: 0, max: 2000 },
      { key: 'cpuW', label: 'CPU rated power when it cannot be read (W)', type: 'number', default: 120, min: 15, max: 600 },
      { key: 'gpu', label: 'Count the graphics card', type: 'bool', default: true },
    ],
    render(c, { s, props: p, tile, preview }) {
      c.classList.add('w-energy');
      const e = energyNow(s, p);
      if (!K.valid(e.total)) return none(c, 'No energy estimate', 'Waiting for CPU load or package power');
      const d = store.get(energyKeyOf((tile && tile.id) || 'preview'), {});
      const cur = String(p.currency || '').slice(0, 4);
      const tariff = Number(p.tariff) || 0;
      const money = (kwh) => `${cur}${(kwh * tariff).toFixed(kwh * tariff < 10 ? 2 : 0)}`;
      const now = new Date();
      // The totals: from the agent's ledger when it answers, otherwise this
      // tile's own count (which only runs while the panel is on).
      const hist = preview ? null : ledgerNow(now.getTime());
      const led = hist ? energyFromLedger(hist, p, d, now, e.modelW) : null;
      // The first answer is on its way: no figure yet, rather than one that changes a second later.
      const waiting = !led && !preview && ledger.asking && !ledger.settled;
      const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const elapsedDays = Math.max(0.25, now.getDate() - 1 + (now.getHours() * 60 + now.getMinutes()) / 1440);
      const dayKwh = (led ? led.day.wh : d.day === dayKey() ? d.dayWh || 0 : 0) / 1000;
      const monthKwh = (led ? led.month.wh : d.month === monthKey() ? d.monthWh || 0 : 0) / 1000;
      const endKwh = led ? led.projectedWh / 1000 : (monthKwh / elapsedDays) * dim;
      // What kind of number it is, as on the Power tile, and how much of
      // today it covers: a partly covered day is never shown as the day's total.
      const covers = h('span', 'meta', waiting ? '' : led ? `over ${coverText(led.day.coveredSec)} of today` : `counted ${((d.daySeconds || 0) / 3600).toFixed(1)} h today`);
      covers.title = led ? 'Counted by the agent whenever it runs. Time it was not running is left out, not filled in.' : 'Counted by this panel, only while it is on.';
      add(c, add(h('div', 'head'), add(h('span', 'kicker'), h('span', null, 'ENERGY'), K.qualityTag(e.quality, { always: true, title: e.quality === 'estimated'
        ? 'Includes the watts you set for the parts that have no sensor' : '' })), covers));
      const kwh2 = (wh) => fix(wh / 1000, 2);
      const apart = (t) => `${kwh2(t.measuredWh)} kWh measured + ${kwh2(t.estimatedWh)} kWh estimated`;
      // The parts by kind: never "drawing now" for a figure that is partly assumed.
      const kinds = ['measured', 'modelled', 'assumed'].map((q) => [q, e.parts.filter((x) => x.quality === q).map((x) => x.label)]).filter(([, names]) => names.length);
      // A graphics card that gives no power reading is not in the figure: say so.
      const gap = !e.incomplete ? '' : ` · ${K.t(e.gpuW > 0 ? 'not every card reports' : 'GPU not counted: no reading')}`;
      const how = kinds.map(([q, names]) => `${names.map(K.t).join(' + ')} ${K.t(q)}`).join(' · ') + gap;
      const sub = h('span', 'en-sub', how);
      sub.title = 'Measured: read from a sensor. Modelled: worked out from the CPU\'s load and its rated power. Assumed: the watts set in this tile\'s settings.';
      const big = add(h('div', 'en-now'), add(h('span', 'en-w'), h('span', 'n', Math.round(e.total)), h('span', 'u', 'W')), sub);
      const cell = (cls, k, v, x, title) => { const el = add(h('div', cls), h('span', 'k', k), h('span', 'v', waiting ? '…' : v), h('span', 'x', waiting ? '' : x)); if (title) el.title = title; return el; };
      const cells = add(h('div', 'en-cells'),
        cell('en-cell', 'TODAY', money(dayKwh), `${fix(dayKwh, 2)} kWh`, led ? apart(led.day) : ''),
        cell('en-cell', 'THIS MONTH', money(monthKwh), led ? `${fix(monthKwh, 1)} kWh in ${coverText(led.month.coveredSec)}` : `${fix(monthKwh, 1)} kWh`, led ? apart(led.month) : ''),
        cell('en-cell proj', 'BY MONTH END', money(endKwh), 'at this pace'));
      add(c, add(h('div', 'en-top'), big, cells));
      if ((tile && tile.h || 2) >= 3) {
        // The split, each part with its kind in words; what is not measured is hatched.
        const split = h('div', 'en-split');
        for (const x of e.parts) { const seg = h('span', `en-seg ${x.id} q-${x.quality}`); seg.style.flexGrow = String(x.w); split.append(seg); }
        add(c, split, add(h('div', 'en-legend'), ...e.parts.map((x) => add(h('span', `en-lg ${x.id} q-${x.quality}`), h('i'),
          h('span', null, `${K.t(x.label)} ${Math.round(x.w)} W`), h('span', 'en-kind', PART_WORD[x.quality] + (x.partial ? ', not every card' : ''))))));
        // The totals taken apart the same way, and what they leave out
        // (from four rows up: at three the lines above need the room).
        if (led && (tile && tile.h || 2) >= 4) {
          const t = led.day, m = led.month;
          const lines = [`Today: ${apart(t)}`, `This month: ${apart(m)}, over ${coverText(m.coveredSec)} on ${m.days} ${m.days === 1 ? 'day' : 'days'}`];
          if (m.cpuLostSec >= 60) lines.push(`CPU not counted for ${coverText(m.cpuLostSec)}: no reading`);
          else if (m.cpuBlindSec >= 60) lines.push(`CPU worked out from its load for ${coverText(m.cpuBlindSec)}`);
          if (p.gpu !== false && m.gpuSec > 0 && m.gpuSec + 60 < m.coveredSec) lines.push(`Graphics card measured for ${coverText(m.gpuSec)} of that`);
          add(c, add(h('div', 'en-led'), ...lines.map((x) => h('span', null, x))));
        }
      }
    },
  });

  // ======================================================== cooling health
  // Dust shows as a machine that runs warmer at the same work. Once a
  // minute, while the CPU idles, its temperature is noted; the first two
  // idle hours after "I cleaned it" are the baseline; later days are
  // compared with it.
  const COOL_KEY = 'xe-cooling-v1';
  const BASE_SAMPLES = 120;
  function coolSample(s, now = Date.now()) {
    const d = store.get(COOL_KEY, { days: {} });
    d.days = d.days || {};
    if (d.at && now - d.at < 55000) return d;
    d.at = now;
    const idle = s.cpuLoadPct >= 0 && s.cpuLoadPct <= 8 && s.cpuTempC > 0;
    if (idle) {
      const k = dayKey(new Date(now));
      const day = d.days[k] || (d.days[k] = { c: 0, n: 0 });
      day.c += s.cpuTempC; day.n++;
      if (!d.base || d.base.n < BASE_SAMPLES) {
        d.base = d.base || { c: 0, n: 0, since: now };
        d.base.c += s.cpuTempC; d.base.n++;
      }
      // Keep two months of days.
      const keys = Object.keys(d.days).sort();
      while (keys.length > 62) delete d.days[keys.shift()];
    }
    store.set(COOL_KEY, d);
    return d;
  }
  function coolVerdict(d, warn) {
    const base = d.base && d.base.n ? d.base.c / d.base.n : -1;
    const learning = !d.base || d.base.n < BASE_SAMPLES;
    const keys = Object.keys(d.days || {}).sort();
    // The week up to the newest day with readings, each day counting once.
    const newest = keys.length ? new Date(`${keys[keys.length - 1]}T12:00:00`).getTime() : 0;
    const recent = keys.filter((k) => newest - new Date(`${k}T12:00:00`).getTime() < 7 * 864e5)
      .map((k) => d.days[k]).filter((x) => x.n >= 5);
    const now = recent.length ? recent.reduce((a, x) => a + x.c / x.n, 0) / recent.length : -1;
    const delta = base >= 0 && now >= 0 ? now - base : null;
    const tone = delta == null || learning ? 'calm' : delta >= warn * 1.6 ? 'hot' : delta >= warn ? 'warn' : 'ok';
    // What each side of the comparison rests on: idle minutes sampled.
    const baseN = d.base ? d.base.n : 0;
    const recentN = recent.reduce((a, x) => a + x.n, 0);
    return { base, learning, delta, tone, keys, baseN, recentN, recentDays: recent.length };
  }

  W.define({
    id: 'cooling-health', name: 'Cooling health', category: 'system', icon: 'fa-solid fa-fan',
    readings: true,
    desc: 'Whether the machine runs warmer than when it was clean: the CPU\'s temperature while it idles, sampled once a minute while the panel is on, against your own baseline of 120 idle minutes. It says how many minutes each side rests on, and gives no verdict before the baseline is complete.',
    size: { min: [3, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'watch', label: 'Warn from (°C warmer)', type: 'number', default: 4, min: 1, max: 20 }],
    render(c, { s, props: p, tile, preview }) {
      c.classList.add('w-cooling');
      const d = preview ? store.get(COOL_KEY, { days: {} }) : coolSample(s);
      const st = state(`cool:${tile && tile.id || 'x'}`, {});
      const { base, learning, delta, tone, keys, baseN, recentN, recentDays } = coolVerdict(d, Number(p.watch) || 4);
      add(c, head('COOLING', base >= 0 ? `baseline ${fix(base)} °C · ${baseN} idle min` : 'idle temperature'));
      const label = learning ? 'Learning' : { ok: 'Clean', warn: 'Getting warmer', hot: 'Time to clean' }[tone] || 'Clean';
      const why = learning
        ? `${baseN} of ${BASE_SAMPLES} idle minutes sampled: no verdict yet`
        : delta == null ? 'waiting for an idle minute today'
          : `${delta >= 0 ? '+' : ''}${fix(delta)} °C at idle: ${recentN} idle min over ${recentDays} ${recentDays === 1 ? 'day' : 'days'}, against ${baseN} when clean${tone === 'ok' ? '' : '. A warm room raises it too.'}`;
      add(c, add(h('div', `cl-state ${tone}`), add(h('span', 'cl-ic'), ico(tone === 'hot' ? 'fa-broom' : tone === 'warn' ? 'fa-temperature-arrow-up' : learning ? 'fa-hourglass-half' : 'fa-circle-check')),
        add(h('span', 'cl-txt'), h('span', 'cl-label', label), h('span', 'cl-why', why))));
      const th = (tile && tile.h) || 3;
      if (th >= 3) {
        const today = d.days[dayKey()];
        const todayAvg = today && today.n ? today.c / today.n : -1;
        add(c, add(h('div', 'cl-cells'),
          add(h('div', 'cl-cell'), h('span', 'k', 'IDLE TODAY'), h('span', 'v', todayAvg >= 0 ? `${fix(todayAvg)} °C` : '—')),
          add(h('div', 'cl-cell'), h('span', 'k', 'WHEN CLEAN'), h('span', 'v', base >= 0 ? `${fix(base)} °C` : '—')),
          add(h('div', `cl-cell ${tone}`), h('span', 'k', 'DIFFERENCE'), h('span', 'v', delta == null || learning ? '—' : `${delta >= 0 ? '+' : ''}${fix(delta)} °C`))));
        if (learning) {
          add(c, add(h('div', 'cl-learn'), h('span', 'k', 'LEARNING THE CLEAN BASELINE'), bar(Math.min(1, (d.base ? d.base.n : 0) / BASE_SAMPLES), ''),
            h('span', 'x', 'two hours of idle minutes, then it compares every day with them')));
        } else if (keys.length > 1) {
          const vals = keys.slice(-30).map((k) => (d.days[k].n ? d.days[k].c / d.days[k].n : -1));
          add(c, add(h('div', 'cl-chart'), spark(vals, tone === 'calm' ? '' : tone, Math.max(...vals, base) + 3, true)));
        }
      }
      add(c, add(h('div', 'cl-foot'), h('span', 'cl-now', s.cpuTempC > 0 ? `CPU ${Math.round(s.cpuTempC)} °C now` : ''),
        confirmButton('pill cl-reset', 'I cleaned it', 'Start a new baseline?', st, 'reset', () => {
          if (preview) return;
          store.set(COOL_KEY, { days: {}, base: null, at: 0 });
        })));
    },
  });

  // ======================================================== fan noise coach
  function fanList(s, p) {
    const out = [];
    const max = Math.max(500, Number(p.maxRpm) || 2000);
    // A board fan reports rpm only: its percent is against the top speed set
    // in the tile, an estimate. A graphics card reports its own percent.
    if (s.fanRpm >= 0) out.push({ name: s.fanChip ? `Board (${s.fanChip})` : 'Board fan', pct: clamp(s.fanRpm / max, 0, 1), text: `${Math.round(s.fanRpm)} rpm`, of: max });
    for (const g of s.gpus || []) {
      if (g.fanPct >= 0) out.push({ name: String(g.name || 'GPU').replace(/^(NVIDIA|AMD|Intel)\s+/, '').replace(/^(GeForce|Radeon)\s+/, ''), pct: clamp(g.fanPct / 100, 0, 1), text: `${Math.round(g.fanPct)}%`, gpu: g });
    }
    return out.sort((a, b) => b.pct - a.pct);
  }
  function noiseCause(s, top) {
    const g = top && top.gpu ? top.gpu : (s.gpus || [])[0];
    const reasons = [];
    if (g && g.utilPct >= 60) reasons.push([g.utilPct, `the GPU is at ${Math.round(g.utilPct)}% load`]);
    if (g && g.tempC >= 75) reasons.push([g.tempC, `the GPU is at ${Math.round(g.tempC)} °C`]);
    if (s.cpuLoadPct >= 60) reasons.push([s.cpuLoadPct, `the CPU is at ${Math.round(s.cpuLoadPct)}% load`]);
    if (s.cpuTempC >= 80) reasons.push([s.cpuTempC, `the CPU is at ${Math.round(s.cpuTempC)} °C`]);
    reasons.sort((a, b) => b[0] - a[0]);
    return reasons.length ? reasons[0][1] : null;
  }

  W.define({
    id: 'fan-noise', name: 'Fan speed comparison', category: 'system', icon: 'fa-solid fa-wind',
    readings: true,
    desc: 'How fast the fans spin, as Low, Moderate or High, beside the temperatures and loads that drive them. A board fan\'s percent is an estimate against the top speed you set here; a graphics card reports its own. No sound is measured.',
    size: { min: [3, 2], def: [4, 3], max: [10, 6] },
    props: [{ key: 'maxRpm', label: 'Board fan top speed (rpm)', type: 'number', default: 2000, min: 500, max: 10000 }],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-fan-noise');
      const fans = fanList(s, p);
      const top = fans[0];
      // The level rests on a percent: reported by a graphics card, or worked
      // out against the top speed set in this tile.
      add(c, K.readingHead('FAN SPEED', { quality: top && top.of ? 'estimated' : 'measured' }, fans.length ? `${fans.length} fan${fans.length === 1 ? '' : 's'}` : ''));
      if (!fans.length) return none(c, 'No fan readings', 'board fans need a sensors driver; graphics cards report theirs');
      const lvl = top.pct >= 0.65 ? ['High', 'hot', 'fa-fan'] : top.pct >= 0.35 ? ['Moderate', 'warn', 'fa-fan'] : ['Low', 'ok', 'fa-fan'];
      const cause = noiseCause(s, top);
      const share = `${Math.round(top.pct * 100)}%${top.of ? ` of the ${top.of} rpm set as its top speed` : ''}`;
      const sub = top.pct === 0 ? 'reported fans stopped'
        : cause ? `${top.name} at ${share} · ${cause}`
          : `${top.name} at ${share}`;
      add(c, add(h('div', `fn-level ${lvl[1]}`), add(h('span', 'fn-ic'), ico(lvl[2])), add(h('span', 'fn-txt'), h('span', 'fn-l', lvl[0]), h('span', 'fn-why', sub))));
      if ((tile && tile.h || 3) >= 3) {
        const list = h('div', 'fn-list');
        for (const f of fans.slice(0, Math.max(1, (tile.h || 3) * 2 - 3))) {
          add(list, add(h('div', 'fn-row'), h('span', 'fn-name', f.name), bar(f.pct, f.pct >= 0.65 ? 'hot' : f.pct >= 0.35 ? 'warn' : ''), h('span', 'fn-v', f.text)));
        }
        add(c, list);
      }
      if ((tile && tile.h || 3) >= 4) {
        // What makes fans spin: load and heat, on one scale each.
        const g = (s.gpus || [])[0];
        const drivers = [
          ['CPU load', s.cpuLoadPct, 100, '%'], ['CPU heat', s.cpuTempC, 100, ' °C'],
          ['GPU load', g ? g.utilPct : -1, 100, '%'], ['GPU heat', g ? g.tempC : -1, 95, ' °C'],
        ].filter((x) => x[1] >= 0);
        if (drivers.length) {
          const dl = h('div', 'fn-drivers');
          for (const [n, v, max, u] of drivers) {
            const f = clamp(v / max, 0, 1);
            add(dl, add(h('div', 'fn-drv'), h('span', 'k', n), bar(f, f >= 0.8 ? 'hot' : f >= 0.6 ? 'warn' : ''), h('span', 'v', `${Math.round(v)}${u}`)));
          }
          add(c, add(h('div', 'fn-dhead'), 'LOAD AND TEMPERATURE'), dl);
        }
      }
    },
  });

  // ======================================================= device batteries
  const KIND_ICON = {
    mouse: 'fa-computer-mouse', keyboard: 'fa-keyboard', headset: 'fa-headset', headphones: 'fa-headphones',
    'gaming-input': 'fa-gamepad', gamepad: 'fa-gamepad', phone: 'fa-mobile-screen', tablet: 'fa-tablet-screen-button',
    pen: 'fa-pen', touchpad: 'fa-hand-pointer', speakers: 'fa-volume-high', ups: 'fa-car-battery', battery: 'fa-battery-half',
  };
  W.define({
    id: 'device-batteries', name: 'Device batteries', category: 'desktop', icon: 'fa-solid fa-battery-half', system: ['power'],
    desc: 'The charge of your wireless mouse, keyboard, headset, controller and phone, the ones running low first.',
    size: { min: [2, 2], def: [4, 2], max: [12, 6] },
    props: [{ key: 'low', label: 'Low from (%)', type: 'number', default: 20, min: 5, max: 50 }],
    render(c, { props: p, extra, tile }) {
      c.classList.add('w-dev-batt');
      const pw = extra && extra.system ? extra.system.power : null;
      if (!pw) { add(c, head('BATTERIES')); return none(c, 'Reading devices…', 'asking UPower'); }
      if (pw.available === false) { add(c, head('BATTERIES')); return none(c, 'Not available', pw.reason || 'UPower is not running'); }
      const low = Number(p.low) || 20;
      const devs = (pw.devices || []).filter((d) => d.percent >= 0).map((d) => ({ name: d.model || d.kind || 'Device', kind: d.kind, pc: d.percent, charging: /charg/.test(d.state || '') && !/dis/.test(d.state || '') }));
      if (pw.battery && pw.battery.present && pw.battery.percent >= 0) devs.unshift({ name: 'This computer', kind: 'battery', pc: pw.battery.percent, charging: !pw.onBattery });
      const lows = devs.filter((d) => d.pc <= low).length;
      add(c, head('BATTERIES', devs.length ? (lows ? `${lows} low` : `${devs.length} device${devs.length === 1 ? '' : 's'}`) : ''));
      if (!devs.length) return none(c, 'No devices report a battery', 'wireless mice, headsets and controllers show here once connected');
      devs.sort((a, b) => a.pc - b.pc);
      const grid = h('div', 'db-grid');
      grid.style.setProperty('--n', String(Math.min(devs.length, 12)));
      for (const d of devs.slice(0, 12)) {
        const tone = d.pc <= low ? 'hot' : d.pc <= low * 2 ? 'warn' : 'ok';
        add(grid, add(h('div', `db-dev ${tone}${d.charging ? ' charging' : ''}`),
          add(h('span', 'db-ic'), ico(KIND_ICON[d.kind] || 'fa-battery-half')),
          add(h('span', 'db-body'), h('span', 'db-name', d.name), bar(d.pc / 100, tone === 'ok' ? '' : tone)),
          add(h('span', 'db-pc'), d.charging ? ico('fa-bolt') : null, `${Math.round(d.pc)}%`)));
      }
      add(c, grid);
    },
  });

  // ========================================================== teleprompter
  const PROMPT_SAMPLE = 'Paste your script in the tile’s settings. It scrolls at the pace you set, the line you are on stays in the bright band, and a tap starts or pauses it.\n\nKeep your eyes near the camera: the Edge sits right under it.';
  persistent({
    id: 'teleprompter', name: 'Teleprompter', category: 'tools', icon: 'fa-solid fa-scroll',
    desc: 'Your script scrolling at your reading pace, the current line lit. Tap to start or pause; − and + change the pace.',
    size: { min: [4, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'text', label: 'Script', type: 'textarea', default: PROMPT_SAMPLE },
      { key: 'wpm', label: 'Words per minute', type: 'number', default: 140, min: 40, max: 400 },
      { key: 'size', label: 'Text size', type: 'select', default: 'l', options: [['m', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']] },
      { key: 'mirror', label: 'Mirror (for prompter glass)', type: 'bool', default: false },
    ],
  }, (card, p, tile, ctx) => {
    const words = String(p.text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) { add(card, head('TELEPROMPTER')); none(card, 'No script yet', 'paste it in the tile’s settings'); return {}; }
    card.dataset.size = p.size;
    card.classList.toggle('tp-mirror', !!p.mirror);
    const st = state(`tp:${tile.id || 'x'}`, { pos: 0, wpm: Number(p.wpm) || 140, playing: false });
    const view = h('div', 'tp-view');
    view.setAttribute('data-audit-scroll', '');
    const text = h('div', 'tp-text');
    const spans = [];
    for (const para of String(p.text).trim().split(/\n\s*\n/)) {
      const pe = h('p', 'tp-p');
      for (const w of para.split(/\s+/).filter(Boolean)) { const s = h('span', 'tp-w', `${w} `); spans.push(s); pe.append(s); }
      text.append(pe);
    }
    view.append(text, h('div', 'tp-band'));
    const prog = add(h('div', 'tp-prog'), h('div', 'tp-fill'));
    const info = h('span', 'tp-info');
    const playBtn = btn('tp-b tp-play', ico('fa-play'), () => toggle());
    const ctl = add(h('div', 'tp-ctl'), info,
      btn('tp-b', ico('fa-backward-step'), () => { st.pos = 0; st.playing = false; place(); }),
      btn('tp-b', ico('fa-minus'), () => { st.wpm = Math.max(40, st.wpm - 10); show(); }),
      playBtn,
      btn('tp-b', ico('fa-plus'), () => { st.wpm = Math.min(400, st.wpm + 10); show(); }));
    add(card, view, prog, ctl);
    view.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    let raf = 0, last = 0, lineTop = -2, isPaused = false, countdown = 0;
    // The script ends when its last line reaches the band.
    const total = () => Math.max(1, spans.length ? spans[spans.length - 1].offsetTop : 1);
    function place() {
      const y = st.pos * total();
      text.style.transform = `translateY(${(-y + view.clientHeight * 0.38).toFixed(1)}px)`;
      prog.firstChild.style.width = `${(st.pos * 100).toFixed(2)}%`;
      // Light the line in the band.
      let cur = null;
      const half = spans.length ? spans[0].offsetHeight / 2 : 8;
      for (const s of spans) { if (s.offsetTop <= y + half) cur = s; else break; }
      const top = cur ? cur.offsetTop : -1;
      if (top !== lineTop) {
        lineTop = top;
        for (const s of spans) s.classList.toggle('now', s.offsetTop === top);
      }
      show();
    }
    function show() {
      const left = Math.max(0, ((1 - st.pos) * words.length) / st.wpm * 60);
      info.textContent = countdown ? `Starting in ${countdown}` : `${st.wpm} wpm · ${Math.floor(left / 60)}:${String(Math.round(left % 60)).padStart(2, '0')} left`;
      playBtn.replaceChildren(ico(st.playing ? 'fa-pause' : 'fa-play'));
      card.classList.toggle('playing', st.playing);
      card.classList.toggle('counting', countdown > 0);
    }
    function frame(t) {
      raf = 0;
      if (!st.playing || isPaused) return;
      const dt = last ? Math.min(0.2, (t - last) / 1000) : 0;
      last = t;
      // Words per second, as the share of the script per second.
      st.pos = Math.min(1, st.pos + (dt * st.wpm) / 60 / words.length);
      place();
      if (st.pos >= 1) { st.playing = false; show(); return; }
      raf = root.requestAnimationFrame(frame);
    }
    function run() { if (!raf && st.playing && !isPaused && root.requestAnimationFrame) { last = 0; raf = root.requestAnimationFrame(frame); } }
    let countTimer = 0;
    function toggle() {
      if (ctx.still) return;
      if (countdown) { clearTimeout(countTimer); countdown = 0; show(); return; }
      if (st.playing) { st.playing = false; show(); return; }
      if (st.pos >= 1) st.pos = 0;
      // A three-second count-in when starting from the top.
      if (st.pos === 0) {
        countdown = 3; show();
        const tick = () => { countdown--; if (countdown > 0) { show(); countTimer = setTimeout(tick, 800); } else { st.playing = true; show(); run(); } };
        countTimer = setTimeout(tick, 800);
        return;
      }
      st.playing = true; show(); run();
    }
    show();
    if (root.requestAnimationFrame) root.requestAnimationFrame(place); else place();
    run();
    return {
      pause(v) { isPaused = v; if (!v) run(); },
      stop() { clearTimeout(countTimer); if (raf && root.cancelAnimationFrame) root.cancelAnimationFrame(raf); raf = 0; },
    };
  });

  // =========================================================== art gallery
  const ART_THEMES = [['paintings', 'Paintings'], ['impressionism', 'Impressionism'], ['landscapes', 'Landscapes'], ['portraits', 'Portraits'],
    ['japan', 'Japanese prints'], ['sea', 'The sea'], ['flowers', 'Flowers'], ['cities', 'Cities'], ['animals', 'Animals'], ['night', 'Night']];
  persistent({
    id: 'art-gallery', name: 'Art gallery', category: 'web', icon: 'fa-solid fa-palette',
    desc: 'A public-domain masterpiece from the Art Institute of Chicago in a museum frame with its title card; a new one every so often, or tap for the next.',
    size: { min: [2, 2], def: [4, 4], max: [16, 6] },
    props: [
      { key: 'theme', label: 'Collection', type: 'select', default: 'impressionism', options: ART_THEMES },
      { key: 'minutes', label: 'New work every (minutes)', type: 'number', default: 30, min: 5, max: 1440 },
      { key: 'frame', label: 'Frame', type: 'select', default: 'gold', options: [['gold', 'Gilded'], ['black', 'Black with mat'], ['white', 'White gallery'], ['none', 'No frame']] },
      { key: 'fit', label: 'Picture', type: 'select', default: 'contain', options: [['contain', 'The whole work'], ['cover', 'Fill the tile']] },
      { key: 'caption', label: 'Title card', type: 'bool', default: true },
    ],
  }, (card, p, tile, ctx) => {
    card.dataset.frame = p.frame;
    card.dataset.fit = p.fit;
    const st = state(`art:${tile.id || 'x'}`, { skip: 0 });
    const img = h('img', 'ag-img');
    img.alt = '';
    const frame = add(h('div', 'ag-frame'), img);
    const wall = add(h('div', 'ag-wall'), frame);
    const cap = h('div', 'ag-cap');
    const msg = h('div', 'ag-msg', 'Hanging the next work…');
    add(card, wall);
    if (p.caption) add(card, cap);
    card.append(msg);
    let shown = '';
    card.addEventListener('click', (e) => { if (ctx.still) return; e.stopPropagation(); st.skip++; card.classList.add('ag-next'); });
    return {
      update(c2) {
        const minutes = Math.max(5, Number(p.minutes) || 30);
        const slot = Math.floor(Date.now() / (minutes * 60000)) + st.skip;
        const f = c2.extra && c2.extra.feed ? c2.extra.feed('artwork', { theme: p.theme, slot, _ttlSec: minutes * 60 }) : null;
        if (!f) return;
        if (!f.ok) { if (!shown) { msg.textContent = 'The gallery is closed for now'; card.classList.add('ag-off'); } card.classList.remove('ag-next'); return; }
        card.classList.remove('ag-off', 'ag-next');
        if (f.image === shown) return;
        shown = f.image;
        msg.textContent = '';
        card.classList.add('ag-swap', 'ag-has');
        img.onload = () => card.classList.remove('ag-swap');
        img.src = f.image;
        cap.replaceChildren(h('span', 'ag-t', f.title), h('span', 'ag-a', [f.artist, f.date].filter(Boolean).join(', ')), h('span', 'ag-s', f.source));
      },
    };
  });

  // ============================================================ speed test
  const SPEED_KEY = 'xe-speed-v1';
  // What a connection is good for, from what was measured.
  function speedUses(v) {
    const grade = (pass, meh) => (pass ? 'ok' : meh ? 'warn' : 'hot');
    return [
      ['Video calls', 'fa-video', grade(v.up >= 4 && v.ping <= 80 && v.jitter <= 30, v.up >= 1.5 && v.ping <= 150), v.jitter >= 0 ? `jitter ${v.jitter} ms` : ''],
      ['4K streaming', 'fa-tv', grade(v.down >= 25, v.down >= 10), `${K.mbitRate(v.down).join(' ')} down`],
      ['Online games', 'fa-gamepad', grade(v.ping <= 40 && v.jitter <= 10 && v.loss === 0, v.ping <= 80 && v.loss < 0.03), `${v.ping} ms latency`],
      ['Big uploads', 'fa-cloud-arrow-up', grade(v.up >= 50, v.up >= 10), `${K.mbitRate(v.up).join(' ')} up`],
    ];
  }
  const band = (v, good, ok) => (v < 0 ? '' : v <= good ? 'ok' : v <= ok ? 'warn' : 'hot');
  W.define({
    id: 'speed-test', name: 'Speed test', category: 'web', icon: 'fa-solid fa-gauge-high',
    desc: 'Download and upload speed, the connection\'s round trip time (the whole request\'s time when the server does not report it), jitter, and how many of ten test requests failed (not packet loss), measured against Cloudflare on a tap or on a schedule, with the trend of the last tests.',
    size: { min: [3, 2], def: [5, 2], max: [12, 6] },
    props: [{ key: 'every', label: 'Test on its own', type: 'select', default: '0', options: [['0', 'Only when tapped'], ['1', 'Every hour'], ['6', 'Every 6 hours'], ['24', 'Once a day']] }],
    render(c, { props: p, extra, tile, preview }) {
      c.classList.add('w-speed');
      const st = state(`speed:${tile && tile.id || 'x'}`, { run: 0, error: '' });
      const saved = store.get(SPEED_KEY, { list: [] });
      saved.list = Array.isArray(saved.list) ? saved.list : [];
      const lastRes = saved.list[saved.list.length - 1] || null;
      const every = Number(p.every) || 0;
      // A scheduled run is named by its time slot, so it happens once per slot.
      if (!preview && !st.run && every && (!lastRes || Date.now() - lastRes.at > every * 3600000)) st.run = Math.floor(Date.now() / (every * 3600000));
      let running = false;
      if (st.run && !preview && extra && extra.feed) {
        const f = extra.feed('speedtest', { run: st.run, _ttlSec: 86400 });
        if (!f) running = true;
        else {
          if (f.ok && (!lastRes || lastRes.at !== f.at)) {
            saved.list.push({ at: f.at, down: f.down, up: f.up, ping: f.ping, jitter: f.jitter, loss: f.loss, server: f.server });
            saved.list = saved.list.slice(-24);
            store.set(SPEED_KEY, saved);
          }
          st.error = f.ok ? '' : f.error || 'no answer';
          st.run = 0;
        }
      }
      const r = saved.list[saved.list.length - 1] || null;
      const ago = r && K.agoText ? K.agoText(r.at) : '';
      add(c, head('SPEED TEST', running ? 'testing…' : r ? [ago, r.server].filter(Boolean).join(' · ') : 'Cloudflare'));
      const go = btn(`pill accent sp-go${running ? ' busy' : ''}`, running ? add(h('span'), ico('fa-spinner fa-spin'), ' Testing') : add(h('span'), ico('fa-play'), r ? ' Test again' : ' Run test'), () => {
        if (running || preview) return;
        st.run = Date.now(); st.error = '';
      });
      if (!r && !running) {
        add(c, add(h('div', 'sp-calm'), add(h('span', 'sp-ic'), ico('fa-gauge-high')), h('span', 'sp-t', 'Measure your connection'),
          h('span', 'sp-sub', st.error ? `The last try failed: ${st.error}` : 'about 15 seconds; uses up to 35 MB'), go));
        return;
      }
      const v = r || { down: -1, up: -1, ping: -1, jitter: -1, loss: -1 };
      add(c, add(h('div', `sp-main${running ? ' dim' : ''}`),
        add(h('div', 'sp-big down'), h('span', 'k', 'DOWN'), add(h('span', 'v'), h('span', 'n', K.mbitRate(v.down)[0]), h('span', 'u', K.mbitRate(v.down)[1]))),
        add(h('div', 'sp-big up'), h('span', 'k', 'UP'), add(h('span', 'v'), h('span', 'n', K.mbitRate(v.up)[0]), h('span', 'u', K.mbitRate(v.up)[1]))),
        add(h('div', 'sp-chips'),
          h('span', `sp-chip ${band(v.ping, 30, 80)}`, `latency ${v.ping >= 0 ? v.ping : '—'} ms`),
          h('span', `sp-chip ${band(v.jitter, 10, 30)}`, `jitter ${v.jitter >= 0 ? v.jitter : '—'} ms`),
          h('span', `sp-chip ${v.loss < 0 ? '' : v.loss === 0 ? 'ok' : v.loss < 0.03 ? 'warn' : 'hot'}`, `failed requests ${v.loss >= 0 ? Math.round(v.loss * 100) : '—'}%`))));
      if ((tile && tile.h || 2) >= 3 && r) {
        // What the line is good for, in columns at least 220 px wide (the
        // style sheet's). Three rows of the grid hold one row of them, so
        // only the first few show there; the history joins from five rows
        // up, or at four when the uses take a single row.
        const rowsHigh = (tile && tile.h) || 2;
        const innerW = (tile && tile.px ? tile.px.width : ((tile && tile.w) || 5) * 157.6 - 14) - 44;
        const cols = Math.max(1, Math.floor((innerW + 12) / 232));
        const every = speedUses(v);
        const uses = rowsHigh === 3 ? every.slice(0, cols) : every;
        const withTrend = rowsHigh >= 5 || (rowsHigh === 4 && uses.length <= cols);
        add(c, add(h('div', 'sp-uses'), ...uses.map(([name, icon, ok, why]) => add(h('div', `sp-use ${ok}`), add(h('span', 'sp-uic'), ico(icon)),
          add(h('span', 'sp-utx'), h('span', 'n', name), h('span', 'w', why)), add(h('span', 'sp-uok'), ico(ok === 'ok' ? 'fa-check' : ok === 'warn' ? 'fa-minus' : 'fa-xmark'))))));
        if (saved.list.length > 1 && withTrend) add(c, add(h('div', 'sp-trend'), spark(saved.list.map((x) => x.down), 'net', 1, true)));
      }
      add(c, add(h('div', 'sp-foot'), h('span', 'sp-err', st.error ? `Last try failed: ${st.error}` : ''), go));
    },
  });

  W._community = { speedUses, parsePage, packPage, energyNow, energyTick, energyAdopt, energyKeyOf, energyFromLedger, coverText, ledger, ledgerNow, coolSample, coolVerdict, fanList, noiseCause, ENERGY_KEY, COOL_KEY, SPEED_KEY };
})(typeof window !== 'undefined' ? window : globalThis);
