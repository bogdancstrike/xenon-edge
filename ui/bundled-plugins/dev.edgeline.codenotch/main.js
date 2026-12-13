// Codenotch on the Edge: the GNOME extension's notch, rings, cards and widgets,
// drawn by Codenotch's own render.js through a small cairo-on-canvas adapter.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Data comes only from the Codenotch worker (the "codenotch" topic), the same
// worker and settings file the extension uses. Nothing here invents a value:
// a missing figure stays a dash, a stale one keeps its age.
(function () {
  'use strict';
  const C = window.CN;
  const DEFAULTS = { edge: 'top', visibility: 'always', scale: 1, peek: true, widgets: [], clock24: true, clockSeconds: false,
    dateStyle: 'medium', textContrast: 'high', demo: false };
  const FONT = "'Ubuntu Sans', 'Ubuntu', 'Cantarell', 'Inter', system-ui, sans-serif";
  const WIDGET_NAMES = { clock: 'Clock', date: 'Date', weather: 'Weather', battery: 'Battery', system: 'System', cpu: 'CPU', memory: 'Memory',
    storage: 'Storage', network: 'Network', uptime: 'Uptime', load: 'Load', swap: 'Swap', processes: 'Processes', diskio: 'Disk I/O',
    wifi: 'Wi-Fi', sun: 'Sunrise / sunset', utc: 'UTC clock', moon: 'Moon', progress: 'Day progress', temperature: 'CPU temperature' };

  const canvas = document.getElementById('cn');
  const ctx = canvas.getContext('2d');
  const sheet = document.getElementById('sheet');
  const viewsEl = document.getElementById('views');
  let W = 0, H = 0, dpr = 1;
  let props = {};
  let live = null;
  let sampleData = null;
  let visible = true;
  let scene = null;
  let timer = 0, raf = 0;
  let lastFrame = 0;
  let detailId = '';
  const anim = {
    open: 0, openV: 0,                    // the notch unfolding
    card: null, cardP: 0, cardV: 0, cardTarget: 0, cardAt: 0,
  };

  // ------------------------------------------------------------ cairo on canvas
  // Only the calls render.js makes. Cairo clears the path on fill and stroke
  // and starts arcs fresh after newSubPath; canvas does neither on its own.
  const rules = ['nonzero'];
  let fresh = false;
  const cr = {
    newPath() { ctx.beginPath(); fresh = false; },
    moveTo(x, y) { ctx.moveTo(x, y); fresh = false; },
    lineTo(x, y) { ctx.lineTo(x, y); },
    arc(x, y, r, a, b) { if (fresh) { ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); fresh = false; } ctx.arc(x, y, r, a, b, false); },
    arcNegative(x, y, r, a, b) { if (fresh) { ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); fresh = false; } ctx.arc(x, y, r, a, b, true); },
    closePath() { ctx.closePath(); },
    newSubPath() { fresh = true; },
    rectangle(x, y, w, h) { ctx.rect(x, y, w, h); },
    fill() { ctx.fill(rules[rules.length - 1]); ctx.beginPath(); },
    stroke() { ctx.stroke(); ctx.beginPath(); },
    setFillRule(n) { rules[rules.length - 1] = n === 1 ? 'evenodd' : 'nonzero'; },
    setSourceRGBA(r, g, b, a) { const s = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`; ctx.fillStyle = s; ctx.strokeStyle = s; },
    setSourceRGB(r, g, b) { cr.setSourceRGBA(r, g, b, 1); },
    setLineWidth(w) { ctx.lineWidth = w; },
    setLineCap(n) { ctx.lineCap = ['butt', 'round', 'square'][n] || 'butt'; },
    setLineJoin(n) { ctx.lineJoin = ['miter', 'round', 'bevel'][n] || 'miter'; },
    translate(x, y) { ctx.translate(x, y); },
    scale(x, y) { ctx.scale(x, y); },
    rotate(a) { ctx.rotate(a); },
    save() { ctx.save(); rules.push(rules[rules.length - 1]); },
    restore() { ctx.restore(); if (rules.length > 1) rules.pop(); },
    clip() { ctx.clip(rules[rules.length - 1]); ctx.beginPath(); },
  };
  // Pango's place: y is the baseline, as with cairo's showText.
  function font(size, weight) { return `${weight >= 600 ? 600 : weight >= 500 ? 500 : 400} ${size}px ${FONT}`; }
  C.setTextEngine((_cr, value, x, y, size, hex, align, weight, opts) => {
    ctx.save();
    ctx.font = font(size, weight);
    ctx.letterSpacing = `${opts.tracking || 0}px`;
    ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;
    ctx.fillStyle = hex;
    ctx.fillText(value, x, y);
    ctx.restore();
  }, (_cr, value, size, weight) => { ctx.save(); ctx.font = font(size, weight); const w = ctx.measureText(value).width; ctx.restore(); return w; });

  // ---------------------------------------------------------------- the data
  // Which of the plugin's widgets this tile is (manifest "widgets"): the
  // notch (no view), or one of the focused views drawn by views.js.
  const VIEW = () => (props && props.view) || 'full';
  // Sample data when asked for, and in the editor's previews until real data arrives.
  const isSample = () => !!props.sample || (!!window.edgeline && edgeline.isPreview() && !(live && live.ready));
  function snap() {
    if (isSample()) return sampleData || (sampleData = window.CN_SAMPLE());
    return live;
  }
  function settings() {
    const s = { ...DEFAULTS, ...((snap() || {}).settings || {}) };
    if (props.contrast && props.contrast !== 'shared') s.textContrast = props.contrast;
    if (props.weeklyRing && props.weeklyRing !== 'shared') s.weeklyRing = props.weeklyRing;
    if (props.windowClock) s.windowClock = true;
    return s;
  }
  function providers(s) {
    const d = snap();
    if (!d || !Array.isArray(d.providers)) return [];
    return C.orderProviders(d.providers.filter((p) => p.enabled && (p.detected || (p.windows || []).length)), s);
  }
  function widgets(s) {
    if (props.showWidgets === false) return [];
    const d = snap() || {};
    return (s.widgets || []).filter((k) => WIDGET_NAMES[k] && (k !== 'battery' || (d.widgets || {}).battery));
  }
  function widgetData() { return (snap() || {}).widgets || {}; }
  const busy = (ps) => ps.some((p) => (p.sessions || []).some((x) => x.state === 'busy'));

  // ------------------------------------------------------------------ layout
  function mode() {
    const m = props.layout || 'auto';
    if (m !== 'auto') return m;
    const slot = window.edgeline ? edgeline.slot() : {};
    if (slot.size === 'S' || H < 110 || W < 240) return 'single';
    if (H >= 250 && W >= 620) return 'board';
    return 'notch';
  }

  function notchBox(ps, ws, s, area) {
    const edge = props.align === 'bottom' ? 'bottom' : 'top';
    const g = C.plan(ps, ws, edge, false);
    const fit = Math.min((area.w - 8) / g.width, area.h / g.height);
    const k = Math.max(0.2, fit * Math.min(1, (Number(props.zoom) || 100) / 100));
    const x = area.x + (area.w - g.width * k) / 2;
    const y = props.align === 'bottom' ? area.y + area.h - g.height * k
      : props.align === 'center' ? area.y + (area.h - g.height * k) / 2 : area.y;
    return { g, edge, k, x, y, w: g.width * k, h: g.height * k };
  }

  function cardsBox(ps, s, area) {
    const n = ps.length;
    if (!n) return null;
    const gap = 12;
    // As big as fits both ways; a long session list is what gets trimmed.
    const tallest = Math.max(...ps.map((p) => Math.min(C.cardLayout(p, 2000, s).contentHeight, 380)));
    const k = Math.max(0.45, Math.min(1.6, (area.w - gap * (n - 1)) / (n * C.D.cardWidth), area.h / tallest));
    const shown = Math.max(1, Math.min(n, Math.floor((area.w + gap) / (C.D.cardWidth * k + gap))));
    const total = shown * C.D.cardWidth * k + (shown - 1) * gap;
    const x0 = area.x + (area.w - total) / 2;
    const maxH = area.h / k;
    const tall = { k, maxH, more: n - shown, items: ps.slice(0, shown).map((p, i) => ({ p, x: x0 + i * (C.D.cardWidth * k + gap), y: area.y, l: C.cardLayout(p, maxH, s) })) };
    // A short, wide tile reads better as a grid of landscape cards.
    const wides = ps.map((p) => ({ p, l: wideLayout(p) }));
    let best = null;
    for (let rows = 1; rows <= n; rows++) {
      const cols = Math.ceil(n / rows);
      const colW = Math.max(...wides.map((x) => x.l.w));
      const wk = Math.min(1.6, (area.w - gap * (cols - 1)) / (cols * colW), (area.h - gap * (rows - 1)) / (rows * WC.h));
      if (!best || wk > best.k) best = { k: wk, rows, cols, colW };
    }
    if (best && best.k > tall.k * 1.1 && best.k >= 0.5) {
      const { k: wk, rows, cols } = best;
      const cellW = (area.w - gap * (cols - 1)) / cols;
      const cardW = Math.min(cellW, best.colW * 1.35 * wk);
      const totalH = rows * WC.h * wk + (rows - 1) * gap;
      const totalW = cols * cardW + (cols - 1) * gap;
      const x0g = area.x + (area.w - totalW) / 2, y0 = area.y + (area.h - totalH) / 2;
      return { k: wk, wide: true, more: 0, items: wides.map((x, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        return { p: x.p, l: wideLayout(x.p, cardW / wk), x: x0g + c * (cardW + gap), y: y0 + r * (WC.h * wk + gap) };
      }) };
    }
    return tall;
  }

  function build() {
    const s = settings();
    C.configureBands(s);
    const ps = providers(s), ws = widgets(s);
    const m = mode();
    const sc = { mode: m, s, ps, ws };
    if (m === 'single') return sc;
    if (m === 'notch') { sc.notch = notchBox(ps, ws, s, { x: 0, y: 0, w: W, h: H }); return sc; }
    if (m === 'cards') { sc.cards = cardsBox(ps, s, { x: 10, y: 8, w: W - 20, h: H - 16 }); return sc; }
    // board: the notch on top; below it the chosen provider's card, laid
    // across the tile. Tapping a ring chooses.
    const stripH = H * 0.44;
    sc.notch = notchBox(ps, ws, s, { x: 0, y: 0, w: W, h: stripH });
    const p = ps.find((q) => q.id === detailId) || pickSingle(sc);
    if (p) {
      const top = sc.notch.y + sc.notch.h + 12;
      const l = wideLayout(p);
      const k = Math.max(0.4, Math.min(1.7, (H - top - 6) / l.h, (W - 16) / l.w));
      // Notch and card read as one group: the card sits under the notch, and
      // what is left over is shared above and below the pair.
      const spare = Math.max(0, H - top - 6 - l.h * k);
      if (spare > 0 && props.align !== 'bottom') { sc.notch.y += spare / 2; }
      sc.detail = { p, l, k, x: (W - l.w * k) / 2, y: sc.notch.y + sc.notch.h + 12, w: l.w * k, h: l.h * k };
    }
    return sc;
  }

  // ------------------------------------------------------------------ drawing
  function background() {
    const b = props.background || 'clear';
    if (b === 'clear') return;
    ctx.fillStyle = b === 'black' ? '#000' : b === 'shell' ? C.P.shell : getComputedStyle(document.body).getPropertyValue('--edgeline-card') || '#111';
    ctx.fillRect(0, 0, W, H);
  }

  function message(title, line) {
    const s = settings();
    const k = Math.min(1.6, Math.max(0.7, H / 160));
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(k, k);
    C.roundRect(cr, -170, -44, 340, 88, 22); C.color(cr, C.P.black); cr.fill();
    C.text(cr, title, 0, -6, 16, C.P.white, 'center', C.W.semi);
    if (line) C.text(cr, C.clipped(line, 46), 0, 18, 12, C.tone(s, 'muted'), 'center', C.W.regular);
    ctx.restore();
  }

  function pickSingle(sc) {
    const want = props.provider || 'busiest';
    if (want !== 'busiest') return sc.ps.find((q) => q.id === want || q.kind === want) || null;
    let best = null, bf = -1;
    for (const q of sc.ps) {
      const f = (C.headline(q, sc.s) || {}).fraction;
      // A live reading beats a stale one, whatever the figures.
      const score = Number.isFinite(f) ? f + (q.status === 'ok' ? 2 : 0) : -1;
      if (score > bf) { best = q; bf = score; }
    }
    return best || sc.ps[0] || null;
  }

  function drawSingle(sc, now, phase) {
    const p = pickSingle(sc);
    if (!p) { message((props.provider || 'busiest') === 'busiest' ? 'No AI tools found' : 'That provider is off', 'Turn one on in Codenotch’s settings'); return; }
    const wide = W / H > 2.1;
    const block = wide ? { w: 300, h: 110 } : { w: 140, h: 142 };
    const k = Math.min(W / block.w, H / block.h) * 0.94;
    const x = (W - block.w * k) / 2, y = (H - block.h * k) / 2;
    sc.single = { p, k, x, y, w: block.w * k, h: block.h * k };
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    C.roundRect(cr, 0, 0, block.w, block.h, 26); C.color(cr, C.P.black); cr.fill();
    const cx = wide ? 58 : block.w / 2, cy = wide ? 42 : 38;
    C.ring(cr, p, cx, cy, phase, 1, sc.s);
    if (!wide) C.text(cr, C.fit(cr, p.name, 12.5, C.W.medium, block.w - 24), block.w / 2, 124, 12.5, C.tone(sc.s, 'muted'), 'center', C.W.medium);
    if (wide) {
      const w = C.headline(p, sc.s);
      C.text(cr, C.fit(cr, p.name, 17, C.W.semi, 175), 112, 34, 17, C.P.white, 'left', C.W.semi, { tracking: -0.2 });
      C.text(cr, C.fit(cr, w ? w.label : (p.message || 'No usage available'), 12, C.W.medium, 175), 112, 56, 12, C.tone(sc.s, 'dim'), 'left', C.W.medium);
      const reset = w ? C.resetCopy(w.resetsAt) : '';
      if (reset) C.text(cr, reset, 112, 76, 12, C.tone(sc.s, 'muted'), 'left', C.W.regular);
      const sessions = (p.sessions || []).length;
      if (sessions) C.text(cr, `${sessions} session${sessions === 1 ? '' : 's'}`, 112, 96, 11, C.tone(sc.s, 'faint'), 'left', C.W.regular);
    }
    ctx.restore();
  }

  function drawNotchAt(sc, nb, now, phase) {
    ctx.save();
    ctx.translate(nb.x, nb.y);
    ctx.scale(nb.k, nb.k);
    C.drawNotch(cr, { providers: sc.ps, widgets: sc.ws, data: widgetData(), settings: sc.s, edge: nb.edge, folded: false,
      phase, progress: anim.open, now });
    ctx.restore();
  }

  function drawCards(sc, cb) {
    if (!cb) return;
    for (const it of cb.items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.scale(cb.k, cb.k);
      if (cb.wide) { it.l.toggles = []; drawWideCard(it.p, it.l, sc.s); ctx.restore(); continue; }
      ctx.beginPath(); ctx.rect(-1, -1, C.D.cardWidth + 2, cb.maxH + 2); ctx.clip(); ctx.beginPath();
      C.drawCard(cr, it.p, C.D.cardWidth, cb.maxH, sc.s);
      ctx.restore();
    }
    if (cb.more > 0) {
      ctx.save();
      ctx.font = font(14, 600); ctx.fillStyle = C.tone(sc.s, 'muted'); ctx.textAlign = 'right';
      ctx.fillText(`+${cb.more} more`, W - 14, H - 10);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------- wide card
  // The extension's card is tall; a short Edge tile is wide. Same parts, same
  // type and colours, laid out across: who, then a column per allowance, then
  // the live sessions with their auto-continue switches.
  const WC = { h: 132, pad: 18, who: 150, col: 176, sess: 236, gap: 18, row: 44 };
  // target: a width to fill, for cards that sit in a grid; the allowance
  // columns take up the slack so every card in a row lines up.
  function wideLayout(p, target) {
    const windows = p.windows || [];
    const sessions = (p.sessions || []).slice(0, 2);
    const cols = windows.length || 1.5;
    const natural = WC.pad * 2 + WC.who + WC.gap + cols * (WC.col + WC.gap) + (sessions.length ? WC.sess : -WC.gap);
    const w = Math.max(natural, target || 0);
    return { windows, sessions, cols, w, h: WC.h, col: WC.col + (w - natural) / cols, toggles: [] };
  }
  function drawWideCard(p, l, s) {
    const muted = C.tone(s, 'muted'), dim = C.tone(s, 'dim');
    C.roundRect(cr, 0, 0, l.w, l.h, C.D.cardCorner); C.color(cr, C.P.shell); cr.fill();
    C.color(cr, C.P.line, 0.6); cr.setLineWidth(1); C.roundRect(cr, 0.5, 0.5, l.w - 1, l.h - 1, C.D.cardCorner); cr.stroke();
    const pad = WC.pad;
    C.glyph(cr, p.glyph, pad + 13, pad + 13, 26);
    C.text(cr, C.fit(cr, p.name, 16.5, C.W.semi, WC.who - 4), pad, pad + 52, 16.5, C.P.white, 'left', C.W.semi, { tracking: -0.2 });
    const n = (p.sessions || []).length;
    const stale = p.status === 'stale' && p.updatedAt ? `Last reading ${Math.max(0, Math.floor((Date.now() / 1000 - p.updatedAt) / 60))} min ago` : '';
    C.text(cr, stale || (n ? `${n} session${n === 1 ? '' : 's'}` : 'No sessions'), pad, pad + 74, 12.5, stale ? C.P.amber : muted, 'left', C.W.regular);
    let x = pad + WC.who + WC.gap;
    const rule = (at) => { cr.newPath(); cr.moveTo(at - WC.gap / 2, pad); cr.lineTo(at - WC.gap / 2, l.h - pad); C.color(cr, C.P.line); cr.setLineWidth(1); cr.stroke(); };
    if (!l.windows.length) {
      // Nothing to show is said plainly, with what to do about it.
      rule(x);
      const head = { needsAuth: 'Sign-in needed', error: 'Could not read usage', unavailable: 'Not available', stale: 'Showing an old reading' }[p.status]
        || (p.status === 'ok' ? 'No allowance reported' : 'No reading');
      const hue = p.status === 'needsAuth' || p.status === 'error' ? C.P.amber : dim;
      C.roundRect(cr, x, pad + 4, 8, 8, 4); C.color(cr, hue); cr.fill();
      C.text(cr, head, x + 16, pad + 14, 16, C.P.white, 'left', C.W.semi, { tracking: -0.2 });
      wrapText(p.message || '', x, pad + 42, l.col * 1.5 - 8, 13, muted, 4);
      x += l.col * 1.5 + WC.gap;
    }
    l.windows.forEach((w, i) => {
      if (i === 0) rule(x);
      const inner = l.col;
      C.text(cr, C.fit(cr, w.label, 14, C.W.medium, inner), x, pad + 14, 14, dim, 'left', C.W.medium);
      const reset = C.resetCopy(w.resetsAt);
      if (reset) C.text(cr, C.fit(cr, reset, 12, C.W.regular, inner), x, pad + 34, 12, muted, 'left', C.W.regular);
      const by = pad + 50;
      C.roundRect(cr, x, by, inner, 6, 3); C.color(cr, C.P.bar); cr.fill();
      if (Number.isFinite(w.fraction) && w.fraction > 0) { C.roundRect(cr, x, by, inner * Math.min(1, w.fraction), 6, 3); C.color(cr, C.band(w.fraction)); cr.fill(); }
      C.text(cr, Number.isFinite(w.fraction) ? C.percentText(w.fraction, s, true) : 'No reading', x, by + 30, 21, C.P.white, 'left', C.W.semi, { tracking: -0.3 });
      x += l.col + WC.gap;
    });
    if (l.sessions.length) {
      rule(x);
      l.sessions.forEach((ss, i) => {
        const y = pad + i * (l.sessions.length === 1 ? 0 : 50);
        const state = ss.state === 'busy' ? 'working' : ss.state;
        const sw = C.textWidth(cr, state, 12, C.W.semi) + 12;
        C.text(cr, C.fit(cr, ss.name, 13.5, C.W.medium, WC.sess - sw), x, y + 13, 13.5, C.P.white, 'left', C.W.medium);
        C.text(cr, state, x + WC.sess, y + 13, 12, ss.state === 'waiting' ? C.P.amber : ss.state === 'busy' ? C.P.green : muted, 'right', C.W.semi);
        const a = ss.autoContinue;
        if (a) {
          const sy = y + 26;
          C.drawSwitch(cr, x + WC.sess - 30, sy, a.on, a.available);
          C.text(cr, '↻ Auto-continue', x, sy + 12, 12, a.on ? C.P.white : dim, 'left', C.W.medium);
          if (l.sessions.length === 1) C.text(cr, C.fit(cr, C.autoContinueText(a), 12, C.W.regular, WC.sess), x, sy + 34, 12, a.on && a.error ? C.P.amber : a.on ? C.P.green : muted, 'left', C.W.regular);
          l.toggles.push({ x: x + WC.sess - 44, y: sy - 8, w: 58, height: 32, key: ss.key, on: !!a.on, available: !!a.available });
        }
      });
      const more = (p.sessions || []).length - l.sessions.length;
      if (more > 0) C.text(cr, `and ${more} more`, x, l.h - pad + 2, 12, muted, 'left', C.W.regular);
    }
  }
  function wrapText(value, x, y, width, size, hex, lines) {
    const words = String(value || '').split(/\s+/);
    let line = '', n = 0;
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && C.textWidth(cr, next, size, C.W.regular) > width) {
        if (++n >= lines) { C.text(cr, C.fit(cr, `${line}…`, size, C.W.regular, width), x, y, size, hex, 'left', C.W.regular); return; }
        C.text(cr, line, x, y, size, hex, 'left', C.W.regular); y += size + 4; line = word;
      } else line = next;
    }
    if (line) C.text(cr, line, x, y, size, hex, 'left', C.W.regular);
  }

  function drawDetail(sc) {
    const d = sc.detail;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.k, d.k);
    d.l.toggles = [];
    drawWideCard(d.p, d.l, sc.s);
    ctx.restore();
    // Which ring the card belongs to: a short bar under that ring's figure.
    const nb = sc.notch;
    const i = nb.g.cells.findIndex((c) => c.kind === 'provider' && c.ref.id === d.p.id);
    if (i >= 0 && anim.open > 0.9 && sc.ps.length > 1) {
      const across = nb.edge === 'top' ? nb.g.depth - 9 : 9;
      const [px, py] = C.point(nb.g, nb.edge, nb.g.cells[i].start + C.D.ring / 2, across);
      ctx.save();
      ctx.translate(nb.x, nb.y); ctx.scale(nb.k, nb.k);
      C.roundRect(cr, px - 11, py - 1.5, 22, 3, 1.5); C.color(cr, C.P.white, 0.85); cr.fill();
      ctx.restore();
    }
  }

  // The tapped cell's card, springing out of it.
  function cardGeometry(sc) {
    const c = anim.card;
    if (!c) return null;
    const isProvider = c.kind === 'provider';
    const p = isProvider ? sc.ps.find((q) => q.id === c.id) : null;
    if (isProvider && !p) return null;
    const wc = isProvider ? null : C.widgetCard(c.ref, widgetData()[c.ref], sc.s);
    const natural = isProvider ? C.cardLayout(p, 900, sc.s).contentHeight : C.widgetCardLayout(wc).height;
    const base = sc.notch ? Math.max(sc.notch.k, 0.8) : 1;
    let k = Math.max(0.45, Math.min(base, (H - 12) / Math.min(natural, 520), (W - 12) / C.D.cardWidth));
    let wide = null;
    if (isProvider && k < 0.85) {
      const wl = wideLayout(p);
      const wk = Math.min(1.5, (H - 12) / wl.h, (W - 12) / wl.w);
      if (wk > k * 1.15) { wide = wl; k = wk; }
    }
    const l = wide || (isProvider ? C.cardLayout(p, (H - 12) / k, sc.s) : null);
    const h = (wide ? wide.h : isProvider ? l.height : natural) * k, w = (wide ? wide.w : C.D.cardWidth) * k;
    let ax = W / 2, ay = H / 2;
    if (sc.notch && c.index != null && sc.notch.g.cells[c.index]) {
      const [px, py] = C.point(sc.notch.g, sc.notch.edge, sc.notch.g.cells[c.index].center, sc.notch.g.depth / 2);
      ax = sc.notch.x + px * sc.notch.k; ay = sc.notch.y + py * sc.notch.k;
    }
    const x = Math.max(6, Math.min(W - w - 6, ax - w / 2));
    const below = sc.notch ? sc.notch.y + sc.notch.h + 6 : 6;
    const y = below + h <= H - 4 ? below : Math.max(6, (H - h) / 2);
    return { p, wc, l, k, x, y, w, h, ax, ay, wide: !!wide };
  }

  function drawCardOverlay(sc) {
    const g = cardGeometry(sc);
    if (!g) return null;
    const t = Math.max(0, Math.min(1, anim.cardP));
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${0.35 * t})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = t;
    const z = 0.9 + 0.1 * Math.min(1.08, Math.max(0, anim.cardP));
    ctx.translate(g.ax, g.ay); ctx.scale(z, z); ctx.translate(-g.ax, -g.ay);
    ctx.translate(g.x, g.y);
    ctx.scale(g.k, g.k);
    if (g.wide) { g.l.toggles = []; drawWideCard(g.p, g.l, sc.s); }
    else if (g.p) C.drawCard(cr, g.p, C.D.cardWidth, g.h / g.k, sc.s);
    else C.drawWidgetCard(cr, g.wc, C.D.cardWidth, sc.s);
    ctx.restore();
    return g;
  }

  function draw() {
    const now = new Date();
    // The busy dot goes round in twelve even steps, like a clock's ticks: a
    // redraw is the whole tile, and the panel composes its window again for
    // each one. Measured on a 2560x720 Edge with a session at work: 20 redraws
    // a second cost 4.4 % of a CPU core for this tile alone.
    const phase = Math.round(Date.now() / 1000 * SPIN / SPIN_STEP) * SPIN_STEP;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    background();
    const d = snap();
    scene = null;
    if (!d) { message('Reading your AI tools…', 'Codenotch is starting'); return; }
    if (!isSample() && !d.ready && d.error) { message('Codenotch could not run', d.error); return; }
    scene = build();
    if (scene.mode === 'single') drawSingle(scene, now, phase);
    else {
      if (scene.notch) drawNotchAt(scene, scene.notch, now, phase);
      if (scene.cards) drawCards(scene, scene.cards);
      if (scene.detail) drawDetail(scene);
      if (scene.mode === 'cards' && !scene.ps.length) message('No AI tools found', 'Turn one on in Codenotch’s settings');
    }
    if (anim.card) scene.overlay = drawCardOverlay(scene);
    if (isSample()) {
      ctx.save(); ctx.font = font(11, 600); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.textAlign = 'right';
      ctx.fillText('SAMPLE DATA', W - 10, H - 8); ctx.restore();
    } else if (d.error) {
      ctx.save(); ctx.font = font(11, 500); ctx.fillStyle = C.P.amber; ctx.textAlign = 'right';
      ctx.fillText(C.clipped(`Last scan failed: ${d.error}`, 60), W - 10, H - 8); ctx.restore();
    }
  }

  // ---------------------------------------------------------------- animation
  const SPIN = 4.49;                 // radians a second the busy dot travels
  const SPIN_STEP = Math.PI / 6;     // a twelfth of a turn per redraw
  const SPIN_MS = Math.round(1000 * SPIN_STEP / SPIN);   // about 117 ms
  function step(dt) {
    let moving = false;
    if (props.animate === false) { anim.open = 1; anim.openV = 0; anim.cardP = anim.cardTarget; anim.cardV = 0; }
    else {
      if (!C.settled(anim.open, anim.openV, 1)) { [anim.open, anim.openV] = C.spring(anim.open, anim.openV, 1, dt, 120, 18); moving = true; }
      else { anim.open = 1; anim.openV = 0; }
      if (anim.card && !C.settled(anim.cardP, anim.cardV, anim.cardTarget)) {
        [anim.cardP, anim.cardV] = C.spring(anim.cardP, anim.cardV, anim.cardTarget, dt, 260, 24); moving = true;
      } else { anim.cardP = anim.cardTarget; anim.cardV = 0; }
    }
    if (anim.card && anim.cardTarget === 0 && anim.cardP <= 0.01) { anim.card = null; anim.cardP = 0; anim.cardV = 0; }
    if (anim.card && anim.cardTarget === 1 && Date.now() - anim.cardAt > (Number(props.cardSeconds) || 12) * 1000) { closeCard(); moving = true; }
    return moving;
  }

  function frame(t) {
    raf = 0;
    if (!visible) return;
    const dt = lastFrame ? Math.min(0.05, (t - lastFrame) / 1000) : 1 / 60;
    lastFrame = t;
    const moving = step(dt);
    draw();
    const spinning = props.animate !== false && scene && busy(scene.ps);
    if (moving) raf = requestAnimationFrame(frame);
    else {
      lastFrame = 0;
      clearTimeout(timer);
      // A busy session's dot orbits its ring; otherwise once a second (clock).
      timer = setTimeout(kick, spinning ? SPIN_MS : anim.card ? 250 : 1000);
    }
  }
  function kick() {
    clearTimeout(timer);
    if (VIEW() !== 'full') { drawView(); return; }
    canvas.hidden = false;
    viewsEl.hidden = true;
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }

  // The focused widgets: HTML, redrawn when the data, settings or size change.
  function drawView() {
    if (!window.CNViews) return;
    canvas.hidden = true;
    viewsEl.hidden = false;
    const s = settings();
    C.configureBands(s);
    const d = snap();
    window.CNViews.render(viewsEl, { view: VIEW(), data: d, settings: s, providers: d ? providers(s) : [], props, sample: isSample(), toggleAuto, openSheet });
  }
  function unfold() { anim.open = props.animate === false ? 1 : 0; anim.openV = 0; kick(); }

  // --------------------------------------------------------------------- taps
  function openCard(hit) {
    if (props.tapCards === false) return;
    const ref = hit.kind === 'provider' ? { kind: 'provider', id: hit.ref.id, index: hit.index } : { kind: 'widget', ref: hit.ref, index: hit.index };
    const same = anim.card && anim.card.kind === ref.kind && anim.card.index === ref.index && anim.card.id === ref.id && anim.cardTarget === 1;
    if (same) { closeCard(); return; }
    // The spring keeps its position and velocity: a card opened while another
    // is closing carries on from wherever that one was (AC-5.9.5).
    anim.card = ref;
    anim.cardTarget = 1;
    anim.cardAt = Date.now();
    kick();
  }
  function closeCard() { if (anim.card) { anim.cardTarget = 0; kick(); } }

  async function toggleAuto(p, row) {
    if (isSample()) { toast('Sample data: nothing to change'); return; }
    if (!row.available) { toast('Auto-continue needs the session to run in tmux'); return; }
    const session = (p.sessions || []).find((x) => x.key === row.key);
    // Optimistic, as in the extension: the switch moves now, the worker confirms.
    if (session) session.autoContinue = { ...session.autoContinue, on: !row.on, next: null, error: null, running: false };
    kick();
    try {
      const d = await edgeline.call('codenotch.autoContinue', { key: row.key, on: !row.on });
      if (d && d.providers) live = d;
      toast(`Auto-continue ${row.on ? 'off' : 'on'}${session ? ` for “${C.clipped(session.name, 28)}”` : ''}`);
    } catch (e) { toast(e.message || 'Could not change auto-continue'); }
    kick();
  }

  function cardRowAt(l, lx, ly) {
    if (lx < 0 || lx > C.D.cardWidth) return null;
    return l.toggles.find((t) => ly >= t.y - 4 && ly <= t.y + t.height + 4) || null;
  }

  function onTap(x, y) {
    const sc = scene;
    if (!sc || !sheet.hidden) return;
    if (anim.card && sc.overlay && anim.cardTarget === 1) {
      const g = sc.overlay;
      if (x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h) {
        anim.cardAt = Date.now();
        const lx = (x - g.x) / g.k, ly = (y - g.y) / g.k;
        const row = !g.p ? null : g.wide ? g.l.toggles.find((t) => lx >= t.x && lx <= t.x + t.w && ly >= t.y && ly <= t.y + t.height) : cardRowAt(g.l, lx, ly);
        if (row) toggleAuto(g.p, row);
        return;
      }
      closeCard();
      // and the same tap may open another cell's card
    }
    if (sc.mode === 'single') {
      if (sc.single && x >= sc.single.x && x <= sc.single.x + sc.single.w) openCard({ kind: 'provider', ref: sc.single.p, index: null });
      return;
    }
    if (sc.notch) {
      const nb = sc.notch;
      const lx = (x - nb.x) / nb.k, ly = (y - nb.y) / nb.k;
      if (lx >= 0 && ly >= 0 && lx <= nb.g.width && ly <= nb.g.height) {
        const hit = C.hitTest(nb.g, nb.edge, lx, ly);
        if (hit && hit.kind === 'gear') openSheet();
        else if (hit && hit.kind === 'provider' && sc.detail) { detailId = hit.ref.id; kick(); }
        else if (hit) openCard(hit);
        return;
      }
    }
    if (sc.detail) {
      const d = sc.detail, lx = (x - d.x) / d.k, ly = (y - d.y) / d.k;
      const row = d.l.toggles.find((t) => lx >= t.x && lx <= t.x + t.w && ly >= t.y && ly <= t.y + t.height);
      if (row) toggleAuto(d.p, row);
      return;
    }
    if (sc.cards) {
      for (const it of sc.cards.items) {
        const lx = (x - it.x) / sc.cards.k, ly = (y - it.y) / sc.cards.k;
        if (sc.cards.wide) {
          const row = (it.l.toggles || []).find((t) => lx >= t.x && lx <= t.x + t.w && ly >= t.y && ly <= t.y + t.height);
          if (row) { toggleAuto(it.p, row); return; }
          continue;
        }
        if (lx >= 0 && lx <= C.D.cardWidth && ly >= 0 && ly <= it.l.height) {
          const row = cardRowAt(it.l, lx, ly);
          if (row) toggleAuto(it.p, row);
          return;
        }
      }
    }
  }

  canvas.addEventListener('click', (e) => { const r = canvas.getBoundingClientRect(); onTap(e.clientX - r.left, e.clientY - r.top); });
  viewsEl.addEventListener('click', (e) => { if (window.CNViews) window.CNViews.onClick(e); });
  // A long press anywhere opens the settings sheet (the gear may be off-screen at small sizes).
  let pressTimer = 0;
  for (const target of [canvas, viewsEl]) {
    target.addEventListener('pointerdown', (e) => {
      clearTimeout(pressTimer);
      if (e.target.closest && e.target.closest('button')) return;
      pressTimer = setTimeout(openSheet, 650);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) target.addEventListener(ev, () => clearTimeout(pressTimer));
  }

  // ------------------------------------------------------------ settings sheet
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'value') n.value = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  }
  function toggle(on, change, label) {
    return el('button', { class: `cn-switch${on ? ' on' : ''}`, role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label,
      onclick: (e) => { e.stopPropagation(); change(!on); } }, el('i'));
  }
  function toast(msg) {
    const box = document.getElementById('toasts');
    const t = el('div', { class: 'cn-toast' }, msg);
    box.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2600);
  }
  async function act(action, params, done) {
    if (isSample()) { toast('Sample data: turn it off in the tile’s settings to change Codenotch'); return; }
    try {
      const r = await edgeline.call(action, params);
      if (r && r.providers) live = r;
      if (done) done(r);
      kick(); renderSheet();
    } catch (e) { toast(e.message || 'Codenotch did not accept that'); }
  }
  const sheetState = { results: null, query: '', searching: false };

  function openSheet() { if (!sheet.hidden) return; closeCard(); sheet.hidden = false; renderSheet(); }
  function closeSheet() { sheet.hidden = true; sheet.replaceChildren(); kick(); }

  function usageLine(p, s) {
    const w = C.headline(p, s);
    if (!w) return 'No usage reported';
    const reset = C.resetCopy(w.resetsAt);
    return `${w.label}: ${C.percentText(w.fraction, s, true)}${reset ? ' · ' + reset : ''}`;
  }

  function renderSheet() {
    if (sheet.hidden) return;
    const keepScroll = sheet.firstChild ? sheet.firstChild.scrollTop : 0;
    const d = snap() || {};
    const s = settings();
    const all = Array.isArray(d.providers) ? d.providers : [];
    const updated = d.generatedAt ? new Date(d.generatedAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
    const workerLine = isSample() ? 'Sample data: nothing here is real'
      : d.worker === 'installed' ? 'Shared with the Codenotch GNOME extension'
        : d.worker === 'bundled' ? 'EdgeLine’s built-in copy of the Codenotch worker' : `Worker: ${d.worker || 'unknown'}`;
    const setKey = (key, value) => act('codenotch.set', { key, value });
    const ws = Array.isArray(s.widgets) ? s.widgets : [];
    const row = (title, sub, control) => el('div', { class: 'cn-row' }, el('div', { class: 'cn-rowtext' }, el('b', {}, title), sub ? el('small', {}, sub) : null), control);

    const providerRows = all.map((p) => el('div', { class: 'cn-row' },
      el('span', { class: `cn-dot ${p.enabled ? (p.status === 'ok' ? 'ok' : p.status === 'stale' ? 'warn' : 'bad') : 'off'}` }),
      el('div', { class: 'cn-rowtext' }, el('b', {}, p.name),
        el('small', {}, p.enabled ? (p.status === 'ok' ? usageLine(p, s) : (p.message || p.status)) : 'Off: its sign-in is never read')),
      toggle(!!p.enabled, (on) => act(on ? 'codenotch.enable' : 'codenotch.disable', { id: p.id }), p.name)));

    const widgetChips = Object.keys(WIDGET_NAMES).map((k) => el('button', {
      class: `cn-chip${ws.includes(k) ? ' on' : ''}`,
      onclick: () => setKey('widgets', ws.includes(k) ? ws.filter((x) => x !== k) : [...ws, k]),
    }, WIDGET_NAMES[k]));

    async function runSearch() {
      if (!sheetState.query.trim() || isSample()) return;
      sheetState.searching = true; renderSheet();
      try { sheetState.results = await edgeline.call('codenotch.search', { place: sheetState.query }); }
      catch (e) { sheetState.results = []; toast(e.message || 'Search failed'); }
      sheetState.searching = false; renderSheet();
    }
    const search = el('input', { class: 'cn-input', placeholder: 'City or place', value: sheetState.query,
      oninput: (e) => { sheetState.query = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter') runSearch(); } });
    const results = (sheetState.results || []).slice(0, 5).map((r) => el('button', { class: 'cn-result',
      onclick: () => act('codenotch.location', { location: r }, () => { sheetState.results = null; sheetState.query = ''; toast(`Weather for ${r.label}`); }) }, r.label));
    if (sheetState.results && !sheetState.results.length) results.push(el('small', { class: 'cn-none' }, 'No places found'));

    const slider = (key, label, min, max, value) => el('label', { class: 'cn-slider' }, el('span', {}, label),
      el('input', { type: 'range', min, max, step: 5, value, oninput: (e) => { e.target.nextSibling.textContent = `${e.target.value}%`; },
        onchange: (e) => setKey(key, Number(e.target.value)) }),
      el('em', {}, `${value}%`));

    const box = el('div', { class: 'cn-sheet' },
      el('header', {},
        el('div', {}, el('h2', {}, 'Codenotch'), el('small', {}, `${workerLine} · updated ${updated}`)),
        el('div', { class: 'cn-actions' },
          el('button', { class: 'cn-btn', onclick: () => act('codenotch.refresh', {}, () => toast('Refreshed')) }, 'Refresh'),
          el('button', { class: 'cn-btn primary', onclick: closeSheet }, 'Done'))),
      el('div', { class: 'cn-cols' },
        el('section', {}, el('h3', {}, 'AI tools'), ...providerRows),
        el('section', {},
          el('h3', {}, 'Widgets on the notch'), el('div', { class: 'cn-chips' }, widgetChips),
          el('h3', {}, 'Weather place'),
          el('div', { class: 'cn-place' }, el('span', {}, s.weatherPlace || 'None set'),
            s.weatherPlace ? el('button', { class: 'cn-link', onclick: () => act('codenotch.location', { location: {} }) }, 'Clear') : null),
          el('div', { class: 'cn-search' }, search, el('button', { class: 'cn-btn', onclick: runSearch }, sheetState.searching ? '…' : 'Search')),
          results.length ? el('div', { class: 'cn-results' }, results) : null),
        el('section', {},
          el('h3', {}, 'Clock and figures'),
          row('24-hour clock', '', toggle(!!s.clock24, (on) => setKey('clock24', on), '24-hour clock')),
          row('Seconds', '', toggle(!!s.clockSeconds, (on) => setKey('clockSeconds', on), 'Seconds')),
          row('Show what is left', 'Instead of what is used', toggle(s.quotaDisplay === 'remaining', (on) => setKey('quotaDisplay', on ? 'remaining' : 'used'), 'Show what is left')),
          row('Forecast', 'When each limit will run out', toggle(!!s.forecast, (on) => setKey('forecast', on), 'Forecast')),
          row('Stepped colours', 'Instead of a smooth blend', toggle(s.bandStyle === 'stepped', (on) => setKey('bandStyle', on ? 'stepped' : 'smooth'), 'Stepped colours')),
          slider('watchThreshold', 'Orange from', 20, 95, Number(s.watchThreshold) || 70),
          slider('criticalThreshold', 'Red from', 25, 100, Number(s.criticalThreshold) || 90))),
      el('p', { class: 'cn-foot' }, 'These are Codenotch’s own settings: the GNOME extension sees every change, and its changes show up here. The tile’s look is in its EdgeLine settings.'));
    sheet.replaceChildren(box);
    box.scrollTop = keepScroll;
  }

  // ---------------------------------------------------------------- lifecycle
  function resize() {
    const r = document.body.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    kick();
  }
  new ResizeObserver(resize).observe(document.body);

  edgeline.ready(async () => {
    edgeline.onProps((p) => {
      const was = isSample();
      props = p || {};
      if (was !== isSample()) { sampleData = null; unfold(); }
      kick(); renderSheet();
    });
    edgeline.onSlot(resize);
    edgeline.onVisibility((v) => { visible = v !== false; if (visible) unfold(); });
    edgeline.subscribe('codenotch', (d) => {
      if (!d) return;
      const first = !live || !live.ready;
      const wasSample = isSample();
      live = d;
      if (wasSample !== isSample()) sampleData = null;
      if (first && d.ready) unfold();
      kick(); renderSheet();
    });
    resize();
    unfold();
    // Wakes the shared provider; after this it publishes on its own.
    try { const d = await edgeline.call('codenotch.state'); if (d) { live = d; kick(); } }
    catch (e) { if (!live) { live = { ready: false, error: e.message || 'not available', providers: [] }; kick(); } }
  });
})();
