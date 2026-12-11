// EdgeLine: renders a page of widgets on the 2560 x 720 artboard.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Used by the panel window and by the editor's live preview, so what the
// editor shows is what the panel shows.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const { h } = W.kit;

  W.ARTBOARD = { w: 2560, h: 720, padX: 26, padY: 22, gap: 14 };

  // Swatches for pickers; the full token sets live in widgets.css.
  W.SKINS = [
    { id: 'night', label: 'Night', bg: '#07080A', card: '#101216', text: '#E8EAED', accent: '#FF5B1E' },
    { id: 'ember', label: 'Ember', bg: '#120B08', card: '#1E1410', text: '#F3E7DF', accent: '#FF8A3D' },
    { id: 'ocean', label: 'Ocean', bg: '#06101A', card: '#0D1B2A', text: '#E3EEF7', accent: '#3FB5FF' },
    { id: 'neon', label: 'Neon', bg: '#0B0614', card: '#160D26', text: '#F1E9FF', accent: '#C04BFF' },
    { id: 'oled', label: 'OLED', bg: '#000000', card: '#000000', text: '#FFFFFF', accent: '#FFFFFF' },
    { id: 'midnight', label: 'Midnight', bg: '#000000', card: '#0A0606', text: '#7A4A44', accent: '#8C3B2E' },
    { id: 'daylight', label: 'Daylight', bg: '#F1EDE6', card: '#FFFCF7', text: '#2A2622', accent: '#D45C7C' },
    { id: 'porcelain', label: 'Porcelain', bg: '#A89878', card: '#BCAE90', text: '#221F1C', accent: '#8F3A53' },
    { id: 'sage', label: 'Sage', bg: '#6F9066', card: '#86A67C', text: '#161B17', accent: '#793146' },
    { id: 'custom', label: 'Custom', bg: '#07080A', card: '#101216', text: '#E8EAED', accent: '#FF5B1E' },
  ];

  function mix(a, b, t) {
    const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
    return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  }
  const HEX = /^#[0-9a-fA-F]{6}$/;

  // The custom skin's four colours expand into the whole token set.
  function customTokens(c) {
    const bg = HEX.test(c.bg) ? c.bg : '#07080A';
    const card = HEX.test(c.card) ? c.card : '#101216';
    const text = HEX.test(c.text) ? c.text : '#E8EAED';
    const accent = HEX.test(c.accent) ? c.accent : '#FF5B1E';
    return {
      '--bg': bg, '--card': card, '--text': text, '--accent': accent,
      '--line': mix(card, text, 0.12), '--kicker': mix(text, card, 0.4), '--text2': mix(text, card, 0.25),
      '--item': mix(card, text, 0.05), '--item-edge': mix(card, text, 0.25), '--track': mix(card, text, 0.12),
      '--btn-line': mix(card, text, 0.2), '--spark2': mix(accent, text, 0.45), '--app': accent,
      '--media-fill': mix(text, card, 0.3), '--art': mix(card, text, 0.08), '--power-line': accent,
    };
  }

  W.applySkin = function applySkin(el, page) {
    const skin = (page && page.skin) || 'night';
    const known = W.SKINS.some((s) => s.id === skin);
    el.dataset.theme = known ? skin : 'night';
    const tokens = skin === 'custom' ? customTokens((page && page.colors) || {}) : null;
    for (const k of Object.keys(customTokens({}))) el.style.removeProperty(k);
    if (tokens) for (const [k, v] of Object.entries(tokens)) el.style.setProperty(k, v);
  };

  // Tiles saved before a feature became a plugin (or from older templates)
  // name a widget id that no longer exists. Each maps to the plugin that
  // replaced it, with settings that give the same view.
  W.LEGACY = {
    'discord-voice': ['plugin:dev.edgeline.discord', { priority: 'call' }],
    'discord-status': ['plugin:dev.edgeline.discord', { style: 'compact' }],
    'ai-usage': ['plugin:dev.edgeline.codenotch', { layout: 'auto' }],
    'ai-sessions': ['plugin:dev.edgeline.codenotch', { layout: 'cards' }],
    'ai-approvals': ['plugin:dev.edgeline.codenotch', { layout: 'cards' }],
    'codenotch': ['plugin:dev.edgeline.codenotch', { layout: 'auto' }],
  };
  W.resolveTile = function resolveTile(tile) {
    if (!tile || W.registry[tile.plugin]) return tile;
    const to = W.LEGACY[tile.plugin];
    if (!to || !W.registry[to[0]]) return tile;
    return { ...tile, plugin: to[0], props: { ...to[1], ...(tile.props || {}) } };
  };
  // Rewrites legacy tiles in a pages document in place; the number changed.
  W.migrateDoc = function migrateDoc(doc) {
    let n = 0;
    for (const page of (doc && doc.pages) || []) {
      page.tiles = (page.tiles || []).map((t) => { const r = W.resolveTile(t); if (r !== t) n++; return r; });
    }
    return n;
  };

  function renderTileInto(tileEl, rawTile, ctx) {
    const tile = W.resolveTile(rawTile);
    const def = W.registry[tile.plugin];
    const card = h('div', 'card');
    if (!def) {
      W.placeholder(card, tile.plugin);
    } else {
      try {
        def.render(card, {
          ...ctx,
          tile: { id: tile.id, w: tile.w, h: tile.h, px: ctx.page ? W.tileRect(ctx.page, tile) : null },
          props: W.propsOf(def, tile.props),
          act: (kind, payload) => ctx.act(kind, payload, tile),
          rerender: () => renderTileInto(tileEl, rawTile, ctx),
        });
      } catch (err) {
        card.replaceChildren(h('div', 'none', def.name), h('div', 'why', `could not draw: ${err.message}`));
      }
    }
    personalise(card, tile.props || {});
    tileEl.replaceChildren(card);
  }

  // Per-tile looks (the editor's Personalization section): colours, opacity,
  // corners and border, as _-prefixed props so no widget setting collides.
  function personalise(card, p) {
    const hex = (v) => typeof v === 'string' && HEX.test(v);
    if (hex(p._bg)) card.style.setProperty('--card', p._bg);
    if (hex(p._accent)) { card.style.setProperty('--accent', p._accent); card.style.setProperty('--spark2', p._accent); card.style.setProperty('--power-line', p._accent); }
    if (hex(p._text)) {
      card.style.setProperty('--text', p._text);
      card.style.setProperty('--text2', p._text);
      card.style.setProperty('--kicker', `color-mix(in srgb, ${p._text} 62%, transparent)`);
    }
    if (typeof p._opacity === 'number' && p._opacity < 100) {
      card.style.background = `color-mix(in srgb, var(--card) ${Math.max(0, p._opacity)}%, transparent)`;
    }
    if (typeof p._radius === 'number') card.style.borderRadius = `${Math.max(0, Math.min(60, p._radius))}px`;
    if (p._border === false) card.style.borderColor = 'transparent';
  }

  // Lays the page out on the board and renders every tile. Returns the tile
  // elements by id so the caller can re-render live ones between ticks.
  W.renderPage = function renderPage(board, page, ctx) {
    const grid = (page && page.grid) || { cols: 16, rows: 6 };
    board.classList.toggle('canvas', W.isCanvas(page));
    board.style.gridTemplateColumns = `repeat(${grid.cols}, minmax(0, 1fr))`;
    board.style.gridTemplateRows = `repeat(${grid.rows}, minmax(0, 1fr))`;
    // Tile elements are kept between renders (never moved in the DOM), so a
    // plugin's iframe survives the redraw; z-index carries the layer order.
    const prev = board._tileEls || new Map();
    const els = new Map();
    ((page && page.tiles) || []).forEach((t, i) => {
      let el = prev.get(t.id);
      if (!el || el.parentNode !== board) {
        el = h('div', 'tile');
        el.dataset.tile = t.id;
        board.append(el);
      }
      el.style.gridColumn = `${t.x + 1} / span ${t.w}`;
      el.style.gridRow = `${t.y + 1} / span ${t.h}`;
      el.style.zIndex = String(i + 1);
      const def = W.registry[t.plugin];
      const c = { ...ctx, page };
      if (def && def.persistent) {
        def.sync(el, t, c);
      } else {
        if (el._unmount) el._unmount();
        renderTileInto(el, t, c);
      }
      els.set(t.id, el);
    });
    for (const [id, el] of prev) {
      if (!els.has(id)) { if (el._unmount) el._unmount(); el.remove(); }
    }
    for (const kid of [...board.children]) if (!els.has(kid.dataset.tile)) kid.remove();
    board._tileEls = els;
    return els;
  };
  W.personalise = personalise;
  W.renderTile = renderTileInto;

  // The fastest refresh any tile on the page asks for (a running stopwatch).
  W.liveInterval = function liveInterval(page) {
    let ms = 0;
    for (const t of (page && page.tiles) || []) {
      const d = W.registry[W.resolveTile(t).plugin];
      if (d && d.live && (!ms || d.live < ms)) ms = d.live;
    }
    return ms;
  };

  W.pageNeeds = function pageNeeds(page) {
    const needs = {};
    for (const t of (page && page.tiles) || []) Object.assign(needs, (W.registry[W.resolveTile(t).plugin] || {}).needs || {});
    return needs;
  };

  // ------------------------------------------------------- grid and canvas
  //
  // A grid page tiles its widgets on cells (16 x 6 by default) with gutters.
  // A canvas page places them freely on an 8 px lattice over the whole
  // 2560 x 720 panel: no gutters, tiles may overlap, later tiles on top.

  W.CANVAS = { cols: 320, rows: 90, unit: 8 };
  W.isCanvas = (page) => !!page && page.layout === 'canvas';

  // A rect in artboard pixels for a tile on a page of either layout.
  W.tileRect = function tileRect(page, t) {
    if (W.isCanvas(page)) {
      const u = W.CANVAS.unit;
      return { left: t.x * u, top: t.y * u, width: t.w * u, height: t.h * u };
    }
    const A = W.ARTBOARD;
    const { cols, rows } = page.grid;
    const cw = (A.w - 2 * A.padX - (cols - 1) * A.gap) / cols;
    const ch = (A.h - 2 * A.padY - (rows - 1) * A.gap) / rows;
    return {
      left: A.padX + t.x * (cw + A.gap), top: A.padY + t.y * (ch + A.gap),
      width: t.w * cw + (t.w - 1) * A.gap, height: t.h * ch + (t.h - 1) * A.gap,
    };
  };

  // A widget's size limits in the page's own units. Widgets declare theirs
  // in cells of the default grid; on a canvas that becomes lattice units.
  W.sizeLimits = function sizeLimits(page, plugin) {
    const d = W.registry[plugin];
    const lim = d ? d.size : { min: [1, 1], def: [4, 2], max: [16, 6] };
    if (!W.isCanvas(page)) return lim;
    const ref = { grid: { cols: 16, rows: 6 } };
    const conv = ([w, h2]) => {
      const r = W.tileRect(ref, { x: 0, y: 0, w, h: h2 });
      return [Math.round(r.width / W.CANVAS.unit), Math.round(r.height / W.CANVAS.unit)];
    };
    const min = conv(lim.min).map((v) => Math.max(6, Math.round(v * 0.75)));
    return { min, def: conv(lim.def), max: [W.CANVAS.cols, W.CANVAS.rows] };
  };

  // Where a w x h tile fits on a page, scanning row by row; null when full.
  // A canvas keeps a small margin around other tiles and, being free to
  // layer, always finds somewhere: when nothing is free it cascades.
  W.findSpot = function findSpot(page, w, h2, skipId) {
    const { cols, rows } = page.grid;
    const canvas = W.isCanvas(page);
    const m = canvas ? 2 : 0;
    const step = canvas ? 2 : 1;
    const busy = (x, y) => page.tiles.some((t) => t.id !== skipId && x < t.x + t.w + m && x + w + m > t.x && y < t.y + t.h + m && y + h2 + m > t.y);
    const start = canvas ? 3 : 0;
    for (let y = start; y + h2 + start <= rows; y += step)
      for (let x = start; x + w + start <= cols; x += step)
        if (!busy(x, y)) return { x, y };
    if (!canvas || w > cols || h2 > rows) return null;
    const n = page.tiles.length % 8;
    return { x: Math.min(cols - w, 12 + n * 6), y: Math.min(rows - h2, 6 + n * 4) };
  };

  // True when cand would leave the page or (on a grid) cover another tile.
  W.overlaps = function overlaps(page, cand) {
    if (cand.x < 0 || cand.y < 0 || cand.x + cand.w > page.grid.cols || cand.y + cand.h > page.grid.rows) return true;
    if (W.isCanvas(page)) return false;
    return page.tiles.some((t) => t.id !== cand.id && cand.x < t.x + t.w && cand.x + cand.w > t.x
      && cand.y < t.y + t.h && cand.y + cand.h > t.y);
  };

  // Converts a page between layouts, keeping each tile where it was on the
  // glass as nearly as the target allows. To a grid, tiles that now collide
  // move to the next free cells, and any with no room left are returned in
  // dropped (the caller decides whether to go ahead).
  W.convertPage = function convertPage(page, layout, grid) {
    const out = JSON.parse(JSON.stringify(page));
    if (layout === 'canvas') {
      const u = W.CANVAS.unit;
      out.layout = 'canvas';
      out.grid = { cols: W.CANVAS.cols, rows: W.CANVAS.rows };
      out.tiles = page.tiles.map((t) => {
        const r = W.tileRect(page, t);
        return { ...t, x: Math.round(r.left / u), y: Math.round(r.top / u), w: Math.round(r.width / u), h: Math.round(r.height / u) };
      });
      return { page: out, dropped: [] };
    }
    const g = grid || { cols: 16, rows: 6 };
    out.layout = 'grid';
    out.grid = g;
    out.tiles = [];
    const dropped = [];
    const A = W.ARTBOARD;
    const cw = (A.w - 2 * A.padX - (g.cols - 1) * A.gap) / g.cols + A.gap;
    const ch = (A.h - 2 * A.padY - (g.rows - 1) * A.gap) / g.rows + A.gap;
    for (const t of page.tiles) {
      const r = W.tileRect(page, t);
      const lim = W.sizeLimits(out, t.plugin);
      const w = Math.max(lim.min[0], Math.min(g.cols, Math.round((r.width + A.gap) / cw)));
      const h2 = Math.max(lim.min[1], Math.min(g.rows, Math.round((r.height + A.gap) / ch)));
      const x = Math.max(0, Math.min(g.cols - w, Math.round((r.left - A.padX) / cw)));
      const y = Math.max(0, Math.min(g.rows - h2, Math.round((r.top - A.padY) / ch)));
      let cand = { ...t, x, y, w, h: h2 };
      if (W.overlaps(out, cand)) {
        const spot = W.findSpot(out, w, h2) || W.findSpot(out, lim.min[0], lim.min[1]);
        if (!spot) { dropped.push(t); continue; }
        const fits = W.findSpot(out, w, h2);
        cand = fits ? { ...cand, ...fits } : { ...cand, ...spot, w: lim.min[0], h: lim.min[1] };
      }
      out.tiles.push(cand);
    }
    return { page: out, dropped };
  };

  // ---------------------------------------------------------- the gallery

  const T = (plugin, x, y, w, h2, props) => ({ plugin, x, y, w, h: h2, props: props || {} });
  W.TEMPLATES = [
    { id: 'command-center', name: 'Command Center', skin: 'night', desc: 'System and media overview.', tiles: [
      T('clock', 0, 0, 4, 3), T('cpu', 4, 0, 4, 2), T('gpu', 8, 0, 4, 2), T('notifications', 12, 0, 4, 6),
      T('memory', 4, 2, 4, 2), T('network', 8, 2, 4, 2), T('now-playing', 0, 3, 4, 3),
      T('power', 4, 4, 4, 2), T('storage', 8, 4, 4, 2)] },
    { id: 'system-monitor', name: 'System Monitor', skin: 'ocean', desc: 'Every sensor, dense.', tiles: [
      T('cpu', 0, 0, 5, 2), T('cpu-cores', 5, 0, 6, 2), T('gpu', 11, 0, 5, 2),
      T('memory', 0, 2, 3, 2, { style: 'ring' }), T('cpu-temp', 3, 2, 2, 2), T('gpu-temp', 5, 2, 2, 2),
      T('load', 7, 2, 3, 2), T('disk-io', 10, 2, 3, 2), T('network', 13, 2, 3, 2),
      T('processes', 0, 4, 5, 2, { count: 3 }), T('storage', 5, 4, 4, 2), T('power', 9, 4, 4, 2), T('failed-units', 13, 4, 3, 2)] },
    { id: 'media-music', name: 'Media & Music', skin: 'ember', desc: 'Now playing, big.', tiles: [
      T('now-playing', 0, 0, 10, 4), T('clock', 10, 0, 6, 3, { uptime: false }), T('weather', 10, 3, 6, 3),
      T('media-controls', 0, 4, 5, 2), T('notifications', 5, 4, 5, 2, { clear: false })] },
    { id: 'gaming', name: 'Gaming', skin: 'neon', desc: 'GPU and CPU, Discord voice, Steam.', tiles: [
      T('gpu', 0, 0, 4, 3), T('cpu', 4, 0, 4, 3), T('plugin:dev.edgeline.discord', 8, 0, 4, 6), T('steam-library', 12, 0, 4, 4),
      T('gpu-temp', 0, 3, 2, 3), T('cpu-temp', 2, 3, 2, 3), T('memory', 4, 3, 4, 3, { style: 'ring' }),
      T('clock', 12, 4, 4, 2, { date: false, uptime: false, label: '' })] },
    { id: 'streaming', name: 'Streaming', skin: 'neon', desc: 'Upload, encoder load, stream timer.', tiles: [
      T('obs-control', 0, 0, 6, 4), T('clock', 6, 0, 4, 2, { uptime: false, date: false }),
      T('graph', 10, 0, 6, 2, { metric: 'netTx', label: 'Upload' }),
      T('cpu', 6, 2, 5, 2), T('gpu', 11, 2, 5, 2),
      T('plugin:dev.edgeline.discord', 0, 4, 6, 2), T('now-playing', 6, 4, 6, 2), T('stopwatch', 12, 4, 4, 2)] },
    { id: 'coding-ai', name: 'Coding & AI', skin: 'night', desc: 'Codenotch: AI allowances, live sessions with auto-continue, and the machine.', tiles: [
      T('plugin:dev.edgeline.codenotch', 0, 0, 16, 4, { layout: 'board' }),
      T('plugin:dev.edgeline.codenotch', 0, 4, 4, 2, { layout: 'single', provider: 'busiest', showWidgets: false }),
      T('cpu', 4, 4, 4, 2), T('memory', 8, 4, 4, 2), T('clock', 12, 4, 4, 2, { uptime: false })] },
    { id: 'productivity', name: 'Productivity', skin: 'daylight', desc: 'Tasks, calendar, focus timer.', tiles: [
      T('clock', 0, 0, 4, 3, { uptime: false }), T('calendar', 0, 3, 4, 3), T('plugin:dev.edgeline.notes', 4, 0, 5, 6, { view: 'tasks' }),
      T('pomodoro', 9, 0, 3, 3), T('weather', 12, 0, 4, 3), T('countdown', 9, 3, 3, 3),
      T('plugin:dev.edgeline.notes', 12, 3, 4, 3, { view: 'board' })] },
    { id: 'planner', name: 'Planner', skin: 'daylight', desc: 'To-do lists, notes and a sticky-note board.', tiles: [
      T('plugin:dev.edgeline.notes', 0, 0, 6, 6, { view: 'tasks', sort: 'due' }),
      T('plugin:dev.edgeline.notes', 6, 0, 6, 6, { view: 'board' }),
      T('clock', 12, 0, 4, 2, { uptime: false }), T('plugin:dev.edgeline.notes', 12, 2, 4, 4, { view: 'notes' })] },
    { id: 'discord-focus', name: 'Discord Focus', skin: 'night', desc: 'Voice channel front and centre.', tiles: [
      T('plugin:dev.edgeline.discord', 0, 0, 12, 6, { priority: 'call' }),
      T('notifications', 12, 0, 4, 6)] },
    { id: 'macro-deck', name: 'Macro Deck', skin: 'ocean', desc: 'Launch buttons, media and brightness.', tiles: [
      T('launcher', 0, 0, 12, 4), T('profiles', 12, 0, 4, 3), T('page-switcher', 12, 3, 4, 1),
      T('media-controls', 0, 4, 6, 2), T('brightness', 6, 4, 6, 2), T('desktop-button', 12, 4, 4, 2)] },
    { id: 'minimal-clock', name: 'Minimal Clock', skin: 'oled', desc: 'Just the time.', tiles: [
      T('clock', 3, 1, 10, 4, { label: '', uptime: false })] },
    { id: 'ambient', name: 'Ambient', skin: 'ember', desc: 'A picture, the time and the weather.', tiles: [
      T('image', 0, 0, 10, 6), T('clock', 10, 0, 6, 3, { uptime: false, label: '' }), T('weather', 10, 3, 6, 3)] },
    { id: 'night', name: 'Night', skin: 'midnight', desc: 'Dim, large clock, a dimmer at hand.', tiles: [
      T('clock', 0, 0, 10, 6, { seconds: false, uptime: false, label: '' }), T('date', 10, 0, 6, 3),
      T('brightness', 10, 3, 6, 3, { step: 5 })] },
    { id: 'classic-system', name: 'Classic System', skin: 'night', desc: 'The original system page.', tiles: [
      T('clock', 0, 0, 4, 4), T('cpu', 4, 0, 4, 2), T('gpu', 8, 0, 4, 2), T('notifications', 12, 0, 4, 6),
      T('memory', 4, 2, 3, 2), T('disk-io', 7, 2, 2, 2), T('network', 9, 2, 3, 2),
      T('now-playing', 0, 4, 7, 2), T('power', 7, 4, 5, 2)] },
    { id: 'classic-media', name: 'Classic Media', skin: 'night', desc: 'The original media page.', tiles: [
      T('clock', 0, 0, 4, 4), T('now-playing', 4, 0, 8, 4), T('notifications', 12, 0, 4, 6),
      T('memory', 0, 4, 4, 2), T('network', 4, 4, 4, 2), T('power', 8, 4, 4, 2)] },
  ];

  // A template as a fresh page of the user's own (pages spec: templates are
  // read-only; adding one copies it).
  W.pageFromTemplate = function pageFromTemplate(tpl, takenIds) {
    let id = tpl.id;
    for (let n = 2; takenIds.includes(id); n++) id = `${tpl.id}-${n}`;
    return {
      id, name: tpl.name, skin: tpl.skin, orientation: 'landscape', grid: { cols: 16, rows: 6 }, inputLock: null,
      tiles: tpl.tiles.map((t, i) => ({ id: `${t.plugin.replace(/^plugin:(?:[a-z0-9-]+\.)*/, '').slice(0, 26)}-${i + 1}`, plugin: t.plugin, x: t.x, y: t.y, w: t.w, h: t.h,
        props: JSON.parse(JSON.stringify(t.props || {})) })),
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
