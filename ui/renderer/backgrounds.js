// EdgeLine: animated page backgrounds (M3, "Animated backgrounds within budget").
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A page's background is a layer behind its tiles, inside the board, so it
// scales with the panel and shows in the editor's preview too. Most are pure
// CSS (soft gradients and patterns whose layers only move, so the compositor
// animates them without repainting). The particle ones draw on a small canvas
// at most 30 times a second. Everything stops while the panel is hidden, with
// Reduce motion, in Low power mode, and (by default) on battery.
//
// page.bg = { id, speed: 0.5 | 1 | 2, dim: 0..60 }   (id '' or missing: none)
(function (root) {
  const W = root.EdgeWidgets = root.EdgeWidgets || {};

  // kind: css (the class does it all), canvas (a drawer below).
  // blobs: how many soft colour layers the CSS theme moves.
  W.BACKGROUNDS = [
    // Dark, minimal
    { id: 'midnight', name: 'Midnight', group: 'Minimal', kind: 'css', blobs: 2 },
    { id: 'black', name: 'Black glow', group: 'Minimal', kind: 'css', blobs: 2 },
    { id: 'mono', name: 'Graphite', group: 'Minimal', kind: 'css', blobs: 3 },
    { id: 'carbon', name: 'Carbon', group: 'Minimal', kind: 'css', blobs: 1 },
    { id: 'dots', name: 'Dots', group: 'Minimal', kind: 'css', blobs: 1 },
    { id: 'lines', name: 'Lines', group: 'Minimal', kind: 'css', blobs: 1 },
    // Colourful, dark
    { id: 'aurora', name: 'Aurora', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'nebula', name: 'Nebula', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'haze', name: 'Purple haze', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'ocean', name: 'Ocean', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'sunset', name: 'Sunset', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'ember', name: 'Ember', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'forest', name: 'Forest', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'waves', name: 'Waves', group: 'Colour', kind: 'css', blobs: 3 },
    { id: 'synth', name: 'Synthwave', group: 'Colour', kind: 'css', blobs: 2 },
    { id: 'neon', name: 'Neon edge', group: 'Colour', kind: 'css', blobs: 1 },
    // Light
    { id: 'daylight', name: 'Daylight', group: 'Light', kind: 'css', blobs: 2, light: true },
    { id: 'paper', name: 'Paper', group: 'Light', kind: 'css', blobs: 3, light: true },
    { id: 'cloud', name: 'Clouds', group: 'Light', kind: 'css', blobs: 4, light: true },
    { id: 'mint', name: 'Mint', group: 'Light', kind: 'css', blobs: 3, light: true },
    { id: 'sorbet', name: 'Sorbet', group: 'Light', kind: 'css', blobs: 4, light: true },
    // Particles
    { id: 'stars', name: 'Starfield', group: 'Particles', kind: 'canvas' },
    { id: 'snow', name: 'Snowfall', group: 'Particles', kind: 'canvas' },
    { id: 'fireflies', name: 'Fireflies', group: 'Particles', kind: 'canvas' },
    { id: 'bokeh', name: 'Bokeh', group: 'Particles', kind: 'canvas' },
    { id: 'matrix', name: 'Code rain', group: 'Particles', kind: 'canvas' },
  ];
  W.BG_GROUPS = ['Minimal', 'Colour', 'Light', 'Particles'];
  W.BG_SPEEDS = [[0.5, 'Slow'], [1, 'Normal'], [2, 'Fast']];

  // A page's background, cleaned: null for none.
  W.bgOf = function bgOf(page) {
    const b = page && page.bg;
    if (!b || typeof b !== 'object') return null;
    const def = W.BACKGROUNDS.find((x) => x.id === b.id);
    if (!def) return null;
    const sp = Number(b.speed);
    const dim = Number(b.dim);
    return {
      id: def.id,
      speed: W.BG_SPEEDS.some(([v]) => v === sp) ? sp : 1,
      dim: Number.isFinite(dim) ? Math.min(60, Math.max(0, Math.round(dim))) : 0,
    };
  };

  // ----------------------------------------------------------- pausing
  // One switch for every background on this page (panel or preview).
  let paused = false;
  const running = new Set();
  W.setBackgroundsPaused = function setBackgroundsPaused(v) {
    v = !!v;
    if (v === paused) return;
    paused = v;
    if (typeof document !== 'undefined') document.documentElement.classList.toggle('bg-paused', v);
    for (const r of running) (v ? r.stop() : r.start());
  };
  W.backgroundsPaused = () => paused;

  // ----------------------------------------------------------- canvas drawers
  // Each gets (ctx, w, h, rand) once to set up and returns draw(dtSeconds).
  const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const DRAW = {
    stars(c, w, h, r) {
      const s = Array.from({ length: Math.round((w * h) / 2600) }, () => ({ x: r() * w, y: r() * h, z: 0.25 + r() * 0.75, t: r() * 6.28 }));
      return (dt) => {
        c.fillStyle = '#03050b'; c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w * 0.7, h * 0.2, 0, w * 0.7, h * 0.2, w * 0.6);
        g.addColorStop(0, 'rgba(60,70,160,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (const p of s) {
          p.x -= p.z * 12 * dt; p.t += dt * (1 + p.z);
          if (p.x < -2) { p.x = w + 2; p.y = r() * h; }
          const a = 0.35 + 0.65 * p.z * (0.75 + 0.25 * Math.sin(p.t));
          c.fillStyle = `rgba(220,230,255,${a.toFixed(3)})`;
          const sz = p.z * 1.6 + 0.3;
          c.fillRect(p.x, p.y, sz, sz);
        }
      };
    },
    snow(c, w, h, r) {
      const f = Array.from({ length: Math.round((w * h) / 3800) }, () => ({ x: r() * w, y: r() * h, z: 0.3 + r() * 0.7, ph: r() * 6.28 }));
      return (dt) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#0b1424'); g.addColorStop(1, '#1b2a40');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(255,255,255,.85)';
        for (const p of f) {
          p.y += (10 + 22 * p.z) * dt; p.ph += dt * 0.8;
          p.x += Math.sin(p.ph) * 6 * dt * p.z;
          if (p.y > h + 3) { p.y = -3; p.x = r() * w; }
          c.globalAlpha = 0.35 + 0.6 * p.z;
          c.beginPath(); c.arc(p.x, p.y, 0.6 + p.z * 1.6, 0, 6.283); c.fill();
        }
        c.globalAlpha = 1;
      };
    },
    fireflies(c, w, h, r) {
      const f = Array.from({ length: Math.max(14, Math.round((w * h) / 9000)) }, () => ({ x: r() * w, y: r() * h, a: r() * 6.28, v: 4 + r() * 8, t: r() * 6.28 }));
      return (dt) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#06110c'); g.addColorStop(1, '#0d1f14');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (const p of f) {
          p.a += (r() - 0.5) * dt * 2; p.t += dt * 1.4;
          p.x += Math.cos(p.a) * p.v * dt; p.y += Math.sin(p.a) * p.v * dt;
          if (p.x < 0) p.x += w; if (p.x > w) p.x -= w; if (p.y < 0) p.y += h; if (p.y > h) p.y -= h;
          const glow = 0.25 + 0.75 * Math.max(0, Math.sin(p.t));
          const rad = 6 + 6 * glow;
          const gg = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          gg.addColorStop(0, `rgba(255,226,120,${(0.9 * glow).toFixed(3)})`); gg.addColorStop(1, 'rgba(255,200,80,0)');
          c.fillStyle = gg; c.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
        }
      };
    },
    bokeh(c, w, h, r) {
      const cols = ['120,140,255', '200,110,255', '90,210,255', '255,140,190'];
      const b = Array.from({ length: 16 }, () => ({ x: r() * w, y: r() * h, rad: h * (0.08 + r() * 0.22), vx: (r() - 0.5) * 6, vy: (r() - 0.5) * 4, c: cols[Math.floor(r() * cols.length)], a: 0.05 + r() * 0.12 }));
      return (dt) => {
        c.fillStyle = '#080a14'; c.fillRect(0, 0, w, h);
        for (const p of b) {
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.x < -p.rad) p.x = w + p.rad; if (p.x > w + p.rad) p.x = -p.rad;
          if (p.y < -p.rad) p.y = h + p.rad; if (p.y > h + p.rad) p.y = -p.rad;
          const g = c.createRadialGradient(p.x, p.y, p.rad * 0.55, p.x, p.y, p.rad);
          g.addColorStop(0, `rgba(${p.c},${p.a})`); g.addColorStop(1, `rgba(${p.c},0)`);
          c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, p.rad, 0, 6.283); c.fill();
        }
      };
    },
    matrix(c, w, h, r) {
      const size = Math.max(8, Math.round(h / 34));
      const cols = Math.ceil(w / size);
      const drops = Array.from({ length: cols }, () => ({ y: r() * h / size, v: 3 + r() * 6 }));
      const glyphs = 'アイウエオカキクケコサシスセソ0123456789ABCDEF<>{}[]=+*';
      c.fillStyle = '#010401'; c.fillRect(0, 0, w, h);
      return (dt) => {
        c.fillStyle = `rgba(1,4,1,${Math.min(1, 2.2 * dt).toFixed(3)})`; c.fillRect(0, 0, w, h);
        c.font = `${size}px monospace`;
        for (let i = 0; i < cols; i++) {
          const d = drops[i];
          const prev = Math.floor(d.y);
          d.y += d.v * dt;
          if (Math.floor(d.y) !== prev) {
            const ch = glyphs[Math.floor(r() * glyphs.length)];
            c.fillStyle = 'rgba(160,255,170,.95)';
            c.fillText(ch, i * size, Math.floor(d.y) * size);
          }
          if (d.y * size > h && r() > 0.97) { d.y = 0; d.v = 3 + r() * 6; }
        }
      };
    },
  };

  // Starts a canvas background in host; returns a handle (stop, start, dispose).
  function canvasBg(host, id, speed, still) {
    const cv = document.createElement('canvas');
    host.append(cv);
    // Soft looks render at a fraction of the size; the browser scales them up.
    const scale = id === 'matrix' || id === 'stars' ? 0.5 : 0.35;
    const w = Math.max(32, Math.round((host.clientWidth || 2560) * scale));
    const h = Math.max(18, Math.round((host.clientHeight || 720) * scale));
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { alpha: false });
    const draw = DRAW[id](ctx, w, h, rnd(7));
    let raf = 0, last = 0, on = false;
    let seen = false;
    const frame = (t) => {
      raf = 0;
      if (!on) return;
      // A thumbnail the editor has redrawn away: stop for good.
      if (cv.isConnected) seen = true;
      else if (seen) { handle.dispose(); return; }
      // 30 fps at most: skip frames until 33 ms have passed.
      if (t - last >= 33) {
        const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.033;
        last = t;
        draw(dt * speed);
      }
      raf = requestAnimationFrame(frame);
    };
    const handle = {
      start() { if (on || still) return; on = true; last = 0; raf = requestAnimationFrame(frame); },
      stop() { on = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
      dispose() { handle.stop(); running.delete(handle); },
    };
    // First frames at once, so a paused or still background is not blank.
    for (let i = 0; i < (id === 'matrix' ? 40 : 1); i++) draw(0.05);
    running.add(handle);
    if (!paused) handle.start();
    return handle;
  }

  // Builds a background element for (bg) at any size.
  W.makeBackground = function makeBackground(bg) {
    const def = bg && W.BACKGROUNDS.find((x) => x.id === bg.id);
    if (!def) return null;
    const el = document.createElement('div');
    el.className = `pbg pbg-${def.id}${def.light ? ' pbg-light' : ''}`;
    el.style.setProperty('--pbg-speed', String(bg.speed || 1));
    el.style.setProperty('--pbg-dim', String((bg.dim || 0) / 100));
    el.setAttribute('aria-hidden', 'true');
    if (def.kind === 'css') {
      for (let i = 0; i < (def.blobs || 0); i++) el.append(document.createElement('i'));
    }
    return el;
  };

  // Puts the page's background into the board (kept when unchanged).
  W.mountBackground = function mountBackground(board, page) {
    const bg = W.bgOf(page);
    const key = bg ? `${bg.id}|${bg.speed}|${bg.dim}|${board.clientWidth}x${board.clientHeight}` : '';
    let cur = board.querySelector(':scope > .pbg');
    if (cur && cur.dataset.key === key) return;
    if (cur) { if (cur._bg) cur._bg.dispose(); cur.remove(); cur = null; }
    board.classList.toggle('has-bg', !!bg);
    if (!bg) return;
    const el = W.makeBackground(bg);
    el.dataset.key = key;
    board.prepend(el);
    const def = W.BACKGROUNDS.find((x) => x.id === bg.id);
    if (def.kind === 'canvas') el._bg = canvasBg(el, def.id, bg.speed, false);
  };

  // A thumbnail for the gallery: it moves (faster than on a page, so the
  // motion reads at this size), unless Reduce motion is on.
  W.backgroundThumb = function backgroundThumb(id) {
    const still = typeof document !== 'undefined' && document.body
      && (document.body.classList.contains('reduce-motion')
        || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));
    const def = W.BACKGROUNDS.find((x) => x.id === id);
    const el = W.makeBackground({ id, speed: 1, dim: 0 });
    if (!el) return null;
    el.classList.add('pbg-thumb');
    if (def.kind === 'canvas') {
      // Drawn once the thumbnail is in the page and has a size.
      requestAnimationFrame(() => { if (el.isConnected) el._bg = canvasBg(el, id, 3, still); });
    }
    return el;
  };
})(typeof window !== 'undefined' ? window : globalThis);
