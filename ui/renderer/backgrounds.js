// EdgeLine: animated page backgrounds (M3, "Animated backgrounds within budget").
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A page's background is a layer behind its tiles, inside the board, so it
// scales with the panel and shows in the editor's preview too. Most are pure
// CSS (soft gradients and patterns whose layers only move). Their animations
// are held and moved on by a slow clock (see "slow clock" below): left to the
// browser, a glow that takes 40 seconds to cross the panel still had the whole
// panel put together again 60 times a second. The particle ones draw on a
// small canvas at most 30 times a second. Everything stops while the panel is
// hidden, with Reduce motion, in Low power mode, and (by default) on battery.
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
    { id: 'rain', name: 'Rain', group: 'Particles', kind: 'canvas' },
    { id: 'constellation', name: 'Constellations', group: 'Particles', kind: 'canvas' },
    { id: 'embers', name: 'Embers', group: 'Particles', kind: 'canvas' },
    { id: 'bubbles', name: 'Bubbles', group: 'Particles', kind: 'canvas' },
    // More moving colour
    { id: 'lagoon', name: 'Lagoon', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'lava', name: 'Lava', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'cosmic', name: 'Cosmic', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'cyber', name: 'Cyber', group: 'Colour', kind: 'css', blobs: 3 },
    { id: 'arctic', name: 'Arctic', group: 'Colour', kind: 'css', blobs: 4 },
    { id: 'flow', name: 'Gradient flow', group: 'Minimal', kind: 'css', blobs: 1 },
    { id: 'scan', name: 'Scanline', group: 'Minimal', kind: 'css', blobs: 1 },
    { id: 'breathe', name: 'Breathe', group: 'Minimal', kind: 'css', blobs: 1 },
    // Static: nothing moves, no cost at all
    { id: 'obsidian', name: 'Obsidian', group: 'Solid', kind: 'static' },
    { id: 'slate', name: 'Slate', group: 'Solid', kind: 'static' },
    { id: 'navy', name: 'Navy', group: 'Solid', kind: 'static' },
    { id: 'plum', name: 'Plum', group: 'Solid', kind: 'static' },
    { id: 'wine', name: 'Wine', group: 'Solid', kind: 'static' },
    { id: 'pine', name: 'Pine', group: 'Solid', kind: 'static' },
    { id: 'steel', name: 'Steel', group: 'Solid', kind: 'static' },
    { id: 'espresso', name: 'Espresso', group: 'Solid', kind: 'static' },
    { id: 'twilight', name: 'Twilight', group: 'Mesh', kind: 'static' },
    { id: 'deepsea', name: 'Deep sea', group: 'Mesh', kind: 'static' },
    { id: 'dusk', name: 'Dusk', group: 'Mesh', kind: 'static' },
    { id: 'royal', name: 'Royal', group: 'Mesh', kind: 'static' },
    { id: 'mojito', name: 'Mojito', group: 'Mesh', kind: 'static' },
    { id: 'rosewood', name: 'Rosewood', group: 'Mesh', kind: 'static' },
    { id: 'spotlight', name: 'Spotlight', group: 'Mesh', kind: 'static' },
    { id: 'vignette', name: 'Vignette', group: 'Mesh', kind: 'static' },
    { id: 'grid', name: 'Grid', group: 'Pattern', kind: 'static' },
    { id: 'blueprint', name: 'Blueprint', group: 'Pattern', kind: 'static' },
    { id: 'dotgrid', name: 'Dot grid', group: 'Pattern', kind: 'static' },
    { id: 'pinstripe', name: 'Pinstripe', group: 'Pattern', kind: 'static' },
    { id: 'diagonal', name: 'Diagonal', group: 'Pattern', kind: 'static' },
    { id: 'checks', name: 'Checks', group: 'Pattern', kind: 'static' },
    { id: 'ripples', name: 'Ripples', group: 'Pattern', kind: 'static' },
    { id: 'porcelain', name: 'Porcelain', group: 'Bright', kind: 'static', light: true },
    { id: 'sand', name: 'Sand', group: 'Bright', kind: 'static', light: true },
    { id: 'skyfade', name: 'Sky', group: 'Bright', kind: 'static', light: true },
    { id: 'blush', name: 'Blush', group: 'Bright', kind: 'static', light: true },
  ];
  for (const b of W.BACKGROUNDS) b.motion = b.kind === 'static' ? 'static' : 'animated';
  // The gallery: still ones first (they cost nothing), then the moving ones.
  W.BG_CATEGORIES = [
    { id: 'static', name: 'Static', note: 'Never move, cost nothing', groups: ['Solid', 'Mesh', 'Pattern', 'Bright'] },
    { id: 'animated', name: 'Animated', note: 'Drift slowly; stop when the panel is hidden', groups: ['Minimal', 'Colour', 'Light', 'Particles'] },
  ];
  W.BG_GROUPS = W.BG_CATEGORIES[1].groups;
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
    for (const f of pauseSubs) { try { f(v); } catch { /* one listener failing must not stop the rest */ } }
  };
  W.backgroundsPaused = () => paused;
  // Tiles with their own motion (videos, slideshows, embeds) follow the same
  // pause as the backgrounds: (paused) => void; returns an unsubscribe.
  const pauseSubs = new Set();
  W.onBackgroundsPaused = (f) => { pauseSubs.add(f); return () => pauseSubs.delete(f); };

  // ----------------------------------------------------------- slow clock
  // A CSS background moves slowly, and a running CSS animation makes the
  // browser compose the whole panel again on every screen refresh whether or
  // not anything visibly moved. Measured on a 2560x720 panel with the Black
  // glow background (two faint glows): about 20 % of a CPU core, against 3 %
  // for the same page standing still. So each endless animation under the
  // background is held, and its clock is moved on by hand: about 240 steps for
  // one pass, never fewer than 4 nor more than 30 a second. A step is then
  // about one pixel of travel, which looks the same and costs a fraction.
  const STEPS_PER_PASS = 240, MIN_HZ = 4, MAX_HZ = 30;
  const stepMs = (durationMs) => {
    const secs = Number(durationMs) > 0 ? Number(durationMs) / 1000 : 1;
    return 1000 / Math.min(MAX_HZ, Math.max(MIN_HZ, STEPS_PER_PASS / secs));
  };
  W.bgStepMs = stepMs;
  // Holds the endless animations under el and steps them; returns a handle
  // (start, stop, dispose, tick). clock is { now, set, clear } for the tests.
  function slowClock(el, clock) {
    const c = clock || {
      now: () => performance.now(),
      set: (f, ms) => setInterval(f, ms),
      clear: (id) => clearInterval(id),
    };
    let held = [], timer = 0, every = 0, on = false, last = 0, looked = -Infinity, seen = false;
    // Animations appear once the element is styled, and are made anew when a
    // page comes back from display:none: look again every two seconds.
    const adopt = (now) => {
      looked = now;
      const live = typeof el.getAnimations === 'function' ? el.getAnimations({ subtree: true }) : [];
      held = held.filter((h) => live.includes(h.a));
      for (const a of live) {
        if (held.some((h) => h.a === a)) continue;
        const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
        if (!t || t.iterations !== Infinity) continue;   // a one-off transition runs by itself
        a.pause();
        held.push({ a, every: stepMs(t.duration), owed: 0 });
      }
      const fastest = held.reduce((m, h) => Math.min(m, h.every), 2000);
      if (on && fastest !== every) { every = fastest; if (timer) c.clear(timer); timer = c.set(handle.tick, every); }
    };
    const handle = {
      tick() {
        if (!on) return;
        // A thumbnail or page the editor has redrawn away: stop for good.
        if (el.isConnected) seen = true;
        else if (seen) { handle.dispose(); return; }
        const now = c.now();
        const dt = Math.min(1000, Math.max(0, now - last));   // a long stall does not make it jump
        last = now;
        if (now - looked >= 2000) adopt(now);
        for (const h of held) {
          h.owed += dt;
          if (h.owed + 1 < h.every) continue;
          h.a.currentTime = (Number(h.a.currentTime) || 0) + h.owed;
          h.owed = 0;
        }
      },
      start() {
        if (on) return;
        on = true; last = c.now(); every = 0;
        adopt(last);
        if (!timer) { every = held.reduce((m, h) => Math.min(m, h.every), 2000); timer = c.set(handle.tick, every); }
      },
      stop() { on = false; if (timer) c.clear(timer); timer = 0; },
      dispose() { handle.stop(); held = []; running.delete(handle); },
      get held() { return held.length; },
      get every() { return every; },
    };
    running.add(handle);
    if (!paused) handle.start();
    return handle;
  }
  W.bgSlowClock = slowClock;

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
    rain(c, w, h, r) {
      const d = Array.from({ length: Math.round((w * h) / 900) }, () => ({ x: r() * w, y: r() * h, z: 0.3 + r() * 0.7 }));
      return (dt) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#060b14'); g.addColorStop(1, '#0c1626');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.lineWidth = 1;
        for (const p of d) {
          p.y += (120 + 160 * p.z) * dt; p.x -= 18 * p.z * dt;
          if (p.y > h + 8) { p.y = -8; p.x = r() * (w + 20); }
          c.strokeStyle = `rgba(150,190,255,${(0.12 + 0.3 * p.z).toFixed(3)})`;
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + 1.6 * p.z, p.y - (5 + 7 * p.z)); c.stroke();
        }
      };
    },
    constellation(c, w, h, r) {
      const n = Math.max(24, Math.min(70, Math.round((w * h) / 2200)));
      const pts = Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, vx: (r() - 0.5) * 5, vy: (r() - 0.5) * 3 }));
      const near = Math.min(w, h) * 0.32;
      return (dt) => {
        c.fillStyle = '#05060d'; c.fillRect(0, 0, w, h);
        for (const p of pts) {
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
        }
        c.lineWidth = 0.6;
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
            const dd = Math.hypot(dx, dy);
            if (dd < near) {
              c.strokeStyle = `rgba(140,160,255,${(0.22 * (1 - dd / near)).toFixed(3)})`;
              c.beginPath(); c.moveTo(pts[i].x, pts[i].y); c.lineTo(pts[j].x, pts[j].y); c.stroke();
            }
          }
        }
        c.fillStyle = 'rgba(210,220,255,.8)';
        for (const p of pts) c.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
      };
    },
    embers(c, w, h, r) {
      const e = Array.from({ length: Math.max(20, Math.round((w * h) / 2600)) }, () => ({ x: r() * w, y: r() * h, v: 8 + r() * 16, ph: r() * 6.28, life: r() }));
      return (dt) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#080404'); g.addColorStop(0.7, '#160806'); g.addColorStop(1, '#2a0d06');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (const p of e) {
          p.y -= p.v * dt; p.ph += dt * 1.5; p.x += Math.sin(p.ph) * 5 * dt; p.life -= dt * 0.12;
          if (p.y < -4 || p.life <= 0) { p.y = h + 2; p.x = r() * w; p.life = 0.6 + r() * 0.4; }
          const a = Math.max(0, Math.min(1, p.life)) * (0.4 + 0.6 * (p.y / h));
          c.fillStyle = `rgba(255,${Math.round(120 + 80 * p.life)},60,${a.toFixed(3)})`;
          c.beginPath(); c.arc(p.x, p.y, 0.7 + p.life, 0, 6.283); c.fill();
        }
      };
    },
    bubbles(c, w, h, r) {
      const b = Array.from({ length: 22 }, () => ({ x: r() * w, y: r() * h, rad: 1.5 + r() * h * 0.05, v: 4 + r() * 10, ph: r() * 6.28 }));
      return (dt) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#031a20'); g.addColorStop(1, '#021015');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.lineWidth = 0.8;
        for (const p of b) {
          p.y -= p.v * dt; p.ph += dt; p.x += Math.sin(p.ph) * 4 * dt;
          if (p.y < -p.rad * 2) { p.y = h + p.rad * 2; p.x = r() * w; }
          c.strokeStyle = 'rgba(120,230,240,.28)'; c.fillStyle = 'rgba(120,230,240,.05)';
          c.beginPath(); c.arc(p.x, p.y, p.rad, 0, 6.283); c.fill(); c.stroke();
        }
      };
    },
  };

  // Starts a canvas background in host; returns a handle (stop, start, dispose).
  function canvasBg(host, id, speed, still) {
    const cv = document.createElement('canvas');
    host.append(cv);
    // Soft looks render at a fraction of the size; the browser scales them up.
    const scale = ['matrix', 'stars', 'rain', 'constellation'].includes(id) ? 0.5 : 0.35;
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
    // Over the wallpaper if there is one, under everything else.
    const wall = board.querySelector(':scope > .pwall');
    if (wall) wall.after(el); else board.prepend(el);
    const def = W.BACKGROUNDS.find((x) => x.id === bg.id);
    el._bg = def.kind === 'canvas' ? canvasBg(el, def.id, bg.speed, false) : slowClock(el);
  };

  // ----------------------------------------------------------- wallpaper
  // Your own picture, GIF, video or slideshow from the media library, behind
  // the page (under its drawn background, if it has one).
  // page.wall = { items: [name…], interval: seconds, fit: 'cover'|'contain',
  //               dim: 0..80, blur: 0..30, drift: bool }
  W.mediaUrl = (name) => `edgeline-plugin://kit/media/${encodeURIComponent(String(name || ''))}`;
  W.isVideoName = (name) => /\.(mp4|webm|mov|m4v)$/i.test(String(name || ''));
  W.WALL_INTERVALS = [[10, '10 s'], [30, '30 s'], [60, '1 min'], [300, '5 min'], [900, '15 min']];
  W.wallOf = function wallOf(page) {
    const w = page && page.wall;
    if (!w || typeof w !== 'object' || !Array.isArray(w.items)) return null;
    const items = w.items.filter((x) => typeof x === 'string' && x && x.length <= 140 && !/[/\\]/.test(x)).slice(0, 50);
    if (!items.length) return null;
    const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
    return {
      items, interval: num(w.interval, 5, 3600, 30), fit: w.fit === 'contain' ? 'contain' : 'cover',
      dim: num(w.dim, 0, 80, 20), blur: num(w.blur, 0, 30, 0), drift: w.drift !== false,
    };
  };
  const walls = new Set();
  function wallLayer(name, fit) {
    let el;
    if (W.isVideoName(name)) {
      el = document.createElement('video');
      Object.assign(el, { muted: true, loop: true, autoplay: !paused, playsInline: true, preload: 'auto' });
      el.setAttribute('muted', '');
    } else {
      el = document.createElement('img');
      el.decoding = 'async';
      el.alt = '';
    }
    el.className = 'pwall-media';
    el.style.objectFit = fit;
    el.src = W.mediaUrl(name);
    return el;
  }
  W.makeWallpaper = function makeWallpaper(wall, opts = {}) {
    const el = document.createElement('div');
    el.className = `pwall${wall.drift && !opts.still ? ' drift' : ''}`;
    el.setAttribute('aria-hidden', 'true');
    el.style.setProperty('--pwall-dim', String(wall.dim / 100));
    el.style.setProperty('--pwall-blur', `${wall.blur}px`);
    let i = 0, timer = 0, cur = wallLayer(wall.items[0], wall.fit);
    cur.classList.add('on');
    el.append(cur);
    const next = () => {
      if (wall.items.length < 2) return;
      i = (i + 1) % wall.items.length;
      const layer = wallLayer(wall.items[i], wall.fit);
      const show = () => {
        el.append(layer);
        requestAnimationFrame(() => layer.classList.add('on'));
        const old = cur; cur = layer;
        setTimeout(() => old.remove(), 1600);
      };
      if (layer.tagName === 'IMG' && layer.decode) layer.decode().then(show, show); else show();
    };
    const handle = {
      start() {
        el.querySelectorAll('video').forEach((v) => v.play().catch(() => {}));
        clearInterval(timer);
        if (wall.items.length > 1 && !opts.still) timer = setInterval(next, wall.interval * 1000);
        el.classList.remove('paused');
      },
      stop() { clearInterval(timer); el.querySelectorAll('video').forEach((v) => v.pause()); el.classList.add('paused'); },
      dispose() { clearInterval(timer); el.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); walls.delete(handle); running.delete(handle); },
    };
    el._wall = handle;
    walls.add(handle);
    running.add(handle);
    if (!paused && !opts.still) handle.start(); else handle.stop();
    // The picture's slow drift is stepped like a drawn background's motion.
    if (wall.drift && !opts.still) {
      const drift = slowClock(el);
      const dispose = handle.dispose;
      handle.dispose = () => { drift.dispose(); dispose(); };
    }
    return el;
  };
  W.mountWallpaper = function mountWallpaper(board, page) {
    const wall = W.wallOf(page);
    const key = wall ? JSON.stringify(wall) : '';
    let cur = board.querySelector(':scope > .pwall');
    if (cur && cur.dataset.key === key) return;
    if (cur) { if (cur._wall) cur._wall.dispose(); cur.remove(); }
    board.classList.toggle('has-wall', !!wall);
    if (!wall) return;
    const el = W.makeWallpaper(wall);
    el.dataset.key = key;
    board.prepend(el);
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
