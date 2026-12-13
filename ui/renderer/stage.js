// EdgeLine: renders a page of widgets on the 2560 x 720 artboard.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Used by the panel window and by the editor's live preview, so what the
// editor shows is what the panel shows.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const { h } = W.kit;
  const HEX = /^#[0-9a-fA-F]{6}$/;

  W.ARTBOARD = { w: 2560, h: 720, padX: 26, padY: 22, gap: 14 };
  // The Edge turned a quarter (Settings › Displays › Orientation): the same
  // panel, tall. Cells keep their shape, so a page's grid is simply turned.
  W.PORTRAIT = { w: 720, h: 2560, padX: 22, padY: 26, gap: 14 };
  // Pages are stored landscape; a portrait view of one carries _portrait.
  W.artboardOf = (page) => (page && page._portrait ? W.PORTRAIT : W.ARTBOARD);

  // Swatches for pickers; the full token sets live in widgets.css.
  W.SKINS = [
    { id: 'night', label: 'Night', bg: '#07080A', card: '#101216', text: '#E8EAED', accent: '#FF5B1E' },
    { id: 'ember', label: 'Ember', bg: '#120B08', card: '#1E1410', text: '#F3E7DF', accent: '#FF8A3D' },
    { id: 'ocean', label: 'Ocean', bg: '#06101A', card: '#0D1B2A', text: '#E3EEF7', accent: '#3FB5FF' },
    { id: 'neon', label: 'Neon', bg: '#0B0614', card: '#160D26', text: '#F1E9FF', accent: '#C04BFF' },
    { id: 'oled', label: 'OLED', bg: '#000000', card: '#000000', text: '#FFFFFF', accent: '#FFFFFF' },
    { id: 'midnight', label: 'Midnight', bg: '#000000', card: '#0A0606', text: '#7A4A44', accent: '#8C3B2E' },
    { id: 'daylight', label: 'Daylight', bg: '#F1EDE6', card: '#FFFCF7', text: '#2A2622', accent: '#B84F6B' },
    { id: 'porcelain', label: 'Porcelain', bg: '#A89878', card: '#BCAE90', text: '#221F1C', accent: '#8F3A53' },
    { id: 'sage', label: 'Sage', bg: '#6F9066', card: '#86A67C', text: '#161B17', accent: '#793146' },
    // Seed-only skins (M3): the palette engine derives every other token.
    { id: 'paper', label: 'Paper', light: true, seeded: true, bg: '#ECEEF1', card: '#FFFFFF', text: '#1B1F24', accent: '#2563EB' },
    { id: 'linen', label: 'Linen', light: true, seeded: true, bg: '#EFE7DA', card: '#FAF5EC', text: '#2B241C', accent: '#B4532A' },
    { id: 'mint', label: 'Mint', light: true, seeded: true, bg: '#DDEEE6', card: '#F3FAF6', text: '#12261D', accent: '#0F8A5F' },
    { id: 'sky', label: 'Sky', light: true, seeded: true, bg: '#DCE9F7', card: '#F4F8FD', text: '#0F2238', accent: '#1D6FD6' },
    { id: 'lavender', label: 'Lavender', light: true, seeded: true, bg: '#E6E1F3', card: '#F7F4FD', text: '#221A36', accent: '#7444D4' },
    { id: 'peach', label: 'Peach', light: true, seeded: true, bg: '#F6E2D6', card: '#FFF5EE', text: '#2E1D14', accent: '#E0532F' },
    { id: 'forest', label: 'Forest', seeded: true, bg: '#07110C', card: '#0E1C15', text: '#E3F0E8', accent: '#3DDC84' },
    { id: 'slate', label: 'Slate', seeded: true, bg: '#0E1116', card: '#181C23', text: '#E6E9EF', accent: '#8AB4F8' },
    { id: 'rose', label: 'Rose', seeded: true, bg: '#14080C', card: '#22101A', text: '#F7E6EC', accent: '#FF5C8A' },
    { id: 'cyber', label: 'Cyber', seeded: true, bg: '#05090D', card: '#0B141B', text: '#DFF7FA', accent: '#00E5D0' },
    { id: 'mocha', label: 'Mocha', seeded: true, bg: '#15100D', card: '#211A15', text: '#EFE3D7', accent: '#D9A066' },
    { id: 'fjord', label: 'Fjord', seeded: true, bg: '#232A35', card: '#2E3643', text: '#ECEFF4', accent: '#88C0D0' },
    { id: 'grape', label: 'Grape', seeded: true, bg: '#1A1626', card: '#262036', text: '#F2EEFA', accent: '#BD93F9' },
    { id: 'terminal', label: 'Terminal', seeded: true, bg: '#000000', card: '#061006', text: '#B6F5B6', accent: '#33FF66' },
    { id: 'gold', label: 'Gold', seeded: true, bg: '#0C0B08', card: '#17150F', text: '#F4EEDC', accent: '#E8B931' },
    { id: 'custom', label: 'Custom', bg: '#07080A', card: '#101216', text: '#E8EAED', accent: '#FF5B1E' },
  ];
  for (const sk of W.SKINS) if (['daylight', 'porcelain', 'sage'].includes(sk.id)) sk.light = true;

  const PAL = root.EdgePalette || (typeof require === 'function' ? require('./palette.js') : null);
  const TOKEN_KEYS = Object.keys(PAL.deriveTokens({}));

  // A seeded or custom skin's tokens; hand-tuned skins live in dashboard.css.
  W.skinTokens = function skinTokens(page) {
    const id = (page && page.skin) || 'night';
    if (id === 'custom') return PAL.deriveTokens((page && page.colors) || {});
    const sk = W.SKINS.find((x) => x.id === id);
    return sk && sk.seeded ? PAL.deriveTokens(sk) : null;
  };

  W.applySkin = function applySkin(el, page) {
    const skin = (page && page.skin) || 'night';
    const known = W.SKINS.some((s) => s.id === skin);
    el.dataset.theme = known ? skin : 'night';
    const tokens = known ? W.skinTokens(page) : null;
    for (const k of TOKEN_KEYS) el.style.removeProperty(k);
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

  // What a widget is told about its tile. On a canvas or a portrait page the
  // cell counts are the landscape-grid equivalent of its size in pixels.
  function tileInfo(tile, page) {
    const px = page ? W.tileRect(page, tile) : null;
    if (px && (page._portrait || W.isCanvas(page))) {
      const e = W.equivCells(px);
      return { id: tile.id, w: e.w, h: e.h, px, portrait: !!page._portrait };
    }
    return { id: tile.id, w: tile.w, h: tile.h, px };
  }
  W.tileInfo = tileInfo;

  function renderTileInto(tileEl, rawTile, ctx) {
    const tile = W.resolveTile(rawTile);
    const def = W.registry[tile.plugin];
    const card = h('div', 'card');
    if (def && def.icon) card.dataset.icon = def.icon;
    if (!def) {
      W.placeholder(card, tile.plugin);
    } else {
      try {
        def.render(card, {
          ...ctx,
          tile: tileInfo(tile, ctx.page),
          props: W.propsOf(def, tile.props),
          act: (kind, payload) => ctx.act(kind, payload, tile),
          rerender: () => renderTileInto(tileEl, rawTile, ctx),
        });
      } catch (err) {
        card.replaceChildren(h('div', 'none', def.name), h('div', 'why', `could not draw: ${err.message}`));
      }
    }
    personalise(card, tile.props || {});
    applyAlert(card, tile);
    // Lists that fill their tile know how many rows they hold, so each row
    // can grow (and its text with it) into the room the tile has.
    for (const l of card.querySelectorAll('.ds-list:not(.compact)')) l.style.setProperty('--n', String(Math.max(1, l.childElementCount)));
    for (const l of card.querySelectorAll('.w-kv .kv')) l.style.setProperty('--n', String(Math.max(1, Math.ceil(l.childElementCount / 2))));
    const rowCount = card.querySelectorAll(':scope > .mrow, :scope > .erow, :scope > .prow').length;
    if (rowCount) card.style.setProperty('--rows', String(rowCount));
    for (const l of card.querySelectorAll('.w-todo .items, .w-health .units, .xb-list, .fn-bl-list, .aid-list:not(.two)')) l.style.setProperty('--n', String(Math.max(1, l.childElementCount)));
    const old = tileEl.firstElementChild;
    if (old && tileEl._plugin === tile.plugin) carryMotion(old, card);
    // A background clip keeps playing across redraws: the old element moves
    // into the new card instead of a new one starting from the beginning.
    const nv = card.querySelector(':scope > .tile-bgm > video');
    const ov = old && old.querySelector(':scope > .tile-bgm > video');
    const keepClip = nv && ov && ov.dataset.src === nv.dataset.src;
    if (keepClip) nv.replaceWith(ov);
    tileEl._plugin = tile.plugin;
    tileEl.replaceChildren(card);
    if (keepClip && !(W.backgroundsPaused && W.backgroundsPaused()) && ov.paused) ov.play().catch(() => {});
    if (card.querySelector(WHOLE_ROWS) || card.querySelector('.fit-text')) queueWholeRows(card);
  }

  // A list shows whole rows only: a row the tile has no room for is left
  // out rather than drawn cut in half at the bottom edge. Measured once the
  // tile is laid out, all tiles of a frame together.
  const WHOLE_ROWS = '.aid-list, .ds-list, .xa-list, .dev-runs, .a2-list, .d2-list, .xb-list, .fn-bl-list, .m2-pod-list, .m2-rp-list, .m2-pl-list, .w2-list, .cal-list, .gm-list';
  const wholeQueue = new Set();
  let wholeFrame = 0;
  function queueWholeRows(card) {
    wholeQueue.add(card);
    if (wholeFrame) return;
    wholeFrame = requestAnimationFrame(() => {
      wholeFrame = 0;
      const cards = [...wholeQueue];
      wholeQueue.clear();
      const hide = [];
      for (const cd of cards) {
        if (!cd.isConnected) continue;
        for (const list of cd.querySelectorAll(WHOLE_ROWS)) {
          const lb = list.getBoundingClientRect();
          const cb = cd.getBoundingClientRect();
          const bottom = Math.min(lb.bottom, cb.bottom - (parseFloat(getComputedStyle(cd).paddingBottom) || 0) * 0.5) + 1;
          for (const row of list.children) if (row.getBoundingClientRect().bottom > bottom) hide.push(row);
        }
      }
      for (const row of hide) row.style.visibility = 'hidden';
      // Text that fills its tile (kit fitText): the largest size at which
      // it still fits its box, found by measuring, not guessing.
      for (const cd of cards) {
        if (!cd.isConnected) continue;
        for (const el of cd.querySelectorAll('.fit-text')) fitMeasured(el);
      }
    });
  }

  // Tiles redraw every tick: the same text in the same box gets the size it
  // got before without measuring again.
  const fitCache = new Map();
  function fitMeasured(el) {
    const box = el.parentElement;
    if (!box || !el.clientWidth) return;
    // Never under 12 px, or under the minimum set in Settings › Accessibility.
    const min = Math.max(12, (root.EdgeA11y && root.EdgeA11y.minText()) || 0);
    const key = `${el.clientWidth}x${el.clientHeight}|${el.dataset.fitMax}|${el.dataset.fitShare}|${min}|${el.className}|${el.textContent}`;
    const known = fitCache.get(key);
    if (known) { el.style.fontSize = known; return; }
    if (fitCache.size > 400) fitCache.clear();
    const max = Number(el.dataset.fitMax) || 200;
    const fits = () => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    let lo = min, hi = Math.max(min, max);
    for (let i = 0; i < 9 && hi - lo > 0.5; i += 1) {
      const mid = (lo + hi) / 2;
      el.style.fontSize = `${mid}px`;
      if (fits()) lo = mid; else hi = mid;
    }
    // A touch under the limit, so descenders and the last line breathe.
    el.style.fontSize = `${Math.max(min, lo * (Number(el.dataset.fitShare) || 0.92)).toFixed(1)}px`;
    fitCache.set(key, el.style.fontSize);
  }

  // Values glide from one reading to the next. Every tick builds a new card,
  // so CSS transitions on the new elements never had a "before": here the new
  // card starts from the old one's numbers, bar widths and ring arcs and
  // eases to its own. Only matching shapes are carried (same count, same
  // number format); anything else simply appears. Off with Reduce motion.
  //
  // The glide is taken in a few steps that every tile takes together, not on
  // every screen refresh: readings change once a second, so gliding at 60
  // frames a second kept the panel being composed about half of all the
  // time (measured on the Edge: 4.7 % of a CPU core for the easing alone).
  // Six steps along the same ease-out curve look the same on changes this
  // small and make six frames a second instead of thirty.
  const EASE_MS = 520;
  const EASE_STEPS = 6;
  const tweens = new Set();
  let tweenTimer = 0, batchAt = -Infinity;
  function tweenTick() {
    const now = performance.now();
    for (const t of tweens) {
      if (!t.el.isConnected) { tweens.delete(t); continue; }
      // Whole steps only, so every tile's change lands in the same frames.
      const q = Math.min(1, Math.round((now - t.t0) / EASE_MS * EASE_STEPS) / EASE_STEPS);
      if (q !== t.q) { t.q = q; t.apply(1 - Math.pow(1 - q, 3)); }
      if (q >= 1) tweens.delete(t);
    }
    if (!tweens.size) { clearInterval(tweenTimer); tweenTimer = 0; }
  }
  // Runs apply(0..1) on el over EASE_MS, in step with every other tween: the
  // tiles of one redraw start together, whatever order they were drawn in.
  function tween(el, apply) {
    const now = performance.now();
    if (now - batchAt > EASE_MS / EASE_STEPS / 2) batchAt = now;
    apply(0);
    tweens.add({ el, apply, t0: batchAt, q: 0 });
    if (!tweenTimer) tweenTimer = setInterval(tweenTick, Math.round(EASE_MS / EASE_STEPS));
  }
  W.easing = { ms: EASE_MS, steps: EASE_STEPS, tween, active: () => tweens.size };
  const NUM_SEL = '.big > span:not(.unit):not(.arrow), .ring-value, .num, .val, div.value';
  const NUM_RX = /^(-?)(\d{1,9})(?:\.(\d{1,2}))?(\s?%?)$/;
  function motionOff() {
    const d = root.document;
    if (!d) return true;
    // Settings › Accessibility › Reduce motion (On, Off or as the desktop asks).
    if (root.EdgeA11y) return root.EdgeA11y.reducedMotion();
    return (d.body && d.body.classList.contains('reduce-motion')) ||
      (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function carryMotion(oldCard, card) {
    if (motionOff()) return;
    const pair = (sel, fn) => {
      const a = oldCard.querySelectorAll(sel), b = card.querySelectorAll(sel);
      if (a.length && a.length === b.length && a.length <= 64) b.forEach((el, i) => fn(a[i], el));
    };
    // A bar's width: both in the same unit (%, px), or it simply appears.
    pair('.bar > .fill', (a, b) => {
      const from = a.style.width, to = b.style.width;
      if (!from || !to || from === to) return;
      const ma = /^(-?[\d.]+)([a-z%]*)$/.exec(from), mb = /^(-?[\d.]+)([a-z%]*)$/.exec(to);
      if (!ma || !mb || ma[2] !== mb[2]) return;
      const f = Number(ma[1]), t = Number(mb[1]);
      b.style.transition = 'none';
      tween(b, (e) => { b.style.width = e >= 1 ? to : `${(f + (t - f) * e).toFixed(2)}${mb[2]}`; });
    });
    // A ring's arc: "drawn gap" pairs of numbers.
    pair('.ring circle.value', (a, b) => {
      const from = a.getAttribute('stroke-dasharray'), to = b.getAttribute('stroke-dasharray');
      if (!from || !to || from === to) return;
      const fa = from.trim().split(/[\s,]+/).map(Number), ta = to.trim().split(/[\s,]+/).map(Number);
      if (fa.length !== ta.length || fa.some((v) => !Number.isFinite(v)) || ta.some((v) => !Number.isFinite(v))) return;
      b.style.transition = 'none';
      tween(b, (e) => { b.setAttribute('stroke-dasharray', e >= 1 ? to : fa.map((v, i) => (v + (ta[i] - v) * e).toFixed(2)).join(' ')); });
    });
    pair(NUM_SEL, (a, b) => {
      if (a.children.length || b.children.length) return;
      const ma = NUM_RX.exec(a.textContent.trim()), mb = NUM_RX.exec(b.textContent.trim());
      if (!ma || !mb || ma[4] !== mb[4]) return;
      const dec = (mb[3] || '').length;
      if ((ma[3] || '').length !== dec) return;
      const from = Number(a.textContent.trim().replace('%', '')), to = Number(b.textContent.trim().replace('%', ''));
      if (!(Number.isFinite(from) && Number.isFinite(to)) || from === to) return;
      const suffix = mb[4];
      const last = b.textContent;
      tween(b, (e) => { b.textContent = e >= 1 ? last : `${(from + (to - from) * e).toFixed(dec)}${suffix}`; });
    });
  }

  // Per-tile looks (the editor's Personalization section): colours, opacity,
  // corners and border, as _-prefixed props so no widget setting collides.
  // ------------------------------------------------------------- alerts
  // Any tile can watch one reading (CPU, GPU temperature, memory, ...) and
  // light up when it crosses a line, optionally only once it has stayed there
  // a while. It clears a little the other side of the line (hysteresis), so
  // a reading hovering at the threshold does not make the tile flicker.
  // Style: 'glow' (a ring), 'pulse' (a ring that breathes) or 'red' (the
  // whole panel turns to red alert).
  const ALERT_STYLES = ['glow', 'pulse', 'red'];
  const alertState = new Map();
  function alertRule(p) {
    const K = W.kit;
    if (!p || !K || !K.METRICS || !K.METRICS[p._alMetric]) return null;
    const at = Number(p._alAt);
    if (!Number.isFinite(at)) return null;
    return {
      metric: p._alMetric, m: K.METRICS[p._alMetric], at,
      below: p._alOp === 'below',
      forMs: Math.max(0, Math.min(600, Number(p._alFor) || 0)) * 1000,
      style: ALERT_STYLES.includes(p._alStyle) ? p._alStyle : 'glow',
    };
  }
  // Pure: the next state from the last one, a reading and the time.
  function alertStep(rule, prev, v, now) {
    const st = { on: !!(prev && prev.on), since: prev ? prev.since : 0 };
    if (!(v >= 0)) return { on: false, since: 0 };
    const pad = Math.max(Math.abs(rule.at) * 0.03, 0.5);
    const over = rule.below ? v < rule.at : v > rule.at;
    const clear = rule.below ? v > rule.at + pad : v < rule.at - pad;
    if (st.on) return clear ? { on: false, since: 0 } : st;
    if (!over) return { on: false, since: 0 };
    const since = st.since || now;
    return { on: now - since >= rule.forMs, since };
  }
  function applyAlert(card, tile) {
    const rule = alertRule(tile.props);
    if (!rule) { alertState.delete(tile.id); return; }
    const hist = W.kit.history(`m:${rule.metric}`);
    const v = hist.length ? hist[hist.length - 1] : -1;
    const st = alertStep(rule, alertState.get(tile.id), v, Date.now());
    alertState.set(tile.id, st);
    if (!st.on) return;
    card.classList.add('alerting', `al-${rule.style}`);
    const badge = h('div', 'al-badge');
    const ic = h('i', 'fa-solid fa-triangle-exclamation');
    const unit = rule.m.unit === '%' || rule.m.unit === '°C' ? rule.m.unit : rule.m.unit ? ` ${rule.m.unit}` : '';
    badge.append(ic, h('span', null, `${rule.m.short} ${W.kit.metricValueText(rule.m, v)}${unit}`));
    card.append(badge);
  }
  W.alertStep = alertStep;
  W.alertRule = alertRule;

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
    // Frosted glass for this tile alone (the page's Glass look does every tile).
    card.classList.toggle('tile-glass', p._glass === true);
    // Depth: 1 soft, 2 raised, 3 floating.
    const depth = [1, 2, 3].includes(p._depth) ? p._depth : 0;
    if (depth) card.dataset.depth = String(depth); else delete card.dataset.depth;
    // A picture from the media library behind this tile, darkened so its
    // text stays readable.
    const img = W.tileImage(p);
    const blur = typeof p._imgBlur === 'number' ? Math.max(0, Math.min(24, p._imgBlur)) : 0;
    const clip = W.tileVideo(p);
    card.classList.toggle('tile-img', !!(img || clip));
    for (const old of card.querySelectorAll(':scope > .tile-bgm')) old.remove();
    if (clip || (img && blur)) {
      // A layer under the content: a clip, or a picture that is blurred.
      const dim = (typeof p._imgDim === 'number' ? Math.max(0, Math.min(85, p._imgDim)) : 45) / 100;
      const layer = h('div', `tile-bgm${blur ? ' blurred' : ''}`);
      layer.setAttribute('aria-hidden', 'true');
      let m;
      if (clip) {
        // Clips behind tiles pause with the panel (hooked once, on first use).
        if (!W._clipPauseHook && W.onBackgroundsPaused) {
          W._clipPauseHook = W.onBackgroundsPaused((v) => document.querySelectorAll('.tile-bgm > video').forEach((x) => (v ? x.pause() : x.play().catch(() => {}))));
        }
        m = h('video');
        m.muted = true; m.setAttribute('muted', ''); m.loop = true; m.playsInline = true; m.preload = 'auto';
        m.autoplay = !(W.backgroundsPaused && W.backgroundsPaused());
        m.dataset.src = clip;
        m.src = clip;
      } else {
        m = h('img');
        m.alt = ''; m.decoding = 'async'; m.src = img;
      }
      layer.append(m);
      card.classList.add('tile-bgl');
      card.style.setProperty('--tile-dim', String(dim));
      card.style.setProperty('--tile-blur', `${blur}px`);
      card.prepend(layer);
    } else if (img) {
      const dim = (typeof p._imgDim === 'number' ? Math.max(0, Math.min(85, p._imgDim)) : 45) / 100;
      card.style.backgroundImage = `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), url("${img}")`;
      card.style.backgroundSize = 'cover';
      card.style.backgroundPosition = 'center';
    }
  }
  // The tile's clip as a URL, or '' (only plain library names, videos).
  W.tileVideo = function tileVideo(p) {
    const n = p && p._img;
    if (typeof n !== 'string' || !n || n.length > 140 || /[\\/]/.test(n) || !W.mediaUrl || !W.isVideoName || !W.isVideoName(n)) return '';
    return W.mediaUrl(n);
  };
  // The tile's picture as a URL, or '' (only plain library names, pictures).
  W.tileImage = function tileImage(p) {
    const n = p && p._img;
    if (typeof n !== 'string' || !n || n.length > 140 || /[\\/]/.test(n) || !W.mediaUrl) return '';
    if (W.isVideoName && W.isVideoName(n)) return '';
    return W.mediaUrl(n);
  };

  // Lays the page out on the board and renders every tile. Returns the tile
  // elements by id so the caller can re-render live ones between ticks.
  // Page appearance (M3): how every card on the page looks. Each value is one
  // of the listed options; anything else means the first (the default).
  W.LOOK = {
    card: [['solid', 'Solid'], ['glass', 'Glass'], ['outline', 'Outline'], ['elevated', 'Raised'], ['neon', 'Neon'], ['flat', 'Flat']],
    corners: [['rounded', 'Rounded'], ['sharp', 'Sharp'], ['pill', 'Soft']],
    spacing: [['normal', 'Normal'], ['tight', 'Tight'], ['airy', 'Airy']],
    font: [['default', 'Default'], ['ubuntu', 'Ubuntu'], ['serif', 'Serif'], ['mono', 'Mono']],
  };
  W.lookOf = function lookOf(page) {
    const l = (page && page.look) || {};
    const out = {};
    for (const [k, opts] of Object.entries(W.LOOK)) out[k] = opts.some(([v]) => v === l[k]) ? l[k] : opts[0][0];
    const t = Number(l.text);
    out.text = Number.isFinite(t) ? Math.min(130, Math.max(85, Math.round(t))) : 100;
    // Accent: a hue (0-359) and a lightness (30-75 %), or null for the skin's own.
    const hue = l.hue === null || l.hue === undefined || l.hue === '' ? NaN : Number(l.hue);
    out.hue = Number.isFinite(hue) ? ((Math.round(hue) % 360) + 360) % 360 : null;
    const li = Number(l.light);
    out.light = Number.isFinite(li) ? Math.min(75, Math.max(30, Math.round(li))) : 58;
    return out;
  };
  // An HSL colour as #rrggbb.
  W.hslHex = function hslHex(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return `#${[f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
  };
  // The accent a look gives, or null when it keeps the skin's own.
  W.lookAccent = function lookAccent(look) {
    if (!look || look.hue === null || look.hue === undefined) return null;
    const accent = W.hslHex(look.hue, 82, look.light);
    const hi = W.hslHex(look.hue, 90, Math.min(88, look.light + 14));
    // Readable text on the accent: dark on light accents, white on dark ones.
    // (WCAG relative luminance; whichever of the two contrasts more.)
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(accent.slice(i, i + 2), 16) / 255));
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const vsWhite = 1.05 / (L + 0.05);
    const vsDark = (L + 0.05) / (0.0056 + 0.05);
    return { accent, hi, on: vsDark >= vsWhite ? '#111111' : '#ffffff' };
  };
  const ACCENT_VARS = ['--accent', '--accent-hi', '--on-accent', '--spark2', '--power-line'];
  W.applyLook = function applyLook(board, page) {
    const l = W.lookOf(page);
    board.dataset.card = l.card;
    board.dataset.corners = l.corners;
    board.dataset.spacing = l.spacing;
    board.dataset.font = l.font;
    board.style.setProperty('--text-k', String(l.text / 100));
    const a = W.lookAccent(l);
    for (const k of ACCENT_VARS) board.style.removeProperty(k);
    if (a) {
      board.style.setProperty('--accent', a.accent);
      board.style.setProperty('--accent-hi', a.hi);
      board.style.setProperty('--on-accent', a.on);
      board.style.setProperty('--spark2', a.accent);
      board.style.setProperty('--power-line', a.accent);
    }
  };

  W.isHiddenTile = (t) => !!(t && t.props && t.props._hidden === true);
  W.renderPage = function renderPage(board, page, ctx) {
    const grid = (page && page.grid) || { cols: 16, rows: 6 };
    board.classList.toggle('canvas', W.isCanvas(page));
    board.classList.toggle('portrait', !!(page && page._portrait));
    W.applyLook(board, page);
    if (W.mountWallpaper) W.mountWallpaper(board, page);
    if (W.mountBackground) W.mountBackground(board, page);
    board.style.gridTemplateColumns = `repeat(${grid.cols}, minmax(0, 1fr))`;
    board.style.gridTemplateRows = `repeat(${grid.rows}, minmax(0, 1fr))`;
    // Tile elements are kept between renders (never moved in the DOM), so a
    // plugin's iframe survives the redraw; z-index carries the layer order.
    const prev = board._tileEls || new Map();
    const els = new Map();
    ((page && page.tiles) || []).forEach((t, i) => {
      // A tile hidden on the panel (hold a tile › −) is left out there; the
      // editor's preview still shows it, dimmed, so it can be found again.
      const hidden = W.isHiddenTile(t);
      if (hidden && !ctx.preview) return;
      let el = prev.get(t.id);
      if (!el || el.parentNode !== board) {
        el = h('div', 'tile');
        el.dataset.tile = t.id;
        board.append(el);
      }
      el.classList.toggle('is-hidden', hidden);
      el.style.gridColumn = `${t.x + 1} / span ${t.w}`;
      el.style.gridRow = `${t.y + 1} / span ${t.h}`;
      el.style.zIndex = String(i + 1);
      el.style.setProperty('--i', String(Math.min(i, 24)));
      const def = W.registry[t.plugin];
      // Persistent widgets receive this context directly. Capture both IDs
      // now because delayed saves can run after another page becomes active.
      const c = { ...ctx, page, act: (kind, payload) => ctx.act(kind, payload, t, page.id) };
      if (el._owner !== page.id || el._ownerPlugin !== t.plugin) {
        if (el._unmount) el._unmount();
        el._owner = page.id;
        el._ownerPlugin = t.plugin;
      }
      // One tile failing must not take the page down with it.
      try {
        if (def && def.persistent) {
          def.sync(el, t, c);
        } else {
          if (el._unmount) el._unmount();
          renderTileInto(el, t, c);
        }
      } catch (err) {
        el.replaceChildren(h('div', 'card', h('div', 'why', `could not draw: ${err.message}`)));
      }
      els.set(t.id, el);
    });
    for (const [id, el] of prev) {
      if (!els.has(id)) { if (el._unmount) el._unmount(); el.remove(); }
    }
    for (const kid of [...board.children]) if (!els.has(kid.dataset.tile) && !kid.classList.contains('pbg') && !kid.classList.contains('pwall')) kid.remove();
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

  // The desktop integrations (network, audio, ...) a page's tiles read:
  // def.system lists them; the panel watches exactly these.
  W.SYSTEM_DOMAINS = ['network', 'power', 'bluetooth', 'audio', 'services', 'storage', 'session', 'desktop', 'printers', 'windows'];
  W.pageSystem = function pageSystem(page) {
    const out = new Set();
    for (const t of (page && page.tiles) || []) {
      const def = W.registry[W.resolveTile(t).plugin] || {};
      for (const d of def.system || []) out.add(d);
      // A plugin tile: the system domains it may read.
      const grants = (def.plugin && def.plugin.grants) || {};
      for (const k of Object.keys(grants)) {
        const m = /^topic:system\.(\w+)$/.exec(k);
        if (m && grants[k] && W.SYSTEM_DOMAINS.includes(m[1])) out.add(m[1]);
      }
    }
    return [...out].sort();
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
    const A = W.artboardOf(page);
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
    return { min, def: conv(lim.def), max: [page.grid.cols, page.grid.rows] };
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

  // Where a tile dragged on the panel may land at (x, y): a free spot, or on
  // a grid a tile of exactly the same size and place, to swap the two.
  // Returns { ok, same, swap?, cand }.
  W.arrangeSpot = function arrangeSpot(page, tile, x, y) {
    const cols = page.grid.cols, rows = page.grid.rows;
    x = Math.max(0, Math.min(cols - tile.w, Math.round(x)));
    y = Math.max(0, Math.min(rows - tile.h, Math.round(y)));
    const cand = { id: tile.id, x, y, w: tile.w, h: tile.h };
    if (x === tile.x && y === tile.y) return { cand, ok: false, same: true };
    if (!W.overlaps(page, cand)) return { cand, ok: true };
    const hits = page.tiles.filter((o) => o.id !== tile.id && x < o.x + o.w && x + tile.w > o.x && y < o.y + o.h && y + tile.h > o.y);
    const o = hits.length === 1 ? hits[0] : null;
    if (o && o.x === x && o.y === y && o.w === tile.w && o.h === tile.h) return { cand, ok: true, swap: o.id };
    return { cand, ok: false };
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

  // ------------------------------------------------------------ portrait
  //
  // A page is designed landscape. Turned, it is laid out again: tiles keep
  // their reading order (left to right, then top to bottom) and roughly their
  // area, so a full landscape page fills the portrait panel; a tile as wide as
  // the panel would allow fills the width. Where the page has its own
  // portrait layout (page.portrait, from the editor's Portrait view) those
  // places win, and only tiles it does not mention are placed automatically.

  // Landscape cells (or lattice units) a portrait rect corresponds to, so a
  // widget that chooses its look by cells sees the size it was designed for.
  W.equivCells = function equivCells(rect) {
    const A = W.ARTBOARD;
    const cw = (A.w - 2 * A.padX - 15 * A.gap) / 16;
    const ch = (A.h - 2 * A.padY - 5 * A.gap) / 6;
    return {
      w: Math.max(1, Math.round((rect.width + A.gap) / (cw + A.gap))),
      h: Math.max(1, Math.round((rect.height + A.gap) / (ch + A.gap))),
    };
  };

  function portraitGrid(page) {
    return W.isCanvas(page) ? { cols: W.CANVAS.rows, rows: W.CANVAS.cols } : { cols: page.grid.rows, rows: page.grid.cols };
  }

  // Places `tiles` (landscape tiles of `page`) on `view`, which may already
  // hold some. Heights shrink together until everything fits; a tile that
  // still finds no room is left out (listed in view.hidden).
  function autoPlace(page, view, tiles) {
    if (W.isCanvas(page)) { autoPlaceCanvas(page, view, tiles); return; }
    const P = W.PORTRAIT;
    const canvas = false;
    const { cols, rows } = view.grid;
    const pitchW = canvas ? W.CANVAS.unit : (P.w - 2 * P.padX - (cols - 1) * P.gap) / cols + P.gap;
    const pitchH = canvas ? W.CANVAS.unit : (P.h - 2 * P.padY - (rows - 1) * P.gap) / rows + P.gap;
    const gap = canvas ? 0 : P.gap;
    const usableW = canvas ? P.w - 2 * 3 * W.CANVAS.unit : P.w - 2 * P.padX;
    const order = tiles.slice().sort((a, b) => (a.x - b.x) || (a.y - b.y));
    const want = order.map((t) => {
      const r = W.tileRect(page, t);
      const lim = W.sizeLimits(view, t.plugin);
      const wpx = Math.min(usableW, r.width);
      // Widths snap to the full panel, a half or a third, so tiles pair up
      // side by side instead of leaving slivers.
      const full = canvas ? cols - 6 : cols;
      const half = canvas ? Math.floor((full - 2) / 2) : Math.ceil(cols / 2);
      const third = canvas ? Math.floor((full - 4) / 3) : Math.max(1, Math.round(cols / 3));
      const raw = Math.max(1, Math.round((wpx + gap) / pitchW));
      let c = raw > full / 2 + 0.5 ? full : raw > full / 3 + 0.5 ? half : third;
      // Widgets size their contents to the tile, so on a turned panel they
      // may go below their landscape minimum before anything is left out.
      const minC = Math.min(c, Math.max(1, Math.min(cols, Math.ceil(lim.min[0] * (canvas ? 0.6 : 0.5)))));
      const area = r.width * r.height;
      const hpx = area / Math.max(1, c * pitchW - gap);
      return { t, c: Math.max(c, minC), hpx, minR: canvas ? Math.max(6, Math.min(rows, Math.ceil(lim.min[1] * 0.6))) : 1 };
    });
    const base = view.tiles.slice();
    const rowsAt = (w, f) => Math.max(w.minR, Math.min(rows, Math.round((w.hpx * f + gap) / pitchH)));
    // Strict: every tile at its share of the height (times f); the largest f
    // where all of them fit wins, so the page fills the panel in proportion.
    const steps = [];
    for (let f = 3; f >= 0.3; f -= canvas ? 0.2 : 0.1) steps.push(f);
    let best = null;
    for (const f of steps) {
      const trial = { ...view, tiles: base.slice() };
      let ok = true;
      for (const w of want) {
        const rr = rowsAt(w, f);
        const spot = W.findSpot(trial, w.c, rr);
        if (!spot) { ok = false; break; }
        trial.tiles.push({ ...w.t, x: spot.x, y: spot.y, w: w.c, h: rr });
      }
      if (ok) { best = { tiles: trial.tiles, hidden: [] }; break; }
    }
    // Nothing fits strictly: squeeze (shorter, then narrower) and leave out
    // only what still finds no room.
    for (const f of best ? [] : [1, 0.8, 0.6, 0.45, 0.3]) {
      const trial = { ...view, tiles: base.slice() };
      const hidden = [];
      for (const w of want) {
        const r0 = rowsAt(w, f);
        let spot = null, cc = w.c, rr = r0;
        for (let r = r0; r >= w.minR && !spot; r--) { spot = W.findSpot(trial, cc, r); if (spot) rr = r; }
        for (let c = w.c - 1; c >= 1 && !spot; c--) { spot = W.findSpot(trial, c, w.minR); if (spot) { cc = c; rr = w.minR; } }
        if (!spot) { hidden.push(w.t.id); continue; }
        trial.tiles.push({ ...w.t, x: spot.x, y: spot.y, w: cc, h: rr });
      }
      if (!best || hidden.length < best.hidden.length) best = { tiles: trial.tiles, hidden };
      if (!hidden.length) break;
    }
    view.tiles = best.tiles;
    view.hidden = (view.hidden || []).concat(best.hidden);
    if (!canvas) fillGaps(view, new Set(order.map((x) => x.id)));
  }

  // A canvas page is often layered: tiles laid over a colour block. Such a
  // group moves as one (its tiles scaled with it), and a block covering most
  // of the panel stays behind everything, filling the turned panel, with the
  // tiles on it stacked as usual. Free room is judged only between the units
  // being stacked, with a margin, and nothing is ever cascaded on top.
  function autoPlaceCanvas(page, view, tiles) {
    const u = W.CANVAS.unit;
    const { cols, rows } = view.grid;
    const M = 2, EDGE = 3, MIN = 6;
    const areaOf = (t) => t.w * t.h;
    const inside = (k, r) => {
      const ix = Math.max(0, Math.min(k.x + k.w, r.x + r.w) - Math.max(k.x, r.x));
      const iy = Math.max(0, Math.min(k.y + k.h, r.y + r.h) - Math.max(k.y, r.y));
      return ix * iy >= 0.85 * areaOf(k);
    };
    const backs = [];
    const groups = [];
    for (const t of tiles.slice().sort((a, b) => areaOf(b) - areaOf(a))) {
      if (areaOf(t) >= 0.8 * W.CANVAS.cols * W.CANVAS.rows) { backs.push(t); continue; }
      const g = groups.find((x) => inside(t, x.root));
      if (g) g.kids.push(t); else groups.push({ root: t, kids: [] });
    }
    for (const b of backs) view.tiles.push({ ...b, x: 0, y: 0, w: cols, h: rows });
    // Units already on the view that are not backgrounds block room.
    const fixed = view.tiles.filter((t) => !backs.some((b) => b.id === t.id))
      .filter((t) => areaOf(t) < 0.8 * cols * rows);
    const full = cols - 2 * EDGE;
    const half = Math.floor((full - M) / 2);
    const third = Math.floor((full - 2 * M) / 3);
    const order = groups.slice().sort((a, b) => (a.root.x - b.root.x) || (a.root.y - b.root.y));
    const want = order.map((g) => {
      const r = g.root;
      const raw = Math.round(Math.min(full, r.w));
      const c = raw > full / 2 + 0.5 ? full : raw > full / 3 + 0.5 ? half : third;
      return { g, c, hu: areaOf(r) / c };
    });
    const free = (placed, x, y, w, h) => !placed.some((t) => x < t.x + t.w + M && x + w + M > t.x && y < t.y + t.h + M && y + h + M > t.y);
    const spotIn = (placed, w, h) => {
      for (let y = EDGE; y + h + EDGE <= rows; y += 2)
        for (let x = EDGE; x + w + EDGE <= cols; x += 2)
          if (free(placed, x, y, w, h)) return { x, y };
      return null;
    };
    let best = null;
    for (let f = 3; f >= 0.25 && !best; f -= 0.1) {
      const placed = fixed.slice();
      const out = [];
      let ok = true;
      for (const w of want) {
        const hh = Math.max(MIN, Math.min(rows - 2 * EDGE, Math.round(w.hu * f)));
        const spot = spotIn(placed, w.c, hh);
        if (!spot) { ok = false; break; }
        placed.push({ x: spot.x, y: spot.y, w: w.c, h: hh });
        out.push({ w, x: spot.x, y: spot.y, cw: w.c, ch: hh });
      }
      if (ok) best = out;
    }
    const hidden = [];
    if (!best) {
      // Squeeze: everything at the smallest size, as many as fit.
      const placed = fixed.slice();
      best = [];
      for (const w of want) {
        const spot = spotIn(placed, Math.min(w.c, third), MIN * 2) || spotIn(placed, MIN, MIN);
        if (!spot) { hidden.push(w.g.root.id, ...w.g.kids.map((k) => k.id)); continue; }
        const cw = spotIn(placed, Math.min(w.c, third), MIN * 2) ? Math.min(w.c, third) : MIN;
        const ch = cw === MIN ? MIN : MIN * 2;
        placed.push({ x: spot.x, y: spot.y, w: cw, h: ch });
        best.push({ w, x: spot.x, y: spot.y, cw, ch });
      }
    }
    for (const b of best) {
      const r = b.w.g.root;
      const sx = b.cw / r.w, sy = b.ch / r.h;
      view.tiles.push({ ...r, x: b.x, y: b.y, w: b.cw, h: b.ch });
      for (const k of b.w.g.kids) {
        const w = Math.max(MIN, Math.round(k.w * sx)), h = Math.max(MIN, Math.round(k.h * sy));
        const x = Math.min(b.x + b.cw - w, b.x + Math.round((k.x - r.x) * sx));
        const y = Math.min(b.y + b.ch - h, b.y + Math.round((k.y - r.y) * sy));
        view.tiles.push({ ...k, x: Math.max(0, x), y: Math.max(0, y), w: Math.min(w, cols), h: Math.min(h, rows) });
      }
    }
    view.hidden = (view.hidden || []).concat(hidden);
    void u;
  }

  // Widens the given grid tiles into free cells to their right, then lets
  // them grow down into free rows, so a turned page has no holes.
  function fillGaps(view, ids) {
    const { cols, rows } = view.grid;
    const busy = (x, y, self) => view.tiles.some((t) => t !== self && x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h);
    const mine = view.tiles.filter((t) => ids.has(t.id));
    for (const t of mine) {
      const free = (x) => { for (let y = t.y; y < t.y + t.h; y++) if (busy(x, y, t)) return false; return true; };
      while (t.x + t.w < cols && free(t.x + t.w)) t.w += 1;
      while (t.x > 0 && free(t.x - 1)) { t.x -= 1; t.w += 1; }
    }
    for (const t of mine.slice().sort((a, b) => (b.y + b.h) - (a.y + a.h))) {
      const freeRow = (y) => { for (let x = t.x; x < t.x + t.w; x++) if (busy(x, y, t)) return false; return true; };
      while (t.y + t.h < rows && freeRow(t.y + t.h)) t.h += 1;
    }
  }

  const viewCache = new WeakMap();
  W.portraitView = function portraitView(page) {
    if (!page) return page;
    if (page._portrait) return page;
    const hit = viewCache.get(page);
    if (hit) return hit;
    const grid = portraitGrid(page);
    const view = { ...page, grid, _portrait: true, tiles: [], hidden: [] };
    const own = page.portrait && page.portrait.grid && page.portrait.grid.cols === grid.cols && page.portrait.grid.rows === grid.rows
      ? (page.portrait.tiles || {}) : {};
    const rest = [];
    for (const t of page.tiles || []) {
      const s = own[t.id];
      const cand = s ? { ...t, x: s.x, y: s.y, w: s.w, h: s.h } : null;
      if (cand && !W.overlaps(view, cand)) view.tiles.push(cand);
      else rest.push(t);
    }
    if (rest.length) autoPlace(page, view, rest);
    // Keep the page's own order (it is the layer order on a canvas).
    const pos = new Map((page.tiles || []).map((t, i) => [t.id, i]));
    view.tiles.sort((a, b) => pos.get(a.id) - pos.get(b.id));
    viewCache.set(page, view);
    return view;
  };
  W.viewFor = (page, orientation) => (orientation === 'portrait' ? W.portraitView(page) : page);

  // The editor changes a portrait view; this writes it back to the stored
  // page: places into page.portrait, settings and layer order into tiles.
  // New tiles also need a landscape place; returns false when there is none.
  W.writePortrait = function writePortrait(page, view) {
    const places = {};
    for (const t of view.tiles) places[t.id] = { x: t.x, y: t.y, w: t.w, h: t.h };
    for (const id of view.hidden || []) delete places[id];
    const byId = new Map(page.tiles.map((t) => [t.id, t]));
    const keep = new Set([...view.tiles.map((t) => t.id), ...(view.hidden || [])]);
    const out = [];
    const land = { ...page, tiles: [] };
    for (const vt of view.tiles) {
      const old = byId.get(vt.id);
      if (old) { out.push({ ...old, plugin: vt.plugin, props: vt.props }); continue; }
      // Added in the portrait view: it needs a landscape home too.
      land.tiles = page.tiles.filter((t) => keep.has(t.id)).concat(out.filter((t) => !byId.has(t.id)));
      const lim = W.sizeLimits(page, vt.plugin);
      const spot = W.findSpot(land, lim.def[0], lim.def[1]) || W.findSpot(land, lim.min[0], lim.min[1]);
      if (!spot) return false;
      const fits = W.findSpot(land, lim.def[0], lim.def[1]);
      const size = fits ? lim.def : lim.min;
      out.push({ id: vt.id, plugin: vt.plugin, props: vt.props || {}, x: spot.x, y: spot.y, w: size[0], h: size[1] });
    }
    // Hidden tiles stay where they were.
    for (const id of view.hidden || []) if (byId.has(id) && !out.some((t) => t.id === id)) out.push(byId.get(id));
    page.tiles = out;
    page.portrait = { grid: { ...view.grid }, tiles: places };
    viewCache.delete(page);
    return true;
  };

  // ---------------------------------------------------------- the gallery

  const T = (plugin, x, y, w, h2, props) => ({ plugin, x, y, w, h: h2, props: props || {} });
  // Canvas templates place tiles on the 320 x 90 lattice (8 px units).
  const C = (plugin, x, y, w, h2, props) => ({ plugin, x, y, w, h: h2, props: props || {} });
  // A see-through tile for canvas pages laid over a colour block.
  const glass = (props, opacity = 22) => ({ ...props, _opacity: opacity, _border: false });
  W.TEMPLATES = [
    // ------------------------------------------------------------ everyday
    { id: 'command-center', name: 'Command Center', skin: 'night', desc: 'The time, every sensor at a glance, music and alerts.', tiles: [
      T('flip-clock', 0, 0, 4, 2, { seconds: false }), T('weather', 0, 2, 4, 2), T('health', 0, 4, 4, 2),
      T('sparklines', 4, 0, 5, 4), T('track-card', 9, 0, 3, 4), T('notifications', 12, 0, 4, 6),
      T('media-mini', 4, 4, 5, 2), T('metric-bars', 9, 4, 3, 2, { show_vram: false, show_disk: false, show_cpuTemp: false, show_gpuTemp: false })] },
    { id: 'morning-brief', name: 'Morning Brief', skin: 'daylight', desc: 'Weather, headlines, markets and a thought for the day.', tiles: [
      T('flip-clock', 0, 0, 5, 2, { seconds: false }), T('weather', 0, 2, 5, 4, { days: 3 }),
      T('hacker-news', 5, 0, 6, 4, { count: 6 }), T('currency', 5, 4, 3, 2), T('crypto', 8, 4, 3, 2),
      T('on-this-day', 11, 0, 5, 3), T('quote', 11, 3, 5, 3)] },
    { id: 'productivity', name: 'Productivity', skin: 'daylight', desc: 'Tasks, calendar, a focus timer and your habits.', tiles: [
      T('clock', 0, 0, 4, 3, { uptime: false }), T('calendar', 0, 3, 4, 3), T('plugin:dev.edgeline.notes', 4, 0, 5, 6, { view: 'tasks' }),
      T('pomodoro', 9, 0, 3, 3), T('weather', 12, 0, 4, 3), T('habits', 9, 3, 4, 3), T('water', 13, 3, 3, 3)] },
    { id: 'planner', name: 'Planner', skin: 'daylight', desc: 'To-do lists, notes and a sticky-note board.', tiles: [
      T('plugin:dev.edgeline.notes', 0, 0, 6, 6, { view: 'tasks', sort: 'due' }),
      T('plugin:dev.edgeline.notes', 6, 0, 6, 6, { view: 'board' }),
      T('clock', 12, 0, 4, 2, { uptime: false }), T('plugin:dev.edgeline.notes', 12, 2, 4, 4, { view: 'notes' })] },
    // ------------------------------------------------------------ machine
    { id: 'system-monitor', name: 'System Monitor', skin: 'ocean', desc: 'Every sensor, dense.', tiles: [
      T('cpu', 0, 0, 5, 2), T('cpu-cores', 5, 0, 6, 2), T('gpu', 11, 0, 5, 2),
      T('memory', 0, 2, 3, 2, { style: 'ring' }), T('vram', 3, 2, 2, 2), T('cpu-temp', 5, 2, 2, 2), T('gpu-temp', 7, 2, 2, 2),
      T('net-graph', 9, 2, 4, 2), T('disk-graph', 13, 2, 3, 2),
      T('processes', 0, 4, 5, 2, { count: 3 }), T('storage', 5, 4, 4, 2), T('power', 9, 4, 3, 2), T('temps', 12, 4, 4, 2)] },
    { id: 'developer', name: 'Developer', skin: 'night', desc: 'Your repository, Hacker News, uptime checks and the machine.', tiles: [
      T('github-repo', 0, 0, 4, 3, { repo: 'bogdancstrike/xenon-edge' }),
      T('ping', 0, 3, 4, 1, { host: 'github.com' }), T('ping', 0, 4, 4, 1, { host: 'ubuntu.com' }), T('ping', 0, 5, 4, 1, { host: 'cloudflare.com' }),
      T('hacker-news', 4, 0, 6, 6, { count: 8 }),
      T('cpu', 10, 0, 3, 2), T('memory', 13, 0, 3, 2), T('sparklines', 10, 2, 6, 4)] },
    { id: 'coding-ai', name: 'Coding & AI', skin: 'night', desc: 'Codenotch: AI allowances, live sessions with auto-continue, and the machine.', tiles: [
      T('plugin:dev.edgeline.codenotch', 0, 0, 16, 4, { layout: 'board' }),
      T('plugin:dev.edgeline.codenotch', 0, 4, 4, 2, { layout: 'single', provider: 'busiest', showWidgets: false }),
      T('cpu', 4, 4, 4, 2), T('github-repo', 8, 4, 4, 2, { repo: 'bogdancstrike/xenon-edge' }), T('clock', 12, 4, 4, 2, { uptime: false })] },
    // ------------------------------------------------------------ play
    { id: 'gaming', name: 'Gaming', skin: 'neon', bg: { id: 'neon' }, desc: 'GPU and CPU gauges, temperatures and Discord voice.', tiles: [
      T('speedometer', 0, 0, 4, 3, { metric: 'gpu', label: 'GPU' }), T('speedometer', 4, 0, 4, 3, { metric: 'cpu', label: 'CPU' }),
      T('plugin:dev.edgeline.discord', 8, 0, 4, 6), T('flip-clock', 12, 0, 4, 2, { seconds: false }),
      T('gpu-temp', 0, 3, 2, 3), T('cpu-temp', 2, 3, 2, 3), T('vram', 4, 3, 2, 3), T('memory', 6, 3, 2, 3, { style: 'ring' }),
      T('net-graph', 12, 2, 4, 2), T('media-controls', 12, 4, 4, 2)] },
    { id: 'streaming', name: 'Streaming', skin: 'neon', desc: 'Stream timer, upload, encoder load, chat and music.', tiles: [
      T('stopwatch', 0, 0, 4, 3), T('net-graph', 4, 0, 6, 3), T('plugin:dev.edgeline.discord', 10, 0, 6, 6),
      T('cpu', 0, 3, 4, 3), T('gpu', 4, 3, 3, 3), T('now-playing', 7, 3, 3, 3)] },
    { id: 'discord-focus', name: 'Discord Focus', skin: 'night', desc: 'The call big, who is talking, your controls, quick join and your messages.', tiles: [
      T('plugin:dev.edgeline.discord#voice', 0, 0, 7, 4),
      T('plugin:dev.edgeline.discord#speaker', 7, 0, 4, 4, { spotStrip: false }),
      T('plugin:dev.edgeline.discord#messages', 11, 0, 5, 4),
      T('plugin:dev.edgeline.discord#controls', 0, 4, 7, 2, { ctlSliders: true }),
      T('plugin:dev.edgeline.discord#channels', 7, 4, 9, 2)] },
    { id: 'fun-games', name: 'Fun & Games', skin: 'neon', desc: 'Dice, a coin, the magic 8-ball, a scoreboard and a joke.', tiles: [
      T('dice', 0, 0, 4, 3, { count: 2 }), T('coin-flip', 4, 0, 3, 3), T('magic-8', 7, 0, 3, 3), T('random-pick', 10, 0, 6, 3),
      T('scoreboard', 0, 3, 6, 3), T('counter', 6, 3, 3, 3), T('dad-joke', 9, 3, 7, 3)] },
    { id: 'media-music', name: 'Media & Music', skin: 'ember', bg: { id: 'bokeh', speed: 1, dim: 30 }, desc: 'Now playing, big, the record, a visualizer, the mixer and one-tap sound output.', tiles: [
      T('now-playing', 0, 0, 8, 4), T('track-card', 8, 0, 4, 4), T('volume-mixer', 12, 0, 4, 4),
      T('visualizer', 0, 4, 4, 2, { title: false }), T('sound-output', 4, 4, 8, 2), T('microphone', 12, 4, 4, 2, { level: false })] },
    // ------------------------------------------------------------ calm
    { id: 'wellbeing', name: 'Wellbeing', skin: 'sage', desc: 'A breathing guide, habits, water and a goal.', tiles: [
      T('breathe', 0, 0, 5, 6), T('habits', 5, 0, 6, 4), T('water', 11, 0, 5, 4),
      T('goal', 5, 4, 6, 2, { label: 'Steps', current: 4200, target: 10000, step: 500 }), T('interval-timer', 11, 4, 5, 2)] },
    { id: 'space', name: 'Space', skin: 'midnight', bg: { id: 'stars' }, look: { card: 'glass' }, desc: 'The picture of the day, the moon and the sun.', tiles: [
      T('nasa-apod', 0, 0, 10, 6), T('moon-phase', 10, 0, 6, 3), T('sun-times', 10, 3, 6, 3)] },
    { id: 'macro-deck', name: 'Macro Deck', skin: 'ocean', desc: 'Launch buttons, media and brightness.', tiles: [
      T('launcher', 0, 0, 12, 4), T('profiles', 12, 0, 4, 3), T('page-dots', 12, 3, 4, 1),
      T('media-controls', 0, 4, 4, 2), T('brightness-presets', 4, 4, 5, 2), T('night-mode', 9, 4, 3, 2), T('desktop-button', 12, 4, 4, 2)] },
    { id: 'minimal-clock', name: 'Minimal Clock', skin: 'oled', bg: { id: 'black' }, desc: 'Just the time.', tiles: [
      T('clock', 3, 1, 10, 4, { label: '', uptime: false })] },
    { id: 'ambient', name: 'Ambient', skin: 'ember', bg: { id: 'aurora' }, look: { card: 'glass' }, desc: 'A new picture every day, the time and the weather.', tiles: [
      T('nasa-apod', 0, 0, 10, 6, { caption: false }), T('clock', 10, 0, 6, 3, { uptime: false, label: '' }), T('weather', 10, 3, 6, 3)] },
    { id: 'night', name: 'Night', skin: 'midnight', bg: { id: 'midnight' }, desc: 'Dim, a large clock, the moon and a dimmer at hand.', tiles: [
      T('clock', 0, 0, 8, 6, { seconds: false, uptime: false, label: '' }), T('moon-phase', 8, 0, 4, 3), T('date', 12, 0, 4, 3),
      T('brightness', 8, 3, 5, 3, { step: 5 }), T('night-mode', 13, 3, 3, 3)] },
    // ------------------------------------------------------------ canvas
    { id: 'glass-cockpit', name: 'Glass Cockpit', skin: 'night', bg: { id: 'ocean' }, look: { card: 'glass' }, layout: 'canvas', desc: 'Canvas: big gauges and thermometers over a glow.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'radial', a: '#2a1660', b: '#05060a', animate: true }),
      C('speedometer', 8, 6, 74, 78, glass({ metric: 'cpu', label: 'CPU' })), C('speedometer', 86, 6, 74, 78, glass({ metric: 'gpu', label: 'GPU' })),
      C('flip-clock', 166, 6, 90, 40, glass({ seconds: false })), C('multi-stat', 166, 50, 90, 34, glass({})),
      C('thermometer', 262, 6, 24, 78, glass({ metric: 'cpuTemp' })), C('thermometer', 290, 6, 24, 78, glass({ metric: 'gpuTemp' }))] },
    { id: 'poster', name: 'Poster', skin: 'ember', layout: 'canvas', desc: 'Canvas: a big headline, a sticker and the time on a gradient.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'linear', a: '#ff5b1e', b: '#7b2ff7', animate: true }),
      C('headline', 14, 8, 180, 52, glass({ text: 'Make it happen', sub: 'one tile at a time', style: 'plain', _text: '#ffffff' }, 0)),
      C('sticker', 200, 6, 56, 56, glass({ emoji: '🚀', motion: 'bob' }, 0)), C('clock', 262, 8, 50, 40, glass({ uptime: false, date: false, label: '', _text: '#ffffff' })),
      C('quote', 14, 64, 240, 20, glass({ _text: '#ffffff' })), C('weather', 262, 52, 50, 32, glass({ _text: '#ffffff' }))] },
    { id: 'studio', name: 'Studio', skin: 'neon', layout: 'canvas', desc: 'Canvas: the record, the track and a full-width visualizer.', tiles: [
      C('track-card', 8, 4, 70, 46), C('now-playing', 82, 4, 160, 46), C('flip-clock', 246, 4, 66, 46, { seconds: false }),
      C('visualizer', 0, 54, 320, 36, { bars: 64, title: false })] },
    { id: 'zen', name: 'Zen', skin: 'sage', layout: 'canvas', desc: 'Canvas: breathe, the time in words and the moon.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'radial', a: '#1f3b2d', b: '#0b1410', animate: true }),
      C('word-clock', 10, 18, 110, 54, glass({ _text: '#e6f2ea', _accent: '#8fd3a8' }, 0)), C('breathe', 124, 6, 72, 78, glass({ _text: '#e6f2ea' }, 0)),
      C('moon-phase', 200, 18, 110, 54, glass({ _text: '#e6f2ea' }, 0))] },
    { id: 'dock', name: 'Dock', skin: 'oled', layout: 'canvas', desc: 'Canvas: a launcher dock under the time, date and weather.', tiles: [
      C('flip-clock', 8, 4, 110, 48, { seconds: false }), C('date', 122, 4, 76, 48), C('weather', 202, 4, 110, 48),
      C('launcher', 40, 58, 240, 28, { layout: 'dock', style: 'glass', labels: 'hidden' })] },
  ];

  // ------------------------------------------------- plugins in the mix
  const P = (id) => `plugin:dev.edgeline.${id}`;
  W.TEMPLATES.push(
    // music
    { id: 'music-lounge', name: 'Music Lounge', skin: 'forest', bg: { id: 'forest' }, look: { card: 'glass' }, desc: 'Spotify, big, with its queue, a visualizer, the time and the weather.', tiles: [
      T(P('spotify'), 0, 0, 10, 4, { pane: 'both' }), T('clock', 10, 0, 6, 2, { uptime: false, label: '' }), T('weather', 10, 2, 6, 2),
      T('visualizer', 0, 4, 10, 2, { bars: 48 }), T('day-progress', 10, 4, 6, 2)] },
    { id: 'youtube-music', name: 'YouTube Music', skin: 'rose', desc: 'YouTube Music on a spinning record, a visualizer and a flip clock.', tiles: [
      T(P('ytmusic'), 0, 0, 9, 6, { artShape: 'vinyl' }), T('visualizer', 9, 0, 7, 3, { bars: 40 }),
      T('flip-clock', 9, 3, 4, 3, { seconds: false }), T('weather', 13, 3, 3, 3)] },
    { id: 'listening-party', name: 'Listening Party', skin: 'midnight', bg: { id: 'nebula' }, look: { card: 'glass' }, desc: 'Spotify beside your Discord voice channel, with a visualizer and the time.', tiles: [
      T(P('spotify'), 0, 0, 6, 6, { pane: 'none' }), T(P('discord'), 6, 0, 6, 6, { priority: 'call' }),
      T('visualizer', 12, 0, 4, 3, { bars: 24, title: false }), T('flip-clock', 12, 3, 4, 3, { seconds: false })] },
    // work
    { id: 'slack-hq', name: 'Slack HQ', skin: 'porcelain', desc: 'Your Slack status, mentions and DMs next to tasks, the time and the month.', tiles: [
      T(P('slack'), 0, 0, 7, 6), T(P('notes'), 7, 0, 5, 6, { view: 'tasks', sort: 'priority', title: 'Today' }),
      T('clock', 12, 0, 4, 2, { uptime: false }), T('calendar', 12, 2, 4, 4)] },
    { id: 'deep-work', name: 'Deep Work', skin: 'sage', bg: { id: 'paper' }, desc: 'A focus timer, the day so far, tasks, your Slack status and quiet music.', tiles: [
      T('pomodoro', 0, 0, 4, 4), T('day-progress', 0, 4, 4, 2), T(P('notes'), 4, 0, 6, 6, { view: 'tasks', sort: 'due' }),
      T(P('slack'), 10, 0, 6, 3, { showText: false }), T(P('spotify'), 10, 3, 6, 3, { pane: 'none' })] },
    { id: 'world-office', name: 'World Office', skin: 'sky', desc: 'Clocks for the team, the month, a release countdown and Slack.', tiles: [
      T('world-clock', 0, 0, 8, 3), T('calendar', 0, 3, 4, 3), T('countdown', 4, 3, 4, 3, { label: 'Release' }), T(P('slack'), 8, 0, 8, 6)] },
    { id: 'team-hub', name: 'Team Hub', skin: 'slate', desc: 'Slack and Discord side by side, with every notification and the time.', tiles: [
      T(P('slack'), 0, 0, 6, 6), T(P('discord'), 6, 0, 6, 6, { priority: 'chat' }),
      T('notifications', 12, 0, 4, 4), T('clock', 12, 4, 4, 2, { uptime: false })] },
    { id: 'ai-pair', name: 'AI Pair', skin: 'terminal', bg: { id: 'matrix' }, look: { card: 'glass' }, desc: 'Codenotch cards for every AI agent, a code to-do list, your repository and the machine.', tiles: [
      T(P('codenotch'), 0, 0, 10, 3, { layout: 'cards' }), T(P('notes'), 0, 3, 5, 3, { view: 'tasks', notebook: 'Code', title: 'Code' }),
      T('github-repo', 5, 3, 5, 3, { repo: 'bogdancstrike/xenon-edge' }), T('sparklines', 10, 0, 6, 4), T('clock', 10, 4, 6, 2, { uptime: false })] },
    // everyday
    { id: 'launchpad', name: 'Launchpad', skin: 'slate', desc: 'A wall of launch buttons for apps, sites and scripts, with the time, weather and links.', tiles: [
      T('launcher', 0, 0, 10, 6, { layout: 'grid' }), T('clock', 10, 0, 6, 2, { uptime: false }), T('weather', 10, 2, 6, 2), T('quick-links', 10, 4, 6, 2)] },
    { id: 'morning-coffee', name: 'Morning Coffee', skin: 'peach', bg: { id: 'sorbet' }, desc: 'Weather, the month, music to wake up to, a thought and how the day is going.', tiles: [
      T('weather', 0, 0, 5, 3, { days: 3 }), T('calendar', 0, 3, 5, 3), T(P('spotify'), 5, 0, 7, 4, { pane: 'none' }), T('quote', 5, 4, 7, 2),
      T('clock', 12, 0, 4, 3, { uptime: false }), T('day-progress', 12, 3, 4, 3)] },
    { id: 'kitchen', name: 'Kitchen', skin: 'linen', desc: 'Two timers, a sticky-note board for the shopping, the weather and music.', tiles: [
      T('timer', 0, 0, 4, 3), T('timer', 0, 3, 4, 3), T(P('notes'), 4, 0, 6, 6, { view: 'board', notebook: 'Kitchen' }),
      T('weather', 10, 0, 6, 3), T(P('spotify'), 10, 3, 6, 3, { pane: 'none' })] },
    // play
    { id: 'game-night', name: 'Game Night', skin: 'cyber', bg: { id: 'haze' }, look: { card: 'glass' }, desc: 'Discord voice, music, GPU and CPU speedometers and the network.', tiles: [
      T(P('discord'), 0, 0, 7, 6, { priority: 'call' }), T(P('spotify'), 7, 0, 5, 3, { pane: 'none' }),
      T('speedometer', 7, 3, 3, 3, { metric: 'gpu', label: 'GPU' }), T('gpu-temp', 10, 3, 2, 3),
      T('flip-clock', 12, 0, 4, 2, { seconds: false }), T('net-graph', 12, 2, 4, 2), T('cpu-temp', 12, 4, 2, 2), T('vram', 14, 4, 2, 2)] },
    { id: 'creator-studio', name: 'Creator Studio', skin: 'grape', bg: { id: 'sunset' }, look: { card: 'glass' }, desc: 'A stream timer, Discord, launch buttons for your scenes, music and the load.', tiles: [
      T('stopwatch', 0, 0, 6, 2), T(P('discord'), 0, 2, 6, 4, { style: 'compact' }),
      T('launcher', 6, 0, 6, 3, { layout: 'grid' }), T(P('spotify'), 6, 3, 6, 3, { pane: 'none' }),
      T('net-graph', 12, 0, 4, 3), T('cpu', 12, 3, 4, 3)] },
    // machine
    { id: 'pc-health', name: 'PC Health', skin: 'slate', desc: 'Is the machine well? Health light, temperatures, fans, power, disks and services.', tiles: [
      T('health', 0, 0, 4, 2), T('temps', 0, 2, 4, 4), T('fans', 4, 0, 4, 3), T('power', 4, 3, 4, 3),
      T('storage', 8, 0, 4, 3), T('failed-units', 8, 3, 4, 3), T('uptime', 12, 0, 4, 2), T('system-info', 12, 2, 4, 4)] },
    { id: 'gpu-lab', name: 'GPU Lab', skin: 'neon', desc: 'Everything about the graphics card: load, clocks, memory, heat, power and fans.', tiles: [
      T('gpu-detail', 0, 0, 8, 3), T('gpu', 0, 3, 8, 3), T('gpu-temp', 8, 0, 2, 3), T('vram', 10, 0, 2, 3),
      T('speedometer', 12, 0, 4, 3, { metric: 'gpu', label: 'GPU' }), T('power', 8, 3, 4, 3), T('fans', 12, 3, 4, 3)] },
    // canvas
    { id: 'dj-booth', name: 'DJ Booth', skin: 'neon', bg: { id: 'synth' }, look: { card: 'glass' }, layout: 'canvas', desc: 'Canvas: Spotify on a green glow, a visualizer and the time in glass.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'linear', a: '#1db954', b: '#06120b', animate: true }),
      C(P('spotify'), 8, 6, 196, 78, glass({ pane: 'both' })), C('visualizer', 210, 6, 102, 50, glass({ bars: 32, title: false })),
      C('flip-clock', 210, 60, 102, 24, glass({ seconds: false }))] },
    { id: 'focus-flow', name: 'Focus Flow', skin: 'sage', bg: { id: 'daylight' }, layout: 'canvas', desc: 'Canvas: a focus timer, your tasks and quiet music on a calm green.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'radial', a: '#24463a', b: '#0b1410', animate: true }),
      C('pomodoro', 8, 8, 68, 74, glass({ _text: '#e6f2ea' })), C(P('notes'), 82, 8, 110, 74, glass({ view: 'tasks' })),
      C(P('spotify'), 198, 8, 114, 74, glass({ pane: 'none' }))] },
  );

  // ------------------------------------------- desktop control (SystemHub)
  W.TEMPLATES.push(
    { id: 'quick-settings', name: 'Quick Settings', skin: 'midnight', desc: 'GNOME’s quick settings on the panel: Wi-Fi, Bluetooth, Do Not Disturb, Night Light, the mixer, lock and the power buttons.', tiles: [
      T('control-center', 0, 0, 6, 6), T('volume-mixer', 6, 0, 5, 6),
      T('dnd', 11, 0, 3, 2), T('screen-lock', 14, 0, 2, 2), T('night-light', 11, 2, 5, 2), T('session-control', 11, 4, 5, 2, { logout: false })] },
    { id: 'network-hub', name: 'Network Hub', skin: 'sky', desc: 'The connection, live traffic, Wi-Fi networks to join, VPN switches and Bluetooth devices.', tiles: [
      T('network-dashboard', 0, 0, 7, 4), T('net-graph', 0, 4, 7, 2), T('wifi', 7, 0, 4, 6),
      T('vpn', 11, 0, 5, 2), T('bluetooth', 11, 2, 5, 4)] },
    { id: 'audio-desk', name: 'Audio Desk', skin: 'grape', desc: 'Every app’s volume, the output and microphone to use, a big mic mute and what is playing.', tiles: [
      T('volume-mixer', 0, 0, 7, 6), T('audio-devices', 7, 0, 5, 6), T('microphone', 12, 0, 4, 3), T('now-playing', 12, 3, 4, 3)] },
    { id: 'sysadmin', name: 'Sysadmin', skin: 'terminal', desc: 'systemd services to restart, one health light, disks and USB drives, the session and the printers.', tiles: [
      T('service-manager', 0, 0, 7, 6, { rows: 8 }), T('system-health', 7, 0, 5, 2), T('device-manager', 7, 2, 5, 4),
      T('session-dashboard', 12, 0, 4, 4, { actions: false }), T('printers', 12, 4, 4, 2)] },
    { id: 'power-session', name: 'Power & Session', skin: 'slate', desc: 'Battery or AC power, the power profile, who is logged in with lock to power-off, and the notification centre.', tiles: [
      T('power-dashboard', 0, 0, 6, 4, { profile: false }), T('power-profile', 0, 4, 6, 2), T('session-dashboard', 6, 0, 6, 6),
      T('notification-center', 12, 0, 4, 6, { rows: 5 })] },
  );

  // ------------------------------------------------------- time tracking
  W.TEMPLATES.push(
    { id: 'screen-time', name: 'Screen Time', skin: 'midnight', desc: 'Where the day goes: today by category, the week as bars, top apps, a daily development goal, plus a focus timer and your tasks.', tiles: [
      T('time-tracker', 0, 0, 8, 6, { goalHours: 4, goalCategory: 'dev' }), T('time-tracker', 8, 0, 4, 3, { view: 'apps' }),
      T('time-tracker', 12, 0, 4, 3, { view: 'week' }), T('pomodoro', 8, 3, 4, 3), T('todo', 12, 3, 4, 3)] },
  );

  // ------------------------------------------------------------- containers
  W.TEMPLATES.push(
    { id: 'docker', name: 'Docker', skin: 'ocean', bg: { id: 'ocean' }, desc: 'Everything Docker on one dark page: the overview, live containers, Compose projects and the health checks, with CPU, RAM and GPU beside them.', tiles: [
      T('plugin:dev.edgeline.docker', 0, 0, 6, 6, { tab: 'overview' }),
      T('plugin:dev.edgeline.docker', 6, 0, 6, 3, { tab: 'containers' }),
      T('plugin:dev.edgeline.docker', 6, 3, 3, 3, { tab: 'compose' }),
      T('plugin:dev.edgeline.docker', 9, 3, 3, 3, { tab: 'diagnostics' }),
      T('cpu', 12, 0, 4, 2, { graph: true }), T('memory', 12, 2, 4, 2, { style: 'ring', swap: true }),
      T('gpu', 12, 4, 4, 2, { graph: true })] },
    { id: 'docker-host', name: 'Docker Host', skin: 'ocean', desc: 'Docker Monitor (containers, Compose, storage, logs, health and alerts) beside what the machine is spending: CPU, RAM and GPU, live and as history.', tiles: [
      T('plugin:dev.edgeline.docker', 0, 0, 10, 6, { tab: 'overview' }),
      T('cpu', 10, 0, 3, 2, { graph: true }), T('memory', 13, 0, 3, 2, { style: 'ring', swap: true }),
      T('gpu', 10, 2, 6, 2, { graph: true }),
      T('graph', 10, 4, 3, 2, { metric: 'ram', label: 'RAM', span: '120' }), T('gauge', 13, 4, 3, 2, { metric: 'vram', label: 'VRAM' })] },
    { id: 'docker-ops', name: 'Docker Ops', skin: 'slate', desc: 'For a busy host: containers and Compose side by side, diagnostics with alerts, and CPU, RAM and GPU load over time.', tiles: [
      T('plugin:dev.edgeline.docker', 0, 0, 6, 6, { tab: 'containers' }), T('plugin:dev.edgeline.docker', 6, 0, 5, 3, { tab: 'compose' }),
      T('plugin:dev.edgeline.docker', 6, 3, 5, 3, { tab: 'diagnostics' }),
      T('graph', 11, 0, 5, 2, { metric: 'cpu', label: 'CPU', span: '120' }), T('graph', 11, 2, 5, 2, { metric: 'ram', label: 'RAM', span: '120' }),
      T('graph', 11, 4, 5, 2, { metric: 'gpu', label: 'GPU', span: '120' })] },
  );

  // Dark templates without a background of their own get a slow, soft one
  // in their skin's colours (a page that feels alive without catching the
  // eye). Light templates and the canvas compositions keep a still ground.
  const COZY_BG = {
    'command-center': 'black', 'system-monitor': 'ocean', developer: 'mono', 'coding-ai': 'carbon',
    streaming: 'haze', 'discord-focus': 'midnight', 'fun-games': 'neon', 'media-music': 'ember',
    'macro-deck': 'ocean', 'youtube-music': 'sunset', 'team-hub': 'mono', launchpad: 'nebula',
    'pc-health': 'mono', 'gpu-lab': 'haze', 'quick-settings': 'midnight', 'audio-desk': 'nebula',
    sysadmin: 'carbon', 'power-session': 'black', 'screen-time': 'midnight', 'docker-host': 'ocean',
    'docker-ops': 'mono',
  };
  for (const t of W.TEMPLATES)
    if (!t.bg && COZY_BG[t.id]) t.bg = { id: COZY_BG[t.id], speed: 0.5 };
  W.COZY_BG = COZY_BG;

  // The gallery's groups, in order; a template's group is set here so the
  // list above stays readable.
  // --------------------------------------------------- more ready-made pages
  W.TEMPLATES.push(
    { id: 'markets', name: 'Markets', skin: 'gold', bg: { id: 'twilight' }, desc: 'Crypto and currencies, the world’s trading hours, the time and how far the day has gone.', tiles: [
      T('crypto', 0, 0, 6, 4), T('currency', 6, 0, 4, 4), T('world-clock', 10, 0, 6, 3, { zones: 'London = Europe/London\nNew York = America/New_York\nTokyo = Asia/Tokyo' }),
      T('day-progress', 0, 4, 5, 2, { year: false }), T('quote', 5, 4, 5, 2), T('flip-clock', 10, 3, 6, 3)] },
    { id: 'cinema', name: 'Movie Night', skin: 'rose', bg: { id: 'wine' }, desc: 'What is playing, big, with the controls, sound output, every app’s volume, Do Not Disturb and Night Light.', tiles: [
      T('now-playing', 0, 0, 8, 4), T('media-controls', 0, 4, 4, 2), T('sound-output', 4, 4, 4, 2),
      T('volume-mixer', 8, 0, 5, 6), T('dnd', 13, 0, 3, 2), T('night-light', 13, 2, 3, 2),
      T('clock', 13, 4, 3, 2, { seconds: false, date: false, uptime: false, label: 'NOW' })] },
    { id: 'arcade', name: 'Arcade', skin: 'cyber', bg: { id: 'synth', dim: 30 }, desc: 'A scoreboard, dice, a coin, the magic 8-ball, a game picker, a binary clock and the GPU speedometer.', tiles: [
      T('scoreboard', 0, 0, 6, 3, { a: 'Player 1', b: 'Player 2' }), T('dice', 0, 3, 3, 3), T('coin-flip', 3, 3, 3, 3),
      T('magic-8', 6, 0, 4, 3), T('random-pick', 6, 3, 4, 3, { title: 'WHAT DO WE PLAY?', options: 'Racing\nShooter\nCo-op\nStrategy\nPuzzle\nFighting' }),
      T('binary-clock', 10, 0, 3, 3), T('speedometer', 13, 0, 3, 3, { metric: 'gpu', label: 'GPU' }), T('flip-clock', 10, 3, 6, 3)] },
    { id: 'weather-sky', name: 'Weather & Sky', skin: 'fjord', bg: { id: 'constellation', dim: 20 }, desc: 'Five days of weather, the air, sunrise and sunset, the moon, a clock face and the time around the world.', tiles: [
      T('weather', 0, 0, 8, 4, { days: 5 }), T('air-quality', 0, 4, 4, 2), T('sun-times', 4, 4, 4, 2),
      T('moon-phase', 8, 0, 4, 3), T('analog-clock', 12, 0, 4, 3, { seconds: false }), T('world-clock', 8, 3, 8, 3)] },
    { id: 'fitness', name: 'Fitness', skin: 'forest', bg: { id: 'pine' }, desc: 'An interval timer, habits, water, breathing, a step goal, workout music and a rest timer.', tiles: [
      T('interval-timer', 0, 0, 5, 4), T('habits', 5, 0, 5, 4, { habits: 'Stretch\nWorkout\n10k steps\nSleep 8h' }),
      T('water', 10, 0, 3, 3), T('breathe', 13, 0, 3, 3), T('goal', 10, 3, 6, 1, { label: 'Steps', current: 0, target: 10000, step: 500 }),
      T(P('spotify'), 0, 4, 5, 2, { pane: 'none' }), T('day-progress', 5, 4, 5, 2, { year: false, month: false }),
      T('timer', 10, 4, 6, 2, { presets: '1, 2, 3', label: 'REST' })] },
  );

  // One look for every ready-made page, the look of System, System Monitor and
  // Media: the Night skin, solid dark cards over a near-black background.
  // Canvas pages keep their own colour blocks.
  W.DARK_BGS = [{ id: 'obsidian', speed: 0.5 }, { id: 'black', dim: 60 }, { id: 'carbon', speed: 0.5 }, { id: 'midnight', speed: 0.5 }];
  W.TEMPLATES.forEach((t, i) => {
    t.skin = 'night';
    if (t.layout === 'canvas') return;
    t.bg = { ...W.DARK_BGS[i % W.DARK_BGS.length] };
    delete t.look;
  });

  W.TEMPLATE_GROUPS = [['everyday', 'Everyday'], ['work', 'Work'], ['music', 'Music'], ['play', 'Play'], ['machine', 'Machine'], ['control', 'Desktop control'], ['calm', 'Calm'], ['canvas', 'Canvas']];
  const GROUP_OF = {
    'command-center': 'everyday', 'morning-brief': 'everyday', markets: 'everyday', 'weather-sky': 'everyday', launchpad: 'everyday', 'morning-coffee': 'everyday', kitchen: 'everyday', 'macro-deck': 'everyday',
    productivity: 'work', planner: 'work', 'screen-time': 'work', 'slack-hq': 'work', 'deep-work': 'work', 'world-office': 'work', 'team-hub': 'work', 'ai-pair': 'work', 'coding-ai': 'work', developer: 'work',
    'media-music': 'music', 'music-lounge': 'music', 'youtube-music': 'music', 'listening-party': 'music',
    gaming: 'play', arcade: 'play', cinema: 'music', streaming: 'play', 'discord-focus': 'play', 'fun-games': 'play', 'game-night': 'play', 'creator-studio': 'play',
    'system-monitor': 'machine', 'pc-health': 'machine', 'gpu-lab': 'machine', 'docker': 'machine', 'docker-host': 'machine', 'docker-ops': 'machine',
    'quick-settings': 'control', 'network-hub': 'control', 'audio-desk': 'control', sysadmin: 'control', 'power-session': 'control',
    wellbeing: 'calm', fitness: 'calm', space: 'calm', 'minimal-clock': 'calm', ambient: 'calm', night: 'calm',
  };
  for (const t of W.TEMPLATES) t.group = t.layout === 'canvas' ? 'canvas' : (GROUP_OF[t.id] || 'everyday');

  // A template as a fresh page of the user's own (pages spec: templates are
  // read-only; adding one copies it).
  W.pageFromTemplate = function pageFromTemplate(tpl, takenIds) {
    let id = tpl.id;
    for (let n = 2; takenIds.includes(id); n++) id = `${tpl.id}-${n}`;
    return {
      id, name: tpl.name, skin: tpl.skin, orientation: 'landscape', inputLock: null,
      ...(tpl.bg ? { bg: { speed: 1, dim: 0, ...tpl.bg } } : {}),
      ...(tpl.look ? { look: { ...tpl.look } } : {}),
      ...(tpl.layout === 'canvas' ? { layout: 'canvas', grid: { cols: W.CANVAS.cols, rows: W.CANVAS.rows } } : { grid: { cols: 16, rows: 6 } }),
      tiles: tpl.tiles.map((t, i) => ({ id: `${t.plugin.replace(/^plugin:(?:[a-z0-9-]+\.)*/, '').replace('#', '-').slice(0, 26)}-${i + 1}`, plugin: t.plugin, x: t.x, y: t.y, w: t.w, h: t.h,
        props: JSON.parse(JSON.stringify(t.props || {})) })),
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
