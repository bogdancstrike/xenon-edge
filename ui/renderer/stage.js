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
  //
  // The ready-made pages. Each has one job, says in its description what is
  // on it (and which account it needs, if any), and fills the 16 x 6 grid.
  // tools/widget-audit/pages.js draws them all with sample data;
  // test/templates.test.js holds the rules.

  const T = (plugin, x, y, w, h2, props) => ({ plugin, x, y, w, h: h2, props: props || {} });
  // Canvas templates place tiles on the 320 x 90 lattice (8 px units).
  const C = (plugin, x, y, w, h2, props) => ({ plugin, x, y, w, h: h2, props: props || {} });
  // A see-through tile for canvas pages laid over a colour block.
  const glass = (props, opacity = 22) => ({ ...props, _opacity: opacity, _border: false });
  const P = (id) => `plugin:dev.edgeline.${id}`;
  const REPO = 'bogdancstrike/xenon-edge';

  W.TEMPLATES = [
    // ------------------------------------------------------------ everyday
    { id: 'command-center', name: 'Command Center', desc: 'The page to leave on all day: the time, the weather, one health light, live charts of the machine, your agenda, the busiest programs, what is playing and your notifications.', tiles: [
      T('flip-clock', 0, 0, 4, 2, { seconds: false }), T('weather', 0, 2, 4, 2, { days: 0 }), T('health', 0, 4, 4, 2),
      T('sparklines', 4, 0, 5, 4), T('now-playing', 4, 4, 5, 2),
      T('cal-agenda', 9, 0, 3, 4, { days: '2' }), T('processes', 9, 4, 3, 2, { count: '3' }), T('notifications', 12, 0, 4, 6)] },
    { id: 'morning-brief', name: 'Morning Brief', desc: 'The morning at a glance: the time, the weather now and hour by hour, today’s agenda, the headlines, exchange rates, crypto and a thought for the day.', tiles: [
      T('clock', 0, 0, 5, 2, { uptime: false, seconds: false }), T('weather', 0, 2, 5, 2, { days: 3 }), T('hourly-forecast', 0, 4, 5, 2, { hours: 12 }),
      T('news-headlines', 5, 0, 6, 4, { count: 6 }), T('currency', 5, 4, 3, 2, { to: 'USD, RON, GBP' }), T('crypto', 8, 4, 3, 2, { coins: 'bitcoin, ethereum' }),
      T('cal-agenda', 11, 0, 5, 4, { days: '2' }), T('quote', 11, 4, 5, 2)] },
    { id: 'news', name: 'Headlines', desc: 'The news from an outlet you choose with the lead story’s picture, Hacker News, what happened on this day and a word of the day.', tiles: [
      T('news-headlines', 0, 0, 7, 6), T('hacker-news', 7, 0, 5, 6, { count: 8 }),
      T('on-this-day', 12, 0, 4, 3), T('word-of-day', 12, 3, 4, 3)] },
    { id: 'markets', name: 'Markets', desc: 'World indices, your watchlist, one chart, which exchanges are open, gold and silver, crypto and exchange rates.', tiles: [
      T('fin-world-markets', 0, 0, 10, 2), T('fin-market-hours', 10, 0, 6, 3),
      T('fin-watchlist', 0, 2, 5, 4), T('fin-quote', 5, 2, 5, 2, { symbol: '^GSPC', range: '1mo' }), T('fin-metals', 5, 4, 5, 2),
      T('crypto', 10, 3, 3, 3), T('currency', 13, 3, 3, 3)] },
    { id: 'budget', name: 'Budget', desc: 'Your own money, kept on this computer: one-tap spending log, the month’s budget, bills due, net worth, a savings goal and the days to payday.', tiles: [
      T('fin-spend-log', 0, 0, 6, 3), T('fin-budget', 6, 0, 5, 3), T('fin-bills', 11, 0, 5, 3),
      T('fin-net-worth', 0, 3, 6, 3), T('fin-savings-goal', 6, 3, 5, 3), T('fin-payday', 11, 3, 5, 3)] },
    { id: 'weather-sky', name: 'Weather & Sky', desc: 'Five days of weather, the next hours with the chance of rain, air quality, sunrise and sunset, the moon and the planets to see tonight.', tiles: [
      T('weather', 0, 0, 8, 4, { days: 5 }), T('hourly-forecast', 0, 4, 8, 2),
      T('air-quality', 8, 0, 4, 3), T('sun-times', 12, 0, 4, 3), T('moon-phase', 8, 3, 4, 3), T('sp-planets', 12, 3, 4, 3)] },
    { id: 'kitchen', name: 'Kitchen', desc: 'Two timers, a sticky-note board for the shopping, a unit converter for recipes and what is playing.', tiles: [
      T('timer', 0, 0, 4, 3), T('timer', 0, 3, 4, 3, { label: 'OVEN' }), T(P('notes'), 4, 0, 6, 6, { view: 'board', notebook: 'Kitchen' }),
      T('unit-converter', 10, 0, 6, 3, { kind: 'volume' }), T('now-playing', 10, 3, 6, 3)] },
    { id: 'macro-deck', name: 'Macro Deck', desc: 'Big launch buttons for apps, sites and scripts, website links, media buttons, the volume, panel brightness, one-tap sound output, page arrows and a way back to the desktop.', tiles: [
      T('launcher', 0, 0, 8, 4, { layout: 'grid', columns: 3 }), T('quick-links', 0, 4, 8, 2),
      T('flip-clock', 8, 0, 4, 2, { seconds: false }), T('media-controls', 12, 0, 4, 2),
      T('volume', 8, 2, 8, 1), T('brightness-presets', 8, 3, 8, 1),
      T('sound-output', 8, 4, 5, 2, { volume: false }), T('page-dots', 13, 4, 3, 1), T('desktop-button', 13, 5, 3, 1)] },
    // ---------------------------------------------------------------- work
    { id: 'productivity', name: 'Productivity', desc: 'Tasks in the middle, with your agenda, a focus timer, when you are next free, the month and your habits.', tiles: [
      T('clock', 0, 0, 4, 2, { uptime: false, seconds: false }), T('cal-agenda', 0, 2, 4, 4), T(P('notes'), 4, 0, 5, 6, { view: 'tasks' }),
      T('pomodoro', 9, 0, 3, 3), T('cal-free', 9, 3, 3, 3), T('calendar', 12, 0, 4, 3), T('habits', 12, 3, 4, 3)] },
    { id: 'planner', name: 'Planner', desc: 'Notes & Tasks three ways: to-do lists by due date, a sticky-note board and your notes, with the time.', tiles: [
      T(P('notes'), 0, 0, 6, 6, { view: 'tasks', sort: 'due' }),
      T(P('notes'), 6, 0, 6, 6, { view: 'board' }),
      T('clock', 12, 0, 4, 2, { uptime: false }), T(P('notes'), 12, 2, 4, 4, { view: 'notes' })] },
    { id: 'deep-work', name: 'Deep Work', desc: 'A focus timer, the day so far, tasks by due date, a status sign for people nearby, Do Not Disturb, an eye-rest reminder and what is playing.', tiles: [
      T('pomodoro', 0, 0, 4, 4), T('day-progress', 0, 4, 4, 2, { year: false, month: false }), T(P('notes'), 4, 0, 6, 6, { view: 'tasks', sort: 'due' }),
      T('status-sign', 10, 0, 6, 2, { messages: 'Deep work\nAvailable\nBack in 5', tone: 'warn' }), T('dnd', 10, 2, 3, 2), T('hl-eye-rest', 13, 2, 3, 2),
      T('now-playing', 10, 4, 6, 2)] },
    { id: 'meeting', name: 'Meeting', desc: 'For when a call is on: the next meeting with its Join button, a big microphone mute, a sign for people nearby, Do Not Disturb, a stopwatch, quick notes, when you are free again and which headset and microphone to use.', tiles: [
      T('cal-next', 0, 0, 6, 3), T('microphone', 6, 0, 4, 3, { level: false }), T('status-sign', 10, 0, 6, 2, { messages: 'In a meeting\nAvailable\nBack in 5', tone: 'accent' }),
      T('dnd', 10, 2, 3, 2), T('stopwatch', 13, 2, 3, 2), T(P('notes#capture'), 10, 4, 6, 2),
      T('cal-free', 0, 3, 5, 3), T('audio-devices', 5, 3, 5, 3)] },
    { id: 'screen-time', name: 'Screen Time', desc: 'Where the day goes, counted with the Xenon-Edge Companion extension: today by kind of app with a daily development goal, the week as bars and the apps you used most, with a focus timer, the time since your last break and how much of the day, week, month and year is gone.', tiles: [
      T('time-tracker', 0, 0, 5, 3, { view: 'today', goalHours: 4, goalCategory: 'dev', now: false }), T('time-tracker', 5, 0, 6, 3, { view: 'week' }),
      T('time-tracker', 11, 0, 5, 3, { view: 'apps', now: false }),
      T('pomodoro', 0, 3, 4, 3), T('hl-screen', 4, 3, 6, 3), T('day-progress', 10, 3, 6, 3)] },
    { id: 'slack-hq', name: 'Slack HQ', desc: 'Needs Slack. Your status, mentions and DMs next to today’s tasks, the time and your agenda.', tiles: [
      T(P('slack'), 0, 0, 7, 6), T(P('notes'), 7, 0, 5, 6, { view: 'tasks', sort: 'priority', title: 'Today' }),
      T('clock', 12, 0, 4, 2, { uptime: false }), T('cal-agenda', 12, 2, 4, 4)] },
    { id: 'world-office', name: 'World Office', desc: 'A team across time zones: clocks for each city, a planner that shows the hours everybody is at work, the month, a release countdown, the next meeting and the agenda.', tiles: [
      T('world-clock', 0, 0, 8, 3), T('meeting-planner', 8, 0, 8, 3),
      T('calendar', 0, 3, 4, 3), T('countdown', 4, 3, 4, 3, { label: 'Release' }), T('cal-next', 8, 3, 4, 3), T('cal-agenda', 12, 3, 4, 3)] },
    { id: 'coding-ai', name: 'Coding & AI', desc: 'Needs Codenotch’s AI tools (Claude Code, Codex and others). Their allowances, live sessions with auto-continue and what needs you, with the CPU, your repository and the time.', tiles: [
      T(P('codenotch'), 0, 0, 10, 4, { layout: 'board' }), T(P('codenotch#sessions'), 10, 0, 6, 2), T(P('codenotch#limits'), 10, 2, 6, 2),
      T(P('codenotch#attention'), 0, 4, 4, 2), T('cpu', 4, 4, 4, 2), T('github-repo', 8, 4, 4, 2, { repo: REPO }), T('clock', 12, 4, 4, 2, { uptime: false })] },
    { id: 'developer', name: 'Developer', desc: 'A public GitHub repository at work: its CI runs, open pull requests and stars, whether your sites answer, the status of GitHub, npm and Docker Hub, Hacker News and the CPU.', tiles: [
      T('dev-ci', 0, 0, 6, 3, { repo: REPO }), T('dev-prs', 0, 3, 6, 3, { repo: REPO }),
      T('github-repo', 6, 0, 5, 2, { repo: REPO }), T('dev-uptime', 6, 2, 5, 2), T('dev-status', 6, 4, 5, 2),
      T('hacker-news', 11, 0, 5, 4, { count: 5 }), T('cpu', 11, 4, 5, 2)] },
    { id: 'local-ai', name: 'Local AI', desc: 'For models you run yourself: Ollama’s models and which are loaded, what fits your graphics memory, the GPU’s load, memory and power, a timer for long runs and the status of the hosted AI services.', tiles: [
      T('ai-ollama', 0, 0, 6, 3), T('ai-local-llm', 0, 3, 6, 3), T('ai-vram', 6, 0, 6, 3),
      T('gpu', 6, 3, 3, 3), T('vram', 9, 3, 3, 3),
      T('ai-status', 12, 0, 4, 2), T('ai-run-timer', 12, 2, 4, 2), T('power', 12, 4, 4, 2, { source: 'gpu' })] },
    { id: 'toolbox', name: 'Toolbox', desc: 'Small tools at a finger’s reach: a calculator, a unit converter, a password generator, fresh UUIDs, a QR code and a timer.', tiles: [
      T('calculator', 0, 0, 4, 6), T('unit-converter', 4, 0, 6, 3), T('passphrase', 4, 3, 6, 3),
      T('dev-ids', 10, 0, 6, 3), T('qr-code', 10, 3, 3, 3), T('timer', 13, 3, 3, 3)] },
    // --------------------------------------------------------------- music
    { id: 'media-music', name: 'Media & Music', desc: 'Whatever is playing, from any player: the album cover big with the buttons, the lyrics in time with the song, what you played lately and one-tap sound output.', tiles: [
      T('album-poster', 0, 0, 9, 4), T('synced-lyrics', 9, 0, 7, 4),
      T('recently-played', 0, 4, 9, 2), T('sound-output', 9, 4, 7, 2)] },
    { id: 'music-lounge', name: 'Music Lounge', desc: 'Needs Spotify. The player with its queue and your playlists, the lyrics of the song and the time.', tiles: [
      T(P('spotify'), 0, 0, 11, 6, { pane: 'both' }), T('synced-lyrics', 11, 0, 5, 4), T('clock', 11, 4, 5, 2, { uptime: false, seconds: false, label: '' })] },
    { id: 'youtube-music', name: 'YouTube Music', desc: 'Needs YouTube Music (the app or a browser tab). The player on a spinning record, the lyrics, a flip clock and the weather.', tiles: [
      T(P('ytmusic'), 0, 0, 9, 6, { artShape: 'vinyl' }), T('synced-lyrics', 9, 0, 7, 4),
      T('flip-clock', 9, 4, 4, 2, { seconds: false }), T('weather', 13, 4, 3, 2, { days: 0 })] },
    { id: 'radio', name: 'Radio & Podcasts', desc: 'Live internet radio by genre, the newest episodes of your podcasts, every player that is open, the sound output and a sleep timer. No account needed.', tiles: [
      T('internet-radio', 0, 0, 8, 4), T('media-players', 0, 4, 8, 2),
      T('podcast-episodes', 8, 0, 8, 4), T('sound-output', 8, 4, 5, 2), T('sleep-timer', 13, 4, 3, 2)] },
    { id: 'cinema', name: 'Movie Night', desc: 'A remote for the film: play, seek and volume, every app’s volume, Do Not Disturb, Night Light, a sleep timer, a timer that suspends the computer afterwards and the time.', tiles: [
      T('media-remote', 0, 0, 8, 4), T('sleep-timer', 0, 4, 4, 2), T('shutdown-timer', 4, 4, 4, 2),
      T('volume-mixer', 8, 0, 5, 6), T('dnd', 13, 0, 3, 2), T('night-light', 13, 2, 3, 2),
      T('clock', 13, 4, 3, 2, { seconds: false, date: false, uptime: false, label: 'NOW' })] },
    // ---------------------------------------------------------------- play
    { id: 'gaming', name: 'Gaming', desc: 'While you play: frames per second from MangoHud, GPU and CPU dials, temperatures, video memory, the session’s peaks, the network, a break reminder and the time.', tiles: [
      T('gm-fps', 0, 0, 6, 3), T('speedometer', 6, 0, 3, 3, { metric: 'gpu', label: 'GPU' }), T('speedometer', 9, 0, 3, 3, { metric: 'cpu', label: 'CPU' }),
      T('flip-clock', 12, 0, 4, 2, { seconds: false }),
      T('gpu-temp', 0, 3, 3, 3), T('cpu-temp', 3, 3, 3, 3), T('vram', 6, 3, 3, 3), T('session-peaks', 9, 3, 3, 3),
      T('net-graph', 12, 2, 4, 2), T('gm-break', 12, 4, 4, 2)] },
    { id: 'game-night', name: 'Game Night', desc: 'Needs Discord. Your voice channel big, what is playing, a GPU dial, temperatures, video memory, the network and the time.', tiles: [
      T(P('discord'), 0, 0, 7, 6, { priority: 'call' }), T('now-playing', 7, 0, 5, 3),
      T('speedometer', 7, 3, 3, 3, { metric: 'gpu', label: 'GPU' }), T('gpu-temp', 10, 3, 2, 3),
      T('flip-clock', 12, 0, 4, 2, { seconds: false }), T('net-graph', 12, 2, 4, 2), T('cpu-temp', 12, 4, 2, 2), T('vram', 14, 4, 2, 2)] },
    { id: 'discord-focus', name: 'Discord Focus', desc: 'Needs Discord. The call big, who is talking, your controls, quick join and your messages.', tiles: [
      T(P('discord#voice'), 0, 0, 6, 4),
      T(P('discord#controls'), 0, 4, 6, 2, { ctlSliders: true }),
      T(P('discord#speaker'), 6, 0, 4, 3, { spotStrip: false }),
      T(P('discord#messages'), 10, 0, 6, 3),
      T(P('discord#channels'), 6, 3, 10, 3)] },
    { id: 'streaming', name: 'Streaming', desc: 'Going live: an on-air sign, a stream timer, a big microphone mute, launch buttons for your scenes, the upload, encoder load on CPU and GPU, and every app’s volume.', tiles: [
      T('status-sign', 0, 0, 3, 2, { messages: 'On air\nBack in 5\nOff air', tone: 'accent' }), T('stopwatch', 0, 2, 3, 2), T('microphone', 0, 4, 3, 2, { level: false }),
      T('launcher', 3, 0, 6, 4, { layout: 'grid', columns: 3 }), T('net-graph', 3, 4, 6, 2),
      T('cpu', 9, 0, 3, 2), T('gpu', 12, 0, 4, 2), T('volume-mixer', 9, 2, 7, 4)] },
    { id: 'game-library', name: 'Game Library', desc: 'What to play: the game you played last, your installed Steam, Heroic and Lutris games as covers, your play log, release countdowns and games free to keep right now.', tiles: [
      T('gm-continue', 0, 0, 6, 3), T('gm-sessions', 6, 0, 5, 3), T('gm-releases', 11, 0, 5, 3),
      T('gm-library', 0, 3, 10, 3), T('gm-free', 10, 3, 6, 3)] },
    { id: 'arcade', name: 'Arcade', desc: 'Games to play on the panel itself: a five-letter word puzzle, Minesweeper, Blackjack and the Stacker tower.', tiles: [
      T('gm-wordle', 0, 0, 6, 6), T('gm-mines', 6, 0, 6, 4), T('gm-blackjack', 6, 4, 6, 2), T('gm-stacker', 12, 0, 4, 6)] },
    { id: 'fun-games', name: 'Games Night', desc: 'For the table: a scoreboard, a two-player game clock, dice, a coin, a decision wheel, life totals, the magic 8-ball and a counter.', tiles: [
      T('scoreboard', 0, 0, 6, 3, { a: 'Player 1', b: 'Player 2' }), T('chess-clock', 0, 3, 6, 3),
      T('dice', 6, 0, 3, 3, { count: 2 }), T('coin-flip', 6, 3, 3, 3),
      T('decision-wheel', 9, 0, 4, 3), T('gm-life', 9, 3, 4, 3), T('magic-8', 13, 0, 3, 3), T('counter', 13, 3, 3, 3)] },
    { id: 'sports', name: 'Match Day', desc: 'Today’s scores for a league you choose, its table, the next Formula 1 weekend with the standings, and what is on TV tonight.', tiles: [
      T('live-scores', 0, 0, 7, 3, { league: 'epl' }), T('formula-one', 0, 3, 7, 3),
      T('league-table', 7, 0, 5, 6), T('tv-tonight', 12, 0, 4, 6)] },
    // ------------------------------------------------------------- machine
    { id: 'system-monitor', name: 'System Monitor', desc: 'Every sensor, dense: CPU and its threads, GPU, memory, video memory, temperatures, network, disk, top processes, storage, power, load and fans.', tiles: [
      T('cpu', 0, 0, 5, 2), T('cpu-cores', 5, 0, 6, 2), T('gpu', 11, 0, 5, 2),
      T('memory', 0, 2, 3, 2, { style: 'ring' }), T('vram', 3, 2, 2, 2), T('cpu-temp', 5, 2, 2, 2), T('gpu-temp', 7, 2, 2, 2),
      T('net-graph', 9, 2, 4, 2), T('disk-graph', 13, 2, 3, 2),
      T('processes', 0, 4, 5, 2, { count: '3' }), T('storage', 5, 4, 4, 2), T('power', 9, 4, 3, 2), T('load', 12, 4, 2, 2), T('stat', 14, 4, 2, 2, { metric: 'fan', label: 'FAN' })] },
    { id: 'pc-health', name: 'PC Health', desc: 'Is the machine well? One health light, temperatures, failed services, fans, power, how full the disks are and how busy, whether it runs warmer than when it was clean, and the uptime.', tiles: [
      T('health', 0, 0, 4, 2), T('temps', 0, 2, 4, 2), T('failed-units', 0, 4, 4, 2),
      T('fans', 4, 0, 4, 3), T('power', 4, 3, 4, 3), T('storage', 8, 0, 4, 3), T('disk-io', 8, 3, 4, 3),
      T('uptime', 12, 0, 4, 2), T('cooling-health', 12, 2, 4, 4)] },
    { id: 'gpu-lab', name: 'GPU Lab', desc: 'Everything about the graphics card: load over time, clocks, video memory, heat, power and fans.', tiles: [
      T('gpu-detail', 0, 0, 8, 3), T('gpu', 0, 3, 8, 3), T('gpu-temp', 8, 0, 2, 3), T('vram', 10, 0, 2, 3),
      T('speedometer', 12, 0, 4, 3, { metric: 'gpuPower', label: 'WATTS' }), T('power', 8, 3, 4, 3, { source: 'gpu' }), T('fans', 12, 3, 4, 3)] },
    { id: 'machine-history', name: 'Machine History', desc: 'What the machine has been doing: the last hour as heat strips, the session’s highs and lows, the busiest programs, data used this month, what the electricity costs, cooling, disks and the uptime.', tiles: [
      T('hour-heatmap', 0, 0, 10, 2), T('data-usage', 10, 0, 3, 2), T('uptime', 13, 0, 3, 2),
      T('session-peaks', 0, 2, 5, 4), T('processes', 5, 2, 5, 4),
      T('energy-cost', 10, 2, 6, 2), T('cooling-health', 10, 4, 3, 2), T('storage', 13, 4, 3, 2)] },
    { id: 'docker', name: 'Docker', desc: 'Needs Docker on this computer. The overview, live containers, Compose projects and the health checks at once, with CPU, RAM and GPU beside them.', tiles: [
      T(P('docker'), 0, 0, 6, 6, { tab: 'overview' }),
      T(P('docker'), 6, 0, 6, 3, { tab: 'containers' }),
      T(P('docker'), 6, 3, 3, 3, { tab: 'compose' }),
      T(P('docker'), 9, 3, 3, 3, { tab: 'diagnostics' }),
      T('cpu', 12, 0, 4, 2, { graph: true }), T('memory', 12, 2, 4, 2, { style: 'ring', swap: true }),
      T('gpu', 12, 4, 4, 2, { graph: true })] },
    { id: 'docker-host', name: 'Docker Host', desc: 'Needs Docker on this computer. One big Docker Monitor with its own tabs (containers, Compose, storage, logs, health) beside what the machine is spending: CPU, memory, GPU, network and disk.', tiles: [
      T(P('docker'), 0, 0, 10, 6, { tab: 'overview' }),
      T('cpu', 10, 0, 3, 2, { graph: true }), T('memory', 13, 0, 3, 2, { style: 'ring', swap: true }),
      T('gpu', 10, 2, 6, 2, { graph: true }),
      T('net-graph', 10, 4, 3, 2), T('disk-graph', 13, 4, 3, 2)] },
    // ----------------------------------------------- desktop control (SystemHub)
    { id: 'quick-settings', name: 'Quick Settings', desc: 'GNOME’s quick settings on the panel: Wi-Fi, Bluetooth, Do Not Disturb, dark style and the power profile, every app’s volume, the panel’s brightness, Night Light with its warmth, and lock, suspend, restart and power off.', tiles: [
      T('control-center', 0, 0, 6, 6), T('volume-mixer', 6, 0, 5, 6),
      T('brightness', 11, 0, 5, 2), T('night-light', 11, 2, 5, 2), T('session-control', 11, 4, 5, 2, { logout: false })] },
    { id: 'network-hub', name: 'Network Hub', desc: 'The connection with its live traffic, a speed test, data used this month, Wi-Fi networks to join, VPN switches and Bluetooth devices.', tiles: [
      T('network-dashboard', 0, 0, 7, 4), T('speed-test', 0, 4, 4, 2), T('data-usage', 4, 4, 3, 2), T('wifi', 7, 0, 4, 6),
      T('vpn', 11, 0, 5, 2), T('bluetooth', 11, 2, 5, 4)] },
    { id: 'audio-desk', name: 'Audio Desk', desc: 'Every app’s volume, the output and microphone to use, a big mic mute and what is playing.', tiles: [
      T('volume-mixer', 0, 0, 7, 6), T('audio-devices', 7, 0, 5, 6), T('microphone', 12, 0, 4, 3), T('now-playing', 12, 3, 4, 3)] },
    { id: 'sysadmin', name: 'Sysadmin', desc: 'systemd services to restart, one health light, disks and USB drives, who is logged in, the network addresses and the printers.', tiles: [
      T('service-manager', 0, 0, 7, 6, { rows: 8 }), T('system-health', 7, 0, 5, 2), T('device-manager', 7, 2, 5, 4),
      T('session-dashboard', 12, 0, 4, 2, { actions: false }), T('network-info', 12, 2, 4, 2), T('printers', 12, 4, 4, 2)] },
    { id: 'power-session', name: 'Power & Session', desc: 'Battery or AC power, the power profile, who is logged in with lock to power-off, and the notification centre.', tiles: [
      T('power-dashboard', 0, 0, 6, 4, { profile: false }), T('power-profile', 0, 4, 6, 2), T('session-dashboard', 6, 0, 6, 6),
      T('notification-center', 12, 0, 4, 6, { rows: 5 })] },
    { id: 'workspace', name: 'Windows & Clipboard', desc: 'Your open windows to bring forward or snap (needs the Xenon-Edge Companion extension), what you copied lately, one-tap desktop scenes, the volume and the batteries of your wireless devices.', tiles: [
      T('window-switcher', 0, 0, 10, 3), T('desktop-scenes', 0, 3, 6, 2), T('volume', 0, 5, 6, 1),
      T('device-batteries', 6, 3, 4, 3), T('clipboard-shelf', 10, 0, 6, 6)] },
    // ---------------------------------------------------------------- calm
    { id: 'wellbeing', name: 'Wellbeing', desc: 'Looking after yourself at the desk: a nudge to get up, a posture check, the 20-20-20 eye rest, water, guided stretches, time since your last screen break and caffeine.', tiles: [
      T('hl-move', 0, 0, 5, 2), T('hl-posture', 5, 0, 5, 2), T('hl-eye-rest', 10, 0, 6, 2),
      T('hl-water', 0, 2, 5, 4), T('hl-stretch', 5, 2, 5, 4), T('hl-screen', 10, 2, 6, 2), T('hl-caffeine', 10, 4, 6, 2)] },
    { id: 'fitness', name: 'Fitness', desc: 'For a workout: an interval timer, a rest timer, a step goal, your weight trend, habits and what is playing.', tiles: [
      T('interval-timer', 0, 0, 5, 4), T('timer', 0, 4, 5, 2, { presets: '1, 2, 3', label: 'REST' }),
      T('hl-steps', 5, 0, 5, 3), T('hl-weight', 5, 3, 5, 3),
      T('habits', 10, 0, 6, 3, { habits: 'Stretch\nWorkout\n10k steps\nSleep 8h' }), T('now-playing', 10, 3, 6, 3)] },
    { id: 'space', name: 'Space', desc: 'Where the space station is right now, the planets to see tonight, the astronomy picture of the day, the moon this month and who is in orbit.', tiles: [
      T('sp-iss', 0, 0, 8, 3), T('sp-planets', 0, 3, 8, 3), T('nasa-apod', 8, 0, 8, 3),
      T('sp-moon-month', 8, 3, 4, 3), T('sp-crew', 12, 3, 4, 3)] },
    { id: 'ambient', name: 'Ambient', desc: 'A painting from a museum, changed every half hour, with the time and the weather. Nothing moves.', tiles: [
      T('art-gallery', 0, 0, 10, 6), T('flip-clock', 10, 0, 6, 3, { seconds: false }), T('weather', 10, 3, 6, 3)] },
    { id: 'aquarium', name: 'Aquarium', desc: 'A planted fish tank that is always moving (tap to feed), with the time and the weather. It uses more of the processor than other pages: a page to show, not to leave on all day.', tiles: [
      T('scene-aquarium', 0, 0, 12, 6), T('flip-clock', 12, 0, 4, 3, { seconds: false }), T('weather', 12, 3, 4, 3, { days: 0 })] },
    { id: 'night', name: 'Night', desc: 'For a dark room: a large flip clock, an alarm, the moon, when to wind down, rain or ocean sounds with a sleep timer, the panel’s brightness in small steps and Do Not Disturb.', tiles: [
      T('flip-clock', 0, 0, 10, 4, { seconds: false }), T('sleep-sounds', 0, 4, 5, 2), T('sleep-timer', 5, 4, 5, 2),
      T('alarm', 10, 0, 6, 2), T('moon-phase', 10, 2, 3, 2), T('hl-wind-down', 13, 2, 3, 2),
      T('brightness', 10, 4, 4, 2, { step: 5 }), T('dnd', 14, 4, 2, 2)] },
    { id: 'minimal-clock', name: 'Minimal Clock', desc: 'Just the time, in the middle of an empty page.', tiles: [
      T('flip-clock', 3, 1, 10, 4, { seconds: false })] },
    // -------------------------------------------------------------- canvas
    { id: 'glass-cockpit', name: 'Glass Cockpit', skin: 'night', bg: { id: 'ocean' }, look: { card: 'glass' }, layout: 'canvas', desc: 'Canvas: big CPU and GPU dials, four readings, the time and two thermometers over a still glow.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'radial', a: '#2a1660', b: '#05060a', animate: false }),
      C('speedometer', 8, 6, 74, 78, glass({ metric: 'cpu', label: 'CPU' })), C('speedometer', 86, 6, 74, 78, glass({ metric: 'gpu', label: 'GPU' })),
      C('flip-clock', 166, 6, 90, 40, glass({ seconds: false })), C('multi-stat', 166, 50, 90, 34, glass({})),
      C('thermometer', 262, 6, 24, 78, glass({ metric: 'cpuTemp' })), C('thermometer', 290, 6, 24, 78, glass({ metric: 'gpuTemp' }))] },
    { id: 'poster', name: 'Poster', skin: 'ember', layout: 'canvas', desc: 'Canvas: a big headline, a sticker, a quote, the time and the weather on a slowly moving gradient.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'linear', a: '#ff5b1e', b: '#7b2ff7', animate: true }),
      C('headline', 14, 8, 180, 52, glass({ text: 'Make it happen', sub: 'one tile at a time', style: 'plain', _text: '#ffffff' }, 0)),
      C('sticker', 200, 6, 56, 56, glass({ emoji: '🚀', motion: 'bob' }, 0)), C('clock', 262, 8, 50, 26, glass({ uptime: false, date: false, seconds: false, label: '', _text: '#ffffff' })),
      C('quote', 14, 64, 240, 20, glass({ _text: '#ffffff' })), C('weather', 262, 38, 50, 46, glass({ _text: '#ffffff' }))] },
    { id: 'studio', name: 'Studio', skin: 'neon', layout: 'canvas', desc: 'Canvas: the album cover with the track and its buttons, a flip clock and bars that dance across the whole width while music plays.', tiles: [
      C('album-poster', 8, 4, 234, 46), C('flip-clock', 246, 4, 66, 46, { seconds: false }),
      C('visualizer', 0, 54, 320, 36, { bars: 64, title: false })] },
    { id: 'zen', name: 'Zen', skin: 'sage', layout: 'canvas', desc: 'Canvas: a breathing guide, the time in words and the moon on a slowly moving green.', tiles: [
      C('color-block', 0, 0, 320, 90, { kind: 'radial', a: '#1f3b2d', b: '#0b1410', animate: true }),
      C('word-clock', 10, 18, 110, 54, glass({ _text: '#e6f2ea', _accent: '#8fd3a8' }, 0)), C('breathe', 124, 6, 72, 78, glass({ _text: '#e6f2ea' }, 0)),
      C('moon-phase', 200, 18, 110, 54, glass({ _text: '#e6f2ea' }, 0))] },
    { id: 'dock', name: 'Dock', skin: 'oled', layout: 'canvas', desc: 'Canvas: a launcher dock under the time, the date and the weather.', tiles: [
      C('flip-clock', 8, 4, 110, 48, { seconds: false }), C('date', 122, 4, 76, 48), C('weather', 202, 4, 110, 48),
      C('launcher', 40, 58, 240, 28, { layout: 'dock', style: 'glass', labels: 'hidden' })] },
  ];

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

  // The gallery's groups, in order; a template's group is set here so the
  // list above stays readable.
  W.TEMPLATE_GROUPS = [['everyday', 'Everyday'], ['work', 'Work'], ['music', 'Music'], ['play', 'Play'], ['machine', 'Machine'], ['control', 'Desktop control'], ['calm', 'Calm'], ['canvas', 'Canvas']];
  const GROUP_OF = {
    'command-center': 'everyday', 'morning-brief': 'everyday', news: 'everyday', markets: 'everyday', budget: 'everyday', 'weather-sky': 'everyday', kitchen: 'everyday', 'macro-deck': 'everyday',
    productivity: 'work', planner: 'work', 'deep-work': 'work', meeting: 'work', 'screen-time': 'work', 'slack-hq': 'work', 'world-office': 'work', 'coding-ai': 'work', developer: 'work', 'local-ai': 'work', toolbox: 'work',
    'media-music': 'music', 'music-lounge': 'music', 'youtube-music': 'music', radio: 'music', cinema: 'music',
    gaming: 'play', 'game-night': 'play', 'discord-focus': 'play', streaming: 'play', 'game-library': 'play', arcade: 'play', 'fun-games': 'play', sports: 'play',
    'system-monitor': 'machine', 'pc-health': 'machine', 'gpu-lab': 'machine', 'machine-history': 'machine', docker: 'machine', 'docker-host': 'machine',
    'quick-settings': 'control', 'network-hub': 'control', 'audio-desk': 'control', sysadmin: 'control', 'power-session': 'control', workspace: 'control',
    wellbeing: 'calm', fitness: 'calm', space: 'calm', ambient: 'calm', aquarium: 'calm', night: 'calm', 'minimal-clock': 'calm',
  };
  for (const t of W.TEMPLATES) t.group = t.layout === 'canvas' ? 'canvas' : GROUP_OF[t.id];

  // Grid pages fill all 96 cells; these are open on purpose.
  W.TEMPLATES_OPEN = ['minimal-clock'];
  // Tiles that redraw many times a second, and the only pages that may carry
  // one: pages whose point is the show. A page left on all day stays cheap.
  W.BUSY_WIDGETS = ['visualizer', 'audio-visualizer', 'scene-rain', 'scene-aquarium', 'scene-lava', 'breathe', 'track-card', 'sticker', 'marquee', 'video', 'slideshow', 'youtube', 'web-page', 'teleprompter'];
  W.TEMPLATES_BUSY = ['aquarium', 'studio', 'zen', 'poster'];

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
