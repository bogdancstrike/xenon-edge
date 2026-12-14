// Xenon-Edge: a tile, full screen.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tap a tile (anywhere that is not one of its own buttons or sliders) and it
// grows to fill the panel: the same widget, drawn by the same code, at the
// largest size it supports and magnified to fit, with a rail beside it that
// holds Close and the widget's own choices as filters (a clock's face, a
// chart's range, a list's sort order...). The filters are for this look
// only: closing puts the tile back as it was set up.
//
// Sensor tiles keep their chart (panel-detail.js); the chart has a button
// for this view and this view has one for the chart.
//
// Nothing is drawn twice: the page the dashboard renders is the real page
// with the one tile moved and resized (focusPage), so a plugin's frame, a
// video or a persistent widget keeps its state on the way in and out.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets = root.EdgeWidgets || {};

  // In artboard pixels: the rail beside the tile (under it in portrait).
  const RAIL = 300, RAIL_PORTRAIT = 420;
  const MAX_SCALE = 2;      // past this the tile's own text is poster-sized
  const MAX_FILTERS = 4;    // what the rail has room for
  const CHIP_MAX = 4;       // more choices than this become one stepper

  // ------------------------------------------------------------- layout
  // Where the focused tile goes: its size in cells, how much it is
  // magnified, and where the rail sits. All in artboard pixels.
  W.focusLayout = function focusLayout(page, tile) {
    if (!page || !page.grid || !tile) return null;
    const A = W.artboardOf(page);
    const portrait = !!page._portrait;
    const rail = portrait
      ? { left: A.padX, top: A.h - A.padY - RAIL_PORTRAIT, width: A.w - 2 * A.padX, height: RAIL_PORTRAIT }
      : { left: A.w - A.padX - RAIL, top: A.padY, width: RAIL, height: A.h - 2 * A.padY };
    const box = portrait
      ? { left: A.padX, top: A.padY, width: A.w - 2 * A.padX, height: A.h - 2 * A.padY - RAIL_PORTRAIT - A.gap }
      : { left: A.padX, top: A.padY, width: A.w - 2 * A.padX - RAIL - A.gap, height: A.h - 2 * A.padY };
    const lim = W.sizeLimits(page, tile.plugin);
    const { cols, rows } = page.grid;
    const rect = (w, h2) => W.tileRect(page, { x: 0, y: 0, w, h: h2 });
    const maxW = Math.max(1, Math.min(lim.max[0], cols)), maxH = Math.max(1, Math.min(lim.max[1], rows));
    // How many cells the room holds without shrinking the tile.
    const holdsW = (() => { let v = 1; while (v < maxW && rect(v + 1, 1).width <= box.width) v += 1; return v; })();
    const holdsH = (() => { let v = 1; while (v < maxH && rect(1, v + 1).height <= box.height) v += 1; return v; })();
    // From the size the widget was designed at (or what the room holds, when
    // that is less) up to its largest.
    const lowW = Math.max(1, Math.min(lim.def[0], maxW, holdsW));
    const lowH = Math.max(1, Math.min(lim.def[1], maxH, holdsH));
    const steps = (a, b) => { const out = []; const st = Math.max(1, Math.ceil((b - a) / 24)); for (let v = a; v < b; v += st) out.push(v); out.push(b); return out; };
    const cands = [];
    for (const h2 of steps(lowH, maxH)) {
      for (const w of steps(lowW, maxW)) {
        const r = rect(w, h2);
        const scale = Math.min(box.width / r.width, box.height / r.height, MAX_SCALE);
        cands.push({ w, h: h2, r, scale, area: r.width * r.height * scale * scale });
      }
    }
    // The most of the screen covered; among near-equals the one magnified
    // least, so the widget shows more rather than the same thing larger.
    const top = Math.max(...cands.map((c) => c.area));
    const best = cands.filter((c) => c.area >= top * 0.97).sort((a, b) => a.scale - b.scale || b.area - a.area)[0];
    const width = best.r.width * best.scale, height = best.r.height * best.scale;
    const left = box.left + (box.width - width) / 2, topY = box.top + (box.height - height) / 2;
    return {
      w: best.w, h: best.h, scale: best.scale, portrait,
      nat: best.r,                                        // the tile's own box at 0,0 before it is moved
      rect: { left, top: topY, width, height },           // where it is seen
      dx: left - best.r.left, dy: topY - best.r.top,
      box, rail,
    };
  };

  // ------------------------------------------------------------ filters
  // A widget's own choices, offered as filters: every "pick one" setting
  // that applies right now. { key, label, options: [{ value, label }], value, stepper }
  W.focusFilters = function focusFilters(def, props) {
    const all = W.propsOf(def, props);
    const shown = (p) => !p.when || [].concat(p.when.is).map(String).includes(String(all[p.when.key]));
    const out = [];
    for (const p of (def && def.props) || []) {
      if (out.length >= MAX_FILTERS) break;
      if (p.type !== 'select' || !Array.isArray(p.options) || p.options.length < 2 || !shown(p)) continue;
      const options = p.options.map((o) => (Array.isArray(o) ? { value: o[0], label: String(o[1] == null ? o[0] : o[1]) } : { value: o, label: String(o) }));
      const has = options.some((o) => String(o.value) === String(all[p.key]));
      out.push({ key: p.key, label: p.label || p.key, options, value: has ? all[p.key] : options[0].value, stepper: options.length > CHIP_MAX });
    }
    return out;
  };
  // Makes the filters fit a rail `room` pixels tall: a group of chips that
  // does not fit becomes a stepper (one row), the tallest first. In portrait
  // the rail is a strip, and every group is a stepper.
  const STEPPER_H = 73, LABEL_H = 23, CHIP_H = 56, GROUP_GAP = 14, SWITCH_H = 54, SWITCH_MAX = 6;
  const tall = (f) => (f.stepper ? STEPPER_H : LABEL_H + CHIP_H * (f.one ? f.options.length : Math.ceil(f.options.length / 2)) - 6);
  // The height a list of filter groups takes in the rail (two to a row in portrait).
  const used = (fs, portrait) => {
    if (!fs.length) return 0;
    if (portrait) { const rows = Math.ceil(fs.length / 2); return rows * STEPPER_H + (rows - 1) * GROUP_GAP; }
    return fs.reduce((s, f) => s + tall(f), 0) + GROUP_GAP * (fs.length - 1);
  };
  W.focusFit = function focusFit(filters, room, portrait) {
    const out = filters.map((f) => ({ ...f, one: f.options.some((o) => o.label.length > 12) }));
    if (portrait) return out.map((f) => ({ ...f, stepper: true }));
    while (used(out, false) > room) {
      const big = out.filter((f) => !f.stepper).sort((a, b) => tall(b) - tall(a))[0];
      if (!big) break;
      big.stepper = true;
    }
    return out;
  };
  // The widget's on/off settings that apply right now (a clock's seconds, a
  // tile's history line): switches in the rail, below the filters.
  W.focusSwitches = function focusSwitches(def, props) {
    const all = W.propsOf(def, props);
    const shown = (p) => !p.when || [].concat(p.when.is).map(String).includes(String(all[p.when.key]));
    return ((def && def.props) || [])
      .filter((p) => p.type === 'bool' && p.key && p.key[0] !== '_' && p.key !== 'demo' && shown(p))
      .map((p) => ({ key: p.key, label: p.label || p.key, value: !!all[p.key] }));
  };
  // What the rail shows for a widget: its filters, made to fit, and as many
  // of its switches as the room left takes (filters give way to steppers so
  // that at least two switches show).
  W.focusPlan = function focusPlan(def, props, room, portrait) {
    const selects = W.focusFilters(def, props);
    const bools = W.focusSwitches(def, props);
    const per = portrait ? 3 : 1;   // switches to a row
    const rowsFor = (fs) => Math.floor((room - used(fs, portrait) - (fs.length ? GROUP_GAP : 0) - LABEL_H + 6) / SWITCH_H);
    let filters = W.focusFit(selects, room, portrait);
    const want = Math.min(2, Math.ceil(bools.length / per));
    if (bools.length && !portrait && rowsFor(filters) < want)
      filters = W.focusFit(selects, room - (GROUP_GAP + LABEL_H + SWITCH_H * want), false);
    const n = bools.length ? Math.max(0, Math.min(bools.length, SWITCH_MAX, rowsFor(filters) * per)) : 0;
    return { filters, switches: bools.slice(0, n) };
  };

  // --------------------------------------------------------------- page
  // The page to draw while a tile is focused: the same page, that one tile
  // at 0,0 in its focus size with the filters laid over its settings.
  W.focusPage = function focusPage(page, focus) {
    if (!page || !focus) return page;
    const i = (page.tiles || []).findIndex((t) => t.id === focus.tileId);
    if (i < 0) return page;
    const t = page.tiles[i];
    const layout = W.focusLayout(page, W.resolveTile(t));
    if (!layout) return page;
    const tiles = page.tiles.slice();
    tiles[i] = { ...t, x: 0, y: 0, w: layout.w, h: layout.h, props: { ...(t.props || {}), ...(focus.over || {}) } };
    return { ...page, tiles, _focus: { id: t.id, layout } };
  };

  // =============================================================== panel
  if (typeof document === 'undefined' || !document.getElementById) return;
  const board = document.getElementById('board');
  if (!board || new URLSearchParams(root.location.search).has('preview')) return;

  let enabled = true;
  let cur = null;          // { pageId, tileId, over, from }
  let memo = null;         // { real, key, page }: one page object while nothing changes
  let layer = null, rail = null, railKey = '';
  let shown = null;        // the tile element that is focused now
  let lastTap = 0;

  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => Object.assign(document.createElement('i'), { className: `fa-solid ${name}` });
  const still = () => (root.EdgeA11y ? root.EdgeA11y.reducedMotion() : document.body.classList.contains('reduce-motion'));
  const redraw = () => { if (typeof root.render === 'function') root.render(); };
  const realPage = () => (typeof root.activePage === 'function' ? root.activePage() : null);
  const tf = (from, slot) => `translate(${(from.left - slot.left).toFixed(2)}px, ${(from.top - slot.top).toFixed(2)}px) scale(${(from.width / slot.width).toFixed(4)}, ${(from.height / slot.height).toFixed(4)})`;

  // What the dashboard draws: called by its render and its live tick.
  function page(real) {
    if (!cur) return real;
    const tile = real && real.id === cur.pageId ? (real.tiles || []).find((t) => t.id === cur.tileId) : null;
    // Another page came up, or the tile is gone: the view is over.
    if (!tile || W.panelArranging) { cur = null; memo = null; return real; }
    const key = `${JSON.stringify(cur.over)}|${real.grid.cols}x${real.grid.rows}|${real._portrait ? 'p' : 'l'}`;
    if (!memo || memo.real !== real || memo.key !== key) memo = { real, key, page: W.focusPage(real, cur) };
    return memo.page;
  }

  // After every draw: the tile's place, the rail, and tidying up afterwards.
  function sync(tileEls) {
    const view = cur && memo && memo.page && memo.page._focus ? memo.page._focus : null;
    const el = view && tileEls ? tileEls.get(view.id) : null;
    if (!el) { leave(tileEls); return; }
    const L = view.layout;
    if (shown && shown !== el) clear(shown);
    board.classList.add('focus-on');
    document.body.classList.add('focus-open');
    el.classList.remove('focus-leaving');
    el.classList.add('focused');
    if (cur.from && !still()) {
      // Grow from where the tile was (first, last, invert, play).
      el.style.transition = 'none';
      el.style.transform = tf(cur.from, L.nat);
      void el.offsetWidth;
      el.style.transition = '';
    }
    cur.from = null;
    el.style.transform = `translate(${L.dx.toFixed(2)}px, ${L.dy.toFixed(2)}px) scale(${L.scale.toFixed(4)})`;
    el._focusRect = L.rect;
    shown = el;
    drawRail(L);
  }
  function clear(el) {
    el.classList.remove('focused', 'focus-leaving');
    el.style.transform = '';
    el.style.transition = '';
    el._focusRect = null;
  }
  function leave(tileEls) {
    board.classList.remove('focus-on');
    document.body.classList.remove('focus-open');
    if (layer) layer.classList.remove('show');
    railKey = '';
    const el = shown;
    shown = null;
    if (!el) return;
    const was = el._focusRect;
    const real = realPage();
    const tile = real && el.isConnected && tileEls && tileEls.get(el.dataset.tile) === el ? (real.tiles || []).find((t) => t.id === el.dataset.tile) : null;
    if (!tile || !was || still()) { clear(el); return; }
    // Shrink back into its place, above the tiles that are coming back.
    el.classList.remove('focused');
    el.classList.add('focus-leaving');
    el.style.transition = 'none';
    el.style.transform = tf(was, W.tileRect(real, tile));
    void el.offsetWidth;
    el.style.transition = '';
    el.style.transform = 'none';
    setTimeout(() => { if (shown !== el) clear(el); }, 320);
  }

  // The rail: what this is, Close, and the filters.
  function drawRail(L) {
    const real = realPage();
    const raw = real && (real.tiles || []).find((t) => t.id === cur.tileId);
    if (!raw) return;
    const tile = W.resolveTile(raw);
    const def = W.registry[tile.plugin];
    const props = { ...(tile.props || {}), ...cur.over };
    // Room for the filters: the rail less its padding, heading and buttons.
    const plan = def ? W.focusPlan(def, props, L.rail.height - 36 - 72 - 52 - 32, L.portrait) : { filters: [], switches: [] };
    const filters = plan.filters;
    const chart = root.EdgeDetail && root.EdgeDetail.metricsFor ? root.EdgeDetail.metricsFor({ ...tile, props }) : null;
    if (!layer) {
      layer = h('div', 'fv-layer');
      rail = h('div', 'fv-rail');
      layer.append(rail);
      document.body.append(layer);
    }
    // The layer is the board's twin: same box, same scale.
    layer.classList.toggle('portrait', L.portrait);
    layer.style.left = board.style.left; layer.style.top = board.style.top;
    layer.style.setProperty('--sx', board.style.getPropertyValue('--sx') || '1');
    layer.style.setProperty('--sy', board.style.getPropertyValue('--sy') || '1');
    Object.assign(rail.style, { left: `${L.rail.left}px`, top: `${L.rail.top}px`, width: `${L.rail.width}px`, height: `${L.rail.height}px` });
    const changed = Object.keys(cur.over).length > 0;
    const key = JSON.stringify([tile.plugin, (tile.props && tile.props.label) || '', real.name || '', filters, plan.switches, !!(chart && chart.length), changed, L.portrait]);
    if (key !== railKey) {
      railKey = key;
      const head = h('div', 'fv-head');
      const title = h('div', 'fv-title');
      title.append(h('span', 'fv-kicker', real.name || ''), h('span', 'fv-name', (tile.props && tile.props.label) || (def ? def.name : tile.plugin)));
      const x = h('button', 'fv-x');
      x.setAttribute('aria-label', 'Close');
      x.append(icon('fa-xmark'));
      x.onclick = close;
      head.append(title, x);
      const groups = h('div', 'fv-groups');
      for (const f of filters) {
        const g = h('div', 'fv-group');
        g.append(h('span', 'fv-label', f.label));
        const set = (v) => { cur.over = { ...cur.over, [f.key]: v }; redraw(); };
        const at = Math.max(0, f.options.findIndex((o) => String(o.value) === String(f.value)));
        if (f.stepper) {
          const row = h('div', 'fv-step');
          const move = (d) => set(f.options[(at + d + f.options.length) % f.options.length].value);
          const prev = h('button', 'fv-chip fv-arrow'); prev.setAttribute('aria-label', 'Previous'); prev.append(icon('fa-chevron-left')); prev.onclick = () => move(-1);
          const next = h('button', 'fv-chip fv-arrow'); next.setAttribute('aria-label', 'Next'); next.append(icon('fa-chevron-right')); next.onclick = () => move(1);
          row.append(prev, h('span', 'fv-value', f.options[at].label), next);
          g.append(row);
        } else {
          // Two to a row, or one when a name needs the room.
          const chips = h('div', `fv-chips${f.one ? ' one' : ''}`);
          f.options.forEach((o, i) => {
            const b = h('button', `fv-chip${i === at ? ' on' : ''}`, o.label);
            b.setAttribute('aria-pressed', i === at ? 'true' : 'false');
            b.onclick = () => set(o.value);
            chips.append(b);
          });
          g.append(chips);
        }
        groups.append(g);
      }
      if (plan.switches.length) {
        const g = h('div', 'fv-group fv-switches');
        g.append(h('span', 'fv-label', 'Show'));
        const list = h('div', 'fv-toggles');
        for (const sw of plan.switches) {
          const b = h('button', `fv-chip fv-tog${sw.value ? ' on' : ''}`);
          b.setAttribute('role', 'switch');
          b.setAttribute('aria-checked', sw.value ? 'true' : 'false');
          b.append(Object.assign(document.createElement('i'), { className: sw.value ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle' }), h('span', '', sw.label));
          b.onclick = () => { cur.over = { ...cur.over, [sw.key]: !sw.value }; redraw(); };
          list.append(b);
        }
        g.append(list);
        groups.append(g);
      }
      const foot = h('div', 'fv-foot');
      if (chart && chart.length) {
        const b = h('button', 'fv-btn'); b.append(icon('fa-chart-line'), h('span', '', 'History'));
        b.onclick = () => { const t = { ...tile, props }; close(); root.EdgeDetail.open(t, root.EdgeDetail.metricsFor(t)); };
        foot.append(b);
      }
      if (changed) {
        const b = h('button', 'fv-btn'); b.append(icon('fa-rotate-left'), h('span', '', 'As set up'));
        b.onclick = () => { cur.over = {}; redraw(); };
        foot.append(b);
      }
      rail.replaceChildren(head, groups, foot);
    }
    layer.classList.add('show');
  }

  function open(tileId) {
    if (!enabled || W.panelArranging) return false;
    const real = realPage();
    const tile = real && (real.tiles || []).find((t) => t.id === tileId);
    if (!tile || W.isHiddenTile(tile)) return false;
    if (cur && cur.tileId === tileId && cur.pageId === real.id) return true;
    if (root.EdgeDetail && root.EdgeDetail.isOpen()) root.EdgeDetail.close();
    cur = { pageId: real.id, tileId, over: {}, from: W.tileRect(real, tile) };
    memo = null;
    redraw();
    return !!cur;
  }
  function close() {
    if (!cur) return;
    cur = null; memo = null;
    redraw();
  }

  // ---------------------------------------------------------------- taps
  // Whose tap is it? Many widgets act on a tap themselves: a die rolls, a
  // quote turns, a pad is drawn on. Those listen for it on some element of
  // their own, so every element that asks for clicks (or, below the card,
  // for presses) is remembered here, and a tap that passes through one on
  // its way up is the widget's and opens nothing. No widget has to say so.
  const addListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (this instanceof Element) {
      if (type === 'click') this._tapsClick = true;
      else if (type === 'pointerdown') this._tapsPress = true;
    }
    return addListener.call(this, type, fn, opts);
  };
  const CONTROLS = 'button, a, input, select, textarea, iframe, canvas, video, [data-slide], [role="button"], [role="slider"], [contenteditable], .tappable, .btn, .big-btn, .slider, .toggle';
  let down = null;
  addListener.call(root, 'pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  // True when a tap on this element belongs to the widget: a control, or
  // something between it and the tile that listens.
  W.ownsTap = function ownsTap(target, tileEl) {
    if (!target || !target.closest || target.closest(CONTROLS)) return true;
    for (let n = target; n && n !== tileEl; n = n.parentElement) {
      if (n._tapsClick || typeof n.onclick === 'function') return true;
      if (n._tapsPress && !n.classList.contains('card')) return true;
    }
    return false;
  };
  // True when the tap is nobody's: not the widget's, and a tap rather than a
  // drag or a hold.
  W.plainTap = function plainTap(e, tileEl) {
    if (down && (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14 || Date.now() - down.t > 600)) return false;
    return !W.ownsTap(e.target, tileEl);
  };

  // A tap that reaches the board outside the focused tile closes the view.
  // (A tap on a tile opens it: panel-detail.js decides between the chart
  // and this view, and leaves a tile's own controls alone.)
  board.addEventListener('click', (e) => {
    if (!cur || e.defaultPrevented) return;
    // The path as it was when the tap landed: the tile may have been redrawn
    // since (the tap that opened it does exactly that).
    if (e.composedPath().some((n) => n.classList && n.classList.contains('focused'))) return;
    close();
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) close(); });
  // A plugin's frame keeps its own taps; its kit reports one on plain ground.
  function tap(tileId) {
    const now = Date.now();
    if (now - lastTap < 400) return;
    lastTap = now;
    if (!cur) open(tileId);
  }

  const apply = (p) => { enabled = !p || p.tapDetails !== false; if (!enabled) close(); };
  if (root.edgeline && root.edgeline.appPrefsGet) {
    root.edgeline.appPrefsGet().then(apply).catch(() => {});
    if (root.edgeline.onAppPrefs) root.edgeline.onAppPrefs(apply);
  }
  root.EdgeFocus = { open, close, tap, page, sync, isOpen: () => !!cur, enabled: () => enabled, current: () => (cur ? { tileId: cur.tileId, pageId: cur.pageId, over: { ...cur.over } } : null) };
})(typeof window !== 'undefined' ? window : globalThis);
