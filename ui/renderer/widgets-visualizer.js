// Xenon-Edge widgets (widgets-visualizer). SPDX-License-Identifier: GPL-3.0-or-later
//
// Audio visualizer: what the speakers (or the microphone) really play, as
// one of 23 effects in five families (Bars, Retro hardware, Lines, Circles,
// Neon). Swipe the tile to change effect, tap it for the gallery; it can
// rotate on its own every few minutes or with each new track. The sound is
// read by the main process (audio-levels.js) only while a tile shows.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add } = K;

  const FAMILIES = [
    ['bars', 'Bars'], ['retro', 'Retro hardware'], ['lines', 'Lines'], ['circles', 'Circles'], ['neon', 'Neon'],
  ];
  const EFFECTS = [
    ['bars', 'bars', 'Classic'], ['mirror', 'bars', 'Mirror'], ['pills', 'bars', 'Pills'], ['peaks', 'bars', 'Falling peaks'], ['blocks', 'bars', 'Blocks'],
    ['radio', 'retro', 'Car radio'], ['hifi', 'retro', 'Hi-fi equaliser'], ['vu', 'retro', 'VU meters'], ['scope', 'retro', 'Oscilloscope'], ['waterfall', 'retro', 'Spectrogram'],
    ['line', 'lines', 'Spectrum line'], ['mountains', 'lines', 'Mountains'], ['ribbon', 'lines', 'Wave ribbon'], ['dots', 'lines', 'Dot field'],
    ['radial', 'circles', 'Radial'], ['ring', 'circles', 'Pulse rings'], ['sunburst', 'circles', 'Sunburst'], ['orbit', 'circles', 'Orbits'],
    ['neonbars', 'neon', 'Neon bars'], ['synthwave', 'neon', 'Synthwave'], ['stars', 'neon', 'Starfield'], ['particles', 'neon', 'Particles'], ['kaleido', 'neon', 'Kaleidoscope'],
  ];
  const IDS = EFFECTS.map((e) => e[0]);
  const PALETTES = [['accent', 'Accent'], ['spectrum', 'Spectrum'], ['sunset', 'Sunset'], ['ice', 'Ice'], ['neon', 'Neon'], ['forest', 'Forest'], ['mono', 'White'], ['album', 'From the track']];

  // -------------------------------------------------------------- the sound
  // One listener for every tile; each tile reads the newest frame.
  const audio = { frame: null, at: 0 };
  if (root.edgeline && root.edgeline.onAudioLevels) {
    root.edgeline.onAudioLevels((m) => { audio.frame = m; audio.at = Date.now(); });
  }
  // A pleasant made-up spectrum for previews, the gallery and the editor.
  function demoFrame(t) {
    const bands = new Array(64), wave = new Array(128);
    const beat = (t % 0.5) < 0.08;
    for (let i = 0; i < 64; i++) {
      const x = i / 63;
      const base = 0.75 * Math.exp(-x * 2.2) + 0.25 * Math.exp(-((x - 0.45) ** 2) / 0.02);
      bands[i] = Math.max(0, Math.min(1, base * (0.65 + 0.35 * Math.sin(t * 3.1 + i * 0.37) * Math.sin(t * 1.7 + i * 0.11)) + (beat && i < 8 ? 0.2 : 0)));
    }
    for (let i = 0; i < 128; i++) wave[i] = 0.5 * Math.sin(i * 0.31 + t * 9) * Math.sin(i * 0.047 + t * 2);
    return { ok: true, bands, wave, rms: 0.45 + 0.15 * Math.sin(t * 2), beat, silent: false, demo: true };
  }
  function resample(bands, n) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * bands.length, b = ((i + 1) / n) * bands.length;
      let m = 0;
      for (let k = Math.floor(a); k < Math.max(Math.floor(a) + 1, Math.ceil(b)); k++) m = Math.max(m, bands[Math.min(bands.length - 1, k)] || 0);
      out[i] = m;
    }
    return out;
  }

  // ------------------------------------------------------------ the colours
  const STOPS = {
    spectrum: [[0, [255, 64, 96]], [0.25, [255, 170, 40]], [0.5, [80, 220, 120]], [0.75, [40, 170, 255]], [1, [170, 90, 255]]],
    sunset: [[0, [255, 70, 110]], [0.5, [255, 120, 80]], [1, [255, 210, 110]]],
    ice: [[0, [40, 110, 255]], [0.6, [60, 200, 255]], [1, [220, 250, 255]]],
    neon: [[0, [255, 40, 200]], [0.5, [150, 80, 255]], [1, [40, 230, 255]]],
    forest: [[0, [30, 120, 70]], [0.5, [80, 200, 110]], [1, [200, 240, 120]]],
    mono: [[0, [200, 205, 215]], [1, [255, 255, 255]]],
  };
  function hexRgb(c) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
    if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
    const r = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(String(c));
    return r ? [+r[1], +r[2], +r[3]] : [255, 91, 30];
  }
  function hslRgb(hh, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => { const k = (n + hh / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function makePalette(name, accent, trackHue) {
    let stops = STOPS[name];
    if (name === 'accent' || !stops) {
      const a = hexRgb(accent);
      stops = [[0, a.map((v) => Math.round(v * 0.55))], [0.6, a], [1, a.map((v) => Math.round(v + (255 - v) * 0.55))]];
    }
    if (name === 'album') {
      stops = [[0, hslRgb(trackHue, 0.75, 0.42)], [0.5, hslRgb((trackHue + 40) % 360, 0.8, 0.55)], [1, hslRgb((trackHue + 90) % 360, 0.85, 0.72)]];
    }
    const at = (x) => {
      x = Math.max(0, Math.min(1, x));
      for (let i = 1; i < stops.length; i++) {
        if (x <= stops[i][0]) {
          const [x0, c0] = stops[i - 1], [x1, c1] = stops[i];
          const f = (x - x0) / (x1 - x0 || 1);
          return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * f));
        }
      }
      return stops[stops.length - 1][1];
    };
    const css = (x, a = 1) => { const c = at(x); return a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`; };
    return { at, css };
  }
  const hueOf = (s) => { let x = 0; for (const ch of String(s || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 360; };

  // -------------------------------------------------------------- the effects
  // Each draws one frame: (g, w, ht, f = frame, t = seconds, pal, mem, dpr).
  // `mem` keeps what an effect needs between frames (peaks, particles…).
  function roundRect(g, x, y, w, ht, r) {
    r = Math.max(0, Math.min(r, w / 2, ht / 2));
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + ht - r); g.quadraticCurveTo(x + w, y + ht, x + w - r, y + ht);
    g.lineTo(x + r, y + ht); g.quadraticCurveTo(x, y + ht, x, y + ht - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }
  const countFor = (w, dpr, size) => Math.max(12, Math.min(64, Math.round(w / (size * dpr))));
  function curve(g, pts) {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    g.lineTo(l[0], l[1]);
  }
  // Mirror the bands into a full circle: bass at the top, both sides.
  const circleBands = (b, n) => { const half = resample(b, n / 2); return [...half, ...half.slice().reverse()]; };

  const DRAW = {
    bars(g, w, ht, f, t, pal, mem, dpr) {
      const n = countFor(w, dpr, 22), v = resample(f.bands, n), gap = Math.max(2, w / n * 0.22), bw = w / n - gap;
      for (let i = 0; i < n; i++) {
        const bh = Math.max(2 * dpr, v[i] * ht * 0.96);
        const gr = g.createLinearGradient(0, ht, 0, ht - bh);
        gr.addColorStop(0, pal.css(i / n, 0.85)); gr.addColorStop(1, pal.css(Math.min(1, i / n + 0.25)));
        g.fillStyle = gr; roundRect(g, i * (bw + gap) + gap / 2, ht - bh, bw, bh, Math.min(bw / 2, 6 * dpr)); g.fill();
      }
    },
    mirror(g, w, ht, f, t, pal, mem, dpr) {
      const n = countFor(w, dpr, 16), v = resample(f.bands, n), gap = Math.max(2, w / n * 0.25), bw = w / n - gap, mid = ht / 2;
      for (let i = 0; i < n; i++) {
        const bh = Math.max(2 * dpr, v[i] * ht * 0.48);
        g.fillStyle = pal.css(i / n); roundRect(g, i * (bw + gap) + gap / 2, mid - bh, bw, bh, bw / 2); g.fill();
        g.fillStyle = pal.css(i / n, 0.35); roundRect(g, i * (bw + gap) + gap / 2, mid, bw, bh * 0.8, bw / 2); g.fill();
      }
    },
    pills(g, w, ht, f, t, pal, mem, dpr) {
      const n = countFor(w, dpr, 26), v = resample(f.bands, n), step = w / n, bw = step * 0.55;
      for (let i = 0; i < n; i++) {
        const bh = Math.max(bw, v[i] * ht * 0.9);
        g.fillStyle = pal.css(v[i]); roundRect(g, i * step + (step - bw) / 2, (ht - bh) / 2, bw, bh, bw / 2); g.fill();
      }
    },
    peaks(g, w, ht, f, t, pal, mem, dpr) {
      const n = countFor(w, dpr, 20), v = resample(f.bands, n), gap = Math.max(2, w / n * 0.2), bw = w / n - gap;
      mem.pk = mem.pk && mem.pk.length === n ? mem.pk : new Array(n).fill(0);
      const capH = Math.max(3 * dpr, ht * 0.025);
      for (let i = 0; i < n; i++) {
        const lvl = v[i] * (ht - capH * 3);
        mem.pk[i] = Math.max(lvl, mem.pk[i] - ht * 0.012);
        g.fillStyle = pal.css(i / n, 0.9); g.fillRect(i * (bw + gap) + gap / 2, ht - lvl, bw, lvl);
        g.fillStyle = pal.css(1); g.fillRect(i * (bw + gap) + gap / 2, ht - mem.pk[i] - capH * 2, bw, capH);
      }
    },
    blocks(g, w, ht, f, t, pal, mem, dpr) {
      const cell = Math.max(10 * dpr, Math.min(w / 40, ht / 8)), cols = Math.floor(w / cell), rows = Math.floor(ht / cell);
      const v = resample(f.bands, cols), pad = cell * 0.14;
      for (let c = 0; c < cols; c++) {
        const lit = Math.round(v[c] * rows);
        for (let r = 0; r < rows; r++) {
          const on = r < lit;
          g.fillStyle = on ? pal.css(r / rows) : 'rgba(255,255,255,0.045)';
          roundRect(g, c * cell + pad, ht - (r + 1) * cell + pad, cell - 2 * pad, cell - 2 * pad, cell * 0.18); g.fill();
        }
      }
    },
    radio(g, w, ht, f, t, pal, mem, dpr) {
      // A car head unit: green, amber and red segments, the unlit ones visible.
      g.fillStyle = '#06120b'; g.fillRect(0, 0, w, ht);
      const n = Math.max(10, Math.min(32, Math.round(w / (34 * dpr)))), rows = Math.max(8, Math.min(18, Math.round(ht / (11 * dpr))));
      const v = resample(f.bands, n), cw = w / n, chh = ht / rows;
      for (let c = 0; c < n; c++) {
        const lit = Math.round(v[c] * rows);
        for (let r = 0; r < rows; r++) {
          const x = r / rows, on = r < lit;
          const col = x > 0.85 ? [255, 60, 50] : x > 0.62 ? [255, 190, 40] : [70, 255, 120];
          g.fillStyle = on ? `rgb(${col})` : `rgba(${col},0.07)`;
          if (on) { g.shadowColor = `rgb(${col})`; g.shadowBlur = 6 * dpr; }
          g.fillRect(c * cw + cw * 0.12, ht - (r + 1) * chh + chh * 0.2, cw * 0.76, chh * 0.6);
          g.shadowBlur = 0;
        }
      }
    },
    hifi(g, w, ht, f, t, pal, mem, dpr) {
      // An 80s stereo: ten columns of LED bars, peak hold, the frequencies under them.
      const labels = ['31', '63', '125', '250', '500', '1k', '2k', '4k', '8k', '14k'];
      const n = labels.length, foot = Math.max(16 * dpr, ht * 0.14), area = ht - foot;
      const v = resample(f.bands, n), cw = w / n, rows = Math.max(8, Math.round(area / (9 * dpr)));
      mem.pk = mem.pk && mem.pk.length === n ? mem.pk : new Array(n).fill(0);
      g.font = `${Math.round(Math.max(11 * dpr, foot * 0.55))}px "IBM Plex Mono", monospace`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let c = 0; c < n; c++) {
        const lit = Math.round(v[c] * rows);
        mem.pk[c] = Math.max(lit, (mem.pk[c] || 0) - 0.25);
        for (let r = 0; r < rows; r++) {
          const on = r < lit || r === Math.round(mem.pk[c]) - 1;
          g.fillStyle = on ? pal.css(r / rows) : 'rgba(255,255,255,0.05)';
          g.fillRect(c * cw + cw * 0.18, area - (r + 1) * (area / rows) + 1.5 * dpr, cw * 0.64, area / rows - 3 * dpr);
        }
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillText(labels[c], c * cw + cw / 2, area + foot / 2);
      }
    },
    vu(g, w, ht, f, t, pal, mem, dpr) {
      // Two analogue needles: the loudness and the bass, with a little inertia.
      const bass = f.bands.slice(0, 8).reduce((a, x) => a + x, 0) / 8;
      mem.a = (mem.a || 0) + (Math.min(1, f.rms * 1.1) - (mem.a || 0)) * 0.22;
      mem.b = (mem.b || 0) + (bass - (mem.b || 0)) * 0.22;
      const meters = w > ht * 1.6 ? 2 : 1;
      for (let m = 0; m < meters; m++) {
        const mw = w / meters, x0 = m * mw, pad = Math.min(mw, ht) * 0.06;
        const bx = x0 + pad, by = pad, bw = mw - 2 * pad, bh = ht - 2 * pad;
        const face = g.createLinearGradient(0, by, 0, by + bh);
        face.addColorStop(0, '#f4e7c4'); face.addColorStop(1, '#e2cf9e');
        g.fillStyle = face; roundRect(g, bx, by, bw, bh, 10 * dpr); g.fill();
        const cx = bx + bw / 2, cy = by + bh * 0.95, rad = Math.min(bw * 0.46, bh * 0.82);
        g.lineWidth = 2 * dpr; g.strokeStyle = '#3a2f1e';
        g.beginPath(); g.arc(cx, cy, rad, Math.PI * 1.22, Math.PI * 1.78); g.stroke();
        g.strokeStyle = '#c0322a'; g.lineWidth = 4 * dpr;
        g.beginPath(); g.arc(cx, cy, rad, Math.PI * 1.65, Math.PI * 1.78); g.stroke();
        g.lineWidth = 1.5 * dpr; g.strokeStyle = '#3a2f1e';
        for (let k = 0; k <= 10; k++) {
          const a = Math.PI * (1.22 + 0.56 * k / 10);
          g.beginPath(); g.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); g.lineTo(cx + Math.cos(a) * rad * (k % 5 ? 0.93 : 0.88), cy + Math.sin(a) * rad * (k % 5 ? 0.93 : 0.88)); g.stroke();
        }
        g.fillStyle = '#3a2f1e'; g.font = `600 ${Math.round(Math.max(12 * dpr, rad * 0.13))}px "IBM Plex Mono", monospace`; g.textAlign = 'center';
        g.fillText(m === 0 ? 'VU' : 'BASS', cx, cy - rad * 0.42);
        const val = m === 0 ? mem.a : mem.b, a = Math.PI * (1.22 + 0.56 * Math.min(1.04, val));
        g.strokeStyle = '#1a1612'; g.lineWidth = 2.5 * dpr;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * rad * 1.02, cy + Math.sin(a) * rad * 1.02); g.stroke();
        g.fillStyle = '#1a1612'; g.beginPath(); g.arc(cx, cy, 6 * dpr, 0, Math.PI * 2); g.fill();
      }
    },
    scope(g, w, ht, f, t, pal, mem, dpr) {
      // A green CRT: a grid, and the trace with a phosphor afterglow.
      g.fillStyle = '#031208'; g.fillRect(0, 0, w, ht);
      g.strokeStyle = 'rgba(60,255,140,0.10)'; g.lineWidth = 1;
      for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo((w * i) / 10, 0); g.lineTo((w * i) / 10, ht); g.stroke(); }
      for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (ht * i) / 6); g.lineTo(w, (ht * i) / 6); g.stroke(); }
      mem.trails = mem.trails || [];
      mem.trails.unshift(f.wave.slice());
      if (mem.trails.length > 4) mem.trails.length = 4;
      const gain = 1 / Math.max(0.12, Math.max(...f.wave.map(Math.abs)));
      mem.trails.forEach((wv, k) => {
        g.strokeStyle = `rgba(80,255,150,${(0.9 - k * 0.22).toFixed(2)})`; g.lineWidth = (k ? 1.5 : 2.5) * dpr;
        if (!k) { g.shadowColor = '#3dff8a'; g.shadowBlur = 10 * dpr; }
        g.beginPath();
        wv.forEach((y, i) => { const x = (i / (wv.length - 1)) * w, yy = ht / 2 - y * gain * ht * 0.42; if (i) g.lineTo(x, yy); else g.moveTo(x, yy); });
        g.stroke(); g.shadowBlur = 0;
      });
    },
    waterfall(g, w, ht, f, t, pal, mem, dpr) {
      // A spectrogram: the newest column on the right, the past to the left.
      // Columns go round a ring buffer, drawn in two pieces: no canvas is
      // ever copied onto itself.
      const col = Math.max(2, Math.round(3 * dpr)), cols = Math.max(1, Math.floor(w / col)), bw = cols * col, bh = Math.round(ht);
      if (!mem.buf || mem.buf.width !== bw || mem.buf.height !== bh) {
        mem.buf = root.document.createElement('canvas'); mem.buf.width = bw; mem.buf.height = bh; mem.i = -1;
        const b0 = mem.buf.getContext('2d'); b0.fillStyle = '#05060a'; b0.fillRect(0, 0, bw, bh);
      }
      const b = mem.buf.getContext('2d');
      mem.i = (mem.i + 1) % cols;
      const x = mem.i * col, n = f.bands.length;
      for (let k = 0; k < n; k++) {
        const v = f.bands[k], c = pal.at(v), lvl = Math.max(0, Math.min(1, (v - 0.03) / 0.97));
        b.fillStyle = `rgb(${Math.round(5 + c[0] * lvl)},${Math.round(6 + c[1] * lvl)},${Math.round(10 + c[2] * lvl)})`;
        const y0 = Math.floor(bh - ((k + 1) / n) * bh);
        b.fillRect(x, y0, col, Math.ceil(bh / n) + 1);
      }
      const split = x + col; // the oldest column starts here
      if (split < bw) g.drawImage(mem.buf, split, 0, bw - split, bh, 0, 0, bw - split, bh);
      g.drawImage(mem.buf, 0, 0, split, bh, bw - split, 0, split, bh);
    },
    line(g, w, ht, f, t, pal, mem, dpr) {
      const n = 48, v = resample(f.bands, n), pts = v.map((x, i) => [(i / (n - 1)) * w, ht - 4 * dpr - x * ht * 0.9]);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, pal.css(0)); gr.addColorStop(0.5, pal.css(0.5)); gr.addColorStop(1, pal.css(1));
      g.beginPath(); curve(g, pts); g.lineTo(w, ht); g.lineTo(0, ht); g.closePath();
      const fill = g.createLinearGradient(0, 0, 0, ht); fill.addColorStop(0, pal.css(0.6, 0.35)); fill.addColorStop(1, pal.css(0.2, 0));
      g.fillStyle = fill; g.fill();
      g.beginPath(); curve(g, pts); g.strokeStyle = gr; g.lineWidth = 3 * dpr; g.shadowColor = pal.css(0.6); g.shadowBlur = 12 * dpr; g.stroke(); g.shadowBlur = 0;
    },
    mountains(g, w, ht, f, t, pal, mem, dpr) {
      [[12, 0.95, 0.25], [24, 0.75, 0.5], [48, 0.55, 0.9]].forEach(([n, sc, x], k) => {
        const v = resample(f.bands, n);
        const pts = v.map((y, i) => [(i / (n - 1)) * w, ht - (0.08 + y * sc) * ht * (1 - k * 0.12)]);
        g.beginPath(); curve(g, pts); g.lineTo(w, ht); g.lineTo(0, ht); g.closePath();
        g.fillStyle = pal.css(x, 0.45 + k * 0.2); g.fill();
      });
    },
    ribbon(g, w, ht, f, t, pal, mem, dpr) {
      const wv = f.wave, n = wv.length, gain = Math.min(3, 0.45 / Math.max(0.05, Math.max(...wv.map(Math.abs))));
      for (let layer = 0; layer < 3; layer++) {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * w, env = Math.sin((i / (n - 1)) * Math.PI);
          const y = ht / 2 + wv[i] * gain * ht * env * (1 - layer * 0.28) * (layer % 2 ? -1 : 1);
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.strokeStyle = pal.css(0.3 + layer * 0.3, 0.9 - layer * 0.2); g.lineWidth = (4 - layer) * dpr;
        g.shadowColor = pal.css(0.5); g.shadowBlur = layer ? 0 : 14 * dpr; g.stroke(); g.shadowBlur = 0;
      }
    },
    dots(g, w, ht, f, t, pal, mem, dpr) {
      const step = Math.max(12 * dpr, Math.min(w / 48, ht / 10)), cols = Math.floor(w / step), rows = Math.floor(ht / step);
      const v = resample(f.bands, cols);
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const y = 1 - (r + 0.5) / rows, lvl = Math.max(0, Math.min(1, (v[c] - y) * 4 + 0.15));
          g.fillStyle = pal.css(y, 0.12 + lvl * 0.88);
          g.beginPath(); g.arc(c * step + step / 2, r * step + step / 2, step * (0.12 + lvl * 0.3), 0, Math.PI * 2); g.fill();
        }
      }
    },
    radial(g, w, ht, f, t, pal, mem, dpr) {
      const n = 96, v = circleBands(f.bands, n), cx = w / 2, cy = ht / 2, R = Math.min(w, ht);
      mem.pulse = Math.max(f.beat ? 1 : 0, (mem.pulse || 0) * 0.9);
      const r0 = R * (0.2 + 0.03 * mem.pulse), len = R * 0.28;
      g.lineCap = 'round'; g.lineWidth = Math.max(2 * dpr, (Math.PI * 2 * r0) / n * 0.55);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2 + t * 0.15;
        g.strokeStyle = pal.css(v[i]);
        g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a) * (r0 + 3 * dpr + v[i] * len), cy + Math.sin(a) * (r0 + 3 * dpr + v[i] * len)); g.stroke();
      }
      g.fillStyle = pal.css(0.5, 0.18 + 0.3 * mem.pulse); g.beginPath(); g.arc(cx, cy, r0 * 0.8, 0, Math.PI * 2); g.fill();
    },
    ring(g, w, ht, f, t, pal, mem, dpr) {
      const cx = w / 2, cy = ht / 2, R = Math.min(w, ht) * 0.42;
      mem.rings = mem.rings || [];
      if (f.beat) mem.rings.push({ r: R * 0.3, a: 1 });
      mem.rings = mem.rings.filter((x) => x.a > 0.02);
      for (const x of mem.rings) {
        x.r += R * 0.025; x.a *= 0.94;
        g.strokeStyle = pal.css(0.8, x.a); g.lineWidth = 3 * dpr; g.beginPath(); g.arc(cx, cy, x.r, 0, Math.PI * 2); g.stroke();
      }
      const n = 128, v = circleBands(f.bands, n);
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2, r = R * 0.55 + v[i % n] * R * 0.4;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath(); g.strokeStyle = pal.css(0.6); g.lineWidth = 3 * dpr; g.shadowColor = pal.css(0.6); g.shadowBlur = 14 * dpr; g.stroke(); g.shadowBlur = 0;
    },
    sunburst(g, w, ht, f, t, pal, mem, dpr) {
      const cx = w / 2, cy = ht / 2, R = Math.min(w, ht) * 0.48, n = 64, v = circleBands(f.bands, n);
      for (let layer = 2; layer >= 0; layer--) {
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2 + t * (0.1 + layer * 0.05) * (layer % 2 ? -1 : 1);
          const r = R * (0.18 + layer * 0.08) + v[i % n] * R * (0.75 - layer * 0.18);
          const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.closePath(); g.fillStyle = pal.css(0.3 + layer * 0.3, 0.35 + (2 - layer) * 0.2); g.fill();
      }
    },
    orbit(g, w, ht, f, t, pal, mem, dpr) {
      const cx = w / 2, cy = ht / 2, R = Math.min(w, ht) * 0.46, n = 12, v = resample(f.bands, n);
      for (let i = 0; i < n; i++) {
        const rr = R * (0.15 + (i / n) * 0.85);
        g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1 * dpr; g.beginPath(); g.ellipse(cx, cy, rr * (w > ht ? 1.6 : 1), rr, 0, 0, Math.PI * 2); g.stroke();
        for (let k = 0; k < 3; k++) {
          const a = t * (0.3 + (n - i) * 0.08) * (i % 2 ? 1 : -1) + (k * Math.PI * 2) / 3 + i;
          const x = cx + Math.cos(a) * rr * (w > ht ? 1.6 : 1), y = cy + Math.sin(a) * rr;
          g.fillStyle = pal.css(i / n, 0.4 + v[i] * 0.6);
          g.beginPath(); g.arc(x, y, (2 + v[i] * 9) * dpr, 0, Math.PI * 2); g.fill();
        }
      }
    },
    neonbars(g, w, ht, f, t, pal, mem, dpr) {
      const n = countFor(w, dpr, 30), v = resample(f.bands, n), step = w / n, bw = step * 0.6;
      g.lineWidth = 2.5 * dpr;
      for (let i = 0; i < n; i++) {
        const bh = Math.max(4 * dpr, v[i] * ht * 0.88), c = pal.css(i % 2 ? 0.15 : 0.95);
        g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = 16 * dpr;
        roundRect(g, i * step + (step - bw) / 2, ht - bh - 4 * dpr, bw, bh, 4 * dpr); g.stroke();
      }
      g.shadowBlur = 0;
    },
    synthwave(g, w, ht, f, t, pal, mem, dpr) {
      // A sun that swells with the bass over a grid rolling toward you.
      const hz = ht * 0.55;
      const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#0b0420'); sky.addColorStop(1, '#3a0d4a');
      g.fillStyle = sky; g.fillRect(0, 0, w, hz);
      g.fillStyle = '#07020f'; g.fillRect(0, hz, w, ht - hz);
      const bass = f.bands.slice(0, 6).reduce((a, x) => a + x, 0) / 6, sr = Math.min(w * 0.2, hz * 0.8) * (0.85 + bass * 0.25);
      const sun = g.createLinearGradient(0, hz - sr, 0, hz); sun.addColorStop(0, '#ffd34e'); sun.addColorStop(1, '#ff2e88');
      g.save(); g.beginPath(); g.arc(w / 2, hz, sr, Math.PI, 0); g.clip();
      g.fillStyle = sun; g.fillRect(w / 2 - sr, hz - sr, sr * 2, sr);
      g.fillStyle = '#3a0d4a';
      for (let k = 0; k < 6; k++) { const yy = hz - sr * (0.08 + k * 0.13); g.fillRect(w / 2 - sr, yy, sr * 2, sr * 0.02 * (k + 1)); }
      g.restore();
      // Hills from the spectrum on the horizon.
      const v = resample(f.bands, 40);
      g.beginPath(); g.moveTo(0, hz);
      v.forEach((x, i) => g.lineTo((i / 39) * w, hz - x * hz * 0.35 * (0.4 + 0.6 * Math.abs(i / 39 - 0.5) * 2)));
      g.lineTo(w, hz); g.closePath(); g.fillStyle = '#12052a'; g.fill(); g.strokeStyle = 'rgba(255,60,200,0.8)'; g.lineWidth = 1.5 * dpr; g.stroke();
      g.strokeStyle = 'rgba(255,60,200,0.55)'; g.lineWidth = 1.2 * dpr;
      const speed = (t * (0.6 + f.rms)) % 1;
      for (let k = 0; k < 12; k++) {
        const z = (k + speed) / 12, y = hz + (ht - hz) * z * z;
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      }
      for (let k = -12; k <= 12; k++) {
        g.beginPath(); g.moveTo(w / 2 + k * w * 0.02, hz); g.lineTo(w / 2 + k * w * 0.14, ht); g.stroke();
      }
    },
    stars(g, w, ht, f, t, pal, mem, dpr) {
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, ht);
      mem.st = mem.st || Array.from({ length: 380 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() }));
      const sp = 0.004 + f.rms * 0.035 + (f.beat ? 0.02 : 0), cx = w / 2, cy = ht / 2, sc = Math.max(w, ht) * 0.5;
      for (const s of mem.st) {
        s.z -= sp;
        if (s.z <= 0.02) { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; }
        const x = cx + (s.x / s.z) * sc, y = cy + (s.y / s.z) * sc * 0.6;
        if (x < 0 || x > w || y < 0 || y > ht) continue;
        const r = Math.max(0.8, (1 - s.z) * 4.2) * dpr;
        g.fillStyle = pal.css(1 - s.z, 1 - s.z * 0.6); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    },
    particles(g, w, ht, f, t, pal, mem, dpr) {
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 0, w, ht);
      mem.p = mem.p || [];
      const burst = f.beat ? 40 : Math.round(f.rms * 4);
      for (let i = 0; i < burst && mem.p.length < 600; i++) {
        const a = Math.random() * Math.PI * 2, s = (0.5 + Math.random() * (f.beat ? 3 : 1)) * dpr * 2;
        mem.p.push({ x: w / 2, y: ht / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: Math.random() });
      }
      mem.p = mem.p.filter((p) => p.life > 0.02 && p.x > -10 && p.x < w + 10 && p.y > -10 && p.y < ht + 10);
      for (const p of mem.p) {
        p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.vy *= 0.99; p.life *= 0.975;
        g.fillStyle = pal.css(p.c, p.life); g.beginPath(); g.arc(p.x, p.y, (1 + p.life * 3) * dpr, 0, Math.PI * 2); g.fill();
      }
    },
    kaleido(g, w, ht, f, t, pal, mem, dpr) {
      const cx = w / 2, cy = ht / 2, R = Math.min(w, ht) * 0.48, n = 24, v = resample(f.bands, n), seg = 8;
      g.save(); g.translate(cx, cy); g.rotate(t * 0.12);
      for (let s = 0; s < seg; s++) {
        g.save(); g.rotate((s * Math.PI * 2) / seg); if (s % 2) g.scale(1, -1);
        g.beginPath(); g.moveTo(0, 0);
        for (let i = 0; i < n; i++) {
          const a = (i / (n - 1)) * (Math.PI / seg), r = R * (0.25 + v[i] * 0.75);
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath(); g.fillStyle = pal.css(s / seg, 0.55); g.fill();
        g.strokeStyle = pal.css(1 - s / seg, 0.8); g.lineWidth = 1.5 * dpr; g.stroke();
        g.restore();
      }
      g.restore();
    },
  };

  // ------------------------------------------------------------------ the tile
  let tileSeq = 0;
  function build(card, p, tile, ctx) {
    const still = !!(ctx && (ctx.still || ctx.preview));
    const pad = h('div', 'av-pad');
    pad.dataset.slide = '1';
    const canvas = h('canvas', 'av-canvas');
    const cap = h('div', 'av-cap');
    const hint = h('div', 'av-hint');
    const name = h('div', 'av-name');
    const gal = h('div', 'av-gallery');
    pad.append(canvas);
    add(card, pad, cap, hint, name, gal);
    const g0 = canvas.getContext ? canvas.getContext('2d') : null;
    const st = K.state(`av:${tile.id || 'x'}`, { idx: Math.max(0, IDS.indexOf(p.effect)) });
    if (IDS.indexOf(p.effect) >= 0 && st.saved !== p.effect) { st.idx = IDS.indexOf(p.effect); st.saved = p.effect; }
    const mem = {};
    let raf = 0, paused = false, cw = 0, chh = 0, dpr = 1, lastSwitch = Date.now(), track = '', hue = 0, quietSince = 0;
    const id = `av${++tileSeq}`;
    const accent = () => (root.getComputedStyle ? root.getComputedStyle(card).getPropertyValue('--accent').trim() : '') || '#FF5B1E';
    let pal = makePalette(p.palette, accent(), 0);

    function fit() {
      if (!pad.getBoundingClientRect) return;
      const r = pad.getBoundingClientRect();
      if (!r.width || !r.height) return;
      dpr = Math.min(2, root.devicePixelRatio || 1);
      cw = Math.round(r.width * dpr); chh = Math.round(r.height * dpr);
      if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; for (const k of Object.keys(mem)) delete mem[k]; }
    }
    function showName(text) {
      name.textContent = text;
      name.classList.remove('show'); void name.offsetWidth; name.classList.add('show');
    }
    function setEffect(i, save) {
      st.idx = (i + IDS.length) % IDS.length;
      for (const k of Object.keys(mem)) delete mem[k];
      lastSwitch = Date.now();
      const e = EFFECTS[st.idx];
      showName(`${(FAMILIES.find((x) => x[0] === e[1]) || [])[1] || ''} · ${e[2]}`);
      if (save && ctx.act && !still) { st.saved = e[0]; ctx.act('props', { effect: e[0] }); }
      drawGallery();
    }
    function drawGallery() {
      gal.replaceChildren();
      for (const [fid, fname] of FAMILIES) {
        const row = h('div', 'av-fam');
        row.append(h('span', 'av-fam-n', fname));
        for (const [eid, efam, ename] of EFFECTS) {
          if (efam !== fid) continue;
          const b = K.button(`av-chip${IDS[st.idx] === eid ? ' on' : ''}`, ename, () => { setEffect(IDS.indexOf(eid), true); card.classList.remove('av-open'); });
          row.append(b);
        }
        gal.append(row);
      }
    }
    drawGallery();
    function frame() {
      if (still) return demoFrame(1.3);
      const fresh = audio.frame && Date.now() - audio.at < 600;
      if (!fresh) return null;
      return audio.frame;
    }
    function draw(ts) {
      raf = 0;
      if (paused || !g0) return;
      if (!cw) fit();
      const t = (ts || 0) / 1000;
      let f = frame();
      let quiet = false;
      if (!f || !f.ok || f.silent) {
        quiet = true;
        // Silence (or no sound service): a slow, dim breathing so the tile is alive but calm.
        const d = demoFrame(t * 0.25);
        const k = 0.18 + 0.06 * Math.sin(t * 1.2);
        f = { ...d, bands: d.bands.map((x) => x * k), wave: d.wave.map((x) => x * 0.15), rms: 0.05, beat: false };
      }
      if (quiet) { if (!quietSince) quietSince = Date.now(); } else quietSince = 0;
      const err = audio.frame && audio.frame.ok === false ? audio.frame.error : '';
      hint.textContent = err ? `No sound: ${err}` : quietSince && Date.now() - quietSince > 2500 ? (p.source === 'mic' ? 'Listening to the microphone…' : 'Waiting for sound') : '';
      card.classList.toggle('av-quiet', !!hint.textContent);
      g0.clearRect(0, 0, cw, chh);
      const eff = DRAW[IDS[st.idx]] || DRAW.bars;
      const sens = Math.max(0.5, Math.min(2, (Number(p.sensitivity) || 100) / 100));
      if (sens !== 1) f = { ...f, bands: f.bands.map((x) => Math.min(1, x * sens)), rms: Math.min(1, f.rms * sens) };
      try { eff(g0, cw, chh, f, t, pal, mem, dpr); } catch (e) { /* one bad frame never stops the tile */ }
      // Auto-rotate on a timer.
      const every = Number(p.rotate) || 0;
      if (every > 0 && Date.now() - lastSwitch > every * 60000) setEffect(st.idx + 1, false);
      if (!still && root.requestAnimationFrame) raf = root.requestAnimationFrame(draw);
    }

    // Swipe to change effect, tap for the gallery: finger (slide) or mouse.
    let down = null;
    const begin = (x, y) => { down = { x, y, at: Date.now() }; };
    const end = (x, y) => {
      if (!down) return;
      const dx = x - down.x, dy = y - down.y, r = pad.getBoundingClientRect();
      const quick = Date.now() - down.at < 400;
      down = null;
      if (Math.abs(dx) > Math.max(40, r.width * 0.1) && Math.abs(dx) > Math.abs(dy)) { setEffect(st.idx + (dx < 0 ? 1 : -1), true); return; }
      if (quick && Math.abs(dx) < 12 && Math.abs(dy) < 12) card.classList.toggle('av-open');
    };
    pad.addEventListener('slide', (e) => {
      const d = e.detail || {};
      if (d.phase === 'begin') begin(d.x, d.y); else if (d.phase === 'end') end(d.x, d.y);
    });
    pad.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { e.stopPropagation(); begin(e.clientX, e.clientY); } });
    pad.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { e.stopPropagation(); end(e.clientX, e.clientY); } });
    pad.addEventListener('click', (e) => e.stopPropagation());
    gal.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === gal) card.classList.remove('av-open'); });

    let ro = null;
    if (!still) {
      if (root.edgeline && root.edgeline.audioLevels) root.edgeline.audioLevels(id, true, p.source);
      if (root.ResizeObserver) { ro = new root.ResizeObserver(() => { cw = 0; }); ro.observe(pad); }
    }
    if (root.requestAnimationFrame) root.requestAnimationFrame((ts) => { fit(); draw(ts); }); else { fit(); draw(0); }
    return {
      update(c2, t2) {
        const np = (c2 && c2.s && c2.s.nowPlaying) || {};
        const key = np.valid ? `${np.title}|${np.artist}` : '';
        if (key !== track) {
          const changed = !!track && !!key;
          track = key;
          hue = hueOf(np.album || np.title);
          if (p.palette === 'album') pal = makePalette('album', accent(), hue);
          if (changed && p.rotate === 'track') setEffect(st.idx + 1, false);
        }
        cap.replaceChildren();
        if (p.caption && np.valid && np.title) cap.append(h('span', 'av-t', np.title), np.artist ? h('span', 'av-a', np.artist) : null);
        card.classList.toggle('av-has-cap', cap.children.length > 0);
      },
      pause(v) { paused = v; if (!v && !raf && root.requestAnimationFrame) raf = root.requestAnimationFrame(draw); },
      stop() {
        if (raf && root.cancelAnimationFrame) root.cancelAnimationFrame(raf);
        raf = 0; paused = true;
        if (ro) ro.disconnect();
        if (!still && root.edgeline && root.edgeline.audioLevels) root.edgeline.audioLevels(id, false, p.source);
      },
    };
  }

  // Persistent: the canvas lives across the panel's redraws; the chosen
  // effect saved into the tile does not rebuild it.
  W.define({
    id: 'audio-visualizer', family: ['now-playing', 9], name: 'Audio visualizer', category: 'media', icon: 'fa-solid fa-wave-square', persistent: true,
    desc: 'What your speakers really play (or the microphone hears), as one of 23 effects: bars, a car radio, VU meters, an oscilloscope, a spectrogram, synthwave, a starfield… Swipe to change, tap for the gallery, or let it rotate.',
    size: { min: [2, 1], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'effect', label: 'Effect', type: 'select', default: 'bars', options: EFFECTS.map(([id, fam, n]) => [id, `${(FAMILIES.find((x) => x[0] === fam) || [])[1]} · ${n}`]) },
      { key: 'palette', label: 'Colours', type: 'select', default: 'accent', options: PALETTES },
      { key: 'source', label: 'Listen to', type: 'select', default: 'output', options: [['output', 'What is playing'], ['mic', 'The microphone']] },
      { key: 'rotate', label: 'Change effect on its own', type: 'select', default: '0', options: [['0', 'Never'], ['1', 'Every minute'], ['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['track', 'With each new track']] },
      { key: 'sensitivity', label: 'Sensitivity (%)', type: 'range', default: 100, min: 50, max: 200, step: 10 },
      { key: 'caption', label: 'Show the track', type: 'bool', default: true },
    ],
    sync(el, raw, ctx) {
      const tile = W.resolveTile ? W.resolveTile(raw) : raw;
      const { effect, ...rest } = tile.props || {};
      const k = JSON.stringify([rest, tile.w, tile.h]);
      if (!el._media || el._media.key !== k) {
        if (el._unmount) el._unmount();
        const card = h('div', 'card w-audio-visualizer');
        el.replaceChildren(card);
        const props = W.propsOf(W.registry['audio-visualizer'], tile.props);
        const m = build(card, props, tile, ctx) || {};
        if (W.personalise) W.personalise(card, tile.props || {});
        const off = W.onBackgroundsPaused ? W.onBackgroundsPaused((v) => m.pause && m.pause(v)) : () => {};
        el._plugin = 'audio-visualizer';
        el._media = { key: k, m };
        el._unmount = () => { off(); if (m.stop) m.stop(); el._media = null; el._unmount = null; };
      }
      if (el._media.m.update) el._media.m.update(ctx, tile);
    },
    render(c, ctx) {
      c.classList.add('w-audio-visualizer');
      const m = build(c, ctx.props, ctx.tile || {}, { ...ctx, still: true });
      // A preview draws one still frame: no sound, no loop, nothing to stop.
      if (m.update) m.update(ctx, ctx.tile || {});
    },
  });

  W._visualizer = { audio, EFFECTS, FAMILIES, PALETTES, DRAW, makePalette, demoFrame, resample, circleBands, hueOf };
})(typeof window !== 'undefined' ? window : globalThis);
