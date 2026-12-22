// Xenon-Edge widgets (widgets-extra-a). SPDX-License-Identifier: GPL-3.0-or-later
//
// Twenty built-in widgets: tools, a day timeline, notes and info, and panel
// controls. Everything here works offline and draws from the render context
// only. A tap that changes a setting saves it in the tile's props (never in
// the editor's preview); what lasts only while the panel runs (a spinning
// wheel, a running game clock) lives in K.state by tile.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, button, svg, bar, none, head, state, icon } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'tools')) W.CATEGORIES.push({ id: 'tools', label: 'Tools & fun', icon: 'fa-solid fa-dice' });

  // ================================================================ helpers

  const lines = (text, max = 50) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hiRes = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());
  const cycle = (list, cur, step = 1) => list[(((list.indexOf(cur) + step) % list.length) + list.length) % list.length];

  // Saved settings with what a tap just changed laid over them for a few
  // seconds, so the tile answers at once instead of after the page round trip.
  function persisted(ctx, key) {
    const st = state(`xa-over:${key}:${ctx.tile.id}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
      if (ctx.rerender) ctx.rerender();
    };
    return { p, save };
  }

  // A uniform random integer below n, from the system's random source when
  // there is one (passwords), else Math.random.
  function rnd(n) {
    if (!(n > 1)) return 0;
    const c = root.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      const lim = Math.floor(0x100000000 / n) * n;
      const a = new Uint32Array(1);
      do c.getRandomValues(a); while (a[0] >= lim);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  // Updates part of a tile between the panel's full renders (a running clock,
  // a spinning wheel) for as long as the element is on screen.
  function ticker(el, ms, fn) {
    const id = setInterval(() => {
      if (!el.isConnected) { clearInterval(id); return; }
      try { fn(); } catch { clearInterval(id); }
    }, ms);
    return id;
  }

  // A button with a Font Awesome icon and an optional label.
  function ibtn(cls, fa, text, onPress) {
    const b = button(cls, null, onPress);
    if (fa) add(b, icon(fa));
    if (text !== undefined && text !== null && text !== '') add(b, h('span', null, text));
    return b;
  }

  function fmtNum(v, sig = 7) {
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e12 || a < 1e-6)) return v.toExponential(4).replace(/\.?0+e/, 'e');
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: sig }).format(v);
  }

  // A number typed on a keypad, as a string.
  function editNum(s, k, maxLen = 12) {
    if (k === 'C') return '';
    if (k === '⌫') return s.slice(0, -1);
    if (k === '±') return s.startsWith('-') ? s.slice(1) : `-${s}`;
    if (k === '.') return s.includes('.') ? s : s === '' || s === '-' ? `${s}0.` : `${s}.`;
    if (s.replace('-', '').replace('.', '').length >= maxLen) return s;
    if (k === '00' && !/[1-9.]/.test(s)) return s;
    if (s === '0') return k;
    if (s === '-0') return `-${k}`;
    return s + k;
  }
  const numOf = (s) => (/^-?\.?$/.test(s) ? 0 : Number(s));

  function keypad(keys, onKey, wideKeys) {
    const g = h('div', 'xa-keys');
    for (const k of keys) {
      const cls = `xa-key${/^[⌫C±⇅]$/.test(k) ? ' xa-op' : ''}${(wideKeys || []).includes(k) ? ' xa-span2' : ''}`;
      add(g, button(cls, k, () => onKey(k)));
    }
    return g;
  }

  // Elapsed or remaining milliseconds as text: 1:02:03, 4:05 or 9.8.
  function clockMs(ms, tenths) {
    const t = Math.max(0, ms);
    if (tenths && t < 20000) return (Math.floor(t / 100) / 10).toFixed(1);
    const s = Math.ceil(t / 1000);
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    return hh > 0 ? `${hh}:${pad(mm)}:${pad(s % 60)}` : `${mm}:${pad(s % 60)}`;
  }
  function spanText(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 60) return `${m}m`;
    return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  }

  // The tile's shape in panel pixels (cells of the default grid otherwise).
  function tilePx(tile) {
    if (tile.px && tile.px.width > 0) return { w: tile.px.width, h: tile.px.height };
    return { w: tile.w * 143 - 14, h: tile.h * 101 - 14 };
  }

  // How many columns a grid of n buttons should have so each comes out close
  // to the wanted width : height, with few empty cells.
  function bestCols(n, w, hgt, want) {
    let best = 1, score = Infinity;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const s = Math.abs(Math.log((w / cols) / (hgt / rows) / want)) + (cols * rows - n) * 0.4;
      if (s < score) { score = s; best = cols; }
    }
    return best;
  }

  // ============================================================ QR encoder
  //
  // Byte mode, versions 1 to 25, the four error correction levels and all
  // eight masks scored by the standard penalty rules. It follows the method
  // of Project Nayuki's QR Code generator (MIT licence).

  const QR_ECC_LEN = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28],
    Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30],
    H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30],
  };
  const QR_BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21],
    Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29],
    H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35],
  };
  const QR_FORMAT = { L: 1, M: 0, Q: 3, H: 2 };
  const QR_MAX_VERSION = 25;

  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    const out = [];
    const s = unescape(encodeURIComponent(text));
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }
  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let rootV = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], rootV);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      rootV = gfMul(rootV, 0x02);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = div.map(() => 0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      div.forEach((coef, i) => { r[i] ^= gfMul(coef, f); });
    }
    return r;
  }
  function qrRawModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  const qrDataCodewords = (ver, ecl) => Math.floor(qrRawModules(ver) / 8) - QR_ECC_LEN[ecl][ver] * QR_BLOCKS[ecl][ver];
  function qrAlignPos(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const size = ver * 4 + 17;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let p = size - 7; out.length < n; p -= step) out.splice(1, 0, p);
    return out;
  }

  // Returns { size, modules: boolean[y][x], version, mask } or null when the
  // text does not fit.
  function qrEncode(text, ecl = 'M', forceMask = -1) {
    if (!QR_FORMAT.hasOwnProperty(ecl)) ecl = 'M';
    const bytes = utf8(String(text));
    let ver = 1;
    for (; ver <= QR_MAX_VERSION; ver++) {
      const cc = ver < 10 ? 8 : 16;
      if (bytes.length < (1 << cc) && 4 + cc + bytes.length * 8 <= qrDataCodewords(ver, ecl) * 8) break;
    }
    if (ver > QR_MAX_VERSION) return null;
    const cap = qrDataCodewords(ver, ecl) * 8;
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let padByte = 0xec; bits.length < cap; padByte ^= 0xec ^ 0x11) put(padByte, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

    // Error correction, blocks interleaved.
    const nBlocks = QR_BLOCKS[ecl][ver];
    const eccLen = QR_ECC_LEN[ecl][ver];
    const raw = Math.floor(qrRawModules(ver) / 8);
    const nShort = nBlocks - (raw % nBlocks);
    const shortLen = Math.floor(raw / nBlocks);
    const div = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < nBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const words = [];
    for (let i = 0; i < blocks[0].length; i++)
      blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= nShort) words.push(b[i]); });

    // Function patterns.
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setF = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = qrAlignPos(ver);
    al.forEach((ax, i) => al.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const drawFormat = (mask) => {
      const d = (QR_FORMAT[ecl] << 3) | mask;
      let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      const bit = (i) => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setF(8, i, bit(i));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
      setF(8, size - 8, true);
    };
    drawFormat(0);
    if (ver >= 7) {
      let r = ver;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (ver << 12) | r;
      for (let i = 0; i < 18; i++) {
        const dark = ((b >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3), c = Math.floor(i / 3);
        setF(a, c, dark); setF(c, a, dark);
      }
    }

    // Data, in the zigzag order.
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
        if (!fn[y][x] && bi < words.length * 8) {
          mod[y][x] = ((words[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0;
          bi++;
        }
      }
    }

    const MASKS = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x];
    };
    const penalty = () => {
      let score = 0;
      const addHist = (len, hist) => { if (hist[0] === 0) len += size; hist.pop(); hist.unshift(len); };
      const countPat = (hh) => {
        const n = hh[1];
        const core = n > 0 && hh[2] === n && hh[3] === n * 3 && hh[4] === n && hh[5] === n;
        return (core && hh[0] >= n * 4 && hh[6] >= n ? 1 : 0) + (core && hh[6] >= n * 4 && hh[0] >= n ? 1 : 0);
      };
      const line = (get) => {
        let color = false, run = 0;
        const hist = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < size; i++) {
          if (get(i) === color) {
            run++;
            if (run === 5) score += 3; else if (run > 5) score++;
          } else {
            addHist(run, hist);
            if (!color) score += countPat(hist) * 40;
            color = get(i);
            run = 1;
          }
        }
        if (color) { addHist(run, hist); run = 0; }
        run += size;
        addHist(run, hist);
        score += countPat(hist) * 40;
      };
      for (let y = 0; y < size; y++) line((x) => mod[y][x]);
      for (let x = 0; x < size; x++) line((y) => mod[y][x]);
      let dark = 0;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (mod[y][x]) dark++;
        if (x < size - 1 && y < size - 1) {
          const c = mod[y][x];
          if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) score += 3;
        }
      }
      const total = size * size;
      score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return score;
    };
    let mask = forceMask >= 0 && forceMask < 8 ? forceMask : -1;
    if (mask < 0) {
      let best = Infinity;
      for (let m = 0; m < 8; m++) {
        applyMask(m); drawFormat(m);
        const s = penalty();
        if (s < best) { best = s; mask = m; }
        applyMask(m);
      }
    }
    applyMask(mask);
    drawFormat(mask);
    return { size, modules: mod, version: ver, mask };
  }
  W.qrEncode = qrEncode;

  const qrCache = new Map();
  // The code as an SVG: dark runs as one path over a light square with the
  // four-module quiet zone the standard asks for.
  function qrSvg(text, ecl) {
    const key = `${ecl}|${text}`;
    let q = qrCache.get(key);
    if (q === undefined) {
      q = qrEncode(text, ecl);
      qrCache.set(key, q);
      if (qrCache.size > 24) qrCache.delete(qrCache.keys().next().value);
    }
    if (!q) return null;
    const n = q.size + 8;
    let d = '';
    for (let y = 0; y < q.size; y++) {
      for (let x = 0; x < q.size; x++) {
        if (!q.modules[y][x]) continue;
        let len = 1;
        while (x + len < q.size && q.modules[y][x + len]) len++;
        d += `M${x + 4} ${y + 4}h${len}v1h-${len}z`;
        x += len - 1;
      }
    }
    const s = svg('svg', { viewBox: `0 0 ${n} ${n}`, class: 'xa-qrsvg', 'shape-rendering': 'crispEdges' });
    s.append(svg('rect', { x: 0, y: 0, width: n, height: n, class: 'xa-qrbg' }), svg('path', { d, class: 'xa-qrfg' }));
    return s;
  }
  const meEsc = (v) => String(v || '').replace(/([\\;,:"])/g, '\\$1');

  // ============================================================ tools & fun

  // ---------------------------------------------------------- unit converter
  const UNITS = {
    length: { label: 'Length', from: 'km', to: 'mi', units: [['mm', 1e-3], ['cm', 1e-2], ['m', 1], ['km', 1e3], ['in', 0.0254], ['ft', 0.3048], ['yd', 0.9144], ['mi', 1609.344]] },
    mass: { label: 'Mass', from: 'kg', to: 'lb', units: [['mg', 1e-6], ['g', 1e-3], ['kg', 1], ['t', 1e3], ['oz', 0.028349523125], ['lb', 0.45359237], ['st', 6.35029318]] },
    temperature: { label: 'Temperature', from: '°C', to: '°F', units: [['°C'], ['°F'], ['K']] },
    volume: { label: 'Volume', from: 'l', to: 'gal', units: [['ml', 1e-3], ['l', 1], ['m³', 1e3], ['tsp', 0.00492892159375], ['tbsp', 0.01478676478125], ['fl oz', 0.0295735295625], ['cup', 0.2365882365], ['pt', 0.473176473], ['gal', 3.785411784]] },
    speed: { label: 'Speed', from: 'km/h', to: 'mph', units: [['m/s', 1], ['km/h', 1 / 3.6], ['mph', 0.44704], ['kn', 1852 / 3600]] },
    area: { label: 'Area', from: 'm²', to: 'ft²', units: [['m²', 1], ['km²', 1e6], ['ha', 1e4], ['ft²', 0.09290304], ['ac', 4046.8564224], ['mi²', 2589988.110336]] },
    data: { label: 'Data', from: 'GB', to: 'GiB', units: [['B', 1], ['KB', 1e3], ['MB', 1e6], ['GB', 1e9], ['TB', 1e12], ['KiB', 1024], ['MiB', 1048576], ['GiB', 1073741824], ['TiB', 1099511627776]] },
    energy: { label: 'Energy', from: 'kcal', to: 'kJ', units: [['J', 1], ['kJ', 1e3], ['cal', 4.184], ['kcal', 4184], ['Wh', 3600], ['kWh', 3.6e6]] },
    pressure: { label: 'Pressure', from: 'bar', to: 'psi', units: [['Pa', 1], ['kPa', 1e3], ['bar', 1e5], ['psi', 6894.757293168], ['atm', 101325], ['mmHg', 133.322387415]] },
  };
  function convert(kind, v, from, to) {
    if (kind === 'temperature') {
      const c = from === '°F' ? ((v - 32) * 5) / 9 : from === 'K' ? v - 273.15 : v;
      return to === '°F' ? (c * 9) / 5 + 32 : to === 'K' ? c + 273.15 : c;
    }
    const u = (UNITS[kind] || UNITS.length).units;
    const f = u.find((x) => x[0] === from), t = u.find((x) => x[0] === to);
    return f && t ? (v * f[1]) / t[1] : NaN;
  }

  W.define({
    id: 'unit-converter', name: 'Unit converter', category: 'tools', icon: 'fa-solid fa-right-left',
    desc: 'Convert length, mass, temperature, volume, speed, area, data, energy and pressure on a keypad.',
    size: { min: [3, 2], def: [6, 3], max: [10, 6] },
    props: [
      { key: 'kind', label: 'Measure', type: 'select', default: 'length', options: Object.entries(UNITS).map(([k, u]) => [k, u.label]) },
      { key: 'value', label: 'Starting value', type: 'number', default: 1, min: -1e12, max: 1e12 },
      { key: 'all', label: 'List every unit on wide tiles', type: 'bool', default: true },
      { key: 'from', label: 'From unit (kept automatically)', type: 'text', default: '' },
      { key: 'to', label: 'To unit (kept automatically)', type: 'text', default: '' },
    ],
    convert,
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'uc');
      const kind = UNITS[p.kind] ? p.kind : 'length';
      const U = UNITS[kind];
      const names = U.units.map((u) => u[0]);
      const from = names.includes(p.from) ? p.from : U.from;
      const to = names.includes(p.to) ? p.to : U.to;
      const st = state(`uc:${tile.id}`, { s: null });
      if (st.s === null) st.s = Number.isFinite(Number(p.value)) ? String(p.value) : '1';
      const v = numOf(st.s);
      const wide = tile.w >= 5;
      const showPad = wide || tile.h >= 4;
      c.classList.add('w-unit-converter', wide ? 'xa-wide' : 'xa-narrow');

      const hd = head('CONVERT');
      add(hd, button('pill xa-kind', U.label, () => save({ kind: cycle(Object.keys(UNITS), kind), from: '', to: '' })));
      add(c, hd);

      const unitBtn = (u, key) => button('xa-unit', u, () => save({ [key]: cycle(names, u) }));
      const disp = add(h('div', 'xa-disp'),
        add(h('div', 'xa-line xa-from'), h('span', 'xa-val', st.s === '' ? '0' : st.s), unitBtn(from, 'from')),
        add(h('div', 'xa-mid'), h('span', 'xa-rule'), ibtn('xa-swap', 'fa-solid fa-arrows-up-down', null, () => save({ from: to, to: from }))),
        add(h('div', 'xa-line xa-to'), h('span', 'xa-val xa-out', fmtNum(convert(kind, v, from, to))), unitBtn(to, 'to')));
      if (tile.h >= 3 || wide) {
        add(disp, h('div', 'xa-rate dim', kind === 'temperature'
          ? `0 ${from} = ${fmtNum(convert(kind, 0, from, to), 5)} ${to}`
          : `1 ${from} = ${fmtNum(convert(kind, 1, from, to), 6)} ${to}`));
      }
      const body = add(h('div', 'xa-body'), disp);
      if (showPad) {
        add(body, keypad(['7', '8', '9', '⌫', '4', '5', '6', 'C', '1', '2', '3', '±', '0', '.', '⇅'], (k) => {
          if (preview) return;
          if (k === '⇅') { save({ from: to, to: from }); return; }
          st.s = editNum(st.s, k);
          rerender();
        }, ['0']));
      }
      if (p.all && tile.w >= 8) {
        const list = h('div', 'xa-all');
        for (const u of names) {
          if (u === from) continue;
          add(list, add(button(`xa-allrow${u === to ? ' xa-on' : ''}`, null, () => save({ to: u })),
            h('span', 'xa-allv', fmtNum(convert(kind, v, from, u), 6)), h('span', 'xa-allu', u)));
        }
        add(body, list);
      }
      add(c, body);
    },
  });

  // ------------------------------------------------------------ passphrase
  const WORDS = [...new Set(('acid acorn actor adapt agent alarm album alert alley amber anchor angle ankle apple apron arena armor arrow atlas attic audio autumn '
    + 'bacon badge bagel baker bamboo banjo barn basil basket beach beacon beard beetle bench berry bingo bison blade blanket blaze blossom board bonus boots '
    + 'bottle bounce brave bread breeze brick bridge broom brush bucket bugle cabin cactus camel camera canal candle canoe canyon carbon cargo carpet carrot '
    + 'castle cedar cello chalk cherry chess chili cider cinema circus citrus cliff clock cloud clover coast cobalt cocoa comet copper coral cotton cougar '
    + 'crane crayon cricket crystal cube cupcake curtain cycle daisy dance delta desert diesel dingo dolphin domino donkey dragon drum dune eagle easel echo '
    + 'eclipse elbow ember engine falcon fable feather fennel ferry fiddle field fig flame flute fossil fountain fox galaxy garden garlic gecko geyser ginger '
    + 'glacier globe goose granite grape gravel guitar hammer harbor harp hazel helmet heron hollow honey horizon hornet iceberg igloo indigo island ivory '
    + 'jacket jaguar jasmine jelly jigsaw jungle kayak kettle kiwi koala ladder lagoon lantern laser lemon lentil lily lime lizard llama lobster locket lotus '
    + 'lunar magnet mango maple marble meadow melon meteor mint mirror mocha monsoon moose mosaic muffin mural nectar needle nickel noodle nutmeg oasis ocean '
    + 'olive onion opal orbit orchid otter oven owl paddle panda papaya parrot pasta peach pebble pepper piano pickle pigeon pilot pine pixel planet plum polar '
    + 'pony poppy potato prism pumpkin puzzle quartz quill rabbit radar radish raven reef ribbon river robot rocket rose ruby saddle saffron salmon sandal '
    + 'satin saturn scarf shadow shell silver sketch sled slope snail sonar spark spider spinach sponge spruce squid stable stamp storm sugar summit sunset '
    + 'swan tango teapot temple thistle thunder tiger timber toast tomato topaz torch tractor tulip tundra turtle umbrella valley vanilla velvet violin volcano '
    + 'wagon walnut walrus wasabi water whale willow window winter wizard wolf yogurt zebra zephyr zinc atom bagpipe biscuit blizzard bramble breadcrumb '
    + 'buckle burrow butter button cabbage canopy cashew catapult chimney cinnamon clarinet compass cookie cornet cove cradle crater crocus cymbal dandelion '
    + 'dynamo emerald fjord flannel flint forest frost gadget gazebo gondola gopher gravy hamster hazelnut hedge hiccup husky jukebox kernel kiln kitten '
    + 'lasso lemur limerick lynx mammoth mandolin meringue mitten molasses mustard napkin nebula nimbus nugget oboe octopus orca paprika parsnip pelican '
    + 'penguin pinwheel pistachio plankton puffin quokka raccoon raisin rhubarb riddle saucer seagull sequoia sherbet sparrow sprocket squash starling '
    + 'tadpole tamarind thimble toucan trumpet truffle tugboat turnip ukulele vortex waffle walrus wombat yodel zucchini').split(' '))];
  const CHARS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digit: '0123456789', symbol: '!@#$%^&*-_=+?' };
  const AMBIGUOUS = /[Il1O0o]/g;

  function makeSecret(p) {
    const mode = p.mode;
    if (mode === 'pin') {
      const n = clamp(Math.round(p.length) || 6, 4, 12);
      return { text: Array.from({ length: n }, () => rnd(10)).join(''), bits: n * Math.log2(10) };
    }
    if (mode === 'password') {
      const n = clamp(Math.round(p.length) || 20, 8, 64);
      const sets = [CHARS.lower, CHARS.upper, CHARS.digit];
      if (p.symbols) sets.push(CHARS.symbol);
      const clean = sets.map((s) => (p.clear ? s.replace(AMBIGUOUS, '') : s));
      const all = clean.join('');
      let text = '';
      for (let tries = 0; tries < 50; tries++) {
        text = Array.from({ length: n }, () => all[rnd(all.length)]).join('');
        if (clean.every((s) => [...text].some((ch) => s.includes(ch)))) break;
      }
      return { text, bits: n * Math.log2(all.length) };
    }
    const n = clamp(Math.round(p.words) || 5, 3, 10);
    const sep = p.sep === 'space' ? ' ' : p.sep === 'none' ? '' : p.sep || '-';
    const words = Array.from({ length: n }, () => WORDS[rnd(WORDS.length)]);
    const shown = words.map((w) => (p.caps ? w[0].toUpperCase() + w.slice(1) : w));
    let bits = n * Math.log2(WORDS.length);
    if (p.digit) { const d = rnd(10); shown[rnd(n)] += d; bits += Math.log2(10 * n); }
    return { text: shown.join(sep), bits };
  }

  W.define({
    id: 'passphrase', name: 'Password generator', category: 'tools', icon: 'fa-solid fa-key',
    desc: 'Random passphrases, passwords or PINs made on this machine, with their strength. Tap New for another.',
    size: { min: [3, 2], def: [6, 2], max: [12, 6] },
    props: [
      { key: 'mode', label: 'Make', type: 'select', default: 'words', options: [['words', 'Passphrase (words)'], ['password', 'Password'], ['pin', 'PIN']] },
      { key: 'words', label: 'Words', type: 'number', default: 5, min: 3, max: 10, group: 'Passphrase' },
      { key: 'sep', label: 'Between words', type: 'select', default: '-', options: [['-', 'Dash'], ['space', 'Space'], ['.', 'Dot'], ['_', 'Underscore'], ['none', 'Nothing']], group: 'Passphrase' },
      { key: 'caps', label: 'Capital first letters', type: 'bool', default: true, group: 'Passphrase' },
      { key: 'digit', label: 'Add a digit', type: 'bool', default: true, group: 'Passphrase' },
      { key: 'length', label: 'Length (password or PIN)', type: 'number', default: 20, min: 4, max: 64, group: 'Password' },
      { key: 'symbols', label: 'Symbols', type: 'bool', default: true, group: 'Password' },
      { key: 'clear', label: 'Leave out look-alikes (I l 1 O 0 o)', type: 'bool', default: true, group: 'Password' },
      { key: 'hide', label: 'Hidden until Show is tapped', type: 'bool', default: false },
    ],
    makeSecret,
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-passphrase');
      const st = state(`pw:${tile.id}`, { sig: '', text: '', bits: 0, shownUntil: 0, note: '', noteAt: 0 });
      const sig = JSON.stringify([p.mode, p.words, p.sep, p.caps, p.digit, p.length, p.symbols, p.clear]);
      if (st.sig !== sig || !st.text) Object.assign(st, makeSecret(p), { sig });
      const bits = Math.round(st.bits);
      const [label, tone] = bits < 40 ? ['weak', 'hot'] : bits < 60 ? ['fair', 'warn'] : bits < 80 ? ['good', ''] : ['strong', 'ok'];
      add(c, head(p.mode === 'pin' ? 'PIN' : p.mode === 'password' ? 'PASSWORD' : 'PASSPHRASE', `${bits} BITS · ${label.toUpperCase()}`));
      const hidden = p.hide && Date.now() > st.shownUntil;
      const box = h('div', `xa-secret${p.mode === 'words' ? ' xa-words' : ''}${hidden ? ' xa-hidden' : ''}`, hidden ? '•'.repeat(Math.min(24, st.text.length)) : st.text);
      box.style.setProperty('--len', String(Math.max(8, st.text.length)));
      add(c, box);
      add(c, bar(Math.min(1, bits / 100), `xa-strength ${tone ? `xa-${tone}` : ''}`));
      const note = Date.now() - st.noteAt < 2500 ? st.note : '';
      const row = add(h('div', 'xa-btns'),
        ibtn('pill accent', 'fa-solid fa-rotate', 'New', () => { if (preview) return; Object.assign(st, makeSecret(p), { shownUntil: 0 }); rerender(); }),
        ibtn('pill', 'fa-regular fa-copy', note || 'Copy', () => {
          if (preview) return;
          const done = (ok) => { st.note = ok ? 'Copied' : 'Could not copy'; st.noteAt = Date.now(); rerender(); setTimeout(rerender, 2600); };
          try {
            const nav = root.navigator;
            if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(st.text).then(() => done(true), () => done(false));
            else done(false);
          } catch { done(false); }
        }));
      if (p.hide) add(row, ibtn('pill', hidden ? 'fa-regular fa-eye' : 'fa-regular fa-eye-slash', hidden ? 'Show' : 'Hide', () => {
        if (preview) return;
        st.shownUntil = hidden ? Date.now() + 15000 : 0;
        rerender();
        if (hidden) setTimeout(rerender, 15100);
      }));
      add(c, row);
    },
  });

  // ------------------------------------------------------- meeting planner
  function zoneList(text) {
    return lines(text, 8).map((l) => {
      const [a, b] = l.includes('|') ? l.split('|').map((x) => x.trim()) : [l.split('/').pop().replace(/_/g, ' '), l];
      try { new Intl.DateTimeFormat('en-GB', { timeZone: b }); return { label: a || b, tz: b }; } catch { return { label: a || b, tz: null, bad: true }; }
    });
  }
  function localZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
  }

  W.define({
    id: 'meeting-planner', name: 'Meeting planner', category: 'tools', icon: 'fa-solid fa-earth-europe',
    desc: 'Today’s hours side by side in several time zones, working hours shaded, so you can find a time that suits everyone. Tap an hour.',
    size: { min: [5, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'zones', label: 'Places (one per line: Name | Area/City)', type: 'textarea', default: 'London | Europe/London\nNew York | America/New_York\nTokyo | Asia/Tokyo' },
      { key: 'here', label: 'Show this computer’s time first', type: 'bool', default: true },
      { key: 'start', label: 'Working day starts (hour)', type: 'number', default: 9, min: 0, max: 23 },
      { key: 'end', label: 'Working day ends (hour)', type: 'number', default: 18, min: 1, max: 24 },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-meeting-planner');
      const zones = zoneList(p.zones);
      const here = localZone();
      if (p.here) zones.unshift({ label: here ? here.split('/').pop().replace(/_/g, ' ') : 'Here', tz: null, here: true });
      if (!zones.length) return none(c, 'no places', 'add some in the tile’s settings');
      const show = zones.slice(0, clamp(tile.h * 2 - 1, 2, 7));
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const st = state(`mp:${tile.id}`, { sel: -1 });
      const nowCol = now.getHours();
      const sel = st.sel >= 0 ? st.sel : nowCol;
      const start = clamp(p.start, 0, 23), end = clamp(p.end, start + 1, 24);
      const at = (z, i) => K.zoned(new Date(midnight + i * 3600e3), z.tz || undefined);
      const kindOf = (hr) => (hr >= start && hr < end ? 'work' : hr >= 7 && hr < 22 ? 'eve' : 'night');
      const fmt = (z) => (p.h24 ? K.clockText(z.h, z.m, true) : `${K.clockText(z.h, z.m, false)}${z.h < 12 ? 'am' : 'pm'}`);
      const fits = (i) => show.every((z) => !z.bad && kindOf(at(z, i).h) === 'work');
      const nFit = show.filter((z) => !z.bad && kindOf(at(z, sel).h) === 'work').length;
      add(c, head('MEETING PLANNER', fits(sel) ? 'EVERYONE AT WORK' : `${nFit} OF ${show.length} AT WORK`));
      const numbers = tile.w >= 7;
      const grid = h('div', 'xa-grid');
      grid.style.setProperty('--rows', String(show.length));
      for (const z of show) {
        const cur = z.bad ? null : K.zoned(now, z.tz || undefined);
        add(grid, add(h('div', `xa-zone${z.here ? ' xa-here' : ''}`), h('span', 'xa-zn', z.label), h('span', 'xa-zt', z.bad ? 'unknown zone' : fmt(cur))));
        const cells = h('div', 'xa-cells');
        for (let i = 0; i < 24; i++) {
          const zz = z.bad ? null : at(z, i);
          const cell = button(`xa-cell xa-${zz ? kindOf(zz.h) : 'night'}${i === sel ? ' xa-sel' : ''}${i === nowCol ? ' xa-now' : ''}`,
            numbers && zz ? (zz.m ? `${zz.h}½` : String(zz.h)) : '', () => { if (preview) return; st.sel = i === st.sel ? -1 : i; rerender(); });
          add(cells, cell);
        }
        add(grid, cells);
      }
      add(grid, h('div', 'xa-zone xa-fitlab', 'ALL'));
      const fitRow = h('div', 'xa-cells xa-fitrow');
      for (let i = 0; i < 24; i++) add(fitRow, h('span', `xa-fit${fits(i) ? ' xa-on' : ''}${i === sel ? ' xa-sel' : ''}`));
      add(grid, fitRow);
      add(c, grid);
      if (tile.h >= 3) {
        const parts = show.filter((z) => !z.bad).map((z) => {
          const zz = at(z, sel);
          const dd = Math.round((new Date(zz.d.getFullYear(), zz.d.getMonth(), zz.d.getDate()) - midnight) / 864e5);
          return `${z.label} ${fmt(zz)}${dd ? ` (${dd > 0 ? '+' : ''}${dd}d)` : ''}`;
        });
        add(c, h('div', 'xa-sum', parts.join('  ·  ')));
      }
    },
  });

  // ------------------------------------------------------------ tip & split
  W.define({
    id: 'tip-split', name: 'Tip and split', category: 'tools', icon: 'fa-solid fa-receipt',
    desc: 'Type the bill, pick a tip and the number of people: the tip, the total and each person’s share.',
    size: { min: [4, 3], def: [6, 3], max: [10, 6] },
    props: [
      { key: 'currency', label: 'Currency sign', type: 'text', default: '€' },
      { key: 'tips', label: 'Tip choices in % (comma separated)', type: 'text', default: '0, 10, 15, 20' },
      { key: 'tip', label: 'Tip to start with (%)', type: 'number', default: 10, min: 0, max: 100 },
      { key: 'people', label: 'People to start with', type: 'number', default: 2, min: 1, max: 50 },
      { key: 'round', label: 'Round each share up to a whole amount', type: 'bool', default: false },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-tip-split');
      const st = state(`tip:${tile.id}`, { s: '', tip: null, people: null });
      if (st.tip === null) st.tip = clamp(Number(p.tip) || 0, 0, 100);
      if (st.people === null) st.people = clamp(Math.round(p.people) || 1, 1, 50);
      const cur = String(p.currency || '').trim().slice(0, 4);
      const money = (v) => {
        const n = Number.isFinite(v) ? v.toFixed(2) : '—';
        if (!cur) return n;
        return cur.length === 1 ? `${cur}${n}` : `${n} ${cur}`;
      };
      const bill = numOf(st.s);
      const tip = (bill * st.tip) / 100;
      const total = bill + tip;
      let each = total / st.people;
      let extra = 0;
      if (p.round && bill > 0) { const r = Math.ceil(each - 1e-9); extra = r * st.people - total; each = r; }
      const go = (fnc) => () => { if (preview) return; fnc(); rerender(); };
      const out = h('div', 'xa-out');
      add(out, add(h('div', 'xa-bill'), h('span', 'kicker', 'BILL'), h('span', 'xa-billv', st.s ? (cur.length === 1 ? cur : '') + st.s : money(0))));
      const tips = String(p.tips || '').split(/[\s,]+/).map(Number).filter((n) => n >= 0 && n <= 100).slice(0, 6);
      const tipRow = add(h('div', 'xa-tips'), h('span', 'kicker', 'TIP'));
      for (const t of tips.length ? tips : [0, 10, 15, 20]) add(tipRow, button(`pill${Math.abs(t - st.tip) < 0.01 ? ' accent' : ''}`, `${t}%`, go(() => { st.tip = t; })));
      add(out, tipRow);
      add(out, add(h('div', 'xa-people'), h('span', 'kicker', 'PEOPLE'),
        button('pill', '−', go(() => { st.people = Math.max(1, st.people - 1); })), h('span', 'xa-pn', st.people),
        button('pill', '+', go(() => { st.people = Math.min(50, st.people + 1); }))));
      add(out, add(h('div', 'xa-res'),
        add(h('div', 'xa-cell'), h('span', 'kicker', 'TIP'), h('span', 'xa-rv', money(tip))),
        add(h('div', 'xa-cell'), h('span', 'kicker', 'TOTAL'), h('span', 'xa-rv', money(total + extra))),
        add(h('div', 'xa-cell xa-each'), h('span', 'kicker', st.people > 1 ? 'EACH' : 'YOU PAY'), h('span', 'xa-rv', money(each)))));
      if (extra > 0.004) add(out, h('div', 'dim xa-extra', `rounded up: ${money(extra)} more in all`));
      add(c, add(h('div', 'xa-body'),
        keypad(['7', '8', '9', 'C', '4', '5', '6', '⌫', '1', '2', '3', '.', '0', '00'], (k) => { if (preview) return; st.s = editNum(st.s, k, 9); rerender(); }, ['0', '00']),
        out));
    },
  });

  // ---------------------------------------------------------- reaction time
  function rating(ms) {
    return ms < 200 ? 'Lightning' : ms < 250 ? 'Great' : ms < 300 ? 'Good' : ms < 400 ? 'Fine' : 'Slow';
  }
  W.define({
    id: 'reaction-time', name: 'Reaction time', category: 'tools', icon: 'fa-solid fa-bolt',
    desc: 'Wait for green, then tap as fast as you can. Shows your time, the average of the last five and your best.',
    size: { min: [2, 2], def: [4, 3], max: [10, 6] },
    props: [
      { key: 'best', label: 'Best time in ms (kept automatically, 0 = none)', type: 'number', default: 0, min: 0, max: 10000 },
      { key: 'minWait', label: 'Shortest wait (seconds)', type: 'number', default: 1.5, min: 0.5, max: 10 },
      { key: 'maxWait', label: 'Longest wait (seconds)', type: 'number', default: 4.5, min: 1, max: 15 },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'rt');
      const st = state(`rt:${tile.id}`, { phase: 'idle', timer: 0, shownAt: 0, last: 0, tries: [] });
      c.classList.add('w-reaction-time', `xa-${st.phase}`);
      c.setAttribute('role', 'button');
      const avg = st.tries.length ? Math.round(st.tries.reduce((a, b) => a + b, 0) / st.tries.length) : 0;
      // A tall tile also shows the last five tries as bars (shorter is faster).
      const tries = () => {
        if (!(tile.h >= 4) || !st.tries.length) return null;
        const top = Math.max(400, ...st.tries);
        const row = h('div', 'xa-tries');
        st.tries.forEach((ms, i) => add(row, add(h('div', `xa-try${i === st.tries.length - 1 ? ' last' : ''}`),
          Object.assign(h('div', 'xa-tbar'), { style: `height:${Math.max(8, Math.round((ms / top) * 100))}%` }), h('span', 'xa-tms', String(ms)))));
        return row;
      };
      const foot = () => add(h('div', 'xa-foot'),
        h('span', null, avg ? `avg ${avg} ms` : ''), h('span', null, p.best > 0 ? `best ${p.best} ms` : ''));
      if (st.phase === 'idle') {
        add(c, head('REACTION'), add(h('div', 'xa-msg'), icon('fa-solid fa-bolt'), h('span', null, 'Tap to start')), tries(), h('div', 'xa-hint', 'When the tile turns green, tap'), foot());
      } else if (st.phase === 'wait') {
        add(c, add(h('div', 'xa-msg'), h('span', null, 'Wait for green…')));
      } else if (st.phase === 'go') {
        add(c, add(h('div', 'xa-msg xa-big'), h('span', null, 'TAP!')));
      } else if (st.phase === 'early') {
        add(c, head('REACTION'), add(h('div', 'xa-msg'), h('span', null, 'Too soon')), h('div', 'xa-hint', 'Tap to try again'), foot());
      } else {
        add(c, head('REACTION', rating(st.last).toUpperCase()), add(h('div', 'xa-msg xa-result'), h('span', 'xa-ms', st.last), h('span', 'xa-unit', 'ms')),
          tries(), h('div', 'xa-hint', 'Tap to go again'), foot());
      }
      c.addEventListener('click', (e) => {
        if (preview) return;
        if (st.phase === 'wait') {
          clearTimeout(st.timer);
          st.phase = 'early';
        } else if (st.phase === 'go') {
          const t = e && e.timeStamp > 0 && e.timeStamp < 1e12 ? e.timeStamp : hiRes();
          st.last = Math.max(1, Math.round(t - st.shownAt));
          st.tries = [...st.tries, st.last].slice(-5);
          st.phase = 'result';
          if (!(p.best > 0) || st.last < p.best) save({ best: st.last });
        } else {
          const lo = clamp(Number(p.minWait) || 1.5, 0.5, 10);
          const hi = Math.max(lo + 0.5, clamp(Number(p.maxWait) || 4.5, 1, 15));
          st.phase = 'wait';
          clearTimeout(st.timer);
          st.timer = setTimeout(() => {
            if (st.phase !== 'wait') return;
            st.phase = 'go';
            rerender();
            st.shownAt = hiRes();
            if (root.requestAnimationFrame) root.requestAnimationFrame(() => { st.shownAt = hiRes(); });
          }, (lo + Math.random() * (hi - lo)) * 1000);
        }
        rerender();
      });
    },
  });

  // ------------------------------------------------------------- game clock
  W.define({
    id: 'chess-clock', name: 'Game clock', category: 'tools', icon: 'fa-solid fa-chess-knight',
    desc: 'A two-player clock for chess and board games: tap your side when your move is done. Optional time added per move.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'minutes', label: 'Minutes each', type: 'number', default: 5, min: 1, max: 180 },
      { key: 'inc', label: 'Seconds added per move', type: 'number', default: 3, min: 0, max: 60 },
      { key: 'a', label: 'Left player', type: 'text', default: 'White' },
      { key: 'b', label: 'Right player', type: 'text', default: 'Black' },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-chess-clock');
      const full = clamp(Number(p.minutes) || 5, 1, 180) * 60000;
      const inc = clamp(Number(p.inc) || 0, 0, 60) * 1000;
      const st = state(`gc:${tile.id}`, { left: [full, full], turn: -1, since: 0, paused: false, moves: [0, 0], flag: -1, full });
      if (st.turn === -1 && st.flag < 0 && st.full !== full) Object.assign(st, { left: [full, full], full, moves: [0, 0] });
      const rem = (i) => st.left[i] - (st.turn === i && !st.paused && st.flag < 0 ? Date.now() - st.since : 0);
      const press = (i) => {
        if (preview || st.flag >= 0 || st.paused) return;
        if (st.turn === -1) { st.turn = 1 - i; st.since = Date.now(); } else if (st.turn === i) {
          st.left[i] = rem(i) + inc;
          st.moves[i] += 1;
          st.turn = 1 - i;
          st.since = Date.now();
        }
        rerender();
      };
      const names = [p.a || 'Left', p.b || 'Right'];
      const timeEls = [];
      const side = (i) => {
        const r = rem(i);
        const active = st.turn === i && st.flag < 0;
        const b = button(`xa-side${active ? ' xa-active' : ''}${st.flag === i ? ' xa-flag' : ''}${active && r < 10000 ? ' xa-low' : ''}${st.paused && active ? ' xa-paused' : ''}`, null, () => press(i));
        const t = h('div', `xa-time${r >= 3600000 ? ' xa-long' : ''}`, st.flag === i ? '0:00' : clockMs(r, true));
        timeEls[i] = t;
        add(b, add(h('div', 'xa-who'), h('span', 'kicker', String(names[i]).toUpperCase()), h('span', 'xa-moves', st.moves[i] ? `${st.moves[i]} moves` : '')), t,
          h('div', 'xa-state', st.flag === i ? 'out of time' : active ? (st.paused ? 'paused' : 'running') : st.turn === -1 && st.flag < 0 ? 'tap to start the other clock' : ''));
        return b;
      };
      const ui = state(`gc-ui:${tile.id}`, {});
      const mid = add(h('div', 'xa-ctl'),
        ibtn(`xa-cbtn${st.turn < 0 || st.flag >= 0 ? ' xa-off' : ''}`, st.paused ? 'fa-solid fa-play' : 'fa-solid fa-pause', null, () => {
          if (preview || st.turn < 0 || st.flag >= 0) return;
          if (st.paused) { st.since = Date.now(); st.paused = false; } else { st.left[st.turn] = rem(st.turn); st.paused = true; }
          rerender();
        }),
        K.confirmButton('xa-cbtn xa-reset', '↺', '?', ui, 'reset', () => {
          if (preview) return;
          Object.assign(st, { left: [full, full], turn: -1, paused: false, moves: [0, 0], flag: -1, full });
          rerender();
        }),
        h('div', 'xa-inc dim', inc ? `+${inc / 1000}s` : ''));
      add(c, side(0), mid, side(1));
      if (st.turn >= 0 && !st.paused && st.flag < 0) {
        ticker(c, 100, () => {
          const i = st.turn;
          if (i < 0 || st.paused || st.flag >= 0) return;
          const r = rem(i);
          if (r <= 0) { st.left[i] = 0; st.flag = i; rerender(); return; }
          if (timeEls[i]) timeEls[i].textContent = clockMs(r, true);
        });
      }
    },
  });

  // --------------------------------------------------------------- QR code
  W.define({
    id: 'qr-code', name: 'QR code', category: 'tools', icon: 'fa-solid fa-qrcode',
    desc: 'A QR code for any text, link or Wi-Fi network, made on this machine, so a phone can scan it.',
    size: { min: [2, 2], def: [3, 3], max: [8, 6] },
    props: [
      { key: 'mode', label: 'Code for', type: 'select', default: 'text', options: [['text', 'Text or link'], ['wifi', 'Wi-Fi network']] },
      { key: 'text', label: 'Text or link', type: 'textarea', default: 'https://example.com' },
      { key: 'ssid', label: 'Network name', type: 'text', default: '', group: 'Wi-Fi' },
      { key: 'password', label: 'Password (kept in the page file)', type: 'text', default: '', group: 'Wi-Fi' },
      { key: 'security', label: 'Security', type: 'select', default: 'WPA', options: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'Open']], group: 'Wi-Fi' },
      { key: 'hidden', label: 'Hidden network', type: 'bool', default: false, group: 'Wi-Fi' },
      { key: 'ecc', label: 'Error correction', type: 'select', default: 'M', options: [['L', 'Low (smallest)'], ['M', 'Medium'], ['Q', 'High'], ['H', 'Highest']] },
      { key: 'caption', label: 'Caption (empty = automatic)', type: 'text', default: '' },
      { key: 'showCaption', label: 'Show the caption', type: 'bool', default: true },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-qr-code');
      let payload, auto;
      if (p.mode === 'wifi') {
        if (!String(p.ssid || '').trim()) return none(c, 'no network name', 'set it in the tile’s settings');
        const sec = ['WPA', 'WEP', 'nopass'].includes(p.security) ? p.security : 'WPA';
        payload = `WIFI:T:${sec};S:${meEsc(p.ssid)};${sec !== 'nopass' ? `P:${meEsc(p.password)};` : ''}${p.hidden ? 'H:true;' : ''};`;
        auto = `Wi-Fi · ${p.ssid}`;
      } else {
        payload = String(p.text || '').trim();
        if (!payload) return none(c, 'nothing to encode', 'type some text in the tile’s settings');
        auto = payload.replace(/^https?:\/\//i, '');
      }
      const code = qrSvg(payload, p.ecc);
      if (!code) return none(c, 'too long for a QR code', 'shorten the text or lower the error correction');
      const sz = tilePx(tile);
      c.classList.add(sz.w > sz.h * 1.6 ? 'xa-row' : 'xa-col');
      add(c, add(h('div', 'xa-qr'), code));
      if (p.showCaption) add(c, h('div', 'xa-cap', p.caption || auto));
    },
  });

  // -------------------------------------------------------- decision wheel
  W.define({
    id: 'decision-wheel', name: 'Decision wheel', category: 'tools', icon: 'fa-solid fa-dharmachakra',
    desc: 'A wheel of your options. Tap to spin; it can skip what it already picked until all are used.',
    size: { min: [2, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'title', label: 'Title', type: 'text', default: 'WHAT NEXT?' },
      { key: 'options', label: 'Options (one per line)', type: 'textarea', default: 'Pizza\nSushi\nTacos\nCurry\nBurgers\nSalad' },
      { key: 'noRepeat', label: 'Skip options already picked', type: 'bool', default: false },
      { key: 'seconds', label: 'Spin time (seconds)', type: 'range', default: 4, min: 2, max: 8 },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-decision-wheel');
      const opts = lines(p.options, 16).map((o) => o.slice(0, 40));
      if (opts.length < 2) return none(c, 'add at least two options', 'one per line, in the tile’s settings');
      const st = state(`wh:${tile.id}`, { angle: 0, spin: null, result: -1, used: [], sig: '' });
      const sig = opts.join('\n');
      if (st.sig !== sig) { st.sig = sig; st.used = []; st.result = -1; }
      if (!p.noRepeat) st.used = [];
      const n = opts.length;
      const seg = 360 / n;
      const spinning = !!st.spin;
      const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)]; };
      const s = svg('svg', { viewBox: '-104 -112 208 216', class: 'xa-wheel' });
      const g = svg('g', { transform: `rotate(${st.angle.toFixed(2)})` });
      const fs = n <= 4 ? 11 : n <= 6 ? 9.5 : n <= 10 ? 7.5 : 5.8;
      opts.forEach((o, i) => {
        const [x1, y1] = pt(i * seg, 95), [x2, y2] = pt((i + 1) * seg, 95);
        const used = st.used.includes(i);
        g.append(svg('path', { d: `M0 0L${x1} ${y1}A95 95 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2}Z`, class: `xa-slice xa-s${i % 8}${used ? ' xa-used' : ''}${!spinning && i === st.result ? ' xa-win' : ''}` }));
        const mid = i * seg + seg / 2;
        const [tx, ty] = pt(mid, 58);
        // Along the radius, turned so no label reads upside down.
        const turn = mid <= 180 ? mid - 90 : mid + 90;
        const t = svg('text', { x: tx, y: ty, class: 'xa-lab', 'font-size': fs, transform: `rotate(${turn.toFixed(2)} ${tx} ${ty})` });
        t.textContent = o.length > 13 ? `${o.slice(0, 12)}…` : o;
        g.append(t);
      });
      g.append(svg('circle', { cx: 0, cy: 0, r: 12, class: 'xa-hub' }));
      s.append(svg('circle', { cx: 0, cy: 0, r: 99, class: 'xa-rim' }), g, svg('polygon', { points: '-9,-108 9,-108 0,-86', class: 'xa-pointer' }));
      const sz = tilePx(tile);
      const wide = sz.w > sz.h * 1.45;
      c.classList.add(wide ? 'xa-row' : 'xa-col');
      add(c, add(h('div', 'xa-wbox'), s));
      const left = n - st.used.length;
      const resText = spinning ? '…' : st.result >= 0 ? opts[st.result] : 'Tap to spin';
      const side = h('div', 'xa-side');
      if (wide) add(side, h('div', 'kicker', String(p.title || '').toUpperCase()));
      add(side, h('div', `xa-res${!spinning && st.result >= 0 ? ' xa-picked' : ''}${Date.now() - (st.resultAt || 0) < 400 ? ' xa-fresh' : ''}`, resText));
      if (p.noRepeat) {
        add(side, add(h('div', 'xa-left dim'), h('span', null, `${left} of ${n} left `),
          st.used.length ? button('pill', 'Reset', () => { if (preview || spinning) return; st.used = []; st.result = -1; rerender(); }) : null));
      }
      add(c, side);
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => {
        if (preview || st.spin) return;
        let pool = opts.map((_, i) => i).filter((i) => !st.used.includes(i));
        if (!pool.length) { st.used = []; pool = opts.map((_, i) => i); }
        const pick = pool[rnd(pool.length)];
        const into = pick * seg + seg * (0.2 + Math.random() * 0.6);
        const base = st.angle + 360 * (4 + rnd(3));
        let target = base - (((base % 360) + into) % 360);
        if (target < st.angle + 1080) target += 360;
        st.spin = { from: st.angle, to: target, at: Date.now(), dur: clamp(Number(p.seconds) || 4, 2, 8) * 1000, pick };
        rerender();
      });
      if (st.spin) {
        const sp = st.spin;
        const step = () => {
          const f = clamp((Date.now() - sp.at) / sp.dur, 0, 1);
          const e = 1 - Math.pow(1 - f, 4);
          st.angle = sp.from + (sp.to - sp.from) * e;
          g.setAttribute('transform', `rotate(${st.angle.toFixed(2)})`);
          if (f >= 1 && st.spin === sp) {
            st.angle = sp.to % 360;
            st.spin = null;
            st.result = sp.pick;
            st.resultAt = Date.now();
            if (p.noRepeat) st.used = [...st.used, sp.pick];
            rerender();
          }
        };
        ticker(c, 16, step);
      }
    },
  });

  // -------------------------------------------------------------- metronome
  const TEMPI = [[40, 'Grave'], [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [999, 'Prestissimo']];
  function metroClick(ac, t, accent) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = accent ? 1760 : 1100;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.6 : 0.35, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g);
    g.connect(ac.destination);
    o.start(t);
    o.stop(t + 0.06);
  }
  W.define({
    id: 'metronome', name: 'Metronome', category: 'tools', icon: 'fa-solid fa-drum',
    desc: 'A metronome with a click and a light for each beat. Set the tempo with − and +, or tap it in.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    props: [
      { key: 'bpm', label: 'Beats per minute', type: 'number', default: 100, min: 30, max: 240 },
      { key: 'beats', label: 'Beats in a bar', type: 'number', default: 4, min: 1, max: 12 },
      { key: 'sound', label: 'Click sound', type: 'bool', default: true },
      { key: 'accent', label: 'Stress the first beat', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { tile, preview, rerender } = ctx;
      const { p, save } = persisted(ctx, 'mt');
      c.classList.add('w-metronome');
      const bpm = clamp(Math.round(Number(p.bpm) || 100), 30, 240);
      const beats = clamp(Math.round(Number(p.beats) || 4), 1, 12);
      const st = state(`mt:${tile.id}`, { running: false, startAt: 0, bpm, taps: [], ac: null, sched: 0, next: 0, beat: 0, card: null });
      st.card = c;
      st.renderedAt = Date.now();
      const period = 60000 / bpm;
      const stopAudio = () => { clearInterval(st.sched); st.sched = 0; };
      const startAudio = () => {
        stopAudio();
        if (!p.sound) return;
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        try {
          if (!st.ac) st.ac = new AC();
          if (st.ac.resume) st.ac.resume();
        } catch { return; }
        st.next = st.ac.currentTime + 0.05;
        st.beat = 0;
        st.sched = setInterval(() => {
          // Stop when the tile has left the screen (another page, the editor closed).
          if (!st.running || (st.card && st.card.isConnected === false && Date.now() - st.renderedAt > 1500)) { st.running = false; stopAudio(); return; }
          const per = 60 / st.bpm;
          while (st.next < st.ac.currentTime + 0.12) {
            metroClick(st.ac, st.next, p.accent && st.beat % st.beats === 0);
            st.next += per;
            st.beat += 1;
          }
        }, 25);
      };
      st.beats = beats;
      if (st.running && st.bpm !== bpm) {
        st.bpm = bpm; st.startAt = Date.now() + 50;
        startAudio();
      }
      st.bpm = bpm;
      const setBpm = (v) => save({ bpm: clamp(Math.round(v), 30, 240) });
      const name = (TEMPI.find(([max]) => bpm <= max) || TEMPI[0])[1];
      add(c, head('METRONOME', `${name.toUpperCase()} · ${beats} BEATS`));
      const dots = h('div', 'xa-beats');
      const dotEls = [];
      for (let i = 0; i < beats; i++) { const d = h('i', i === 0 && p.accent ? 'xa-first' : ''); dotEls.push(d); add(dots, d); }
      add(c, dots);
      const go = () => {
        if (preview) return;
        st.running = !st.running;
        if (st.running) { st.startAt = Date.now() + 50; startAudio(); } else stopAudio();
        rerender();
      };
      add(c, add(h('div', 'xa-row'),
        button('big-btn xa-step', '−', () => setBpm(bpm - (bpm > 60 ? 5 : 2))),
        add(h('div', 'xa-bpm'), h('span', 'xa-n', bpm), h('span', 'xa-u', 'BPM')),
        button('big-btn xa-step', '+', () => setBpm(bpm + (bpm >= 60 ? 5 : 2))),
        ibtn(`big-btn xa-go${st.running ? ' play' : ''}`, st.running ? 'fa-solid fa-stop' : 'fa-solid fa-play', null, go),
        button('big-btn xa-tap', 'TAP', () => {
          if (preview) return;
          const t = Date.now();
          st.taps = [...st.taps.filter((x) => t - x < 2500), t].slice(-5);
          if (st.taps.length >= 2) {
            const gaps = st.taps.slice(1).map((x, i) => x - st.taps[i]);
            setBpm(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
          } else rerender();
        })));
      const light = () => {
        const on = st.running ? Math.floor(Math.max(0, Date.now() - st.startAt) / period) % beats : -1;
        const flash = st.running && (Math.max(0, Date.now() - st.startAt) % period) < Math.min(140, period / 2);
        dotEls.forEach((d, i) => { d.classList.toggle('xa-on', i === on && flash); d.classList.toggle('xa-cur', i === on); });
      };
      light();
      if (st.running) ticker(c, 20, light);
    },
  });

  // ============================================================ time & date

  function parseBlocks(text) {
    const toMin = (hh, mm) => clamp(Number(hh), 0, 24) * 60 + clamp(Number(mm), 0, 59);
    return lines(text, 40).map((l) => {
      let m = /^(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\s+(.+)$/.exec(l);
      if (m) return { a: toMin(m[1], m[2]), b: toMin(m[3], m[4]), name: m[5] };
      m = /^(\d{1,2})[:.](\d{2})\s+(.+)$/.exec(l);
      if (m) { const a = toMin(m[1], m[2]); return { a, b: a + 30, name: m[3] }; }
      return null;
    }).filter((x) => x && x.b > x.a).sort((x, y) => x.a - y.a);
  }

  W.define({
    id: 'day-timeline', family: ['calendar', 7], name: 'Day timeline', category: 'time', icon: 'fa-solid fa-timeline',
    desc: 'Your plan for the day on a time line, with a marker for now, what is on and what comes next.',
    size: { min: [4, 2], def: [8, 2], max: [16, 6] },
    props: [
      { key: 'items', label: 'Plan (one per line: 09:00-10:30 Name)', type: 'textarea', default: '09:00-09:30 Stand-up\n09:30-12:00 Focus\n12:00-13:00 Lunch\n13:00-15:00 Meetings\n15:00-17:30 Build\n17:30-18:00 Wrap up' },
      { key: 'from', label: 'Line starts at (hour)', type: 'number', default: 8, min: 0, max: 23 },
      { key: 'to', label: 'Line ends at (hour)', type: 'number', default: 19, min: 1, max: 24 },
      { key: 'h24', label: '24-hour times', type: 'bool', default: true },
    ],
    parseBlocks,
    render(c, { props: p, tile }) {
      c.classList.add('w-day-timeline');
      const blocks = parseBlocks(p.items);
      const d = new Date();
      const nowM = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
      const from = clamp(Math.round(p.from), 0, 23) * 60;
      const to = Math.max(from + 60, clamp(Math.round(p.to), 1, 24) * 60);
      const span = to - from;
      const hm = (m) => { const mm = Math.round(m); const t = K.clockText(Math.floor(mm / 60) % 24, mm % 60, p.h24); return p.h24 ? t : `${t}${Math.floor(mm / 60) % 24 < 12 ? 'am' : 'pm'}`; };
      const cur = blocks.find((b) => nowM >= b.a && nowM < b.b);
      const next = blocks.find((b) => b.a > nowM);
      add(c, head('TODAY', cur ? `${hm(cur.a)}–${hm(cur.b)}` : `${hm(nowM)}`));
      if (!blocks.length) return none(c, 'no plan yet', 'add lines like “09:00-10:30 Focus” in the tile’s settings');
      const track = h('div', 'xa-track');
      blocks.forEach((b, i) => {
        const a = clamp(b.a, from, to), z = clamp(b.b, from, to);
        if (z <= a) return;
        const el = h('div', `xa-blk xa-c${i % 6}${b.b <= nowM ? ' xa-past' : ''}${b === cur ? ' xa-cur' : ''}`);
        el.style.left = `${(((a - from) / span) * 100).toFixed(3)}%`;
        el.style.width = `${(((z - a) / span) * 100).toFixed(3)}%`;
        add(el, h('span', 'xa-bn', b.name));
        add(track, el);
      });
      if (nowM >= from && nowM <= to) {
        const nl = h('div', 'xa-nowline');
        nl.style.left = `${(((nowM - from) / span) * 100).toFixed(3)}%`;
        add(track, nl);
      }
      add(c, track);
      const scale = h('div', 'xa-scale');
      const hours = span / 60;
      const stepH = [1, 2, 3, 4, 6].find((s) => hours / s <= tile.w * 1.2) || 6;
      for (let m = from; m <= to; m += stepH * 60) {
        const t = h('span', 'xa-tick', p.h24 ? pad(Math.floor(m / 60) % 24) : String(((Math.floor(m / 60) + 11) % 12) + 1));
        t.style.left = `${(((m - from) / span) * 100).toFixed(3)}%`;
        add(scale, t);
      }
      add(c, scale);
      const nn = h('div', 'xa-nn');
      if (cur) add(nn, add(h('div', 'xa-l'), h('span', 'xa-k', 'NOW'), h('span', 'xa-name', cur.name), h('span', 'xa-when', `${spanText(cur.b - nowM)} left`)));
      else add(nn, add(h('div', 'xa-l'), h('span', 'xa-k', 'NOW'), h('span', 'xa-name dim', 'Free'), h('span', 'xa-when', next ? `until ${hm(next.a)}` : '')));
      if (next && tile.h >= 2) add(nn, add(h('div', 'xa-l'), h('span', 'xa-k', 'NEXT'), h('span', 'xa-name', next.name), h('span', 'xa-when', `${hm(next.a)} · in ${spanText(next.a - nowM)}`)));
      add(c, nn);
      if (tile.h >= 4) {
        const rest = blocks.filter((b) => b.a > nowM && b !== next).slice(0, tile.h * 2 - 6);
        if (rest.length) {
          const list = h('div', 'xa-rest');
          for (const b of rest) add(list, add(h('div', 'xa-l'), h('span', 'xa-when', `${hm(b.a)}–${hm(b.b)}`), h('span', 'xa-name', b.name)));
          add(c, list);
        }
      }
    },
  });

  // ========================================================= notes & info

  // ----------------------------------------------------------------- kanban
  function parseCards(text) {
    return lines(text, 60).map((l) => {
      const m = /^\[( |>|x)\]\s*(.*)$/i.exec(l);
      if (!m) return { col: 0, text: l };
      return { col: m[1] === ' ' ? 0 : m[1] === '>' ? 1 : 2, text: m[2] };
    }).filter((x) => x.text);
  }
  const cardsText = (cards) => cards.map((x) => `[${[' ', '>', 'x'][x.col]}] ${x.text}`).join('\n');

  W.define({
    id: 'kanban', rows: '.xa-list', family: ['notes', 3], name: 'Task board', category: 'info', icon: 'fa-solid fa-table-columns',
    desc: 'Three columns of tasks (to do, doing, done). Tap a card to move it on, ‹ to move it back.',
    size: { min: [4, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'cards', label: 'Cards (one per line; [ ] to do, [>] doing, [x] done)', type: 'textarea', default: '[ ] Write the release notes\n[ ] Book the dentist\n[>] Fix the fan curve\n[x] Back up photos' },
      { key: 'columns', label: 'Column names (comma separated)', type: 'text', default: 'To do, Doing, Done' },
    ],
    parseCards,
    render(c, ctx) {
      const { tile, preview } = ctx;
      const { p, save } = persisted(ctx, 'kb');
      c.classList.add('w-kanban');
      const cards = parseCards(p.cards);
      const names = String(p.columns || '').split(',').map((s) => s.trim()).filter(Boolean);
      const cols = [names[0] || 'To do', names[1] || 'Doing', names[2] || 'Done'];
      const rows = clamp(Math.floor(tile.h * 1.6) - 1, 1, 10);
      const ui = state(`kb-ui:${tile.id}`, {});
      const move = (card, d) => {
        if (preview) return;
        const next = cards.map((x) => (x === card ? { ...x, col: clamp(x.col + d, 0, 2) } : x));
        save({ cards: cardsText(next) });
      };
      const board = h('div', 'xa-board');
      cols.forEach((name, ci) => {
        const mine = cards.filter((x) => x.col === ci);
        const col = h('div', `xa-col xa-col${ci}`);
        const hd = add(h('div', 'xa-ch'), h('span', 'kicker', name.toUpperCase()), h('span', 'xa-count', mine.length));
        if (ci === 2 && mine.length && tile.w >= 6) {
          add(hd, K.confirmButton('xa-clear', 'Clear', 'Sure?', ui, 'clear', () => { if (!preview) save({ cards: cardsText(cards.filter((x) => x.col !== 2)) }); }));
        }
        add(col, hd);
        const list = h('div', 'xa-list');
        list.style.setProperty('--rows', String(rows));
        const shown = mine.length > rows ? mine.slice(0, rows - 1) : mine;
        for (const card of shown) {
          const b = add(button(`xa-card${ci === 2 ? ' xa-done' : ''}`, null, () => { if (ci < 2) move(card, 1); }), h('span', 'xa-ct', card.text));
          if (ci > 0) add(b, button('xa-back', '‹', () => move(card, -1)));
          add(list, b);
        }
        if (mine.length > shown.length) add(list, h('div', 'xa-more dim', `+${mine.length - shown.length} more`));
        if (!mine.length) add(list, h('div', 'xa-empty dim', ci === 0 ? 'nothing to do' : '—'));
        add(col, list);
        add(board, col);
      });
      add(c, board);
    },
  });

  // ---------------------------------------------------------- word of the day
  const WORD_LIST = [
    ['serendipity', 'noun', 'finding something good without looking for it', 'Meeting her at the station was pure serendipity.'],
    ['ephemeral', 'adjective', 'lasting a very short time', 'The snow was ephemeral; by noon it was gone.'],
    ['ubiquitous', 'adjective', 'found everywhere', 'Phones have become ubiquitous on trains.'],
    ['laconic', 'adjective', 'using very few words', 'His laconic reply was simply “No.”'],
    ['meticulous', 'adjective', 'very careful about every detail', 'She keeps meticulous notes on every test run.'],
    ['candid', 'adjective', 'honest and direct', 'Thanks for the candid feedback on the draft.'],
    ['resilient', 'adjective', 'able to recover quickly from difficulty', 'The service is resilient to a lost connection.'],
    ['pragmatic', 'adjective', 'dealing with things in a practical way', 'We took a pragmatic approach and shipped the simple fix.'],
    ['ambivalent', 'adjective', 'having mixed feelings', 'I am ambivalent about moving to the new office.'],
    ['eloquent', 'adjective', 'expressing ideas clearly and well', 'She gave an eloquent talk on testing.'],
    ['gregarious', 'adjective', 'enjoying the company of others', 'Our gregarious neighbour knows everyone on the street.'],
    ['tenacious', 'adjective', 'not giving up easily', 'A tenacious bug took three days to find.'],
    ['nuance', 'noun', 'a small difference in meaning or feeling', 'The translation lost some nuance.'],
    ['catalyst', 'noun', 'something that causes a change', 'The outage was the catalyst for better monitoring.'],
    ['paradigm', 'noun', 'a typical pattern or model', 'Touch screens changed the paradigm for phones.'],
    ['quintessential', 'adjective', 'the most typical example of something', 'It was the quintessential rainy Monday.'],
    ['succinct', 'adjective', 'short and clear', 'Keep the commit message succinct.'],
    ['ostensibly', 'adverb', 'apparently, but perhaps not really', 'The meeting was ostensibly about budgets.'],
    ['mitigate', 'verb', 'to make something less severe', 'Backups mitigate the risk of a failed disk.'],
    ['alleviate', 'verb', 'to make pain or a problem easier to bear', 'A walk can alleviate a headache.'],
    ['scrutinize', 'verb', 'to examine very closely', 'Reviewers scrutinize every change to the parser.'],
    ['procrastinate', 'verb', 'to delay doing something', 'I procrastinate when the task is unclear.'],
    ['corroborate', 'verb', 'to confirm with evidence', 'The logs corroborate the user’s report.'],
    ['juxtapose', 'verb', 'to place side by side to compare', 'The page juxtaposes old and new designs.'],
    ['ameliorate', 'verb', 'to make something better', 'Small changes can ameliorate a long commute.'],
    ['benevolent', 'adjective', 'kind and generous', 'A benevolent stranger paid for our coffee.'],
    ['cogent', 'adjective', 'clear, logical and convincing', 'She made a cogent case for the rewrite.'],
    ['diligent', 'adjective', 'working with care and effort', 'Diligent testing caught the error early.'],
    ['enigmatic', 'adjective', 'mysterious and hard to understand', 'He gave an enigmatic smile.'],
    ['fastidious', 'adjective', 'very attentive to accuracy and detail', 'He is fastidious about code style.'],
    ['garrulous', 'adjective', 'talking a lot about unimportant things', 'The garrulous driver talked all the way.'],
    ['hubris', 'noun', 'too much pride or self-confidence', 'Shipping on Friday without tests was hubris.'],
    ['idiosyncrasy', 'noun', 'a habit or quality peculiar to one person', 'Humming while typing is his idiosyncrasy.'],
    ['jubilant', 'adjective', 'very happy, especially after a success', 'The team was jubilant after the launch.'],
    ['kudos', 'noun', 'praise for an achievement', 'Kudos to everyone who fixed the build.'],
    ['lucid', 'adjective', 'clearly expressed and easy to understand', 'The manual gives a lucid explanation.'],
    ['magnanimous', 'adjective', 'generous, especially to a rival', 'She was magnanimous in victory.'],
    ['nonchalant', 'adjective', 'calm and seeming not to care', 'He was nonchalant about the deadline.'],
    ['obsolete', 'adjective', 'no longer used or needed', 'The old driver is now obsolete.'],
    ['palpable', 'adjective', 'so strong it can almost be touched', 'The tension in the room was palpable.'],
    ['quandary', 'noun', 'a state of not knowing what to do', 'I am in a quandary over which laptop to buy.'],
    ['reticent', 'adjective', 'not willing to say much', 'She was reticent about her plans.'],
    ['sanguine', 'adjective', 'hopeful, even in a bad situation', 'He remained sanguine about the results.'],
    ['trepidation', 'noun', 'fear about something that may happen', 'I opened the bill with trepidation.'],
    ['unprecedented', 'adjective', 'never done or known before', 'The traffic spike was unprecedented.'],
    ['venerable', 'adjective', 'respected because of age or experience', 'The venerable library still runs everywhere.'],
    ['wistful', 'adjective', 'sadly thinking about the past', 'She gave a wistful look at the old photos.'],
    ['zealous', 'adjective', 'full of energy for a cause', 'A zealous reviewer left forty comments.'],
    ['equanimity', 'noun', 'calmness in a difficult situation', 'She handled the outage with equanimity.'],
    ['perfunctory', 'adjective', 'done quickly and without care', 'He gave the form a perfunctory glance.'],
    ['ineffable', 'adjective', 'too great to be described in words', 'The view from the summit was ineffable.'],
    ['cacophony', 'noun', 'a harsh mix of loud sounds', 'The office was a cacophony of keyboards.'],
    ['halcyon', 'adjective', 'calm, happy and peaceful (of a past time)', 'Those were the halcyon days of summer.'],
    ['petrichor', 'noun', 'the pleasant smell after rain', 'The petrichor came in through the window.'],
    ['sonder', 'noun', 'the feeling that every stranger has a full life too', 'Watching the crowd, she felt a wave of sonder.'],
    ['verbose', 'adjective', 'using more words than needed', 'The log output is too verbose.'],
    ['heuristic', 'noun', 'a practical rule of thumb', 'A simple heuristic picks the fastest mirror.'],
    ['idempotent', 'adjective', 'giving the same result however often it is done', 'The setup script is idempotent.'],
    ['latent', 'adjective', 'present but not yet visible', 'The bug was latent until the clocks changed.'],
    ['ergonomic', 'adjective', 'designed to be comfortable and efficient to use', 'An ergonomic chair saves your back.'],
  ];
  W.define({
    id: 'word-of-day', name: 'Word of the day', category: 'info', icon: 'fa-solid fa-spell-check',
    desc: 'A new English word each day with its meaning and an example, from a built-in list or yours. Tap for another.',
    size: { min: [3, 2], def: [5, 2], max: [12, 6] },
    props: [
      { key: 'example', label: 'Show an example', type: 'bool', default: true },
      { key: 'own', label: 'Your own words (one per line: word | meaning | example)', type: 'textarea', default: '' },
    ],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-word-of-day');
      const own = lines(p.own, 300).map((l) => { const [w, m, e] = l.split('|').map((x) => x.trim()); return [w, '', m || '', e || '']; }).filter((x) => x[0]);
      const list = own.length ? own : WORD_LIST;
      const st = state(`wod:${tile.id}`, { bump: 0 });
      const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
      const [word, pos, meaning, ex] = list[((day + st.bump) % list.length + list.length) % list.length];
      add(c, head('WORD OF THE DAY', pos ? pos.toUpperCase() : ''));
      // The word, its meaning and the example as one block sized to fill the
      // tile (measured after layout), the word largest.
      const showEx = p.example && ex && tile.h >= 2;
      const block = add(h('div', 'xa-wod'), h('div', 'xa-word', word), meaning ? h('div', 'xa-mean', meaning) : null,
        showEx ? h('div', 'xa-ex', `“${ex}”`) : null);
      W.kit.fitText(block, `${word} ${word} ${meaning} ${showEx ? ex : ''}`, tile, { minusH: 30, fill: 0.5, max: 90, share: 0.9 });
      add(c, block);
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => { st.bump += 1; rerender(); });
    },
  });

  // ------------------------------------------------------------- contacts
  function parseContacts(text) {
    return lines(text, 30).map((l) => {
      const [name, phone, email, note] = l.split('|').map((x) => x.trim());
      return name ? { name, phone: phone || '', email: email || '', note: note || '' } : null;
    }).filter(Boolean);
  }
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const hashOf = (s) => [...String(s)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);

  W.define({
    id: 'contact-card', rows: '.xa-list', name: 'Contacts', category: 'info', icon: 'fa-solid fa-address-book',
    desc: 'Names with phone and e-mail at a glance. Tap one for a QR code a phone can scan to save it.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'contacts', label: 'Contacts (one per line: Name | phone | e-mail | note)', type: 'textarea', default: 'Front desk | +1 555 0100 | desk@example.com\nIT help | +1 555 0199 | it@example.com | weekdays 9–17' },
      { key: 'title', label: 'Title', type: 'text', default: 'CONTACTS' },
      { key: 'qr', label: 'Tap shows a QR code', type: 'bool', default: true },
    ],
    render(c, { props: p, tile, preview, rerender }) {
      c.classList.add('w-contact-card');
      const list = parseContacts(p.contacts);
      const st = state(`ct:${tile.id}`, { open: -1, at: 0 });
      if (st.open >= list.length || Date.now() - st.at > 60000) st.open = -1;
      if (st.open >= 0 && p.qr) {
        const x = list[st.open];
        const me = `MECARD:N:${meEsc(x.name)};${x.phone ? `TEL:${meEsc(x.phone.replace(/[^\d+]/g, ''))};` : ''}${x.email ? `EMAIL:${meEsc(x.email)};` : ''}${x.note ? `NOTE:${meEsc(x.note)};` : ''};`;
        const code = qrSvg(me, 'M');
        const sz = tilePx(tile);
        c.classList.add('xa-open', sz.w > sz.h * 1.5 ? 'xa-row' : 'xa-col');
        add(c, add(h('div', 'xa-qr'), code || h('span', 'dim', 'too long')));
        add(c, add(h('div', 'xa-info'), h('div', 'kicker', 'SCAN TO SAVE'), h('div', 'xa-name', x.name),
          x.phone ? h('div', 'xa-ph', x.phone) : null, x.email ? h('div', 'xa-em', x.email) : null,
          button('pill', '‹ Back', () => { st.open = -1; rerender(); })));
        return;
      }
      add(c, head(String(p.title || 'CONTACTS').toUpperCase(), list.length ? String(list.length) : ''));
      if (!list.length) return none(c, 'no contacts', 'add some in the tile’s settings');
      const most = clamp(Math.floor(tile.h * 1.7) - 1, 1, 8);
      const two = tile.w >= 8 && list.length > most;
      const cap = two ? most * 2 : most;
      // Rows for the contacts there are (each row grows into the room), never
      // a list sized for eight with two names at the top.
      const rows = two ? most : Math.min(most, list.length);
      const box = h('div', 'xa-list');
      box.style.setProperty('--rows', String(rows));
      box.style.setProperty('--cols', String(two ? 2 : 1));
      for (const [i, x] of list.slice(0, cap).entries()) {
        const row = button('xa-row', null, () => { if (preview || !p.qr) return; st.open = i; st.at = Date.now(); rerender(); setTimeout(rerender, 60100); });
        add(row, h('span', `xa-av xa-c${hashOf(x.name) % 6}`, initials(x.name)),
          add(h('span', 'xa-txt'), add(h('span', 'xa-name'), h('span', null, x.name), x.note && tile.w >= 6 ? h('span', 'xa-note dim', ` · ${x.note}`) : null),
            add(h('span', 'xa-sub'), x.phone ? h('span', 'xa-ph', x.phone) : null, x.email && tile.w >= 4 ? h('span', 'xa-em', x.email) : null)));
        add(box, row);
      }
      add(c, box);
      if (list.length > cap) add(c, h('div', 'dim xa-more', `+${list.length - cap} more`));
    },
  });

  // ----------------------------------------------------------- reading list
  function parseBooks(text) {
    return lines(text, 30).map((l) => {
      const [title, author, prog] = l.split('|').map((x) => x.trim());
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(prog || '');
      return title ? { title, author: author || '', read: m ? Number(m[1]) : 0, total: m ? Number(m[2]) : 0 } : null;
    }).filter(Boolean);
  }
  const booksText = (books) => books.map((b) => [b.title, b.author, b.total ? `${b.read}/${b.total}` : ''].join(' | ').replace(/( \| )+$/, '')).join('\n');

  W.define({
    id: 'reading-list', rows: '.xa-list', name: 'Reading list', category: 'info', icon: 'fa-solid fa-book-open',
    desc: 'The books you are reading, with a progress bar each. Tap + to log the pages you read.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'books', label: 'Books (one per line: Title | Author | pages read/total)', type: 'textarea', default: 'The Pragmatic Programmer | Hunt & Thomas | 120/352\nDune | Frank Herbert | 212/617\nThe Hobbit | J. R. R. Tolkien | 310/310' },
      { key: 'step', label: 'Pages per tap', type: 'number', default: 10, min: 1, max: 200 },
    ],
    parseBooks,
    render(c, ctx) {
      const { tile, preview } = ctx;
      const { p, save } = persisted(ctx, 'rl');
      c.classList.add('w-reading-list');
      const books = parseBooks(p.books);
      const done = books.filter((b) => b.total > 0 && b.read >= b.total);
      const order = [...books.filter((b) => !done.includes(b)), ...done];
      add(c, head('READING', books.length ? `${done.length} OF ${books.length} FINISHED` : ''));
      if (!books.length) return none(c, 'no books', 'add some in the tile’s settings');
      const rows = clamp(Math.floor(tile.h * 1.3), 1, 8);
      const box = h('div', 'xa-list');
      box.style.setProperty('--rows', String(rows));
      const step = clamp(Math.round(p.step) || 10, 1, 200);
      const bump = (b, d) => {
        if (preview || !b.total) return;
        const next = books.map((x) => (x === b ? { ...x, read: clamp(x.read + d, 0, x.total) } : x));
        save({ books: booksText(next) });
      };
      for (const b of order.slice(0, rows)) {
        const f = b.total ? b.read / b.total : 0;
        const fin = b.total > 0 && b.read >= b.total;
        const row = h('div', `xa-book${fin ? ' xa-fin' : ''}`);
        add(row, add(h('div', 'xa-top'), add(h('span', 'xa-title'), h('span', null, fin ? `✓ ${b.title}` : b.title), b.author && tile.w >= 4 ? h('span', 'xa-auth dim', ` · ${b.author}`) : null),
          h('span', 'xa-pg', b.total ? `${b.read}/${b.total}` : '—')));
        const ctl = add(h('div', 'xa-ctl'), bar(f, fin ? 'xa-full' : ''));
        if (!fin && b.total) {
          if (tile.w >= 6) add(ctl, button('pill xa-minus', `−${step}`, () => bump(b, -step)));
          add(ctl, button('pill accent xa-plus', `+${step}`, () => bump(b, step)));
        }
        add(row, ctl);
        add(box, row);
      }
      add(c, box);
      if (order.length > rows) add(c, h('div', 'dim xa-more', `+${order.length - rows} more`));
    },
  });

  // ------------------------------------------------------------ status sign
  function toneOf(text) {
    const t = String(text).toLowerCase();
    if (/(busy|meeting|record|call|live|on air|do not|don’t|dont|focus|exam|interview)/.test(t)) return 'hot';
    if (/(back|away|lunch|break|brb|soon|out|coffee)/.test(t)) return 'warn';
    return 'ok';
  }
  W.define({
    id: 'status-sign', name: 'Status sign', category: 'info', icon: 'fa-solid fa-sign-hanging',
    desc: 'A big sign for people nearby: “In a meeting”, “Recording”, “Back in 5”. Tap to change it.',
    size: { min: [2, 1], def: [5, 2], max: [16, 6] },
    props: [
      { key: 'messages', label: 'Messages (one per line)', type: 'textarea', default: 'Available\nIn a meeting\nRecording\nFocus time\nBack in 5 minutes\nOut for lunch' },
      { key: 'tone', label: 'Colour', type: 'select', default: 'auto', options: [['auto', 'From the words (red busy, amber away, green free)'], ['accent', 'Accent'], ['ok', 'Green'], ['warn', 'Amber'], ['hot', 'Red']] },
      { key: 'since', label: 'Show since when', type: 'bool', default: true },
      { key: 'pick', label: 'Show every message as a button on tall tiles', type: 'bool', default: true },
      { key: 'current', label: 'Current message (kept automatically)', type: 'number', default: 0, min: 0, max: 99 },
      { key: 'at', label: 'Changed at (kept automatically)', type: 'text', default: '' },
    ],
    render(c, ctx) {
      const { tile } = ctx;
      const { p, save } = persisted(ctx, 'ss');
      const msgs = lines(p.messages, 12);
      c.classList.add('w-status-sign');
      if (!msgs.length) return none(c, 'no messages', 'add some in the tile’s settings');
      const i = clamp(Math.round(p.current) || 0, 0, msgs.length - 1);
      const tone = p.tone === 'auto' ? toneOf(msgs[i]) : p.tone;
      c.classList.add(`xa-${tone}`);
      const set = (j) => save({ current: j, at: new Date().toISOString() });
      const lamp = h('span', `xa-lamp${tone === 'hot' ? ' xa-pulse' : ''}`);
      // The panel redraws every second: the pulse keeps its phase from the clock.
      lamp.style.animationDelay = `-${Date.now() % 1600}ms`;
      const sign = add(h('div', 'xa-sign'), lamp, h('span', 'xa-msg', msgs[i]));
      add(c, sign);
      const when = p.at ? new Date(p.at) : null;
      if (p.since && when && !Number.isNaN(when.getTime()) && tile.h >= 2) {
        const same = new Date().toDateString() === when.toDateString();
        add(c, h('div', 'xa-since', `since ${K.clockText(when.getHours(), when.getMinutes(), true)}${same ? '' : ` · ${K.dateText(when, { day: 'numeric', month: 'short' })}`}`));
      }
      if (p.pick && tile.h >= 3 && msgs.length > 1) {
        const row = h('div', 'xa-pick');
        msgs.slice(0, 8).forEach((m, j) => add(row, button(`pill${j === i ? ' accent' : ''}`, m, () => set(j))));
        add(c, row);
      }
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => set((i + 1) % msgs.length));
    },
  });

  // ------------------------------------------------------------ cheat sheet
  const SHEETS = {
    gnome: { label: 'GNOME desktop', keys: true, rows: [
      ['Super', 'Activities overview'], ['Super+A', 'Show all apps'], ['Super+V', 'Notifications and calendar'], ['Super+L', 'Lock the screen'],
      ['Super+Tab', 'Switch apps'], ['Super+`', 'Switch windows of one app'], ['Super+Up', 'Maximise'], ['Super+Down', 'Restore'],
      ['Super+Left', 'Fill the left half'], ['Super+Right', 'Fill the right half'], ['Super+Shift+Left', 'Move to the monitor on the left'],
      ['Super+PgUp', 'Previous workspace'], ['Super+PgDn', 'Next workspace'], ['Super+H', 'Hide the window'], ['Alt+F4', 'Close the window'],
      ['Alt+F2', 'Run a command'], ['Print', 'Screenshot tool'], ['Ctrl+Alt+T', 'Terminal (Ubuntu)'], ['Super+Space', 'Next keyboard layout'],
      ['Ctrl+Alt+Del', 'Log out'],
    ] },
    terminal: { label: 'Terminal (bash)', keys: true, rows: [
      ['Ctrl+A', 'Start of the line'], ['Ctrl+E', 'End of the line'], ['Alt+B', 'Back one word'], ['Alt+F', 'Forward one word'],
      ['Ctrl+U', 'Cut to the start'], ['Ctrl+K', 'Cut to the end'], ['Ctrl+W', 'Cut the word before'], ['Ctrl+Y', 'Paste what was cut'],
      ['Ctrl+R', 'Search the history'], ['Ctrl+L', 'Clear the screen'], ['Ctrl+C', 'Stop the command'], ['Ctrl+Z', 'Suspend; fg resumes'],
      ['Ctrl+D', 'Exit the shell'], ['Alt+.', 'Last argument again'], ['Tab', 'Complete'], ['Ctrl+Shift+C', 'Copy'], ['Ctrl+Shift+V', 'Paste'],
    ] },
    vim: { label: 'Vim', keys: false, rows: [
      ['i', 'Insert before the cursor'], ['Esc', 'Back to normal mode'], [':w', 'Save'], [':q', 'Quit'], [':wq', 'Save and quit'], [':q!', 'Quit without saving'],
      ['dd', 'Delete the line'], ['yy', 'Copy the line'], ['p', 'Paste after'], ['u', 'Undo'], ['Ctrl+R', 'Redo'], ['.', 'Repeat the last change'],
      ['/text', 'Search'], ['n', 'Next match'], ['gg', 'First line'], ['G', 'Last line'], ['0', 'Start of the line'], ['$', 'End of the line'],
      ['w', 'Next word'], ['b', 'Previous word'], ['ciw', 'Change the word'], ['v', 'Visual select'], [':%s/a/b/g', 'Replace a with b everywhere'],
    ] },
    vscode: { label: 'VS Code', keys: true, rows: [
      ['Ctrl+P', 'Go to file'], ['Ctrl+Shift+P', 'Command palette'], ['Ctrl+`', 'Terminal'], ['Ctrl+B', 'Side bar'], ['Ctrl+/', 'Comment the line'],
      ['Alt+Up', 'Move the line up'], ['Alt+Down', 'Move the line down'], ['Shift+Alt+Down', 'Copy the line down'], ['Ctrl+Shift+K', 'Delete the line'],
      ['Ctrl+D', 'Select the next match'], ['Ctrl+Shift+L', 'Select all matches'], ['F2', 'Rename symbol'], ['F12', 'Go to definition'],
      ['Ctrl+G', 'Go to line'], ['Ctrl+Shift+F', 'Search all files'], ['Ctrl+\\', 'Split the editor'], ['Ctrl+K Ctrl+S', 'Keyboard shortcuts'],
    ] },
    git: { label: 'Git', keys: false, rows: [
      ['git status -sb', 'What changed, briefly'], ['git add -p', 'Stage piece by piece'], ['git commit --amend', 'Fix the last commit'],
      ['git switch -c name', 'New branch'], ['git switch -', 'Previous branch'], ['git log --oneline --graph', 'History as a graph'],
      ['git diff --staged', 'What will be committed'], ['git stash', 'Put changes aside'], ['git stash pop', 'Bring them back'],
      ['git restore file', 'Undo edits to a file'], ['git restore --staged file', 'Unstage a file'], ['git reset --soft HEAD~1', 'Undo the last commit, keep changes'],
      ['git rebase -i HEAD~3', 'Rework the last three commits'], ['git cherry-pick sha', 'Copy one commit here'], ['git blame file', 'Who changed each line'],
      ['git reflog', 'Where HEAD has been'], ['git push -u origin HEAD', 'Push a new branch'], ['git fetch --prune', 'Update, drop gone branches'],
    ] },
    tmux: { label: 'tmux', keys: false, rows: [
      ['Ctrl+B c', 'New window'], ['Ctrl+B n', 'Next window'], ['Ctrl+B p', 'Previous window'], ['Ctrl+B %', 'Split side by side'],
      ['Ctrl+B "', 'Split top and bottom'], ['Ctrl+B ←→↑↓', 'Move between panes'], ['Ctrl+B z', 'Zoom the pane'], ['Ctrl+B x', 'Close the pane'],
      ['Ctrl+B d', 'Detach'], ['tmux a', 'Attach again'], ['Ctrl+B [', 'Scroll mode (q leaves)'], ['Ctrl+B ,', 'Rename the window'],
      ['Ctrl+B s', 'List sessions'], ['Ctrl+B w', 'List windows'],
    ] },
  };
  W.define({
    id: 'cheat-sheet', name: 'Cheat sheet', category: 'info', icon: 'fa-solid fa-keyboard',
    desc: 'Keyboard shortcuts and commands for GNOME, the terminal, Vim, VS Code, Git or tmux, or your own list. Tap for the next page.',
    size: { min: [3, 2], def: [5, 4], max: [16, 6] },
    props: [
      { key: 'sheet', label: 'Sheet', type: 'select', default: 'gnome', options: [...Object.entries(SHEETS).map(([k, s]) => [k, s.label]), ['own', 'Your own']] },
      { key: 'own', label: 'Your own (one per line: keys | what it does)', type: 'textarea', default: 'Ctrl+S | Save\nCtrl+Z | Undo' },
      { key: 'title', label: 'Title for your own sheet', type: 'text', default: 'SHORTCUTS' },
      { key: 'seconds', label: 'Next page every (seconds, 0 = only on tap)', type: 'number', default: 20, min: 0, max: 600 },
    ],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-cheat-sheet');
      let label, keys, rows;
      if (p.sheet === 'own' || !SHEETS[p.sheet]) {
        rows = lines(p.own, 80).map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0] && x[1]);
        label = p.title || 'SHORTCUTS';
        keys = true;
      } else ({ label, keys, rows } = SHEETS[p.sheet]);
      if (!rows.length) return none(c, 'nothing to show', 'add lines like “Ctrl+S | Save” in the tile’s settings');
      const cols = tile.w >= 9 ? 2 : 1;
      const most = clamp(Math.floor(tile.h * 2.6) - 1, 1, 14);
      const pages = Math.ceil(rows.length / (most * cols));
      // The same number of rows on every page (the last is never a short
      // tail), and a short sheet fills the tile with fewer, larger rows.
      const per = Math.max(Math.min(most, 3), Math.ceil(rows.length / pages / cols));
      const st = state(`cs:${tile.id}`, { bump: 0 });
      const auto = p.seconds > 0 ? Math.floor(Date.now() / (p.seconds * 1000)) : 0;
      const pg = (auto + st.bump) % pages;
      add(c, head(String(label).toUpperCase(), pages > 1 ? `${pg + 1} / ${pages}` : ''));
      const grid = h('div', 'xa-grid');
      grid.style.setProperty('--rows', String(per));
      grid.style.setProperty('--cols', String(cols));
      for (const [k, what] of rows.slice(pg * per * cols, (pg + 1) * per * cols)) {
        const kc = h('span', 'xa-keys');
        if (keys && k.split(/\s+/).every((t) => t.includes('+') || t.length <= 6)) {
          k.split(/\s+/).forEach((chord, ci) => {
            if (ci) add(kc, h('span', 'xa-then', 'then'));
            chord.split(/\+(?!$)/).forEach((part, i) => { if (i) add(kc, h('span', 'xa-plus', '+')); add(kc, h('kbd', 'xa-kbd', part)); });
          });
        } else add(kc, h('code', 'xa-code', k));
        add(grid, add(h('div', 'xa-item'), kc, h('span', 'xa-what', what)));
      }
      add(c, grid);
      c.setAttribute('role', 'button');
      c.addEventListener('click', () => { st.bump += 1; rerender(); });
    },
  });

  // ================================================================ controls

  // ----------------------------------------------------------- media remote
  W.define({
    id: 'media-remote', name: 'Media remote', category: 'controls', icon: 'fa-solid fa-gamepad',
    desc: 'Every control of the playing media player: play, skip, seek, stop, shuffle, repeat and its own volume.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'seek', label: 'Seek step (seconds)', type: 'number', default: 10, min: 5, max: 120 },
      { key: 'title', label: 'Show the track', type: 'bool', default: true },
      { key: 'volume', label: 'Player volume slider', type: 'bool', default: true },
    ],
    render(c, { s, props: p, act, tile, preview }) {
      c.classList.add('w-media-remote');
      const np = (s && s.nowPlaying) || {};
      const players = (s && s.players) || [];
      const pl = players.find((x) => x.valid && x.player === np.player) || players.find((x) => x.valid) || null;
      const target = pl ? pl.player : '';
      const send = (action, extra) => { if (!preview) act('media', { action, ...(target ? { player: target } : {}), ...(extra || {}) }); };
      add(c, head(np.valid ? String(np.player || 'PLAYER').toUpperCase() : 'MEDIA', np.valid ? String(np.status || '').toUpperCase() : ''));
      if (!np.valid) return none(c, 'Nothing playing', s && s.sessionBusOk === false ? 'no session bus' : 'start a player and it appears here');
      if (p.title && tile.h >= 3) add(c, add(h('div', 'xa-track'), h('span', 'xa-t', np.title || 'Untitled'), np.artist ? h('span', 'xa-a dim', `· ${np.artist}`) : null));
      if (tile.h >= 3 && np.lengthUs > 0 && np.positionUs >= 0) add(c, bar(np.positionUs / np.lengthUs, 'xa-pos'));
      const canSeek = !pl || pl.canSeek !== false;
      const step = clamp(Math.round(p.seek) || 10, 5, 120);
      const playing = np.status === 'Playing';
      add(c, add(h('div', 'xa-main'),
        ibtn('big-btn', 'fa-solid fa-backward-step', null, () => send('previous')),
        ibtn(`big-btn xa-seek${canSeek ? '' : ' xa-off'}`, 'fa-solid fa-rotate-left', tile.w >= 5 ? `${step}` : null, () => canSeek && send('seek', { value: -step * 1e6 })),
        ibtn('big-btn play', playing ? 'fa-solid fa-pause' : 'fa-solid fa-play', null, () => send('playpause')),
        ibtn(`big-btn xa-seek${canSeek ? '' : ' xa-off'}`, 'fa-solid fa-rotate-right', tile.w >= 5 ? `${step}` : null, () => canSeek && send('seek', { value: step * 1e6 })),
        ibtn('big-btn', 'fa-solid fa-forward-step', null, () => send('next'))));
      if (tile.h >= 3 || tile.w >= 8) {
        const loops = ['None', 'Playlist', 'Track'];
        const loop = pl && loops.includes(pl.loop) ? pl.loop : '';
        const row = h('div', 'xa-sub');
        add(row,
          ibtn(`pill${pl && pl.shuffle ? ' accent' : ''}`, 'fa-solid fa-shuffle', tile.w >= 6 ? 'Shuffle' : null, () => send('shuffle', { value: pl && pl.shuffle ? 0 : 1 })),
          ibtn(`pill${loop && loop !== 'None' ? ' accent' : ''}`, 'fa-solid fa-repeat', loop === 'Track' ? 'One' : loop === 'Playlist' ? 'All' : tile.w >= 6 ? 'Repeat' : null,
            () => send('loop', { text: cycle(loops, loop || 'None') })),
          ibtn('pill', 'fa-solid fa-stop', null, () => send('stop')));
        if (p.volume && pl && pl.volume >= 0) {
          add(row, add(h('span', 'xa-vol'), icon('fa-solid fa-volume-low'), K.slider(clamp(pl.volume, 0, 1), (f, final) => { if (final) send('volume', { value: Math.round(f * 100) / 100 }); })));
        }
        add(c, row);
      }
    },
  });

  // ----------------------------------------------------------------- scenes
  function parseScenes(text) {
    return lines(text, 12).map((l) => {
      const [name, rest] = l.includes('|') ? [l.slice(0, l.indexOf('|')).trim(), l.slice(l.indexOf('|') + 1)] : [l, ''];
      const steps = [], bad = [];
      for (const raw of String(rest).split(',').map((x) => x.trim()).filter(Boolean)) {
        const t = raw.toLowerCase();
        let m;
        if ((m = /^brightness\s+(\d{1,3})\s*%?$/.exec(t))) steps.push({ k: 'ddc', code: 16, key: '10', pct: clamp(+m[1], 0, 100) });
        else if ((m = /^contrast\s+(\d{1,3})\s*%?$/.exec(t))) steps.push({ k: 'ddc', code: 18, key: '12', pct: clamp(+m[1], 0, 100) });
        else if ((m = /^profile\s+(.+)$/i.exec(raw))) steps.push({ k: 'profile', name: m[1].trim() });
        else if (/^(next|previous)\s+page$/.test(t)) steps.push({ k: 'page-step', dir: t.startsWith('next') ? 1 : -1 });
        else if ((m = /^page\s+(.+)$/i.exec(raw))) steps.push({ k: 'page', name: m[1].trim() });
        else if (/^(play|pause|playpause|stop|next|previous)$/.test(t)) steps.push({ k: 'media', action: t });
        else if (t === 'desktop') steps.push({ k: 'desktop' });
        else if (t === 'clear notifications') steps.push({ k: 'clear' });
        else bad.push(raw);
      }
      return name ? { name, steps, bad } : null;
    }).filter(Boolean);
  }
  W.define({
    id: 'panel-scenes', name: 'Panel scenes', category: 'controls', icon: 'fa-solid fa-wand-magic-sparkles',
    desc: 'One button sets several things at once: brightness, contrast, a picture profile, a page and the music.',
    size: { min: [2, 1], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'scenes', label: 'Scenes, one per line: Name | steps. Steps: brightness N, contrast N, profile Name, page Name, next page, previous page, play, pause, next, previous, stop, desktop, clear notifications', type: 'textarea',
        default: 'Work | brightness 70, contrast 50\nMovie | brightness 35, play\nNight | brightness 5, pause\nAway | pause, desktop' },
      { key: 'details', label: 'Show the steps on each button', type: 'bool', default: true },
      { key: 'last', label: 'Last scene (kept automatically)', type: 'text', default: '' },
    ],
    parseScenes,
    render(c, ctx) {
      const { tile, preview, extra, act, rerender } = ctx;
      const { p, save } = persisted(ctx, 'sc');
      c.classList.add('w-panel-scenes');
      const scenes = parseScenes(p.scenes);
      if (!scenes.length) return none(c, 'no scenes', 'add lines like “Movie | brightness 30, play”');
      const st = state(`sc:${tile.id}`, { busy: '', note: '', noteAt: 0 });
      const ddcMax = (key) => { const v = extra && extra.ddc && extra.ddc.values && extra.ddc.values[key]; return v && v.max > 0 ? v.max : 100; };
      const findPage = (name) => {
        const pages = (extra && extra.pages && extra.pages.pages) || [];
        const n = name.toLowerCase();
        return pages.find((pg) => pg.id === name) || pages.find((pg) => String(pg.name || '').toLowerCase() === n) || null;
      };
      const findProfile = (name) => {
        const list = (extra && extra.profiles && extra.profiles.profiles) || [];
        return (list.find((x) => String(x.name).toLowerCase() === name.toLowerCase()) || {}).name || name;
      };
      const run = (sc) => {
        if (preview || st.busy) return;
        st.busy = sc.name;
        const missing = [];
        sc.steps.forEach((s, i) => setTimeout(() => {
          if (s.k === 'ddc') act('ddc', { code: s.code, value: Math.round((s.pct / 100) * ddcMax(s.key)) });
          else if (s.k === 'profile') act('profile', findProfile(s.name));
          else if (s.k === 'page') { const pg = findPage(s.name); if (pg) act('page', pg.id); else missing.push(`page ${s.name}`); }
          else if (s.k === 'page-step') act('page-step', s.dir);
          else if (s.k === 'media') act('media', s.action);
          else if (s.k === 'desktop') act('mode', 'desktop');
          else if (s.k === 'clear') act('notifications-clear');
        }, i * 250));
        setTimeout(() => {
          st.busy = '';
          if (missing.length) { st.note = `not found: ${missing.join(', ')}`; st.noteAt = Date.now(); }
          rerender();
        }, sc.steps.length * 250 + 300);
        save({ last: sc.name });
      };
      const grid = h('div', 'xa-grid');
      const sz = tilePx(tile);
      const colsN = bestCols(scenes.length, sz.w, sz.h, 2.2);
      grid.style.setProperty('--cols', String(colsN));
      for (const sc of scenes) {
        const b = button(`xa-scene${p.last === sc.name ? ' xa-on' : ''}${st.busy === sc.name ? ' xa-busy' : ''}`, null, () => run(sc));
        add(b, h('span', 'xa-name', sc.name));
        if (p.details && tile.h >= 2) {
          const words = sc.steps.map((s) => (s.k === 'ddc' ? `${s.code === 16 ? '☀' : '◐'} ${s.pct}%` : s.k === 'profile' ? s.name : s.k === 'page' ? `→ ${s.name}` : s.k === 'page-step' ? (s.dir > 0 ? 'next page' : 'previous page') : s.k === 'media' ? s.action : s.k === 'clear' ? 'clear' : 'desktop'));
          add(b, h('span', 'xa-steps', words.join(' · ') + (sc.bad.length ? ` · ${sc.bad.length} unknown` : '')));
        }
        add(grid, b);
      }
      add(c, grid);
      if (Date.now() - st.noteAt < 5000 && st.note) add(c, h('div', 'xa-note', st.note));
    },
  });

  // -------------------------------------------------------- picture sliders
  W.define({
    id: 'display-sliders', name: 'Picture sliders', category: 'controls', icon: 'fa-solid fa-sliders',
    desc: 'The Edge’s brightness and contrast as sliders you drag, with your picture profiles underneath.',
    size: { min: [3, 1], def: [5, 2], max: [16, 4] },
    props: [
      { key: 'contrast', label: 'Contrast slider', type: 'bool', default: true },
      { key: 'profiles', label: 'Picture profiles on taller tiles', type: 'bool', default: true },
    ],
    render(c, { props: p, act, extra, tile, preview }) {
      c.classList.add('w-display-sliders');
      const val = (key) => { const v = extra && extra.ddc && extra.ddc.values && extra.ddc.values[key]; return v && v.value >= 0 ? { cur: v.value, max: v.max > 0 ? v.max : 100 } : null; };
      const rows = [['BRIGHTNESS', 'fa-solid fa-sun', '10', 16]];
      if (p.contrast && tile.h >= 2) rows.push(['CONTRAST', 'fa-solid fa-circle-half-stroke', '12', 18]);
      for (const [label, fa, key, code] of rows) {
        const v = val(key);
        const pct = v ? Math.round((v.cur / v.max) * 100) : -1;
        const pctEl = h('span', 'xa-pct', pct >= 0 ? `${pct}%` : '—');
        const sl = K.slider(v ? v.cur / v.max : -1, (f, final) => {
          pctEl.textContent = `${Math.round(f * 100)}%`;
          if (final && v && !preview) act('ddc', { code, value: Math.round(f * v.max) });
        });
        add(c, add(h('div', 'xa-srow'), add(h('span', 'xa-lab'), icon(fa), tile.w >= 4 ? h('span', 'kicker', label) : null), sl, pctEl));
      }
      if (!val('10') && tile.h >= 2) add(c, h('div', 'why', 'no reading from the panel yet'));
      const list = (extra && extra.profiles && extra.profiles.profiles) || [];
      if (p.profiles && tile.h >= 3 && list.length) {
        const active = extra.profiles.active;
        const row = h('div', 'xa-prof');
        for (const pr of list.slice(0, 8)) add(row, button(`pill${pr.name === active ? ' accent' : ''}`, pr.name, () => { if (!preview) act('profile', pr.name); }));
        add(c, row);
      }
    },
  });

  // ------------------------------------------------------------ sleep timer
  W.define({
    id: 'sleep-timer', name: 'Sleep timer', category: 'controls', icon: 'fa-solid fa-bed',
    desc: 'Pauses the music and dims the panel after the minutes you choose. Runs even on another page.',
    size: { min: [2, 2], def: [4, 2], max: [8, 6] },
    props: [
      { key: 'presets', label: 'Choices in minutes (comma separated)', type: 'text', default: '15, 30, 45, 60' },
      { key: 'pause', label: 'Pause media at the end', type: 'bool', default: true },
      { key: 'dim', label: 'Dim the panel at the end', type: 'bool', default: true },
      { key: 'level', label: 'Brightness at the end (%)', type: 'number', default: 0, min: 0, max: 100 },
      { key: 'desktop', label: 'Give the panel back to the desktop at the end', type: 'bool', default: false },
    ],
    render(c, { props: p, act, extra, tile, preview, rerender }) {
      c.classList.add('w-sleep-timer');
      const st = state(`sl:${tile.id}`, { endAt: 0, total: 0, timer: 0, doneAt: 0 });
      const fire = (cfg) => {
        st.endAt = 0;
        st.doneAt = Date.now();
        if (cfg.pause) act('media', 'pause');
        if (cfg.dim) act('ddc', { code: 16, value: Math.round((cfg.level / 100) * cfg.max) });
        if (cfg.desktop) setTimeout(() => act('mode', 'desktop'), 400);
        rerender();
      };
      const arm = (ms) => {
        clearTimeout(st.timer);
        const v = extra && extra.ddc && extra.ddc.values && extra.ddc.values['10'];
        const cfg = { pause: !!p.pause, dim: !!p.dim, level: clamp(Number(p.level) || 0, 0, 100), desktop: !!p.desktop, max: v && v.max > 0 ? v.max : 100 };
        st.timer = setTimeout(() => fire(cfg), ms);
      };
      const start = (min) => {
        if (preview) return;
        st.total = min * 60000;
        st.endAt = Date.now() + st.total;
        st.doneAt = 0;
        arm(st.total);
        rerender();
      };
      const left = st.endAt - Date.now();
      if (st.endAt && left > 0) {
        const end = new Date(st.endAt);
        add(c, head('SLEEP TIMER', `ENDS ${K.clockText(end.getHours(), end.getMinutes(), true)}`));
        add(c, add(h('div', 'xa-run'), K.ring(left / st.total, clockMs(left), tile.h >= 3 ? 'left' : null),
          add(h('div', 'xa-btns'),
            button('pill', '+5 min', () => { if (preview) return; st.endAt += 300000; st.total += 300000; arm(st.endAt - Date.now()); rerender(); }),
            button('pill', 'Cancel', () => { if (preview) return; clearTimeout(st.timer); st.endAt = 0; rerender(); }))));
        return;
      }
      const what = [p.pause ? 'pauses media' : '', p.dim ? `dims to ${clamp(Number(p.level) || 0, 0, 100)}%` : '', p.desktop ? 'returns to the desktop' : ''].filter(Boolean);
      add(c, head('SLEEP TIMER', st.doneAt && Date.now() - st.doneAt < 600000 ? 'DONE' : ''));
      const mins = String(p.presets || '').split(/[\s,]+/).map(Number).filter((n) => n > 0 && n <= 600).slice(0, 6);
      const row = h('div', 'xa-pre');
      for (const m of mins.length ? mins : [15, 30, 45, 60]) add(row, button('xa-pbtn', m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}m`, () => start(m)));
      add(c, row);
      if (tile.h >= 2) add(c, h('div', 'why', what.length ? `At the end it ${what.join(', ')}.` : 'Nothing set to happen at the end.'));
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
