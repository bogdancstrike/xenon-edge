// Xenon-Edge: the detail view on the panel.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tap a sensor tile (CPU, GPU, memory, temperatures, network, disks, power,
// fans, or any gauge, graph or number set to a reading) and it opens over
// the page: the value now, a large chart of the last 2 minutes, hour or day
// with its lowest, average and highest and the peak marked, and every
// reading that tile is about as tabs. Tap outside, the ×, swipe down or wait
// a minute and a half to close. Taps on a tile's own buttons and sliders are
// left alone. Settings › Dashboard on the panel › Tap a tile for details.
//
// Every other tile opens full screen instead (panel-focus.js), and the chart
// has a button for that view of a sensor tile too.
'use strict';

(function () {
  const W = window.EdgeWidgets;
  const K = W.kit;
  const board = document.getElementById('board');
  // Which readings a tile is about (the first is shown first).
  const BY_WIDGET = {
    cpu: ['cpu', 'cpuTemp', 'load1', 'cpuPower'], 'cpu-cores': ['cpu', 'cpuTemp'], 'cpu-temp': ['cpuTemp', 'cpu'], temps: ['cpuTemp', 'gpuTemp'],
    gpu: ['gpu', 'gpuTemp', 'vram', 'gpuPower'], 'gpu-detail': ['gpu', 'gpuTemp', 'vram', 'gpuPower'], 'gpu-temp': ['gpuTemp', 'gpu'], vram: ['vram', 'gpu'],
    memory: ['ram', 'swap'], load: ['load1', 'cpu'], 'disk-io': ['diskRead', 'diskWrite'], 'disk-graph': ['diskRead', 'diskWrite'], storage: ['disk'],
    network: ['netRx', 'netTx'], 'net-graph': ['netRx', 'netTx'], fans: ['fan', 'cpuTemp'],
    sparklines: ['cpu', 'gpu', 'ram', 'netRx'], 'multi-stat': ['cpu', 'gpu', 'ram', 'cpuTemp'], 'metric-bars': ['cpu', 'gpu', 'ram', 'vram'], health: ['cpuTemp', 'gpuTemp', 'cpu', 'gpu'],
  };
  // The Power tile shows one source of the owner's choosing: that one first,
  // then the other power readings. A source whose history belongs to the tile
  // (a wall meter, the battery, an estimate with the owner's own figures) is
  // charted from the tile's own two minutes.
  const POWER_FIRST = { auto: 'power', cpu: 'cpuPower', gpu: 'gpuPower', gpus: 'gpusPower', subtotal: 'subtotal', system: 'systemPower' };
  const POWER_ALL = ['cpuPower', 'gpuPower', 'gpusPower', 'subtotal', 'systemPower'];
  const POWER_OWN = { wall: 'Wall meter', battery: 'Battery', system: 'Whole PC, estimated' };
  // Why a reading can be missing for good, in words a person can act on.
  const WHY = {
    cpuPower: 'On most desktops Linux lets only root read the CPU\'s energy counter.',
    power: 'Neither the CPU\'s energy counter nor a graphics card\'s power sensor can be read.',
    subtotal: 'It needs both the CPU\'s energy counter and a graphics card\'s power sensor.',
    gpuPower: 'The graphics card does not report its power.', gpusPower: 'No graphics card reports its power.',
    systemPower: 'An estimate needs the CPU or a graphics card to be readable.',
    fan: 'No fan sensor is exposed to Linux on this computer.', gpuTemp: 'The graphics card does not report its temperature.',
    cpuTemp: 'No CPU temperature sensor was found.',
  };
  const QUALITY = { measured: 'MEASURED', calculated: 'ADDED UP', estimated: 'ESTIMATE' };
  const RANGES = [['2m', '2 min'], ['1h', 'Hour'], ['24h', 'Day']];
  let enabled = true;
  let root = null;
  let cur = null;   // { title, metrics, i, range }
  let idle = 0;

  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };
  const unitOf = (m) => (m.unit === '%' || m.unit === '°C' ? m.unit : m.unit ? ` ${m.unit}` : '');
  const val = (m, v) => (v >= 0 ? `${K.metricValueText(m, v)}${unitOf(m)}` : '—');
  const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  // A reading is a metric id, or the tile's own series: { own, label, short, unit }.
  const metricOf = (r) => (typeof r === 'string' ? K.METRICS[r] : { label: r.label, short: r.short, unit: r.unit, max: null });
  function metricsFor(tile) {
    const def = W.registry[tile.plugin];
    if (!def) return null;
    const p = tile.props || {};
    if (tile.plugin === 'power') {
      const src = p.source || 'auto';
      const first = POWER_FIRST[src];
      const own = POWER_OWN[src] ? [{ own: `power:${tile.id}`, label: POWER_OWN[src], short: 'THIS TILE', unit: 'W', quality: src === 'system' ? 'estimated' : 'measured' }] : [];
      // An estimate with the owner's figures is the tile's own; the shared
      // one (with the stock figures) would show another number.
      const rest = src === 'system' ? POWER_ALL.filter((id) => id !== 'systemPower') : [first, ...POWER_ALL.filter((id) => id !== first)].filter(Boolean);
      return [...own, ...rest].filter((r) => typeof r !== 'string' || K.METRICS[r]);
    }
    if (p.metric && K.METRICS[p.metric]) return [p.metric];
    const list = BY_WIDGET[tile.plugin];
    return list ? list.filter((id) => K.METRICS[id]) : null;
  }
  // Whether a reading has anything to show: a value now or one in its past.
  // Before the first snapshot nothing is known, so nothing is called missing;
  // a tile's own series is the tile's business (it shows its own errors).
  function alive(r) {
    if (typeof r !== 'string') return true;
    const snap = K.latest && K.latest();
    if (!snap) return true;
    return K.measure(r, snap).available || K.history(`m:${r}`).some((v) => v >= 0) || K.historyLong(`m:${r}`).some((v) => v >= 0);
  }
  // The series for a range: values (no gaps) and when the first one was taken.
  function series(id, range) {
    const now = Date.now();
    if (typeof id !== 'string') {
      const a = K.state(id.own, {}).values || [];
      return { vals: a, start: now - (a.length - 1) * 1000, step: 1000 };
    }
    if (range === '2m') {
      const a = K.history(`m:${id}`);
      return { vals: a, start: now - (a.length - 1) * 1000, step: 1000 };
    }
    const all = K.historyLong(`m:${id}`);
    const info = K.longInfo();
    const a = range === '1h' ? all.slice(-360) : all;
    return { vals: a, start: now - (a.length - 1) * info.every, step: info.every };
  }

  function chart(s, m, id) {
    const box = h('div', 'dt-chart');
    const pts = s.vals.map((v, i) => [i, v]).filter(([, v]) => v >= 0);
    if (pts.length < 2) {
      // "Collecting" is only true of a reading that will come. One that this
      // computer does not give says so, and why.
      if (pts.length === 0 && !alive(id)) {
        const none = h('div', 'dt-wait dt-none');
        none.append(h('b', null, 'No reading from this source'), h('span', null, (typeof id === 'string' && WHY[id]) || 'This computer does not report it.'));
        box.append(none);
      } else {
        box.append(h('div', 'dt-wait', 'Collecting readings… this range fills in as the panel runs.'));
      }
      return box;
    }
    const n = Math.max(1, s.vals.length - 1);
    const vs = pts.map(([, v]) => v);
    // Scaled to what happened (with headroom), not to the full range, so a
    // quiet 2% line still shows its shape; the scale's top is labelled.
    const hi = Math.max(...vs);
    const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / e * 2) / 2 * e; };
    const top = Math.min(m.max || Infinity, nice(Math.max(hi * 1.25, m.unit === '%' ? 5 : m.unit === '°C' ? 10 : 0.1))) || 1;
    const X = (i) => (i / n) * 1000;
    const Y = (v) => 300 - (v / top) * 280;
    const svg = sv('svg', { viewBox: '0 0 1000 300', preserveAspectRatio: 'none', class: 'dt-svg' });
    for (const f of [0.25, 0.5, 0.75]) svg.append(sv('line', { x1: 0, x2: 1000, y1: 300 - f * 280, y2: 300 - f * 280, class: 'dt-grid' }));
    const line = pts.map(([i, v]) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    svg.append(sv('polygon', { points: `${X(pts[0][0])},300 ${line} ${X(pts[pts.length - 1][0])},300`, class: 'dt-area' }));
    svg.append(sv('polyline', { points: line, class: 'dt-line' }));
    box.append(svg);
    box.append(h('div', 'dt-scale', val(m, top)));
    // The peak, marked where it happened.
    let pk = pts[0];
    for (const p of pts) if (p[1] > pk[1]) pk = p;
    const mark = h('div', 'dt-peak');
    mark.style.left = `${(X(pk[0]) / 10).toFixed(2)}%`;
    mark.style.top = `${(Y(pk[1]) / 3).toFixed(2)}%`;
    mark.append(h('span', null, `${val(m, pk[1])} · ${hhmm(s.start + pk[0] * s.step)}`));
    const px = X(pk[0]) / 10;
    if (px < 10) mark.classList.add('l'); else if (px > 90) mark.classList.add('r');
    if (Y(pk[1]) < 40) mark.classList.add('low');
    box.append(mark);
    const axis = h('div', 'dt-axis');
    axis.append(h('span', null, hhmm(s.start)), h('span', null, 'now'));
    box.append(axis);
    return box;
  }

  function draw() {
    if (!root || !cur) return;
    const id = cur.metrics[cur.i];
    const m = metricOf(id);
    const own = typeof id !== 'string';
    const s = series(id, cur.range);
    const vs = s.vals.filter((v) => v >= 0);
    const now = own ? s.vals.slice(-1)[0] : K.history(`m:${id}`).slice(-1)[0];
    const snap = K.latest && K.latest();
    const quality = own ? id.quality : snap ? K.measure(id, snap).quality : '';
    const card = h('div', 'dt-card');
    const top = h('div', 'dt-top');
    const title = h('div', 'dt-title');
    title.append(h('span', 'dt-kicker', cur.title), h('span', 'dt-name', m.label));
    // What kind of number this is, in words.
    if (QUALITY[quality]) title.append(h('span', `dt-q dt-q-${quality}`, QUALITY[quality]));
    top.append(title);
    if (cur.metrics.length > 1) {
      const tabs = h('div', 'dt-tabs');
      cur.metrics.forEach((mid, i) => { const b = h('button', `dt-tab${i === cur.i ? ' on' : ''}`, metricOf(mid).short); b.onclick = () => { cur.i = i; touch(); draw(); }; tabs.append(b); });
      top.append(tabs);
    }
    const rg = h('div', 'dt-tabs');
    // A tile's own series is two minutes long: no other range to offer.
    for (const [k, lab] of own ? RANGES.slice(0, 1) : RANGES) { const b = h('button', `dt-tab${cur.range === k ? ' on' : ''}`, lab); b.onclick = () => { cur.range = k; touch(); draw(); }; rg.append(b); }
    const x = h('button', 'dt-x');
    x.setAttribute('aria-label', 'Close');
    x.append(Object.assign(document.createElement('i'), { className: 'fa-solid fa-xmark' }));
    x.onclick = close;
    top.append(rg);
    // The tile itself, full screen (panel-focus.js).
    if (window.EdgeFocus && cur.tileId) {
      const big = h('button', 'dt-x dt-big');
      big.setAttribute('aria-label', 'Show the tile full screen');
      big.append(Object.assign(document.createElement('i'), { className: 'fa-solid fa-expand' }));
      big.onclick = () => { const id = cur.tileId; close(); window.EdgeFocus.open(id); };
      top.append(big);
    }
    top.append(x);
    const stats = h('div', 'dt-stats');
    const big = h('div', 'dt-now');
    big.append(h('span', 'v', now >= 0 ? K.metricValueText(m, now) : '—'), h('span', 'u', unitOf(m).trim()));
    stats.append(big);
    if (vs.length) {
      const avg = vs.reduce((a, b) => a + b, 0) / vs.length;
      for (const [lab, v, cls] of [['Lowest', Math.min(...vs), 'lo'], ['Average', avg, 'avg'], ['Highest', Math.max(...vs), 'hi']]) {
        const b = h('div', `dt-st ${cls}`);
        b.append(h('span', 'l', lab), h('span', 'v', val(m, v)));
        stats.append(b);
      }
    }
    const span = s.vals.length > 1 ? (s.vals.length - 1) * s.step : 0;
    const want = own ? Math.min(90000, span) : cur.range === '2m' ? 120000 : cur.range === '1h' ? 3600000 : 86400000;
    if (span && span < want * 0.9) stats.append(h('div', 'dt-note', `since ${hhmm(s.start)}: the panel keeps readings while it runs`));
    card.append(top, stats, chart(s, m, id));
    card.onclick = (e) => e.stopPropagation();
    root.replaceChildren(card);
  }
  function touch() { idle = Date.now(); }
  function open(tile, metrics) {
    if (!root) {
      root = h('div', 'dt-root');
      root.onclick = close;
      let y0 = null;
      root.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
      root.addEventListener('pointerup', (e) => { if (y0 !== null && e.clientY - y0 > 120) close(); y0 = null; });
      document.body.append(root);
    }
    const def = W.registry[tile.plugin];
    // The tile's own reading always comes first: if this computer does not
    // give it, the view says so and why. The other tabs are only the readings
    // that have something to show.
    cur = { tileId: tile.id, title: (tile.props && tile.props.label) || def.name, metrics: [metrics[0], ...metrics.slice(1).filter(alive)], i: 0, range: '2m' };
    touch();
    draw();
    root.classList.add('show');
  }
  function close() {
    if (!root) return;
    root.classList.remove('show');
    cur = null;
    setTimeout(() => { if (!cur && root) root.replaceChildren(); }, 250);
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) close(); });
  setInterval(() => {
    if (!cur) return;
    if (Date.now() - idle > 90000) close(); else draw();
  }, 1000);

  const INTERACTIVE = 'button, a, input, select, textarea, iframe, [data-slide], [role="button"], [role="slider"], .tappable, .btn, .big-btn, .slider, .toggle';
  if (board && !new URLSearchParams(location.search).has('preview')) {
    board.addEventListener('click', (e) => {
      if (!enabled || e.defaultPrevented) return;
      // A tile is already open full screen: its taps are its own.
      if (window.EdgeFocus && window.EdgeFocus.isOpen()) return;
      if (e.target.closest(INTERACTIVE)) return;
      const el = e.target.closest('[data-tile]');
      if (!el || typeof activePage !== 'function') return;
      // A widget that acts on taps itself keeps them (panel-focus.js).
      if (W.plainTap && !W.plainTap(e, el)) return;
      const page = activePage();
      const tile = page && (page.tiles || []).find((t) => t.id === el.dataset.tile);
      if (!tile) return;
      const resolved = W.resolveTile ? W.resolveTile(tile) : tile;
      const metrics = metricsFor(resolved);
      if (metrics && metrics.length) open(resolved, metrics);
      // Anything that is not a sensor reading opens as itself, full screen.
      else if (window.EdgeFocus) window.EdgeFocus.open(tile.id);
    });
  }
  const apply = (p) => { enabled = !p || p.tapDetails !== false; if (!enabled) close(); };
  if (window.edgeline && window.edgeline.appPrefsGet) {
    window.edgeline.appPrefsGet().then(apply).catch(() => {});
    if (window.edgeline.onAppPrefs) window.edgeline.onAppPrefs(apply);
  }
  window.EdgeDetail = { open, close, metricsFor, alive, isOpen: () => !!cur, current: () => cur };
})();
