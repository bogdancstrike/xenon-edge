// Xenon-Edge widgets (widgets-space). SPDX-License-Identifier: GPL-3.0-or-later
//
// The Space & science category. Most of it is computed here, offline, from
// the tile's latitude and longitude (never guessed from the network): the
// ISS from its orbital elements, passes over you, the planets tonight, a sky
// dome, the lunar month, dark-sky hours, day length through the year, meteor
// showers, eclipses, light travel times and the Voyagers. Live data (the ISS
// elements, the crew in orbit, aurora and space weather from NOAA SWPC, the
// solar cycle, the Sun from SDO, near-Earth asteroids from JPL, Perseverance's
// latest picture, exoplanet counts) comes through the sp_* feeds in
// feeds-space.js, keyless. Previews show sample data marked SAMPLE until the
// real answer arrives.
//
// The astronomy is the compact kind: Meeus' low-precision Sun, the main terms
// of his lunar theory, JPL's approximate Keplerian elements for the planets
// (good to arcminutes, 1800-2050) and a two-body orbit with J2 drift for the
// ISS. Ample for a sky chart and rise and set times to the minute.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, svg, none, head, state } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'space')) W.CATEGORIES.push({ id: 'space', label: 'Space & science', icon: 'fa-solid fa-satellite' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const norm360 = (x) => ((x % 360) + 360) % 360;
  const norm180 = (x) => { const v = norm360(x); return v > 180 ? v - 360 : v; };
  const sinD = (x) => Math.sin(x * RAD);
  const cosD = (x) => Math.cos(x * RAD);

  // The tile in pixels: the real rect on the panel and in previews, the grid
  // cell size otherwise.
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const fs = clamp(0.09 * m, 14, 30);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, fs, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  // The head row is 15 px type at 1.35 line height, plus the card's gap.
  const headPx = (d) => 15 * 1.35 + d.gap;

  // ------------------------------------------------------------ formatting
  const NF = new Map();
  function nf(opts) {
    const k = JSON.stringify(opts);
    if (!NF.has(k)) { try { NF.set(k, new Intl.NumberFormat('en-US', opts)); } catch { NF.set(k, null); } }
    return NF.get(k);
  }
  const minus = (s) => String(s).replace(/-/g, '−');
  function num(v, dp = 0) {
    if (!finite(v)) return '—';
    const f = nf({ minimumFractionDigits: dp, maximumFractionDigits: dp });
    return minus(f ? f.format(v) : v.toFixed(dp));
  }
  function compact(v, dp = 1) {
    if (!finite(v)) return '—';
    const a = Math.abs(v);
    if (a < 1e4) return num(v, a < 10 && dp ? dp : 0);
    const f = nf({ notation: 'compact', maximumFractionDigits: dp });
    return minus(f ? f.format(v) : v.toExponential(1));
  }
  const DF = new Map();
  function fdate(d, opts) {
    const k = `${K.locale() || ''}|${JSON.stringify(opts)}`;
    if (!DF.has(k)) { try { DF.set(k, new Intl.DateTimeFormat(K.locale(), opts)); } catch { DF.set(k, null); } }
    const f = DF.get(k);
    return f ? f.format(d) : new Date(d).toISOString().slice(0, 16).replace('T', ' ');
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const hhmm = (t) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
  const dayMon = (t) => fdate(new Date(t), { day: 'numeric', month: 'short' });
  const wdDayMon = (t) => fdate(new Date(t), { weekday: 'short', day: 'numeric', month: 'short' });
  const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  // A span of minutes as 5h 12m, 12m or 3d 4h.
  function span(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 60) return `${m}m`;
    if (m < 1440) return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
    const dd = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60);
    return hh ? `${dd}d ${hh}h` : `${dd}d`;
  }
  // When something happens, relative to now: "in 3h 05m", "Thu 14:20".
  function when(t, now) {
    const d = (t - now) / 60000;
    if (d < 0) return 'now';
    if (d < 60) return `in ${Math.round(d)}m`;
    if (d < 600) return `in ${Math.floor(d / 60)}h ${pad2(Math.round(d % 60) % 60)}m`;
    if (dayStart(t) === dayStart(now)) return `today ${hhmm(t)}`;
    if (dayStart(t) === dayStart(now + 864e5)) return `tomorrow ${hhmm(t)}`;
    return `${fdate(new Date(t), { weekday: 'short' })} ${hhmm(t)}`;
  }
  const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compass = (az) => COMPASS[Math.round(norm360(az) / 22.5) % 16];
  const COMPASS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const compass8 = (az) => COMPASS8[Math.round(norm360(az) / 45) % 8];
  // A number in scientific notation with a real superscript exponent.
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sci(v, sig = 4) {
    if (!finite(v)) return '—';
    if (v === 0) return '0';
    const e = Math.floor(Math.log10(Math.abs(v)));
    if (e >= -3 && e <= 5) return num(v, clamp(sig - 1 - e, 0, 8));
    const m = v / 10 ** e;
    return `${minus(m.toFixed(sig - 1))} × 10${String(e).split('').map((ch) => SUP[ch]).join('')}`;
  }

  // ------------------------------------------------------------ the tile UI

  // A head row: the shared kicker on the left, an optional SAMPLE badge and
  // a meta on the right. Returns the right-hand box.
  function top(c, kicker, meta, sample, metaCls) {
    const e = head(kicker, null);
    const right = add(h('span', 'sp-hr'), sample ? h('span', 'sp-sample', 'SAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null);
    e.append(right);
    c.append(e);
    return right;
  }
  // Live data through the kit's one feed reader (skeleton while waiting, a
  // failure card with Try again, a stale chip on old data). In the editor's
  // preview, sample data marked SAMPLE stands in until the answer arrives.
  function withData(c, ctx, name, params, sample, draw, rows = 3) {
    const extra = ctx.extra || {};
    const f = typeof extra.feed === 'function' ? extra.feed(name, params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    return K.withFeed(c, extra, name, params, (x) => draw(x, false), { rows, failText: FAIL_TEXT[name] || 'Not available' });
  }
  const FAIL_TEXT = {
    sp_iss: 'ISS orbit not available', sp_crew: 'Crew list not available', sp_aurora: 'Aurora data not available',
    sp_spacewx: 'Space weather not available', sp_cycle: 'Sunspot data not available', sp_sun: 'The Sun picture is not available',
    sp_neo: 'Asteroid list not available', sp_mars: 'Rover picture not available', sp_exoplanets: 'Exoplanet archive not available',
  };
  // Opens a link in the desktop browser (never from the editor's preview).
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  // Saved settings with what a tap just changed laid over them for a few
  // seconds, so the tile answers at once instead of after the round trip.
  function persisted(ctx, key) {
    const st = state(`sp-over:${key}:${ctx.tile ? ctx.tile.id : ''}`, { over: {}, at: 0 });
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
  // A list that shares the tile's height: --n rows, each sized from it.
  function list(cls, n) {
    const l = h('div', `sp-list${cls ? ` ${cls}` : ''}`);
    l.style.setProperty('--n', String(Math.max(1, n)));
    return l;
  }
  // How many rows of a list fit: each row needs at least minPx.
  const rowsFit = (availPx, minPx) => Math.max(1, Math.floor(availPx / minPx));
  // A label over a value, for stat grids.
  function stat(label, value, unit, cls) {
    return add(h('div', `sp-stat${cls ? ` ${cls}` : ''}`), h('div', 'sp-stat-l', label),
      add(h('div', 'sp-stat-v'), h('span', null, value), unit ? h('span', 'sp-unit', unit) : null));
  }

  // Location settings every sky widget shares. Bucharest by default, like
  // the other location widgets; nothing is looked up from the network.
  const LOC = [
    { key: 'lat', label: 'Latitude (° north, negative for south)', type: 'number', default: 44.43, min: -90, max: 90 },
    { key: 'lon', label: 'Longitude (° east, negative for west)', type: 'number', default: 26.1, min: -180, max: 180 },
    { key: 'place', label: 'Place name (only shown)', type: 'text', default: 'Bucharest' },
  ];
  function locOf(p) {
    const lat = clamp(Number(p.lat), -89.9, 89.9);
    const lon = norm180(Number(p.lon));
    return {
      lat: finite(lat) ? lat : 44.43, lon: finite(lon) ? lon : 26.1,
      place: String(p.place || '').trim().slice(0, 24),
    };
  }
  const placeText = (loc) => loc.place || `${Math.abs(loc.lat).toFixed(1)}°${loc.lat >= 0 ? 'N' : 'S'} ${Math.abs(loc.lon).toFixed(1)}°${loc.lon >= 0 ? 'E' : 'W'}`;

  // A small cache of computed results by key, so a once-a-second render does
  // the heavy sums once a minute (or once a day).
  const memo = new Map();
  function cached(key, fn) {
    if (memo.has(key)) return memo.get(key);
    const v = fn();
    if (memo.size > 300) memo.clear();
    memo.set(key, v);
    return v;
  }

  // ============================================================== astronomy

  const JD = (ms) => ms / 864e5 + 2440587.5;
  const cent = (ms) => (JD(ms) - 2451545) / 36525;
  const obliquity = (t) => 23.439291 - 0.0130042 * t;
  // Greenwich mean sidereal time, degrees.
  function gmst(ms) {
    const d = JD(ms) - 2451545;
    const t = d / 36525;
    return norm360(280.46061837 + 360.98564736629 * d + 0.000387933 * t * t);
  }
  function eclToEq(lon, lat, eps) {
    const l = lon * RAD, b = lat * RAD, e = eps * RAD;
    const x = Math.cos(b) * Math.cos(l);
    const y = Math.cos(b) * Math.sin(l) * Math.cos(e) - Math.sin(b) * Math.sin(e);
    const z = Math.cos(b) * Math.sin(l) * Math.sin(e) + Math.sin(b) * Math.cos(e);
    return { ra: norm360(Math.atan2(y, x) * DEG), dec: Math.asin(clamp(z, -1, 1)) * DEG };
  }
  function eqToEcl(ra, dec, eps) {
    const a = ra * RAD, d = dec * RAD, e = eps * RAD;
    const x = Math.cos(d) * Math.cos(a);
    const y = Math.cos(d) * Math.sin(a) * Math.cos(e) + Math.sin(d) * Math.sin(e);
    const z = -Math.cos(d) * Math.sin(a) * Math.sin(e) + Math.sin(d) * Math.cos(e);
    return { lon: norm360(Math.atan2(y, x) * DEG), lat: Math.asin(clamp(z, -1, 1)) * DEG };
  }
  // Altitude and azimuth (from north, through east) of a body at RA/Dec.
  function altAz(ra, dec, lat, lon, ms) {
    const ha = (gmst(ms) + lon - ra) * RAD;
    const phi = lat * RAD, d = dec * RAD;
    const sinAlt = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(ha);
    const alt = Math.asin(clamp(sinAlt, -1, 1));
    const az = Math.atan2(-Math.cos(d) * Math.sin(ha), Math.sin(d) * Math.cos(phi) - Math.cos(d) * Math.sin(phi) * Math.cos(ha));
    return { alt: alt * DEG, az: norm360(az * DEG) };
  }

  // The Sun (Meeus ch. 25, low precision): apparent ecliptic longitude,
  // distance in AU, and RA/Dec of date.
  function sunPos(ms) {
    const t = cent(ms);
    const L0 = 280.46646 + 36000.76983 * t;
    const M = 357.52911 + 35999.05029 * t;
    const e = 0.016708634 - 0.000042037 * t;
    const C = (1.914602 - 0.004817 * t) * sinD(M) + (0.019993 - 0.000101 * t) * sinD(2 * M) + 0.000289 * sinD(3 * M);
    const v = M + C;
    const r = (1.000001018 * (1 - e * e)) / (1 + e * cosD(v));
    const om = 125.04 - 1934.136 * t;
    const lon = norm360(L0 + C - 0.00569 - 0.00478 * sinD(om));
    const eq = eclToEq(lon, 0, obliquity(t) + 0.00256 * cosD(om));
    return { lon, r, ra: eq.ra, dec: eq.dec };
  }

  // The Moon (Meeus ch. 47, the larger terms): ecliptic longitude, latitude,
  // distance in km, RA/Dec of date. Good to about a hundredth of a degree.
  const MOON_LR = [
    [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
    [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
    [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884],
  ];
  const MOON_B = [
    [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
    [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  ];
  function moonPos(ms) {
    const t = cent(ms);
    const Lp = 218.3164477 + 481267.88123421 * t;
    const D = 297.8501921 + 445267.1114034 * t;
    const M = 357.5291092 + 35999.0502909 * t;
    const Mp = 134.9633964 + 477198.8675055 * t;
    const F = 93.272095 + 483202.0175233 * t;
    const E = 1 - 0.002516 * t;
    const A1 = 119.75 + 131.849 * t, A2 = 53.09 + 479264.29 * t, A3 = 313.45 + 481266.484 * t;
    let sl = 0, sr = 0, sb = 0;
    for (const [d, m, mp, f, l, r] of MOON_LR) {
      const arg = d * D + m * M + mp * Mp + f * F;
      const e = m ? E ** Math.abs(m) : 1;
      sl += l * e * sinD(arg);
      sr += r * e * cosD(arg);
    }
    for (const [d, m, mp, f, b] of MOON_B) sb += b * (m ? E ** Math.abs(m) : 1) * sinD(d * D + m * M + mp * Mp + f * F);
    sl += 3958 * sinD(A1) + 1962 * sinD(Lp - F) + 318 * sinD(A2);
    sb += -2235 * sinD(Lp) + 382 * sinD(A3) + 175 * sinD(A1 - F) + 175 * sinD(A1 + F) + 127 * sinD(Lp - Mp) - 115 * sinD(Lp + Mp);
    const lon = norm360(Lp + sl / 1e6);
    const lat = sb / 1e6;
    const dist = 385000.56 + sr / 1000;
    const eq = eclToEq(lon, lat, obliquity(t));
    return { lon, lat, dist, ra: eq.ra, dec: eq.dec };
  }
  // The Moon's phase: elongation from the Sun (0 new, 180 full), the lit
  // fraction, waxing or not, and its age in days.
  function moonPhase(ms) {
    const s = sunPos(ms), m = moonPos(ms);
    const elong = norm360(m.lon - s.lon);
    const cosE = cosD(m.lat) * cosD(m.lon - s.lon);
    const psi = Math.acos(clamp(cosE, -1, 1)) * DEG;
    const i = Math.atan2(s.r * 149597870.7 * sinD(psi), m.dist - s.r * 149597870.7 * cosD(psi)) * DEG;
    return { elong, illum: (1 + cosD(i)) / 2, waxing: elong < 180, age: (elong / 360) * 29.530589, dist: m.dist };
  }
  const PHASE_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  function phaseName(elong) {
    const e = norm360(elong);
    if (e < 6 || e > 354) return PHASE_NAMES[0];
    if (Math.abs(e - 90) < 6) return PHASE_NAMES[2];
    if (Math.abs(e - 180) < 6) return PHASE_NAMES[4];
    if (Math.abs(e - 270) < 6) return PHASE_NAMES[6];
    return e < 90 ? PHASE_NAMES[1] : e < 180 ? PHASE_NAMES[3] : e < 270 ? PHASE_NAMES[5] : PHASE_NAMES[7];
  }
  // The next time after ms the elongation reaches target (0, 90, 180, 270).
  function nextPhase(ms, target) {
    const f = (t) => norm180(norm360(moonPos(t).lon - sunPos(t).lon) - target);
    let a = ms, fa = f(a);
    for (let i = 0; i < 40; i++) {
      const b = a + 864e5;
      const fb = f(b);
      if (fa < 0 && fb >= 0) {
        let lo = a, hi = b;
        for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (f(mid) < 0) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
      }
      a = b; fa = fb;
    }
    return NaN;
  }

  // ---------------------------------------------------------------- planets
  // JPL's approximate elements (Standish), J2000 ecliptic, 1800-2050:
  // a, e, I, L, long. perihelion, long. node, then their rates per century.
  const PLANETS = [
    { id: 'mercury', name: 'Mercury', color: '#B9B2A8', el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], rt: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081], mag: (r, d, i) => -0.42 + 5 * Math.log10(r * d) + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3 },
    { id: 'venus', name: 'Venus', color: '#F3E2B8', el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], rt: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418], mag: (r, d, i) => -4.4 + 5 * Math.log10(r * d) + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3 },
    { id: 'earth', name: 'Earth', el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], rt: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0] },
    { id: 'mars', name: 'Mars', color: '#FF8A5C', el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], rt: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343], mag: (r, d, i) => -1.52 + 5 * Math.log10(r * d) + 0.016 * i },
    { id: 'jupiter', name: 'Jupiter', color: '#E8C9A0', el: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], rt: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106], mag: (r, d, i) => -9.4 + 5 * Math.log10(r * d) + 0.005 * i },
    { id: 'saturn', name: 'Saturn', color: '#EAD9A6', el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], rt: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794], mag: (r, d) => -8.88 + 5 * Math.log10(r * d) },
    { id: 'uranus', name: 'Uranus', color: '#9FE3E8', el: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], rt: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589], mag: (r, d) => -7.19 + 5 * Math.log10(r * d) },
    { id: 'neptune', name: 'Neptune', color: '#7FA8FF', el: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], rt: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664], mag: (r, d) => -6.87 + 5 * Math.log10(r * d) },
  ];
  const PLANET = Object.fromEntries(PLANETS.map((p) => [p.id, p]));
  // Heliocentric ecliptic position (AU), J2000.
  function helio(p, t) {
    const [a, e, I, L, wbar, node] = p.el.map((v, i) => v + p.rt[i] * t);
    const w = wbar - node;
    const M = norm180(L - wbar) * RAD;
    let E = M + e * Math.sin(M);
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = cosD(w), sw = sinD(w), cO = cosD(node), sO = sinD(node), cI = cosD(I), sI = sinD(I);
    return {
      x: (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
      y: (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
      z: sw * sI * xp + cw * sI * yp,
    };
  }
  // A planet seen from Earth: RA/Dec of date, distance (AU), magnitude, phase angle.
  function planetPos(id, ms) {
    const t = cent(ms);
    const p = PLANET[id], E = helio(PLANET.earth, t), P = helio(p, t);
    const x = P.x - E.x, y = P.y - E.y, z = P.z - E.z;
    const d = Math.hypot(x, y, z), r = Math.hypot(P.x, P.y, P.z), R = Math.hypot(E.x, E.y, E.z);
    // General precession moves the J2000 longitude to the equinox of date.
    const lon = norm360(Math.atan2(y, x) * DEG + 1.396971 * t);
    const lat = Math.asin(z / d) * DEG;
    const eq = eclToEq(lon, lat, obliquity(t));
    const i = Math.acos(clamp((r * r + d * d - R * R) / (2 * r * d), -1, 1)) * DEG;
    return { ra: eq.ra, dec: eq.dec, dist: d, r, mag: p.mag ? p.mag(r, d, i) : 0, phase: i, elong: Math.acos(clamp((R * R + d * d - r * r) / (2 * R * d), -1, 1)) * DEG };
  }
  // A J2000 star brought to the equinox of date (precession in longitude).
  function precess(ra, dec, ms) {
    const t = cent(ms);
    const e = eqToEcl(ra, dec, 23.4392911);
    return eclToEq(e.lon + 1.396971 * t, e.lat, obliquity(t));
  }

  // The body's position for a given kind at a time: { ra, dec } plus extra.
  function bodyPos(id, ms) {
    if (id === 'sun') return sunPos(ms);
    if (id === 'moon') return moonPos(ms);
    return planetPos(id, ms);
  }
  // Horizon heights for risings: the Sun's upper limb with refraction, the
  // Moon's with parallax, a point for planets.
  const H0 = { sun: -0.833, moon: 0.125 };
  // The Moon's topocentric altitude (parallax lowers it by up to a degree).
  function moonAlt(m, lat, lon, ms) {
    const aa = altAz(m.ra, m.dec, lat, lon, ms);
    const par = Math.asin(6378.14 / m.dist) * DEG;
    return { alt: aa.alt - par * cosD(aa.alt), az: aa.az };
  }
  function altOf(id, lat, lon, ms) {
    const b = bodyPos(id, ms);
    return id === 'moon' ? moonAlt(b, lat, lon, ms) : altAz(b.ra, b.dec, lat, lon, ms);
  }
  // Rises, sets and the highest point of a body between from and to,
  // sampled every step minutes and refined by bisection.
  function riseSet(id, lat, lon, from, to, h0, stepMin = 10) {
    const hz = h0 !== undefined ? h0 : H0[id] !== undefined ? H0[id] : -0.5667;
    const f = (t) => altOf(id, lat, lon, t).alt - hz;
    const out = { rise: [], set: [], peak: null, peakAlt: -90 };
    const step = stepMin * 60000;
    let a = from, fa = f(a);
    for (let b = from + step; b <= to + 1; b += step) {
      const fb = f(b);
      if (fb + hz > out.peakAlt) { out.peakAlt = fb + hz; out.peak = b; }
      if ((fa < 0) !== (fb < 0)) {
        let lo = a, hi = b, flo = fa;
        for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; const fm = f(mid); if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else hi = mid; }
        (fa < 0 ? out.rise : out.set).push((lo + hi) / 2);
      }
      a = b; fa = fb;
    }
    if (fa + hz > out.peakAlt) { out.peakAlt = fa + hz; out.peak = a; }
    out.upAtStart = f(from) >= 0;
    return out;
  }
  // Tonight: from the coming (or current) sunset to the following sunrise,
  // with the twilight edges. Cached per place and ten minutes.
  function tonight(lat, lon, now) {
    return cached(`night|${lat.toFixed(2)}|${lon.toFixed(2)}|${Math.floor(now / 6e5)}`, () => {
      const from = now - 14 * 3600e3, to = now + 36 * 3600e3;
      const sun = riseSet('sun', lat, lon, from, to, -0.833, 10);
      const alt = altOf('sun', lat, lon, now).alt;
      // The night we are in, or the next one.
      let dusk = alt < -0.833 ? sun.set.filter((t) => t <= now).pop() : sun.set.find((t) => t > now);
      let dawn = dusk ? sun.rise.find((t) => t > dusk) : undefined;
      const polar = !dusk || !dawn;
      if (polar) {
        // Midnight sun or polar night: a day-long window around local midnight.
        dusk = dayStart(now) + 12 * 3600e3;
        dawn = dusk + 24 * 3600e3;
      }
      const edge = (h) => {
        const r = riseSet('sun', lat, lon, dusk - 3600e3, dawn + 3600e3, h, 5);
        return { start: r.set.find((t) => t >= dusk - 3600e3), end: r.rise.filter((t) => t <= dawn + 3600e3).pop() };
      };
      return { dusk, dawn, polar, polarDay: polar && alt > 0, civil: edge(-6), nautical: edge(-12), astro: edge(-18) };
    });
  }
  // ------------------------------------------------------------ sky data
  // The brighter stars (J2000 RA and Dec in degrees, magnitude; 1 marks a
  // name shown on the chart) and the figures of the best-known constellations.
  const STAR_DATA = [
    'Sirius,101.287,-16.716,-1.46,1;Canopus,95.988,-52.696,-0.74,1;RigilKent,219.902,-60.834,-0.27,1;Arcturus,213.915,19.183,-0.05,1;' +
    'Vega,279.235,38.784,0.03,1;Capella,79.172,45.998,0.08,1;Rigel,78.635,-8.202,0.13,1;Procyon,114.825,5.225,0.34,1;Achernar,24.428,-57.237,0.46,1;' +
    'Betelgeuse,88.793,7.407,0.50,1;Hadar,210.956,-60.373,0.61,1;Altair,297.696,8.868,0.76,1;Acrux,186.650,-63.099,0.76,1;' +
    'Aldebaran,68.980,16.509,0.86,1;Antares,247.352,-26.432,0.96,1;Spica,201.298,-11.161,0.97,1;Pollux,116.329,28.026,1.14,1;' +
    'Fomalhaut,344.413,-29.622,1.16,1;Deneb,310.358,45.280,1.25,1;Mimosa,191.930,-59.689,1.25,1;Regulus,152.093,11.967,1.35,1;' +
    'Adhara,104.656,-28.972,1.50,1;Castor,113.650,31.888,1.58,1;Shaula,263.402,-37.104,1.62,1;Gacrux,187.791,-57.113,1.64,1;' +
    'Bellatrix,81.283,6.350,1.64,1;Elnath,81.573,28.608,1.65,1;Miaplacidus,138.300,-69.717,1.67;Alnilam,84.053,-1.202,1.69,1;' +
    'Alnair,332.058,-46.961,1.73;Alnitak,85.190,-1.943,1.77;Alioth,193.507,55.960,1.77;Dubhe,165.932,61.751,1.79,1;Mirfak,51.081,49.861,1.79,1;' +
    'Wezen,107.098,-26.393,1.84;Sargas,264.330,-42.998,1.86;KausAustralis,276.043,-34.385,1.85;Avior,125.628,-59.510,1.86;Alkaid,206.885,49.313,1.86;' +
    'Menkalinan,89.882,44.947,1.90;Atria,252.166,-69.028,1.91;Alhena,99.428,16.399,1.92;Peacock,306.412,-56.735,1.94;Polaris,37.955,89.264,1.98,1;' +
    'Mirzam,95.675,-17.956,1.98;Alphard,141.897,-8.659,1.98,1;Hamal,31.793,23.462,2.00;Algieba,154.993,19.841,2.08;Diphda,10.898,-17.987,2.04;' +
    'Nunki,283.816,-26.297,2.05;Menkent,211.671,-36.370,2.06;Alpheratz,2.097,29.091,2.06;Mirach,17.433,35.621,2.06;Saiph,86.939,-9.670,2.09;' +
    'Kochab,222.676,74.156,2.08;Rasalhague,263.734,12.560,2.08;Algol,47.042,40.956,2.12;Almach,30.975,42.330,2.10;Denebola,177.265,14.572,2.14;' +
    'Navi,14.177,60.717,2.15;Schedar,10.127,56.537,2.24;Caph,2.295,59.150,2.28;Ruchbah,21.454,60.235,2.68;Segin,28.599,63.670,3.38;' +
    'Mizar,200.981,54.925,2.23;Merak,165.460,56.383,2.37;Phecda,178.457,53.695,2.44;Megrez,183.857,57.032,3.31;Mintaka,83.002,-0.299,2.23;' +
    'Meissa,83.785,9.934,3.39;Sadr,305.557,40.257,2.23;GienahCyg,311.553,33.970,2.48;DeltaCyg,296.244,45.131,2.87;Albireo,292.680,27.960,3.05;' +
    'Markab,346.190,15.205,2.48;Scheat,345.944,28.083,2.42;Algenib,3.309,15.184,2.83;Enif,326.047,9.875,2.38;Zosma,168.527,20.524,2.56;' +
    'Chertan,168.560,15.429,3.33;EtaLeo,151.833,16.762,3.48;Adhafera,154.173,23.417,3.43;MuLeo,148.191,26.007,3.88;EpsLeo,146.463,23.774,2.98;' +
    'Eltanin,269.152,51.489,2.24;Rastaban,262.608,52.301,2.79;Grumium,268.382,56.873,3.75;NuDra,263.067,55.184,4.87;Tarazed,296.565,10.613,2.72;' +
    'Alshain,298.828,6.407,3.71;Izar,221.247,27.074,2.37;Muphrid,208.671,18.398,2.68;Seginus,218.020,38.308,3.03;Nekkar,225.487,40.391,3.50;' +
    'DeltaBoo,228.876,33.315,3.47;RhoBoo,217.958,30.371,3.58;Sheliak,282.520,33.363,3.52;Sulafat,284.736,32.689,3.25;EpsLyr,281.085,39.670,4.67;' +
    'ZetaLyr,281.193,37.605,4.36;DeltaLyr,283.626,36.899,4.30;Dschubba,240.083,-22.622,2.29;Acrab,241.359,-19.805,2.56;SigmaSco,245.297,-25.593,2.88;' +
    'TauSco,248.971,-28.216,2.82;EpsSco,252.541,-34.293,2.29;MuSco,252.968,-38.047,3.00;ZetaSco,253.646,-42.361,3.62;EtaSco,258.038,-43.239,3.33;' +
    'IotaSco,266.896,-40.127,2.99;KappaSco,265.622,-39.030,2.39;PiSco,239.713,-26.114,2.89;Mebsuta,100.983,25.131,2.98;Tejat,95.740,22.514,2.87;' +
    'Wasat,110.031,21.982,3.53;Propus,93.720,22.507,3.31;ZetaTau,84.411,21.142,3.00;Ain,67.154,19.181,3.53;GammaTau,64.948,15.628,3.65;' +
    'DeltaTau,65.734,17.543,3.77;Alcyone,56.871,24.105,2.87,1;DeltaCru,183.786,-58.749,2.79;Aludra,111.024,-29.303,2.45;Ascella,285.653,-29.880,2.60;' +
    'KausMedia,275.248,-29.828,2.70;KausBorealis,276.993,-25.422,2.81;Alnasl,271.452,-30.424,2.98;PhiSgr,281.414,-26.991,3.17;' +
    'TauSgr,286.735,-27.670,3.32;Pherkad,230.182,71.834,3.05;DeltaUMi,263.054,86.586,4.35;EpsUMi,251.493,82.037,4.21;ZetaUMi,236.015,77.794,4.32;' +
    'EtaUMi,244.376,75.755,4.95;ZetaAql,286.352,13.863,2.99;DeltaAql,291.375,3.115,3.36;ThetaAql,302.826,-0.821,3.24;LambdaAql,286.562,-4.883,3.43;' +
    'ThetaAur,89.930,37.213,2.62;Hassaleh,74.248,33.166,2.69;EpsAur,75.492,43.823,2.99;DeltaAnd,9.832,30.861,3.27;DeltaPer,55.731,47.788,3.01;' +
    'EpsPer,59.463,40.010,2.88;GammaPer,46.199,53.506,2.93;BetaTrA,238.786,-63.431,2.83;GammaTrA,229.728,-68.679,2.87;GienahCrv,183.952,-17.542,2.59;' +
    'Kraz,188.597,-23.397,2.65;Algorab,187.466,-16.516,2.95;EpsCrv,182.531,-22.620,3.00;Alphecca,233.672,26.715,2.23;Unukalhai,236.067,6.426,2.63;' +
    'Vindemiatrix,195.544,10.959,2.83;Porrima,190.415,-1.449,2.74;Menkar,45.570,4.090,2.54;Sheratan,28.660,20.808,2.64;Suhail,136.999,-43.432,2.21;' +
    'Naos,120.896,-40.003,2.25;Aspidiske,139.273,-59.275,2.21;Phact,84.912,-34.074,2.65;Ankaa,6.571,-42.306,2.38;Arneb,83.182,-17.822,2.58;' +
    'Alderamin,319.645,62.586,2.46;Sadalsuud,322.890,-5.571,2.87;DenebAlgedi,326.760,-16.127,2.85',
  ].join('');
  // A 2° land mask of the world (Natural Earth, public domain): 180 x 90 bits,
  // row by row from 90°N, base64.
  const LAND_B64 =
    'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf8Af/AAAAAAAAAAAAAAAAAAAAAAAA//////+AAAAAA' +
    'AABgAAAAAAAAAAAAYf9f///4AB/AAAAAB8AAAAAAAAAABwAn4////4AAYAAAAAAPAAAAAAAAAAAHm/wAf//wAAAAADgAf/4AHYAAAAAAH5m38AP//gAAAAAOBD///8CAAAgBgACfx3/g' +
    'H//gAAA4AMHf/////+gBAP////7dnwH/+AAAP/gA7/////////8P//////h+H/gAAAf/6///////////M///////n4D8A+AB+/v///////////Af/////4A8D4AAAH9/////////////' +
    'Af/////gHgB4AAAH5///////////PwAHgP///gH2AAAAAH4/////////+GMAADQB///4D+AAAAGCx/////////8A8AAIAA////v/gAAAPCD/////////wA4AAAABf///n/wAAAbv////' +
    '///////AwAAAAAP/////wAAAH///////////9AAAAAAAH////8YAAAB///////////9AAAAAAAD////8MAAAB///////////9AAAAAAAD////+AAAAB/f5ff//////5AAAAAAAD////g' +
    'AAAAfxvwPP//////jAAAAAAAD////AAAAAfib//n/////+CAAAAAAAD///+AAAAAfALf/n////+MCAAAAAAAB///8AAAAAOHRP/3/////mMAAAAAAAB///8AAAAAH+Ai///////G8AAA' +
    'AAAAAf//4AAAAAf/AB///////hgAAAAAAAAP//gAAAAAf/7////////gAAAAAAAAAP/gwAAAAA/////f/////gAAAAAAAAAF+AQAAAAB///+/v/////AAAAAAAAAAC+AAAAAAD/////0' +
    'H////gAAAAAAAAAAeAwAAAAD////f/D///8gAAAAAAAAAAfGOAAAAH////v/B/z/wAAAAAAAgAAAfMBgAAAD////v+A/h+gAAAAAAAAAAAH8AAAAAD////34AeB/AgAAAAAAAAAAAfAA' +
    'AAAH/////wAcAfggAAAAAAAAAAADAAAAAD////+AAcAfgwAAAAAAAAAAABDwAAAD////9wAMAXgYAAAAAAAAAAAA//AAAB/////gAKASAYAAAAAAAAAAAAH/gAAA/////gACAIAIAAAA' +
    'AAAAAAAAH/8AAAbP///AAAAsGAAAAAAAAAAAAAH/+AAAAB///AAAA8OAAAAAAAAAAAAAP/+AAAAB//8AAAAc+gAAAAAAAAAAAAP//gAAAD//4AAAAMehgAAAAAAAAAAAP//8AAAB//wA' +
    'AAAGdi+AAAAAAAAAAAf///AAAA//wAAAACAQPkAAAAAAAAAAP///gAAA//wAAAAB4AHwgAAAAAAAAAP///gAAA//wAAAAACIDYIAAAAAAAAAH///AAAAf/wAAAAAAAAAAAAAAAAAAAH/' +
    '/+AAAA//wgAAAAABxAAAAAAAAAAAD//+AAAA//xgAAAAAPxgBAAAAAAAAAA//8AAAA//zgAAAAAf/gAAAAAAAAAAAf/8AAAA//DgAAAAA//wAAAAAAAAAAAf/8AAAAf/DAAAAAD//4CA' +
    'AAAAAAAAAf/4AAAAf/DAAAAAH//8AAAAAAAAAAAf/AAAAAf+DAAAAAH//8AAAAAAAAAAAf/AAAAAP8AAAAAAH//+AAAAAAAAAAA//AAAAAP8AAAAAAH//+AAAAAAAAAAA/+AAAAAH4AA' +
    'AAAAD//+AAAAAAAAAAA/8AAAAAHwAAAAAADwf8AAAAAAAAAAA/wAAAAAAAAAAAAACAH8AIAAAAAAAAB/wAAAAAAAAAAAAAAAD4AEAAAAAAAAB+AAAAAAAAAAAAAAAAAQAGAAAAAAAAB+' +
    'AAAAAAAAAAAAAAAAAwAMAAAAAAAAB8AAAAAAAAAAAAAAAAAQAYAAAAAAAAB4AAAAAAAAAAAAAAAAAABwAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAACAAAAAAAAA' +
    'AAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
    'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAeAAYP+//gAAAAAAAAAAAs' +
    'AAAAAAADP/+H//////AAAAAAAAAAA+AAAAIf////8////////gAAAAAAPEA/AAAD///////////////gAAAP//f//8AAAH//////////////+AAAH/////+AAAH///////////////8A' +
    'AM//////4ABw////////////////+AAAH//////kCA////////////////wAAAf//////////////////////////A/4H///////////////////////////////////////////////' +
    '////////////////////////////////////////';

  const FIGURES = {
    Orion: 'Betelgeuse-Meissa Meissa-Bellatrix Betelgeuse-Bellatrix Betelgeuse-Alnitak Bellatrix-Mintaka Alnitak-Alnilam Alnilam-Mintaka Alnitak-Saiph Mintaka-Rigel',
    'Ursa Major': 'Dubhe-Merak Merak-Phecda Phecda-Megrez Megrez-Dubhe Megrez-Alioth Alioth-Mizar Mizar-Alkaid',
    'Ursa Minor': 'Polaris-DeltaUMi DeltaUMi-EpsUMi EpsUMi-ZetaUMi ZetaUMi-Kochab Kochab-Pherkad Pherkad-EtaUMi EtaUMi-ZetaUMi',
    Cassiopeia: 'Caph-Schedar Schedar-Navi Navi-Ruchbah Ruchbah-Segin',
    Cygnus: 'Deneb-Sadr Sadr-Albireo GienahCyg-Sadr Sadr-DeltaCyg',
    Lyra: 'Vega-EpsLyr Vega-ZetaLyr ZetaLyr-Sheliak Sheliak-Sulafat Sulafat-DeltaLyr DeltaLyr-ZetaLyr',
    Aquila: 'Altair-Tarazed Altair-Alshain Tarazed-ZetaAql Altair-DeltaAql DeltaAql-LambdaAql Alshain-ThetaAql',
    Leo: 'Regulus-EtaLeo EtaLeo-Algieba Algieba-Adhafera Adhafera-MuLeo MuLeo-EpsLeo Algieba-Zosma Zosma-Denebola Denebola-Chertan Chertan-Regulus',
    Gemini: 'Castor-Pollux Castor-Mebsuta Mebsuta-Tejat Tejat-Propus Pollux-Wasat Wasat-Alhena',
    Taurus: 'ZetaTau-Aldebaran Aldebaran-GammaTau GammaTau-DeltaTau DeltaTau-Ain Ain-Elnath',
    'Canis Major': 'Sirius-Mirzam Sirius-Adhara Adhara-Wezen Wezen-Aludra Sirius-Wezen',
    Crux: 'Acrux-Gacrux Mimosa-DeltaCru',
    Centaurus: 'RigilKent-Hadar Hadar-Menkent',
    Scorpius: 'Acrab-Dschubba Dschubba-PiSco Dschubba-SigmaSco SigmaSco-Antares Antares-TauSco TauSco-EpsSco EpsSco-MuSco MuSco-ZetaSco ZetaSco-EtaSco EtaSco-Sargas Sargas-IotaSco IotaSco-KappaSco KappaSco-Shaula',
    Sagittarius: 'KausAustralis-Alnasl Alnasl-KausMedia KausMedia-KausAustralis KausMedia-KausBorealis KausBorealis-PhiSgr PhiSgr-Nunki Nunki-TauSgr TauSgr-Ascella Ascella-PhiSgr Ascella-KausAustralis KausMedia-PhiSgr',
    Pegasus: 'Markab-Scheat Scheat-Alpheratz Alpheratz-Algenib Algenib-Markab Markab-Enif',
    Andromeda: 'Alpheratz-DeltaAnd DeltaAnd-Mirach Mirach-Almach',
    Perseus: 'Mirfak-GammaPer Mirfak-DeltaPer DeltaPer-EpsPer Mirfak-Algol',
    Auriga: 'Capella-Menkalinan Menkalinan-ThetaAur ThetaAur-Elnath Elnath-Hassaleh Hassaleh-EpsAur EpsAur-Capella',
    Bootes: 'Arcturus-Izar Izar-DeltaBoo DeltaBoo-Nekkar Nekkar-Seginus Seginus-RhoBoo RhoBoo-Arcturus Arcturus-Muphrid',
    Draco: 'Eltanin-Rastaban Rastaban-NuDra NuDra-Grumium Grumium-Eltanin',
    'Triangulum Australe': 'Atria-BetaTrA BetaTrA-GammaTrA GammaTrA-Atria',
    Corvus: 'GienahCrv-Algorab Algorab-Kraz Kraz-EpsCrv EpsCrv-GienahCrv',
    Aries: 'Hamal-Sheratan',
    Virgo: 'Spica-Porrima Porrima-Vindemiatrix',
  };
  let SKY = null;
  function skyData() {
    if (SKY) return SKY;
    const stars = STAR_DATA.split(';').map((s) => {
      const [key, ra, dec, mag, lab] = s.split(',');
      return { key, name: key.replace(/([a-z])([A-Z])/g, '$1 $2'), ra: +ra, dec: +dec, mag: +mag, label: lab === '1' };
    });
    const byKey = Object.fromEntries(stars.map((s) => [s.key, s]));
    const figures = Object.entries(FIGURES).map(([name, segs]) => ({
      name, lines: segs.split(' ').map((p) => p.split('-').map((k) => byKey[k])).filter(([a, b]) => a && b),
    }));
    SKY = { stars, byKey, figures };
    return SKY;
  }

  // A decoded land mask: land(lat, lon) for the 2° grid.
  let LAND = null;
  function landMask() {
    if (LAND) return LAND;
    const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const bytes = [];
    let buf = 0, bits = 0;
    for (const ch of LAND_B64) {
      const v = AL.indexOf(ch);
      if (v < 0) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 255); }
    }
    LAND = (row, col) => { const i = row * 180 + col; return !!(bytes[i >> 3] & (128 >> (i & 7))); };
    return LAND;
  }
  const isLand = (lat, lon) => {
    const r = clamp(Math.floor((90 - lat) / 2), 0, 89), c = clamp(Math.floor((norm180(lon) + 180) / 2), 0, 179);
    return landMask()(r, c);
  };

  // ------------------------------------------------------------ the ISS
  // A two-body orbit from the published mean elements, with the Earth's
  // flattening turning the node and perigee and drag shortening the period.
  const MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3, FL = 1 / 298.257223563;
  function orbitOf(gp) {
    if (!gp || !finite(gp.n) || !(gp.n > 0) || !finite(gp.epoch)) return null;
    const n0 = (gp.n * 2 * Math.PI) / 86400;
    const a = Math.cbrt(MU / (n0 * n0));
    const e = clamp(gp.e || 0, 0, 0.9), inc = gp.i * RAD;
    const p = a * (1 - e * e);
    const k = 1.5 * J2 * (RE / p) ** 2 * n0;
    return {
      ...gp, n0, a, e, inc,
      raanDot: -k * Math.cos(inc),
      argpDot: k * (2 - 2.5 * Math.sin(inc) ** 2),
    };
  }
  function satAt(o, ms) {
    const dt = (ms - o.epoch) / 1000;
    const days = dt / 86400;
    const M = gp2rad(o.M) + o.n0 * dt + 2 * Math.PI * (o.ndot || 0) * days * days;
    const raan = gp2rad(o.raan) + o.raanDot * dt;
    const argp = gp2rad(o.argp) + o.argpDot * dt;
    const e = o.e;
    let E = M;
    for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    const r = o.a * (1 - e * Math.cos(E));
    const u = argp + nu;
    const cO = Math.cos(raan), sO = Math.sin(raan), ci = Math.cos(o.inc), si = Math.sin(o.inc), cu = Math.cos(u), su = Math.sin(u);
    const x = r * (cO * cu - sO * su * ci), y = r * (sO * cu + cO * su * ci), z = r * su * si;
    // Geodetic latitude and height over the ellipsoid.
    const th = gmst(ms) * RAD;
    const lon = norm180((Math.atan2(y, x) - th) * DEG);
    const rxy = Math.hypot(x, y);
    const e2 = FL * (2 - FL);
    let lat = Math.atan2(z, rxy), C = 1;
    for (let i = 0; i < 4; i++) { C = 1 / Math.sqrt(1 - e2 * Math.sin(lat) ** 2); lat = Math.atan2(z + RE * C * e2 * Math.sin(lat), rxy); }
    const alt = rxy / Math.cos(lat) - RE * C;
    return { x, y, z, r, lat: lat * DEG, lon, alt, v: Math.sqrt(MU * (2 / r - 1 / o.a)) };
  }
  const gp2rad = (deg) => deg * RAD;
  // The observer in the same frame, and the satellite's place in their sky.
  function lookAngles(sat, lat, lon, ms) {
    const phi = lat * RAD, th = (gmst(ms) + lon) * RAD;
    const e2 = FL * (2 - FL);
    const N = RE / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
    const ox = N * Math.cos(phi) * Math.cos(th), oy = N * Math.cos(phi) * Math.sin(th), oz = N * (1 - e2) * Math.sin(phi);
    const rx = sat.x - ox, ry = sat.y - oy, rz = sat.z - oz;
    const range = Math.hypot(rx, ry, rz);
    const S = Math.sin(phi) * Math.cos(th) * rx + Math.sin(phi) * Math.sin(th) * ry - Math.cos(phi) * rz;
    const Ea = -Math.sin(th) * rx + Math.cos(th) * ry;
    const Z = Math.cos(phi) * Math.cos(th) * rx + Math.cos(phi) * Math.sin(th) * ry + Math.sin(phi) * rz;
    return { el: Math.asin(Z / range) * DEG, az: norm360(Math.atan2(Ea, -S) * DEG), range };
  }
  // In sunlight, or in the Earth's (cylindrical) shadow.
  function sunlit(sat, ms) {
    const s = sunPos(ms);
    const ux = cosD(s.dec) * cosD(s.ra), uy = cosD(s.dec) * sinD(s.ra), uz = sinD(s.dec);
    const d = sat.x * ux + sat.y * uy + sat.z * uz;
    if (d > 0) return true;
    return Math.hypot(sat.x - d * ux, sat.y - d * uy, sat.z - d * uz) > RE;
  }
  // Passes over the observer in the next `days`: rise and set at minEl,
  // the highest point, and whether it can be seen (dark sky, sunlit ISS).
  function passes(o, lat, lon, from, days = 3, minEl = 10) {
    return cached(`pass|${o.epoch}|${lat.toFixed(2)}|${lon.toFixed(2)}|${minEl}|${days}|${Math.floor(from / 3e5)}`, () => {
      const out = [];
      const step = 30000;
      let cur = null, prev = null;
      for (let t = from - 15 * 60000; t < from + days * 864e5; t += step) {
        const s = satAt(o, t);
        const la = lookAngles(s, lat, lon, t);
        if (la.el >= minEl) {
          const at = prev && prev.el < minEl ? t - step * (la.el - minEl) / (la.el - prev.el) : t;
          if (!cur) cur = { start: at, startAz: la.az, max: -90, vis: 0 };
          if (la.el > cur.max) { cur.max = la.el; cur.maxAt = t; cur.maxAz = la.az; }
          if (altOf('sun', lat, lon, t).alt < -6 && sunlit(s, t)) cur.vis++;
        } else if (cur) {
          cur.end = prev ? t - step * (minEl - la.el) / (prev.el - la.el) : t;
          cur.endAz = prev ? prev.az : la.az;
          cur.visible = cur.vis > 0;
          if (cur.end > from) out.push(cur);
          cur = null;
        }
        prev = la;
      }
      return out;
    });
  }

  // ----------------------------------------------------------- tables

  // Annual meteor showers (IMO): peak date, active range, ZHR, radiant RA/Dec,
  // speed (km/s) and the parent body.
  const SHOWERS = [
    { name: 'Quadrantids', peak: [1, 3], from: [12, 28], to: [1, 12], zhr: 80, ra: 230, dec: 49, v: 41, parent: '2003 EH1' },
    { name: 'Lyrids', peak: [4, 22], from: [4, 14], to: [4, 30], zhr: 18, ra: 271, dec: 34, v: 49, parent: 'C/1861 G1 Thatcher' },
    { name: 'Eta Aquariids', peak: [5, 6], from: [4, 19], to: [5, 28], zhr: 50, ra: 338, dec: -1, v: 66, parent: '1P/Halley' },
    { name: 'S. Delta Aquariids', peak: [7, 30], from: [7, 12], to: [8, 23], zhr: 25, ra: 340, dec: -16, v: 41, parent: '96P/Machholz' },
    { name: 'Alpha Capricornids', peak: [7, 30], from: [7, 3], to: [8, 15], zhr: 5, ra: 307, dec: -10, v: 23, parent: '169P/NEAT' },
    { name: 'Perseids', peak: [8, 12], from: [7, 17], to: [8, 24], zhr: 100, ra: 48, dec: 58, v: 59, parent: '109P/Swift–Tuttle' },
    { name: 'Draconids', peak: [10, 8], from: [10, 6], to: [10, 10], zhr: 10, ra: 262, dec: 54, v: 20, parent: '21P/Giacobini–Zinner' },
    { name: 'Orionids', peak: [10, 21], from: [10, 2], to: [11, 7], zhr: 20, ra: 95, dec: 16, v: 66, parent: '1P/Halley' },
    { name: 'N. Taurids', peak: [11, 12], from: [10, 20], to: [12, 10], zhr: 5, ra: 58, dec: 22, v: 29, parent: '2P/Encke' },
    { name: 'Leonids', peak: [11, 17], from: [11, 6], to: [11, 30], zhr: 15, ra: 152, dec: 22, v: 71, parent: '55P/Tempel–Tuttle' },
    { name: 'Geminids', peak: [12, 14], from: [12, 4], to: [12, 20], zhr: 150, ra: 112, dec: 33, v: 35, parent: '3200 Phaethon' },
    { name: 'Ursids', peak: [12, 22], from: [12, 17], to: [12, 26], zhr: 10, ra: 217, dec: 76, v: 33, parent: '8P/Tuttle' },
  ];
  // The showers in date order from today: peak night (local), active or not,
  // the Moon's light that night and how high the radiant climbs.
  function showerList(now, lat, lon) {
    return cached(`showers|${lat.toFixed(1)}|${lon.toFixed(1)}|${Math.floor(now / 36e5)}`, () => {
      const y = new Date(now).getFullYear();
      const today = dayStart(now);
      const out = [];
      for (const s of SHOWERS) {
        for (const yy of [y - 1, y, y + 1]) {
          const peak = new Date(yy, s.peak[0] - 1, s.peak[1]).getTime();
          const from = new Date(s.from[0] > s.peak[0] ? yy - 1 : yy, s.from[0] - 1, s.from[1]).getTime();
          const to = new Date(s.to[0] < s.peak[0] ? yy + 1 : yy, s.to[0] - 1, s.to[1], 23, 59).getTime();
          if (to < today) continue;
          const night = peak + 3 * 3600e3 + 864e5 * 0; // the small hours of the peak date
          const moon = moonPhase(night);
          const mAlt = altOf('moon', lat, lon, night).alt;
          const maxAlt = 90 - Math.abs(lat - s.dec);
          out.push({ ...s, peakAt: peak, fromAt: from, toAt: to, active: now >= from && now <= to, days: Math.round((peak - today) / 864e5),
            moon: moon.illum, moonUp: mAlt > 0, radiantMax: maxAlt, rate: Math.round(s.zhr * Math.max(0, sinD(Math.max(0, maxAlt))) * (1 - 0.6 * (mAlt > 0 ? moon.illum : 0))) });
          break;
        }
      }
      return out.sort((a, b) => a.peakAt - b.peakAt);
    });
  }

  // Eclipses 2026-2030 (NASA's catalogues): greatest eclipse in UTC, kind,
  // the longest central duration and where it is seen.
  const ECLIPSES = [
    ['2026-02-17T12:12Z', 'solar', 'annular', '2m20s', 'Antarctica; partial in southern Africa and South America'],
    ['2026-03-03T11:33Z', 'lunar', 'total', '58m', 'East Asia, Australia, the Pacific, the Americas'],
    ['2026-08-12T17:46Z', 'solar', 'total', '2m18s', 'Greenland, Iceland, northern Spain; partial in Europe'],
    ['2026-08-28T04:13Z', 'lunar', 'partial', '', 'The Americas, Europe, Africa'],
    ['2027-02-06T16:00Z', 'solar', 'annular', '7m51s', 'Chile, Argentina, the Atlantic, West Africa'],
    ['2027-02-20T23:13Z', 'lunar', 'penumbral', '', 'The Americas, Europe, Africa, Asia'],
    ['2027-07-18T16:03Z', 'lunar', 'penumbral', '', 'East Africa, Asia, Australia'],
    ['2027-08-02T10:07Z', 'solar', 'total', '6m23s', 'Southern Spain, North Africa, Egypt, Arabia'],
    ['2027-08-17T07:14Z', 'lunar', 'penumbral', '', 'The Pacific, the Americas'],
    ['2028-01-12T04:13Z', 'lunar', 'partial', '', 'The Americas, Europe, Africa'],
    ['2028-01-26T15:08Z', 'solar', 'annular', '10m27s', 'Ecuador, Peru, Brazil, Portugal and Spain at sunset'],
    ['2028-07-06T18:20Z', 'lunar', 'partial', '', 'Europe, Africa, Asia, Australia'],
    ['2028-07-22T02:56Z', 'solar', 'total', '5m10s', 'Australia (Sydney), New Zealand'],
    ['2028-12-31T16:52Z', 'lunar', 'total', '1h11m', 'Europe, Africa, Asia, Australia'],
    ['2029-01-14T17:13Z', 'solar', 'partial', '', 'North America'],
    ['2029-06-12T04:06Z', 'solar', 'partial', '', 'The Arctic, Scandinavia, northern Asia'],
    ['2029-06-26T03:22Z', 'lunar', 'total', '1h42m', 'The Americas, Europe, Africa'],
    ['2029-07-11T15:37Z', 'solar', 'partial', '', 'Southern Chile and Argentina'],
    ['2029-12-05T15:03Z', 'solar', 'partial', '', 'Southern South America, Antarctica'],
    ['2029-12-20T22:42Z', 'lunar', 'total', '54m', 'The Americas, Europe, Africa, Asia'],
    ['2030-06-01T06:29Z', 'solar', 'annular', '5m21s', 'North Africa, Greece, Turkey, Russia, China, Japan'],
    ['2030-06-15T18:33Z', 'lunar', 'partial', '', 'Europe, Africa, Asia, Australia'],
    ['2030-11-25T06:51Z', 'solar', 'total', '3m44s', 'Namibia, Botswana, South Africa, Australia'],
    ['2030-12-09T22:28Z', 'lunar', 'penumbral', '', 'The Americas, Europe, Africa, Asia'],
  ].map(([at, body, kind, dur, where]) => ({ at: Date.parse(at.replace('Z', ':00Z')), body, kind, dur, where }));

  // The elements: symbol, name, standard atomic weight, family.
  const ELEMENTS = ('H Hydrogen 1.008 nm|He Helium 4.0026 ng|Li Lithium 6.94 am|Be Beryllium 9.0122 ae|B Boron 10.81 md|C Carbon 12.011 nm|' +
    'N Nitrogen 14.007 nm|O Oxygen 15.999 nm|F Fluorine 18.998 nm|Ne Neon 20.180 ng|Na Sodium 22.990 am|Mg Magnesium 24.305 ae|' +
    'Al Aluminium 26.982 pt|Si Silicon 28.085 md|P Phosphorus 30.974 nm|S Sulfur 32.06 nm|Cl Chlorine 35.45 nm|Ar Argon 39.95 ng|' +
    'K Potassium 39.098 am|Ca Calcium 40.078 ae|Sc Scandium 44.956 tm|Ti Titanium 47.867 tm|V Vanadium 50.942 tm|Cr Chromium 51.996 tm|' +
    'Mn Manganese 54.938 tm|Fe Iron 55.845 tm|Co Cobalt 58.933 tm|Ni Nickel 58.693 tm|Cu Copper 63.546 tm|Zn Zinc 65.38 tm|' +
    'Ga Gallium 69.723 pt|Ge Germanium 72.630 md|As Arsenic 74.922 md|Se Selenium 78.971 nm|Br Bromine 79.904 nm|Kr Krypton 83.798 ng|' +
    'Rb Rubidium 85.468 am|Sr Strontium 87.62 ae|Y Yttrium 88.906 tm|Zr Zirconium 91.224 tm|Nb Niobium 92.906 tm|Mo Molybdenum 95.95 tm|' +
    'Tc Technetium (98) tm|Ru Ruthenium 101.07 tm|Rh Rhodium 102.91 tm|Pd Palladium 106.42 tm|Ag Silver 107.87 tm|Cd Cadmium 112.41 tm|' +
    'In Indium 114.82 pt|Sn Tin 118.71 pt|Sb Antimony 121.76 md|Te Tellurium 127.60 md|I Iodine 126.90 nm|Xe Xenon 131.29 ng|' +
    'Cs Caesium 132.91 am|Ba Barium 137.33 ae|La Lanthanum 138.91 la|Ce Cerium 140.12 la|Pr Praseodymium 140.91 la|Nd Neodymium 144.24 la|' +
    'Pm Promethium (145) la|Sm Samarium 150.36 la|Eu Europium 151.96 la|Gd Gadolinium 157.25 la|Tb Terbium 158.93 la|Dy Dysprosium 162.50 la|' +
    'Ho Holmium 164.93 la|Er Erbium 167.26 la|Tm Thulium 168.93 la|Yb Ytterbium 173.05 la|Lu Lutetium 174.97 la|Hf Hafnium 178.49 tm|' +
    'Ta Tantalum 180.95 tm|W Tungsten 183.84 tm|Re Rhenium 186.21 tm|Os Osmium 190.23 tm|Ir Iridium 192.22 tm|Pt Platinum 195.08 tm|' +
    'Au Gold 196.97 tm|Hg Mercury 200.59 tm|Tl Thallium 204.38 pt|Pb Lead 207.2 pt|Bi Bismuth 208.98 pt|Po Polonium (209) pt|' +
    'At Astatine (210) md|Rn Radon (222) ng|Fr Francium (223) am|Ra Radium (226) ae|Ac Actinium (227) ac|Th Thorium 232.04 ac|' +
    'Pa Protactinium 231.04 ac|U Uranium 238.03 ac|Np Neptunium (237) ac|Pu Plutonium (244) ac|Am Americium (243) ac|Cm Curium (247) ac|' +
    'Bk Berkelium (247) ac|Cf Californium (251) ac|Es Einsteinium (252) ac|Fm Fermium (257) ac|Md Mendelevium (258) ac|No Nobelium (259) ac|' +
    'Lr Lawrencium (266) ac|Rf Rutherfordium (267) tm|Db Dubnium (268) tm|Sg Seaborgium (269) tm|Bh Bohrium (270) tm|Hs Hassium (269) tm|' +
    'Mt Meitnerium (278) un|Ds Darmstadtium (281) un|Rg Roentgenium (282) un|Cn Copernicium (285) tm|Nh Nihonium (286) un|Fl Flerovium (289) un|' +
    'Mc Moscovium (290) un|Lv Livermorium (293) un|Ts Tennessine (294) un|Og Oganesson (294) un')
    .split('|').map((s, i) => { const [sym, name, mass, fam] = s.split(' '); return { z: i + 1, sym, name, mass, fam }; });
  const FAMILY = { am: 'Alkali metal', ae: 'Alkaline earth metal', tm: 'Transition metal', pt: 'Post-transition metal', md: 'Metalloid',
    nm: 'Reactive nonmetal', ng: 'Noble gas', la: 'Lanthanide', ac: 'Actinide', un: 'Unknown properties' };
  const GASES = new Set([1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86]);
  const phaseOf = (z) => (GASES.has(z) ? 'Gas' : z === 35 || z === 80 ? 'Liquid' : z > 100 ? 'Unknown' : 'Solid');
  // Where an element sits in the table: [row 1-7 (8, 9 for the f-block), column 1-18].
  function cellOf(z) {
    if (z === 1) return [1, 1];
    if (z === 2) return [1, 18];
    const starts = [[3, 2], [11, 3], [19, 4], [37, 5], [55, 6], [87, 7]];
    let period = 2, first = 3;
    for (const [s, p] of starts) if (z >= s) { period = p; first = s; }
    const i = z - first;
    if (period <= 3) return [period, i < 2 ? i + 1 : i + 11];
    if (period <= 5) return [period, i + 1];
    if (i < 2) return [period, i + 1];
    if (i >= 2 && i < 17) return [period + 2, i + 1];  // La..Lu, Ac..Lr below the table
    return [period, i - 14 + 1];
  }
  // Electron configuration by the Madelung rule with the known exceptions.
  const ORBITALS = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'];
  const CAP = { s: 2, p: 6, d: 10, f: 14 };
  const EXCEPT = { 24: { '4s': 1, '3d': 5 }, 29: { '4s': 1, '3d': 10 }, 41: { '5s': 1, '4d': 4 }, 42: { '5s': 1, '4d': 5 }, 44: { '5s': 1, '4d': 7 },
    45: { '5s': 1, '4d': 8 }, 46: { '5s': 0, '4d': 10 }, 47: { '5s': 1, '4d': 10 }, 57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 },
    64: { '4f': 7, '5d': 1 }, 78: { '6s': 1, '5d': 9 }, 79: { '6s': 1, '5d': 10 }, 89: { '5f': 0, '6d': 1 }, 90: { '5f': 0, '6d': 2 },
    91: { '5f': 2, '6d': 1 }, 92: { '5f': 3, '6d': 1 }, 93: { '5f': 4, '6d': 1 }, 96: { '5f': 7, '6d': 1 }, 103: { '6d': 0, '7p': 1 } };
  function configOf(z) {
    const occ = {};
    let left = z;
    for (const o of ORBITALS) { const n = Math.min(left, CAP[o[1]]); if (n > 0) occ[o] = n; left -= n; }
    if (EXCEPT[z]) for (const [o, n] of Object.entries(EXCEPT[z])) { if (n) occ[o] = n; else delete occ[o]; }
    const shells = [];
    for (const [o, n] of Object.entries(occ)) { const s = Number(o[0]) - 1; shells[s] = (shells[s] || 0) + n; }
    const noble = [86, 54, 36, 18, 10, 2].find((g) => g < z);
    const core = noble ? configOf(noble).occ : {};
    const order = ORBITALS.filter((o) => occ[o]).sort((a, b) => a[0] - b[0] || 'spdf'.indexOf(a[1]) - 'spdf'.indexOf(b[1]));
    const tail = order.filter((o) => occ[o] !== core[o]).map((o) => `${o}${String(occ[o]).split('').map((ch) => SUP[ch]).join('')}`);
    const sym = noble ? `[${ELEMENTS[noble - 1].sym}] ` : '';
    return { occ, shells: Array.from(shells, (v) => v || 0), text: `${sym}${tail.join(' ')}`.trim() };
  }

  // Physical constants (CODATA 2018; the SI defining ones are exact).
  const CONSTANTS = [
    { sym: 'c', name: 'Speed of light in vacuum', v: 299792458, unit: 'm s⁻¹', exact: true, note: 'Light crosses a metre in 3.34 nanoseconds.' },
    { sym: 'h', name: 'Planck constant', v: 6.62607015e-34, unit: 'J s', exact: true, note: 'The quantum of action; the kilogram is defined by it.' },
    { sym: 'ħ', name: 'Reduced Planck constant', v: 1.054571817e-34, unit: 'J s', note: 'h divided by 2π.' },
    { sym: 'e', name: 'Elementary charge', v: 1.602176634e-19, unit: 'C', exact: true, note: 'One coulomb is 6.24 × 10¹⁸ electrons.' },
    { sym: 'G', name: 'Newtonian constant of gravitation', v: 6.6743e-11, unit: 'm³ kg⁻¹ s⁻²', note: 'The least precisely known constant: 22 parts per million.' },
    { sym: 'k', name: 'Boltzmann constant', v: 1.380649e-23, unit: 'J K⁻¹', exact: true, note: 'Ties temperature to energy; defines the kelvin.' },
    { sym: 'Nᴀ', name: 'Avogadro constant', v: 6.02214076e23, unit: 'mol⁻¹', exact: true, note: 'The number of entities in one mole.' },
    { sym: 'mₑ', name: 'Electron mass', v: 9.1093837015e-31, unit: 'kg', note: 'About 1/1836 of a proton.' },
    { sym: 'mₚ', name: 'Proton mass', v: 1.67262192369e-27, unit: 'kg', note: '1836.15 electron masses.' },
    { sym: 'α', name: 'Fine-structure constant', v: 7.2973525693e-3, unit: '≈ 1/137.036', note: 'The strength of electromagnetism, without units.' },
    { sym: 'ε₀', name: 'Vacuum electric permittivity', v: 8.8541878128e-12, unit: 'F m⁻¹', note: 'How much an electric field permeates vacuum.' },
    { sym: 'μ₀', name: 'Vacuum magnetic permeability', v: 1.25663706212e-6, unit: 'N A⁻²', note: 'Just above 4π × 10⁻⁷ since the 2019 SI.' },
    { sym: 'R', name: 'Molar gas constant', v: 8.314462618, unit: 'J mol⁻¹ K⁻¹', exact: true, note: 'Nᴀ times k: the ideal gas law pV = nRT.' },
    { sym: 'σ', name: 'Stefan–Boltzmann constant', v: 5.670374419e-8, unit: 'W m⁻² K⁻⁴', note: 'How brightly a black body glows with temperature.' },
    { sym: 'R∞', name: 'Rydberg constant', v: 10973731.56816, unit: 'm⁻¹', note: 'Sets the spectral lines of hydrogen.' },
    { sym: 'a₀', name: 'Bohr radius', v: 5.29177210903e-11, unit: 'm', note: 'The size of a hydrogen atom in its ground state.' },
    { sym: 'gₙ', name: 'Standard gravity', v: 9.80665, unit: 'm s⁻²', exact: true, note: 'The conventional acceleration of free fall.' },
    { sym: 'au', name: 'Astronomical unit', v: 149597870700, unit: 'm', exact: true, note: 'Light needs 8 min 19 s to cross it.' },
    { sym: 'ly', name: 'Light-year', v: 9.4607304725808e15, unit: 'm', exact: true, note: 'The distance light travels in a Julian year.' },
    { sym: 'pc', name: 'Parsec', v: 3.0856775814913673e16, unit: 'm', note: '3.26 light-years; the distance of one arcsecond of parallax.' },
  ];

  // The Voyagers: heliocentric distance on 1 Jan 2025 (AU), speed away from
  // the Sun (AU a year, from their km/s) and the direction they travel.
  const VOYAGERS = [
    { id: 'v1', name: 'Voyager 1', launch: Date.UTC(1977, 8, 5), au0: 165.8, rate: 3.574, ra: 258.75, dec: 12.1, kms: 16.95, helio: Date.UTC(2012, 7, 25) },
    { id: 'v2', name: 'Voyager 2', launch: Date.UTC(1977, 7, 20), au0: 139.0, rate: 3.24, ra: 299.9, dec: -59.4, kms: 15.37, helio: Date.UTC(2018, 10, 5) },
  ];
  const EPOCH25 = Date.UTC(2025, 0, 1);
  const AU_KM = 149597870.7, C_KMS = 299792.458;
  function voyagerAt(v, ms) {
    const r = v.au0 + (v.rate * (ms - EPOCH25)) / (365.25 * 864e5);
    // Earth's heliocentric position (equatorial) to get the distance from us.
    const s = sunPos(ms);
    const ex = -s.r * cosD(s.dec) * cosD(s.ra), ey = -s.r * cosD(s.dec) * sinD(s.ra), ez = -s.r * sinD(s.dec);
    const vx = r * cosD(v.dec) * cosD(v.ra), vy = r * cosD(v.dec) * sinD(v.ra), vz = r * sinD(v.dec);
    const fromEarth = Math.hypot(vx - ex, vy - ey, vz - ez);
    return { au: r, km: r * AU_KM, earthAu: fromEarth, lightH: (fromEarth * AU_KM) / C_KMS / 3600 };
  }

  // SDO's latest pictures of the Sun: what each channel shows.
  const SUN_BANDS = {
    '0171': { name: 'AIA 171 Å', what: 'Quiet corona and coronal loops', temp: '0.6 million K', tint: '#E0B04A' },
    '0193': { name: 'AIA 193 Å', what: 'Corona and hot flare plasma', temp: '1.2 million K', tint: '#C9A24E' },
    '0211': { name: 'AIA 211 Å', what: 'Active regions of the corona', temp: '2 million K', tint: '#B07CC6' },
    '0304': { name: 'AIA 304 Å', what: 'Chromosphere and prominences', temp: '50 000 K', tint: '#E0643B' },
    '0131': { name: 'AIA 131 Å', what: 'Flaring regions', temp: '10 million K', tint: '#3FA5B5' },
    '0094': { name: 'AIA 94 Å', what: 'Flaring corona', temp: '6 million K', tint: '#5FB36A' },
    HMIIC: { name: 'HMI continuum', what: 'The visible surface and sunspots', temp: '5 800 K', tint: '#E8A33D' },
    HMIB: { name: 'HMI magnetogram', what: 'Magnetic polarity at the surface', temp: '', tint: '#9A9A9A' },
  };

  // ============================================================== drawing

  // The Moon as seen: a dark disc with the lit part, terminator as an
  // ellipse. In the southern hemisphere the picture is mirrored.
  function moonDisc(illum, waxing, south, cls) {
    const s = svg('svg', { viewBox: '-50 -50 100 100', class: `sp-moon${cls ? ` ${cls}` : ''}` });
    s.append(svg('circle', { r: 47, class: 'sp-moon-dark' }));
    const rx = (Math.abs(1 - 2 * illum) * 47).toFixed(2);
    const right = waxing !== !!south;
    const side = right ? 1 : 0;
    const bulge = illum > 0.5 ? side : 1 - side;
    if (illum > 0.005) s.append(svg('path', { class: 'sp-moon-lit', d: `M0,-47 A47,47 0 0,${side} 0,47 A${rx},47 0 0,${bulge} 0,-47 Z` }));
    s.append(svg('circle', { r: 47, class: 'sp-moon-rim' }));
    return s;
  }

  // A filled line chart in a box of w x h user units. pts: [x 0..1, y 0..1].
  function areaPath(pts, w, hh) {
    if (!pts.length) return { line: '', area: '' };
    const P = pts.map(([x, y]) => `${(x * w).toFixed(1)},${((1 - y) * hh).toFixed(1)}`);
    return { line: `M${P.join('L')}`, area: `M${(pts[0][0] * w).toFixed(1)},${hh}L${P.join('L')}L${(pts[pts.length - 1][0] * w).toFixed(1)},${hh}Z` };
  }
  let gradN = 0;
  // A chart SVG that stretches to its box, with a soft gradient fill.
  function chartSvg(cls) {
    const s = svg('svg', { class: `sp-chart-svg${cls ? ` ${cls}` : ''}`, viewBox: '0 0 1000 300', preserveAspectRatio: 'none' });
    const id = `spg${++gradN}`;
    const g = svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    g.append(svg('stop', { offset: '0%', class: 'sp-g0' }), svg('stop', { offset: '100%', class: 'sp-g1' }));
    const defs = svg('defs');
    defs.append(g);
    s.append(defs);
    return { s, fill: `url(#${id})` };
  }

  // The colour of a Kp value, NOAA's way: green quiet, yellow active, red storm.
  const kpTone = (kp) => (kp >= 7 ? 'sp-k-severe' : kp >= 5 ? 'sp-k-storm' : kp >= 4 ? 'sp-k-active' : 'sp-k-quiet');
  const G_SCALE = (kp) => (kp >= 9 ? 'G5' : kp >= 8 ? 'G4' : kp >= 7 ? 'G3' : kp >= 6 ? 'G2' : kp >= 5 ? 'G1' : '');
  // Geomagnetic latitude for a place (dipole pole at 80.8° N, 72.7° W).
  function magLat(lat, lon) {
    const pl = 80.8 * RAD, plon = -72.7 * RAD, a = lat * RAD, b = lon * RAD;
    return Math.asin(Math.sin(a) * Math.sin(pl) + Math.cos(a) * Math.cos(pl) * Math.cos(b - plon)) * DEG;
  }
  // The Kp at which the aurora reaches the horizon of a place: the oval's
  // edge is near 66.5° geomagnetic at Kp 0 and moves ~2° per Kp, and an
  // aurora overhead 5° poleward shows low on the horizon.
  const kpNeeded = (mlat) => clamp((66.5 - (Math.abs(mlat) + 5)) / 2.05, 0, 9);

  // ============================================================== samples
  // Shown in the editor's preview until the real answer arrives (SAMPLE).
  const SAMPLE = {
    sp_iss: () => ({ ok: true, source: 'CelesTrak', gp: { name: 'ISS (ZARYA)', epoch: Date.now() - 5 * 3600e3, n: 15.4983, e: 0.0007, i: 51.63, raan: 142.78, argp: 117.8, M: 242.35, ndot: 0.00008, rev: 59923 } }),
    sp_crew: () => ({ ok: true, count: 10, expedition: 75, people: [
      ['Pyotr Dubrov', 'Russia', 'ru', 'Roscosmos', 'Commander', 'Soyuz MS-29', true, 90], ['Anna Kikina', 'Russia', 'ru', 'Roscosmos', 'Flight engineer', 'Soyuz MS-29', true, 90],
      ['Anil Menon', 'United States', 'us', 'NASA', 'Flight engineer', 'Soyuz MS-29', true, 90], ['Jessica Watkins', 'United States', 'us', 'NASA', 'Commander', 'Crew-13 Dragon', true, 60],
      ['Luke Delaney', 'United States', 'us', 'NASA', 'Pilot', 'Crew-13 Dragon', true, 60], ['Joshua Kutryk', 'Canada', 'ca', 'CSA', 'Mission specialist', 'Crew-13 Dragon', true, 60],
      ['Sergey Teteryatnikov', 'Russia', 'ru', 'Roscosmos', 'Mission specialist', 'Crew-13 Dragon', true, 60], ['Zhu Yangzhu', 'China', 'cn', 'CMSA', 'Commander', 'Shenzhou 23', false, 150],
      ['Tang Hongbo', 'China', 'cn', 'CMSA', 'Operator', 'Shenzhou 24', false, 40], ['Wu Yi', 'China', 'cn', 'CMSA', 'Operator', 'Shenzhou 24', false, 40],
    ].map(([name, country, flag, agency, role, craft, iss, days]) => ({ name, country, flag, agency, role, craft, iss, days, launched: Date.now() - days * 864e5, url: '' })) }),
  };

  // The ISS orbit for this answer, cached by its epoch.
  const orbitFor = (f) => (f && f.gp ? cached(`orbit|${f.gp.epoch}|${f.gp.n}`, () => orbitOf(f.gp)) : null);
  const ageText = (ms) => (ms < 36e5 ? `${Math.max(1, Math.round(ms / 6e4))} min` : ms < 1728e5 ? `${Math.round(ms / 36e5)} h` : `${Math.round(ms / 864e5)} d`);

  // ---------------------------------------------------------- the world map
  let DOTS = null;
  function landDots() {
    if (DOTS) return DOTS;
    const land = landMask();
    let d = '';
    for (let r = 0; r < 90; r++) {
      const y = -(90 - 1 - 2 * r);
      if (y < -84 || y > 62) continue;
      for (let c = 0; c < 180; c++) if (land(r, c)) d += `M${-179 + 2 * c},${y}h0`;
    }
    DOTS = d;
    return d;
  }
  // The night side: everything beyond the line where the Sun sets.
  function nightPath(ms) {
    const s = sunPos(ms);
    const sLon = norm180(s.ra - gmst(ms));
    const dec = Math.abs(s.dec) < 0.2 ? (s.dec < 0 ? -0.2 : 0.2) : s.dec;
    const pts = [];
    for (let lon = -540; lon <= 540; lon += 3) {
      const lat = Math.atan(-cosD(lon - sLon) / Math.tan(dec * RAD)) * DEG;
      pts.push(`${lon},${(-lat).toFixed(2)}`);
    }
    const pole = dec > 0 ? 90 : -90;
    return { d: `M-540,${pole}L${pts.join('L')}L540,${pole}Z`, sLon, sLat: s.dec };
  }
  // A ground track as polylines in unwrapped longitude around `centre`.
  function trackPts(o, from, to, step, centre) {
    const pts = [];
    let prev = null;
    for (let t = from; t <= to; t += step) {
      const s = satAt(o, t);
      let lon = s.lon;
      if (prev !== null) { while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360; } else { while (lon - centre > 180) lon -= 360; while (lon - centre < -180) lon += 360; }
      prev = lon;
      pts.push(`${lon.toFixed(2)},${(-s.lat).toFixed(2)}`);
    }
    return pts.join(' ');
  }
  // The circle on the ground from which the station is above the horizon.
  function footprint(lat, lon, altKm) {
    const r = Math.acos(RE / (RE + altKm)) * DEG;
    const pts = [];
    for (let b = 0; b <= 360; b += 8) {
      const la = Math.asin(sinD(lat) * cosD(r) + cosD(lat) * sinD(r) * cosD(b)) * DEG;
      let lo = lon + Math.atan2(sinD(b) * sinD(r) * cosD(lat), cosD(r) - sinD(lat) * sinD(la)) * DEG;
      while (lo - lon > 180) lo -= 360; while (lo - lon < -180) lo += 360;
      pts.push(`${lo.toFixed(2)},${(-la).toFixed(2)}`);
    }
    return pts.join(' ');
  }
  function issMap(o, now, loc, opts) {
    const s = satAt(o, now);
    const cx = opts.centre === 'iss' ? s.lon : 0;
    const vb = `${(cx - 180).toFixed(2)} -66 360 132`;
    const m = svg('svg', { class: 'sp-map', viewBox: vb, preserveAspectRatio: `xMidYMid ${opts.fit || 'slice'}` });
    const g = svg('g');
    for (const k of [-360, 0, 360]) {
      const copy = svg('g', { transform: `translate(${k} 0)` });
      copy.append(svg('path', { class: 'sp-land', d: landDots() }));
      g.append(copy);
    }
    m.append(g);
    m.append(svg('path', { class: 'sp-night', d: nightPath(now).d }));
    for (const k of [-360, 0, 360]) {
      const tr = svg('g', { transform: `translate(${k} 0)` });
      if (opts.track) {
        tr.append(svg('polyline', { class: 'sp-track-past', points: trackPts(o, now - 46 * 60000, now, 30000, s.lon) }));
        tr.append(svg('polyline', { class: 'sp-track-next', points: trackPts(o, now, now + 93 * 60000, 30000, s.lon) }));
      }
      if (opts.footprint) tr.append(svg('polyline', { class: 'sp-foot', points: footprint(s.lat, s.lon, s.alt) }));
      if (opts.you) {
        const yx = loc.lon, yy = -loc.lat;
        tr.append(svg('path', { class: 'sp-you', d: `M${yx},${yy - 2.4}L${yx + 2.4},${yy}L${yx},${yy + 2.4}L${yx - 2.4},${yy}Z` }));
      }
      tr.append(svg('circle', { class: 'sp-iss-halo', cx: s.lon, cy: -s.lat, r: 5.5 }));
      tr.append(svg('circle', { class: 'sp-iss-dot', cx: s.lon, cy: -s.lat, r: 2.3 }));
      m.append(tr);
    }
    return { m, s };
  }

  W.define({
    id: 'sp-iss', name: 'ISS live', category: 'space', icon: 'fa-solid fa-satellite',
    desc: 'Where the International Space Station is right now, its ground track and the night side, with height, speed and your next pass.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [
      ...LOC,
      { key: 'track', label: 'Show the ground track', type: 'bool', default: true },
      { key: 'centre', label: 'Map centre', type: 'select', default: 'iss', options: [['iss', 'Follow the station'], ['zero', 'Greenwich']] },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-iss');
      const d = dims(tile);
      const loc = locOf(p);
      withData(c, ctx, 'sp_iss', {}, SAMPLE.sp_iss, (f, sample) => {
        const o = orbitFor(f);
        if (!o) return none(c, 'No orbit for the ISS', 'The source sent elements that could not be used.');
        const now = Date.now();
        const wide = d.ratio > 2.9 && d.IW > 520;
        const tall = !wide && d.IH > 250;
        const xwide = wide && d.ratio > 4.2;
        c.classList.add(wide ? 'sp-wide' : tall ? 'sp-tall' : 'sp-small');
        if (xwide) c.classList.add('sp-xwide');
        const s0 = satAt(o, now);
        top(c, 'ISS · LIVE', `${Math.abs(s0.lat).toFixed(1)}°${s0.lat >= 0 ? 'N' : 'S'}  ${Math.abs(s0.lon).toFixed(1)}°${s0.lon >= 0 ? 'E' : 'W'}`, sample);
        const body = add(h('div', 'sp-iss-body'));
        const { m, s } = issMap(o, now, loc, { track: p.track, you: true, footprint: d.IH > 180, centre: p.centre, fit: xwide ? 'meet' : undefined });
        add(body, add(h('div', 'sp-map-box'), m));
        const kmh = s.v * 3600;
        const la = lookAngles(s, loc.lat, loc.lon, now);
        const lit = sunlit(s, now);
        const next = passes(o, loc.lat, loc.lon, now, 2).find((x) => x.end > now);
        const facts = [
          stat('HEIGHT', num(s.alt), 'km'),
          stat('SPEED', num(kmh), 'km/h'),
          stat('OVER', isLand(s.lat, s.lon) ? 'Land' : 'Sea', null, 'sp-word'),
          stat('SUN', lit ? 'Sunlit' : 'Shadow', null, `sp-word${lit ? ' sp-lit' : ''}`),
          stat('FROM YOU', la.el > 0 ? `${Math.round(la.el)}° ${compass(la.az)}` : num(la.range), la.el > 0 ? null : 'km', la.el > 0 ? 'sp-word sp-lit' : ''),
          stat('NEXT PASS', next ? when(next.start, now) : 'none in 2 d', null, `sp-word${next && next.visible ? ' sp-lit' : ''}`),
        ];
        if (wide) {
          const n = xwide ? 6 : d.IH > 300 ? 6 : d.IH > 200 ? 4 : 2;
          add(body, add(h('div', 'sp-side'), ...facts.slice(0, n)));
        } else if (tall) {
          add(c, body, add(h('div', 'sp-strip'), ...facts.slice(0, d.IW > 900 ? 6 : d.IW > 560 ? 4 : 3)));
          return;
        } else {
          add(body.querySelector('.sp-map-box') || body, add(h('div', 'sp-overlay'), h('span', null, `${num(s.alt)} km`), h('span', 'dim', `${num(kmh)} km/h`)));
        }
        add(c, body);
        if (!sample && now - f.gp.epoch > 5 * 864e5) c.title = `Orbital elements are ${ageText(now - f.gp.epoch)} old`;
      });
    },
  });

  W.define({
    id: 'sp-iss-passes', name: 'ISS passes', category: 'space', icon: 'fa-solid fa-satellite-dish',
    desc: 'When the space station next flies over you: start, highest point, direction, and which passes you can see with the naked eye.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      ...LOC,
      { key: 'only', label: 'Only passes you can see', type: 'bool', default: false },
      { key: 'minEl', label: 'Lowest peak to list', type: 'select', default: '10', options: [['10', '10° (all)'], ['20', '20°'], ['30', '30°'], ['45', '45° (overhead-ish)']] },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-iss-passes');
      const d = dims(tile);
      const loc = locOf(p);
      withData(c, ctx, 'sp_iss', {}, SAMPLE.sp_iss, (f, sample) => {
        const o = orbitFor(f);
        if (!o) return none(c, 'No orbit for the ISS', 'The source sent elements that could not be used.');
        const now = Date.now();
        const minEl = Number(p.minEl) || 10;
        const all = passes(o, loc.lat, loc.lon, now, 4).filter((x) => x.max >= minEl && x.end > now);
        const list0 = p.only ? all.filter((x) => x.visible) : all;
        top(c, 'ISS PASSES', placeText(loc), sample);
        if (!list0.length) return none(c, p.only ? 'No visible pass in 4 days' : 'No pass in 4 days', p.only ? 'The station passes in daylight or in the Earth\'s shadow this week.' : 'The station does not climb high enough over this place.');
        const nx = list0[0];
        const inPass = nx.start <= now;
        const heroH = d.IH > 200 ? Math.min(0.36 * (d.IH - headPx(d)), 110) : 0;
        const wide = d.ratio > 2.4;
        const body = add(h('div', `sp-pass-body${wide ? ' sp-wide' : ''}`));
        if (heroH || wide) {
          const hero = add(h('div', 'sp-hero'),
            h('div', 'sp-hero-k', inPass ? 'OVERHEAD NOW' : 'NEXT PASS'),
            h('div', 'sp-hero-v', inPass ? `${Math.round(lookAngles(satAt(o, now), loc.lat, loc.lon, now).el)}°` : span((nx.start - now) / 60000)),
            h('div', 'sp-hero-s', `${wdDayMon(nx.start)} · ${hhmm(nx.start)} · ${Math.round(nx.max)}° peak${nx.visible ? ' · visible' : ''}`));
          add(body, hero);
        }
        const rowsH = wide ? d.IH - headPx(d) : d.IH - headPx(d) - (heroH ? heroH + d.gap : 0);
        const n = Math.min(list0.length, rowsFit(rowsH, 42), 9);
        const l = list('sp-pass-list', n);
        for (const x of list0.slice(0, n)) {
          add(l, add(h('div', `sp-row${x.visible ? ' sp-vis' : ''}`),
            h('span', 'sp-c-day', dayStart(x.start) === dayStart(now) ? 'Today' : fdate(new Date(x.start), { weekday: 'short', day: 'numeric' })),
            h('span', 'sp-c-time', hhmm(x.start)),
            h('span', 'sp-c-el', `${Math.round(x.max)}°`),
            h('span', 'sp-c-dir', `${compass8(x.startAz)} → ${compass8(x.endAz)}`),
            h('span', 'sp-c-dur', span((x.end - x.start) / 60000)),
            h('span', `sp-badge${x.visible ? ' on' : ''}`, x.visible ? 'SEE IT' : 'DAY')));
        }
        add(body, l);
        add(c, body);
      });
    },
  });

  W.define({
    id: 'sp-crew', name: 'People in space', category: 'space', icon: 'fa-solid fa-user-astronaut',
    desc: 'Everyone off the planet right now: how many, on which station and spacecraft, their agency and days in orbit.',
    size: { min: [2, 2], def: [5, 3], max: [12, 6] },
    props: [{ key: 'open', label: 'Tap a name to open their page', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-crew');
      const d = dims(tile);
      const open = opener(ctx);
      withData(c, ctx, 'sp_crew', {}, SAMPLE.sp_crew, (f, sample) => {
        const people = f.people || [];
        const now = Date.now();
        const stations = [['ISS', people.filter((x) => x.iss)], ['Tiangong', people.filter((x) => !x.iss && /shenzhou|tiangong/i.test(x.craft))],
          ['Other', people.filter((x) => !x.iss && !/shenzhou|tiangong/i.test(x.craft))]].filter(([, a]) => a.length);
        top(c, 'IN SPACE NOW', f.expedition && !sample ? (d.IW > 420 ? `EXPEDITION ${f.expedition}` : d.IW > 300 ? `EXP ${f.expedition}` : '') : '', sample);
        const narrowTall = d.IW <= 330 && d.IH > 400;
        const body = add(h('div', `sp-crew-body${narrowTall ? ' sp-col' : ''}`));
        const hero = add(h('div', 'sp-crew-hero'), h('div', 'sp-crew-n', String(f.count || people.length)),
          h('div', 'sp-crew-l', (f.count || people.length) === 1 ? 'person' : 'people'),
          add(h('div', 'sp-crew-st'), ...stations.map(([nm, a]) => add(h('span', 'sp-chip'), h('b', null, String(a.length)), h('span', null, nm)))));
        add(body, hero);
        const showList = (d.IW > 330 && d.IH > 120) || narrowTall;
        if (showList) {
          const rowsH = d.IH - headPx(d) - (narrowTall ? 190 : 0);
          const cols = d.IW > 1100 ? 2 : 1;
          const per = rowsFit(rowsH, 42);
          const n = Math.min(people.length, per * cols);
          const l = list(`sp-crew-list${cols > 1 ? ' sp-2col' : ''}`, Math.min(per, Math.ceil(n / cols)));
          const sorted = [...people].sort((a, b) => (b.iss - a.iss) || a.craft.localeCompare(b.craft));
          for (const x of sorted.slice(0, n)) {
            const days = x.launched ? Math.floor((now - x.launched) / 864e5) : x.days;
            const row = x.url && p.open ? button('sp-row tap', null, () => open(x.url)) : h('div', 'sp-row');
            add(l, add(row, h('span', 'sp-cc', (x.flag || '··').toUpperCase()), h('span', 'sp-c-name', x.name),
              d.IW > 560 ? h('span', 'sp-c-craft', x.craft) : null, h('span', 'sp-c-days', finite(days) ? `${days} d` : '—')));
          }
          if (people.length > n) add(hero, h('div', 'sp-more', `+${people.length - n} more`));
          add(body, l);
        }
        add(c, body);
      });
    },
  });

  // ======================================================== the night sky

  // Planet visibility tonight: the night's span, when each planet is up,
  // its magnitude and where it stands now. Cached for ten minutes.
  function planetsTonight(loc, now, ids) {
    return cached(`planets|${loc.lat.toFixed(2)}|${loc.lon.toFixed(2)}|${ids.join()}|${Math.floor(now / 6e5)}`, () => {
      const N = tonight(loc.lat, loc.lon, now);
      const from = N.civil.start || N.dusk, to = N.civil.end || N.dawn;
      const steps = 72;
      return {
        night: N, from, to,
        list: ids.map((id) => {
          const pos = planetPos(id, now);
          const aa = altAz(pos.ra, pos.dec, loc.lat, loc.lon, now);
          const up = [];
          let best = null, bestAlt = 0;
          for (let i = 0; i <= steps; i++) {
            const t = from + ((to - from) * i) / steps;
            const a = altOf(id, loc.lat, loc.lon, t).alt;
            up.push(a);
            if (a > bestAlt) { bestAlt = a; best = t; }
          }
          const rs = riseSet(id, loc.lat, loc.lon, now, now + 864e5, -0.5667, 15);
          return { id, name: PLANET[id].name, color: PLANET[id].color, mag: pos.mag, alt: aa.alt, az: aa.az, elong: pos.elong,
            up, best, bestAlt, rise: rs.rise[0], set: rs.set[0], visible: bestAlt > 8 && pos.mag < 6.5 };
        }),
      };
    });
  }
  const magText = (m) => `${m < 0 ? '−' : '+'}${Math.abs(m).toFixed(1)}`;
  const seeWith = (m) => (m < 6 ? 'eye' : m < 9 ? 'binoculars' : 'telescope');

  W.define({
    id: 'sp-planets', name: 'Planets tonight', category: 'space', icon: 'fa-solid fa-earth-europe',
    desc: 'Which planets you can see tonight, when they are up and where to look, with their brightness. Computed for your place.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [...LOC, { key: 'outer', label: 'Include Uranus and Neptune', type: 'bool', default: false }],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-planets');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const ids = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', ...(p.outer ? ['uranus', 'neptune'] : [])];
      const T = planetsTonight(loc, now, ids);
      const seen = T.list.filter((x) => x.visible);
      top(c, 'PLANETS TONIGHT', `${seen.length} VISIBLE · ${placeText(loc)}`);
      const showBar = d.IW > 520;
      const order = [...T.list].sort((a, b) => (b.visible - a.visible) || (a.mag - b.mag));
      const rowsH = d.IH - headPx(d);
      const n = Math.min(order.length, rowsFit(rowsH, 42) - (showBar ? 1 : 0));
      const body = add(h('div', 'sp-pl-body'));
      const best = d.IW > 900, see = d.IW > 1250;
      const cols = ['.62em', '5.4em', '3.2em', showBar ? 'minmax(0, 1fr)' : null, showBar ? '8.6em' : 'minmax(0, 1fr)', best ? '9.6em' : null, see ? '6.4em' : null].filter(Boolean).join(' ');
      const l = list('sp-pl-list', n + (showBar ? 1 : 0));
      l.style.setProperty('--cols', cols);
      if (showBar) {
        add(l, add(h('div', 'sp-row sp-pl-axisrow'), h('span'), h('span', null, 'tonight'), h('span'),
          add(h('span', 'sp-pl-axis'), h('span', null, hhmm(T.from)), h('span', null, hhmm((T.from + T.to) / 2)), h('span', null, hhmm(T.to))),
          h('span', 'sp-c-where', 'now'), best ? h('span', 'sp-c-best', 'best') : null, see ? h('span', 'sp-c-see', 'with') : null));
      }
      for (const x of order.slice(0, n)) {
        const row = add(h('div', `sp-row${x.visible ? '' : ' sp-off'}`));
        const dot = h('span', 'sp-pdot');
        dot.style.setProperty('--pc', x.color);
        add(row, dot, h('span', 'sp-c-name', x.name), h('span', 'sp-c-mag', magText(x.mag)));
        if (showBar) {
          const bar = add(h('div', 'sp-pl-bar'));
          const segs = [];
          let s0 = -1;
          x.up.forEach((a, i) => {
            if (a > 0 && s0 < 0) s0 = i;
            if ((a <= 0 || i === x.up.length - 1) && s0 >= 0) { segs.push([s0, a > 0 ? i : i - 1]); s0 = -1; }
          });
          for (const [a, b] of segs) {
            const seg = h('span', 'sp-pl-seg');
            seg.style.left = `${(a / (x.up.length - 1)) * 100}%`;
            seg.style.width = `${Math.max(0.8, ((b - a) / (x.up.length - 1)) * 100)}%`;
            seg.style.setProperty('--pc', x.color);
            bar.append(seg);
          }
          if (now >= T.from && now <= T.to) {
            const mk = h('span', 'sp-pl-now');
            mk.style.left = `${((now - T.from) / (T.to - T.from)) * 100}%`;
            bar.append(mk);
          }
          add(row, bar);
        }
        const where = x.alt > 0 ? `up ${Math.round(x.alt)}° ${compass(x.az)}` : x.rise && (!x.set || x.rise < x.set) ? `rises ${hhmm(x.rise)}` : x.elong < 15 ? 'near the Sun' : 'below horizon';
        add(row, h('span', 'sp-c-where', where));
        if (best) add(row, h('span', 'sp-c-best', x.visible && x.best ? `${hhmm(x.best)} · ${Math.round(x.bestAlt)}°` : x.elong < 15 ? `${Math.round(x.elong)}° from Sun` : 'too low'));
        if (see) add(row, h('span', 'sp-c-see', x.visible ? seeWith(x.mag) : '—'));
        add(l, row);
      }
      add(body, l);
      add(c, body);
    },
  });

  // ------------------------------------------------------------ sky dome
  function skyNow(loc, now) {
    return cached(`sky|${loc.lat.toFixed(2)}|${loc.lon.toFixed(2)}|${Math.floor(now / 3e4)}`, () => {
      const S = skyData();
      const stars = S.stars.map((s) => { const q = precess(s.ra, s.dec, now); return { ...s, ...altAz(q.ra, q.dec, loc.lat, loc.lon, now) }; });
      const byKey = Object.fromEntries(stars.map((s) => [s.key, s]));
      const planets = PLANETS.filter((x) => x.id !== 'earth').map((x) => { const q = planetPos(x.id, now); return { id: x.id, name: x.name, color: x.color, mag: q.mag, ...altAz(q.ra, q.dec, loc.lat, loc.lon, now) }; });
      const mp = moonPos(now);
      const moon = { ...moonAlt(mp, loc.lat, loc.lon, now), ...moonPhase(now) };
      const sp = sunPos(now);
      const sun = altAz(sp.ra, sp.dec, loc.lat, loc.lon, now);
      const lst = norm360(gmst(now) + loc.lon) / 15;
      return { stars, byKey, figures: S.figures.map((f) => ({ name: f.name, lines: f.lines.map(([a, b]) => [byKey[a.key], byKey[b.key]]) })), planets, moon, sun, lst };
    });
  }
  const skyTone = (alt) => (alt > 0 ? 'day' : alt > -6 ? 'civil' : alt > -12 ? 'nautical' : alt > -18 ? 'astro' : 'night');

  W.define({
    id: 'sp-sky', name: 'Sky dome', category: 'space', icon: 'fa-solid fa-star',
    desc: 'The whole sky over you now as a round chart: bright stars, constellation figures, the planets and the Moon, turning in real time.',
    size: { min: [2, 2], def: [6, 4], max: [16, 6] },
    props: [
      ...LOC,
      { key: 'lines', label: 'Constellation figures', type: 'bool', default: true },
      { key: 'labels', label: 'Names of bright stars', type: 'bool', default: true },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-sky');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const S = skyNow(loc, now);
      const tone = skyTone(S.sun.alt);
      const side = d.IW - (d.IH - headPx(d)) > 220;
      top(c, 'SKY NOW', side ? '' : placeText(loc));
      const body = add(h('div', `sp-sky-body${side ? ' sp-wide' : ''}`));
      const R = 100;
      const sz = Math.min(d.IW, d.IH - headPx(d));
      const k = sz / 220;  // px per unit, for label sizes
      const s = svg('svg', { class: `sp-dome sp-sky-${tone}`, viewBox: '-110 -110 220 220' });
      const id = `spclip${++gradN}`;
      const cp = svg('clipPath', { id });
      cp.append(svg('circle', { r: R }));
      const defs = svg('defs');
      defs.append(cp);
      s.append(defs);
      s.append(svg('circle', { r: R, class: 'sp-dome-bg' }));
      const g = svg('g', { 'clip-path': `url(#${id})` });
      for (const a of [30, 60]) g.append(svg('circle', { r: R * (1 - a / 90), class: 'sp-dome-ring' }));
      const xy = (alt, az) => { const r = R * (1 - alt / 90); return [-r * sinD(az), -r * cosD(az)]; };
      if (p.lines && sz > 150) {
        for (const f of S.figures) {
          for (const [a, b] of f.lines) {
            if (a.alt < -8 || b.alt < -8) continue;
            const [x1, y1] = xy(a.alt, a.az), [x2, y2] = xy(b.alt, b.az);
            g.append(svg('line', { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1), class: 'sp-fig' }));
          }
        }
      }
      const night = S.sun.alt < -6;
      const labelPx = 12 / k;  // 12 px type, in chart units
      const placed = [];
      const labels = [];
      // Try the label right of the dot, then left; keep it inside the dome and off other labels.
      const place = ({ x, y, r, name, cls, color }) => {
        const w = name.length * labelPx * 0.62;
        const yy = y + labelPx * 0.35;
        const half = Math.sqrt(Math.max(0, R * R - (yy - labelPx * 0.4) ** 2));
        for (const left of [false, true]) {
          const x0 = left ? x - r - 1.5 - w : x + r + 1.5;
          if (x0 < -half + 1 || x0 + w > half - 1) continue;
          const box = [x0, yy - labelPx, x0 + w, yy + labelPx * 0.3];
          if (placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
          placed.push(box);
          const t = svg('text', { x: x0.toFixed(1), y: yy.toFixed(1), class: cls, 'font-size': labelPx.toFixed(2) });
          t.textContent = name;
          if (color) t.style.fill = color;
          return t;
        }
        return null;
      };
      for (const st of S.stars) {
        if (st.alt < 0) continue;
        if (!night && st.mag > 1.5) continue;
        const [x, y] = xy(st.alt, st.az);
        const r = clamp(2.6 - 0.62 * st.mag, 0.45, 3.4) * clamp(k / 2.2, 0.7, 1.6);
        g.append(svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(2), class: 'sp-star' }));
        if (p.labels && st.label && sz > 300 && st.alt > 6) labels.push({ x, y, r, name: st.name, cls: 'sp-star-l', pri: 1 + st.mag });
      }
      for (const pl of S.planets) {
        if (pl.alt < 0) continue;
        const [x, y] = xy(pl.alt, pl.az);
        const r = clamp(2.8 - 0.4 * pl.mag, 1.2, 4.2) * clamp(k / 2.2, 0.8, 1.6);
        const dot = svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(2), class: 'sp-planet' });
        dot.style.fill = pl.color;
        g.append(dot);
        if (sz > 180) labels.push({ x, y, r, name: pl.name, cls: 'sp-planet-l', color: pl.color, pri: -10 + pl.mag });
      }
      for (const L of labels.sort((a, b) => a.pri - b.pri)) { const t = place(L); if (t) g.append(t); }
      if (S.sun.alt > -1) {
        const [x, y] = xy(Math.max(0, S.sun.alt), S.sun.az);
        g.append(svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 6, class: 'sp-sun' }));
      }
      if (S.moon.alt > -1) {
        const [x, y] = xy(Math.max(0, S.moon.alt), S.moon.az);
        const mr = clamp(5.5 * k / 2.2, 5, 9);
        const md = moonDisc(S.moon.illum, S.moon.waxing, loc.lat < 0, 'sp-dome-moon');
        md.setAttribute('x', (x - mr).toFixed(1)); md.setAttribute('y', (y - mr).toFixed(1));
        md.setAttribute('width', (2 * mr).toFixed(1)); md.setAttribute('height', (2 * mr).toFixed(1));
        g.append(md);
      }
      s.append(g);
      s.append(svg('circle', { r: R, class: 'sp-dome-rim' }));
      const cardinal = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
      for (const [t0, az] of cardinal) {
        const tx = svg('text', { x: (-104 * sinD(az)).toFixed(1), y: (-104 * cosD(az) + labelPx * 0.36).toFixed(1), class: 'sp-card', 'font-size': (labelPx * 1.05).toFixed(2) });
        tx.textContent = t0;
        s.append(tx);
      }
      add(body, add(h('div', 'sp-dome-box'), s));
      if (side) {
        const up = [];
        if (S.moon.alt > 0) up.push(['Moon', `${Math.round(S.moon.alt)}° ${compass(S.moon.az)}`, `${Math.round(S.moon.illum * 100)}%`, '#E8E4D8']);
        for (const pl of S.planets.filter((x) => x.alt > 0).sort((a, b) => a.mag - b.mag)) up.push([pl.name, `${Math.round(pl.alt)}° ${compass(pl.az)}`, magText(pl.mag), pl.color]);
        for (const st of S.stars.filter((x) => x.alt > 10 && x.label).sort((a, b) => a.mag - b.mag)) up.push([st.name, `${Math.round(st.alt)}° ${compass(st.az)}`, magText(st.mag), '']);
        const sideW = d.IW - sz - d.gap;
        const rowsH = d.IH - headPx(d) - 70;
        const n = Math.min(up.length, rowsFit(rowsH, 42));
        const panel = add(h('div', 'sp-sky-side'),
          add(h('div', 'sp-sky-top'), stat('SKY', { day: 'Daylight', civil: 'Civil twilight', nautical: 'Nautical twilight', astro: 'Astronomical twilight', night: 'Dark' }[tone], null, 'sp-word'),
            sideW > 330 ? stat('SIDEREAL', `${pad2(Math.floor(S.lst))}:${pad2(Math.floor((S.lst % 1) * 60))}`) : null,
            sideW > 470 ? stat('PLACE', placeText(loc), null, 'sp-word') : null));
        const l = list('sp-sky-list', Math.max(1, n));
        for (const [nm, where, mag, col] of up.slice(0, n)) {
          const dot = h('span', 'sp-pdot');
          if (col) dot.style.setProperty('--pc', col); else dot.classList.add('sp-pdot-star');
          add(l, add(h('div', 'sp-row'), dot, h('span', 'sp-c-name', nm), h('span', 'sp-c-where', where), h('span', 'sp-c-mag', mag)));
        }
        if (!up.length) add(l, h('div', 'sp-row dim', 'Nothing bright above the horizon'));
        add(panel, l);
        add(body, panel);
      }
      add(c, body);
    },
  });

  // ------------------------------------------------------------ the Moon
  function lunarMonth(now) {
    return cached(`lunar|${Math.floor(now / 36e5)}`, () => {
      const next = [0, 90, 180, 270].map((tg) => ({ tg, at: nextPhase(now, tg) })).filter((x) => finite(x.at)).sort((a, b) => a.at - b.at);
      const days = [];
      const d0 = dayStart(now);
      for (let i = 0; i < 30; i++) {
        const t = d0 + i * 864e5 + 22 * 3600e3;
        const ph = moonPhase(t);
        days.push({ t, illum: ph.illum, waxing: ph.waxing, elong: ph.elong });
      }
      const fullAt = next.find((x) => x.tg === 180);
      return { next, days, fullDist: fullAt ? moonPos(fullAt.at).dist : NaN };
    });
  }
  const PHASE_SHORT = { 0: 'New moon', 90: 'First quarter', 180: 'Full moon', 270: 'Last quarter' };

  W.define({
    id: 'sp-moon-month', name: 'Lunar month', category: 'space', icon: 'fa-regular fa-moon',
    desc: 'The Moon tonight and over the next 30 days: phase, light, rise and set for your place, the next quarters and supermoons.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [...LOC],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-moon-month');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const ph = moonPhase(now);
      const M = lunarMonth(now);
      const rs = cached(`moonrs|${loc.lat.toFixed(2)}|${loc.lon.toFixed(2)}|${Math.floor(now / 6e5)}`, () => riseSet('moon', loc.lat, loc.lon, now - 12 * 3600e3, now + 30 * 3600e3, 0.125, 10));
      const nextRise = rs.rise.find((t) => t > now), nextSet = rs.set.find((t) => t > now);
      const south = loc.lat < 0;
      top(c, 'LUNAR MONTH', `${K.numberText(Math.round(ph.dist))} km`);
      const body = add(h('div', `sp-lm-body${d.ratio > 2.2 ? ' sp-wide' : ''}${d.IH > 380 ? ' sp-big' : ''}`));
      const hero = add(h('div', 'sp-lm-hero'), add(h('div', 'sp-lm-disc'), moonDisc(ph.illum, ph.waxing, south)),
        add(h('div', 'sp-lm-info'), h('div', 'sp-lm-name', phaseName(ph.elong)),
          h('div', 'sp-lm-lit', `${Math.round(ph.illum * 100)}% lit · ${ph.age.toFixed(1)} days`),
          h('div', 'sp-lm-rs', `${nextRise ? `↑ ${hhmm(nextRise)}` : '↑ —'}   ${nextSet ? `↓ ${hhmm(nextSet)}` : '↓ —'}`)));
      add(body, hero);
      const right = add(h('div', 'sp-lm-right'));
      const nPh = d.ratio > 2.2 ? (d.IW > 1000 ? 4 : d.IW > 560 ? 2 : 0) : d.IH > 200 ? (d.IW > 700 ? 4 : d.IW > 360 ? 2 : 0) : 0;
      if (nPh) {
        const grid = add(h('div', 'sp-lm-phases'));
        grid.style.setProperty('--n', String(nPh));
        for (const x of M.next.slice(0, nPh)) {
          const isFull = x.tg === 180, sup = isFull && M.fullDist < 362000;
          add(grid, add(h('div', 'sp-lm-ph'),
            add(h('div', 'sp-lm-phd'), moonDisc(x.tg === 0 ? 0 : x.tg === 180 ? 1 : 0.5, x.tg < 180, south)),
            add(h('div', 'sp-lm-pht'), h('div', 'sp-lm-phn', sup ? 'Supermoon' : PHASE_SHORT[x.tg]),
              h('div', 'sp-lm-phw', `${dayMon(x.at)} · ${hhmm(x.at)}`), h('div', 'sp-lm-phi', inDays(Math.round((dayStart(x.at) - dayStart(now)) / 864e5))))));
        }
        add(right, grid);
      }
      if ((d.ratio > 2.2 && d.IH > 200) || d.IH > 380 || (!nPh && d.IW > 300 && d.IH > 150)) {
        const cells = Math.max(7, Math.min(30, Math.floor((d.ratio > 2.2 ? d.IW * 0.62 : d.IW) / 44)));
        const strip = add(h('div', 'sp-lm-strip'));
        strip.style.setProperty('--n', String(cells));
        for (const x of M.days.slice(0, cells)) {
          const dd = new Date(x.t);
          add(strip, add(h('div', `sp-lm-day${dayStart(x.t) === dayStart(now) ? ' on' : ''}${dd.getDay() === 0 ? ' sun' : ''}`),
            add(h('div', 'sp-lm-dd'), moonDisc(x.illum, x.waxing, south)), h('div', 'sp-lm-dn', String(dd.getDate()))));
        }
        add(right, strip);
      }
      if (right.children.length) add(body, right);
      add(c, body);
    },
  });

  // ------------------------------------------------------------ dark sky
  function darkness(loc, now) {
    return cached(`dark|${loc.lat.toFixed(2)}|${loc.lon.toFixed(2)}|${Math.floor(now / 6e5)}`, () => {
      const N = tonight(loc.lat, loc.lon, now);
      const from = N.dusk - 3600e3, to = N.dawn + 3600e3;
      const steps = 120;
      const samples = [];
      for (let i = 0; i <= steps; i++) {
        const t = from + ((to - from) * i) / steps;
        samples.push({ t, sun: altOf('sun', loc.lat, loc.lon, t).alt, moon: altOf('moon', loc.lat, loc.lon, t).alt });
      }
      const ph = moonPhase((N.dusk + N.dawn) / 2);
      let dark = 0, moonless = 0;
      const dt = (to - from) / steps / 60000;
      for (const s of samples) if (s.sun < -18) { dark += dt; if (s.moon < 0 || ph.illum < 0.08) moonless += dt; }
      return { N, from, to, samples, dark, moonless, illum: ph.illum };
    });
  }

  W.define({
    id: 'sp-dark-sky', name: 'Dark sky tonight', category: 'space', icon: 'fa-solid fa-mountain-sun',
    desc: 'Tonight from sunset to sunrise: the twilights, full darkness and when the Moon is up, so you know the best hours for the stars.',
    size: { min: [3, 2], def: [7, 2], max: [16, 5] },
    props: [...LOC],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-dark-sky');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const D = darkness(loc, now);
      const { N } = D;
      top(c, 'DARK SKY TONIGHT', placeText(loc));
      if (N.polar && N.polarDay) return none(c, 'The Sun does not set', 'Midnight sun here: no dark sky tonight.');
      const body = add(h('div', 'sp-ds-body'));
      const facts = add(h('div', 'sp-ds-facts'),
        stat('FULL DARK', N.astro.start && N.astro.end ? `${hhmm(N.astro.start)}–${hhmm(N.astro.end)}` : 'none', null, 'sp-word'),
        stat('MOONLESS', D.moonless > 0 ? span(D.moonless) : 'none', null, `sp-word${D.moonless >= 120 ? ' sp-lit' : ''}`),
        d.IW > 560 ? stat('MOON', `${Math.round(D.illum * 100)}%`, 'lit') : null,
        d.IW > 820 ? stat('SUNSET', hhmm(N.dusk)) : null,
        d.IW > 1000 ? stat('SUNRISE', hhmm(N.dawn)) : null);
      add(body, facts);
      const tl = add(h('div', 'sp-ds-tl'));
      const band = add(h('div', 'sp-ds-band'));
      const moonRow = add(h('div', 'sp-ds-moon'));
      const n = D.samples.length - 1;
      D.samples.forEach((s, i) => {
        if (i === n) return;
        const seg = h('span', `sp-ds-seg sp-sky-${skyTone(s.sun)}`);
        seg.style.left = `${(i / n) * 100}%`;
        seg.style.width = `${100 / n + 0.05}%`;
        band.append(seg);
        if (s.moon > 0) {
          const m = h('span', 'sp-ds-mseg');
          m.style.left = `${(i / n) * 100}%`;
          m.style.width = `${100 / n + 0.05}%`;
          m.style.opacity = String(0.25 + 0.75 * D.illum);
          moonRow.append(m);
        }
      });
      if (now > D.from && now < D.to) {
        const mk = h('span', 'sp-ds-now');
        mk.style.left = `${((now - D.from) / (D.to - D.from)) * 100}%`;
        tl.append(mk);
      }
      const ticks = add(h('div', 'sp-ds-ticks'));
      const hours = Math.max(1, Math.round((D.to - D.from) / 36e5));
      const every = d.IW > 1200 ? 1 : d.IW > 650 ? 2 : 3;
      const first = Math.ceil(D.from / 36e5) * 36e5;
      for (let t = first; t < D.to; t += 36e5 * every) {
        const tk = h('span', 'sp-ds-tick', pad2(new Date(t).getHours()));
        tk.style.left = `${((t - D.from) / (D.to - D.from)) * 100}%`;
        ticks.append(tk);
      }
      void hours;
      add(tl, band, moonRow, ticks);
      add(body, tl);
      add(c, body);
    },
  });

  // ----------------------------------------------------------- day length
  function dayLengths(lat, year) {
    return cached(`daylen|${lat.toFixed(1)}|${year}`, () => {
      const out = [];
      const start = Date.UTC(year, 0, 1, 12);
      const days = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 864e5;
      for (let i = 0; i < days; i++) {
        const dec = sunPos(start + i * 864e5).dec;
        const cosH = (sinD(-0.833) - sinD(lat) * sinD(dec)) / (cosD(lat) * cosD(dec));
        out.push(cosH <= -1 ? 24 : cosH >= 1 ? 0 : (2 * Math.acos(cosH) * DEG) / 15);
      }
      return out;
    });
  }
  const hm = (hours) => { const m = Math.round(hours * 60); return `${Math.floor(m / 60)}h ${pad2(m % 60)}m`; };

  W.define({
    id: 'sp-day-length', name: 'Day length', category: 'space', icon: 'fa-solid fa-sun',
    desc: 'How long the day is through the year where you are: today, how fast it is changing, and the longest and shortest days.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [...LOC],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-day-length');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const y = new Date(now).getFullYear();
      const L = dayLengths(loc.lat, y);
      const doy = Math.floor((dayStart(now) - new Date(y, 0, 1).getTime()) / 864e5);
      const today = L[clamp(doy, 0, L.length - 1)];
      const yest = doy > 0 ? L[doy - 1] : dayLengths(loc.lat, y - 1).slice(-1)[0];
      const delta = (today - yest) * 3600;
      const mn = Math.min(...L), mx = Math.max(...L);
      const iMin = L.indexOf(mn), iMax = L.indexOf(mx);
      const sun = cached(`sunrs|${loc.lat.toFixed(2)}|${loc.lon.toFixed(2)}|${dayStart(now)}`, () => riseSet('sun', loc.lat, loc.lon, dayStart(now), dayStart(now) + 864e5, -0.833, 10));
      top(c, 'DAY LENGTH', placeText(loc));
      const body = add(h('div', `sp-dl-body${d.ratio > 2.1 ? ' sp-wide' : ''}`));
      const dm = Math.round(Math.abs(delta) / 60), ds = Math.round(Math.abs(delta) % 60);
      const deltaTxt = `${delta >= 0 ? '+' : '−'}${dm ? `${dm}m ` : ''}${pad2(ds)}s`;
      const info = add(h('div', 'sp-dl-info'), h('div', 'sp-dl-big', hm(today)),
        h('div', `sp-dl-delta ${delta >= 0 ? 'sp-up' : 'sp-down'}`, `${deltaTxt} a day`));
      if (d.IH > 170 || d.ratio > 2.1) {
        add(info, add(h('div', 'sp-dl-facts'),
          stat('SUNRISE', sun.rise[0] ? hhmm(sun.rise[0]) : '—'), stat('SUNSET', sun.set[0] ? hhmm(sun.set[0]) : '—'),
          d.IH > 260 || d.IW > 900 ? stat('LONGEST', hm(mx)) : null, d.IH > 260 || d.IW > 900 ? stat('SHORTEST', hm(mn)) : null));
      }
      add(body, info);
      const ch = add(h('div', 'sp-dl-chart'));
      const { s, fill } = chartSvg();
      const lo = Math.max(0, Math.floor(mn) - 1), hi = Math.min(24, Math.ceil(mx) + 1);
      const pts = L.map((v, i) => [i / (L.length - 1), (v - lo) / (hi - lo || 1)]);
      const pa = areaPath(pts, 1000, 300);
      for (let hh = Math.ceil(lo); hh <= hi; hh += hi - lo > 12 ? 4 : 2) {
        const yy = (1 - (hh - lo) / (hi - lo || 1)) * 300;
        s.append(svg('line', { x1: 0, x2: 1000, y1: yy.toFixed(1), y2: yy.toFixed(1), class: 'sp-grid', 'vector-effect': 'non-scaling-stroke' }));
      }
      s.append(svg('path', { d: pa.area, fill, class: 'sp-area' }));
      s.append(svg('path', { d: pa.line, class: 'sp-line', 'vector-effect': 'non-scaling-stroke' }));
      const tx = (doy / (L.length - 1)) * 1000;
      s.append(svg('line', { x1: tx.toFixed(1), x2: tx.toFixed(1), y1: 0, y2: 300, class: 'sp-today', 'vector-effect': 'non-scaling-stroke' }));
      add(ch, s);
      const dot = h('span', 'sp-dl-dot');
      dot.style.left = `${(doy / (L.length - 1)) * 100}%`;
      dot.style.top = `${(1 - (today - lo) / (hi - lo || 1)) * 100}%`;
      ch.append(dot);
      const months = add(h('div', 'sp-axis'));
      const MON = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
      const wideAxis = d.IW > 700;
      for (let m = 0; m < 12; m++) add(months, h('span', null, wideAxis ? fdate(new Date(y, m, 15), { month: 'short' }) : MON[m]));
      const yl = add(h('div', 'sp-dl-yl'), h('span', null, `${hi}h`), h('span', null, `${lo}h`));
      add(body, add(h('div', 'sp-dl-chartbox'), add(h('div', 'sp-dl-plot'), yl, ch), months));
      void iMin; void iMax;
      add(c, body);
    },
  });

  // ======================================================== calendar events

  W.define({
    id: 'sp-meteors', name: 'Meteor showers', category: 'space', icon: 'fa-solid fa-meteor',
    desc: 'The year\'s meteor showers in order: the next peak, how many meteors an hour, how high the radiant climbs and how bright the Moon is.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [...LOC, { key: 'minor', label: 'Include minor showers', type: 'bool', default: true }],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-meteors');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const all = showerList(now, loc.lat, loc.lon).filter((s) => p.minor || s.zhr >= 15);
      const nx = all.find((s) => s.active && s.days >= -1) || all[0];
      top(c, 'METEOR SHOWERS', nx && nx.active ? 'ACTIVE NOW' : '');
      if (!nx) return none(c, 'No showers listed', 'Turn on minor showers in the settings.');
      const wide = d.ratio > 2.3;
      const body = add(h('div', `sp-ms-body${wide ? ' sp-wide' : ''}`));
      const moonTxt = nx.moon < 0.25 ? 'dark Moon' : nx.moon < 0.6 ? `${Math.round(nx.moon * 100)}% Moon` : `bright Moon (${Math.round(nx.moon * 100)}%)`;
      const hero = add(h('div', 'sp-hero'), h('div', 'sp-hero-k', nx.days > 0 ? `PEAK ${inDays(nx.days).toUpperCase()}` : nx.days === 0 ? 'PEAK TONIGHT' : 'JUST PEAKED'),
        h('div', 'sp-hero-v', nx.name),
        h('div', 'sp-hero-s', `${dayMon(nx.peakAt)} · up to ${nx.zhr}/h · ${moonTxt}`));
      if (d.IH > 200 || wide) add(hero, h('div', 'sp-hero-s dim', nx.radiantMax > 0 ? `Radiant climbs to ${Math.round(nx.radiantMax)}° · about ${nx.rate}/h from here` : 'The radiant stays below your horizon'));
      add(body, hero);
      const rest = all.filter((s) => s !== nx);
      const heroH = wide ? 0 : (d.IH > 200 ? 120 : 76);
      const n = Math.min(rest.length, rowsFit(d.IH - headPx(d) - heroH - d.gap, 42));
      if (d.IH - headPx(d) - heroH > 40) {
        const l = list('sp-ms-list', n);
        for (const s of rest.slice(0, n)) {
          const mf = h('span', 'sp-mbar');
          mf.style.setProperty('--f', String(clamp(s.zhr / 150, 0.04, 1)));
          add(l, add(h('div', `sp-row${s.radiantMax <= 0 ? ' sp-off' : ''}`), h('span', 'sp-c-date', dayMon(s.peakAt)), h('span', 'sp-c-name', s.name),
            d.IW > 520 ? add(h('span', 'sp-c-zhr'), mf) : null, h('span', 'sp-c-num', `${s.zhr}/h`),
            d.IW > 700 ? h('span', 'sp-c-moon', `☾ ${Math.round(s.moon * 100)}%`) : null,
            d.IW > 900 ? h('span', 'sp-c-par', s.parent) : null));
        }
        add(body, l);
      }
      add(c, body);
    },
  });

  W.define({
    id: 'sp-eclipses', name: 'Eclipses', category: 'space', icon: 'fa-solid fa-circle-half-stroke',
    desc: 'Coming solar and lunar eclipses to 2030: the countdown to the next, where each is seen, and whether a lunar one is up over you.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [...LOC, { key: 'kind', label: 'Which eclipses', type: 'select', default: 'all', options: [['all', 'Solar and lunar'], ['solar', 'Solar only'], ['lunar', 'Lunar only']] }],
    render(c, { props: p, tile }) {
      c.classList.add('w-sp-eclipses');
      const d = dims(tile);
      const loc = locOf(p);
      const now = Date.now();
      const all = ECLIPSES.filter((e) => e.at > now - 3 * 3600e3 && (p.kind === 'all' || e.body === p.kind));
      top(c, 'ECLIPSES', all.length ? `${all.length} UPCOMING` : '');
      if (!all.length) return none(c, 'No more eclipses in the table', 'The built-in list runs to the end of 2030.');
      const upHere = (e) => (e.body === 'lunar' ? altOf('moon', loc.lat, loc.lon, e.at).alt > 0 : null);
      const nx = all[0];
      const wide = d.ratio > 2.3;
      const body = add(h('div', `sp-ec-body${wide ? ' sp-wide' : ''}`));
      const days = Math.max(0, Math.round((dayStart(nx.at) - dayStart(now)) / 864e5));
      const vis = upHere(nx);
      const hero = add(h('div', 'sp-hero'), h('div', 'sp-hero-k', `NEXT · ${nx.kind.toUpperCase()} ${nx.body.toUpperCase()}`),
        add(h('div', 'sp-hero-v'), h('span', null, days === 0 ? 'Today' : `${K.numberText(days)}`), days ? h('span', 'sp-unit', days === 1 ? 'day' : 'days') : null),
        h('div', 'sp-hero-s', `${fdate(new Date(nx.at), { day: 'numeric', month: 'long', year: 'numeric' })} · ${hhmm(nx.at)}${nx.dur ? ` · ${nx.dur}` : ''}`));
      if (d.IH > 200 || wide) add(hero, h('div', 'sp-hero-s dim', vis === null ? nx.where : `${vis ? 'Visible from here' : 'Below your horizon'} · ${nx.where}`));
      add(body, hero);
      const rest = all.slice(1);
      const heroH = wide ? 0 : (d.IH > 200 ? 128 : 80);
      if (d.IH > 135 && d.IH - headPx(d) - heroH > 48) {
        const n = Math.min(rest.length, rowsFit(d.IH - headPx(d) - heroH - d.gap, 48));
        const l = list('sp-ec-list', n);
        for (const e of rest.slice(0, n)) {
          const v = upHere(e);
          add(l, add(h('div', `sp-row sp-${e.body}`), h('span', 'sp-ec-ic', e.body === 'solar' ? '☀' : '☾'),
            h('span', 'sp-c-date', fdate(new Date(e.at), d.IW > 560 ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' })),
            h('span', 'sp-c-name', d.IW > 560 ? `${e.kind[0].toUpperCase()}${e.kind.slice(1)} ${e.body}` : `${e.kind[0].toUpperCase()}${e.kind.slice(1)}`),
            d.IW > 560 ? h('span', 'sp-c-where', e.where) : null,
            v === null ? null : h('span', `sp-badge${v ? ' on' : ''}`, v ? 'UP HERE' : 'NOT UP')));
        }
        add(body, l);
      }
      add(c, body);
    },
  });

  // ========================================================= space weather

  const SAMPLE_KP = () => {
    const t0 = Math.floor(Date.now() / 108e5) * 108e5 - 6 * 864e5;
    const kp = [];
    for (let i = 0; i < 80; i++) {
      const t = t0 + i * 108e5;
      kp.push({ t, kp: Math.round((2 + 1.6 * Math.sin(i / 5) + (i > 52 && i < 60 ? 2.4 : 0)) * 3) / 3, obs: t < Date.now() - 108e5, est: false });
    }
    return { ok: true, kp, chance: 4, oval: 60, wind: 468, bz: -3.2, bt: 6.1 };
  };

  W.define({
    id: 'sp-aurora', name: 'Aurora & Kp', category: 'space', icon: 'fa-solid fa-wand-magic-sparkles',
    desc: 'The geomagnetic Kp index now and for three days, the aurora chance at your place from NOAA, and the Kp your sky needs.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [...LOC],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-aurora');
      const d = dims(tile);
      const loc = locOf(p);
      withData(c, ctx, 'sp_aurora', { lat: Math.round(loc.lat * 10) / 10, lon: Math.round(loc.lon * 10) / 10 }, SAMPLE_KP, (f, sample) => {
        const now = Date.now();
        const kp = f.kp || [];
        const cur = [...kp].reverse().find((k) => k.t <= now) || kp[0];
        const need = kpNeeded(magLat(loc.lat, loc.lon));
        const peak = kp.filter((k) => k.t > now).reduce((m, k) => (k.kp > m.kp ? k : m), { kp: -1 });
        const g = G_SCALE(cur.kp);
        top(c, 'AURORA', g ? `STORM ${g}` : cur.kp >= 4 ? 'ACTIVE' : 'QUIET', sample, g ? 'sp-hot' : '');
        const wide = d.ratio > 2.2;
        const body = add(h('div', `sp-au-body${wide ? ' sp-wide' : ''}`));
        const chance = finite(f.chance) ? f.chance : null;
        const hero = add(h('div', 'sp-au-hero'),
          add(h('div', `sp-au-kp ${kpTone(cur.kp)}`), h('span', 'sp-au-kpn', cur.kp.toFixed(cur.kp % 1 ? 1 : 0)), h('span', 'sp-au-kpl', 'Kp')),
          add(h('div', 'sp-au-facts'),
            stat('CHANCE HERE', chance === null ? '—' : `${Math.round(chance)}%`, null, chance >= 30 ? 'sp-lit' : ''),
            stat('NEEDS', `Kp ${need.toFixed(0)}+`, null, cur.kp >= need ? 'sp-lit' : ''),
            d.IH > 200 || wide ? stat('PEAK AHEAD', peak.kp >= 0 ? `Kp ${peak.kp.toFixed(1)}` : '—', null, peak.kp >= need ? 'sp-lit' : '') : null,
            (d.IH > 200 && d.IW > 420) || d.IW > 1000 ? stat('SOLAR WIND', finite(f.wind) ? num(f.wind) : '—', 'km/s') : null,
            (d.IH > 260 && d.IW > 420) || d.IW > 1250 ? stat('Bz', finite(f.bz) ? `${f.bz > 0 ? '+' : ''}${minus(f.bz.toFixed(1))}` : '—', 'nT', finite(f.bz) && f.bz < -5 ? 'sp-hot' : '') : null));
        add(body, hero);
        if (d.IH > 150 || wide) {
          const chart = add(h('div', 'sp-au-chart'));
          const bars = add(h('div', 'sp-kpbars'));
          const shown = kp.filter((k) => k.t > now - (wide || d.IW > 600 ? 4 : 2) * 864e5);
          bars.style.setProperty('--n', String(Math.max(1, shown.length)));
          const needLine = h('div', 'sp-kp-need');
          needLine.style.bottom = `${(need / 9) * 100}%`;
          for (const k of shown) {
            const b = h('span', `sp-kpb ${kpTone(k.kp)}${k.obs ? '' : ' sp-fc'}${k.t <= now && now < k.t + 108e5 ? ' sp-nowb' : ''}`);
            b.style.height = `${Math.max(3, (k.kp / 9) * 100)}%`;
            bars.append(b);
          }
          const axis = add(h('div', 'sp-axis'));
          const daysShown = [...new Set(shown.map((k) => dayStart(k.t)))];
          for (const ds of daysShown) add(axis, h('span', null, ds === dayStart(now) ? 'Today' : fdate(new Date(ds), { weekday: 'short' })));
          add(chart, add(h('div', 'sp-kp-plot'), bars, needLine, h('span', 'sp-kp-needl', `you: Kp ${need.toFixed(0)}`)), axis);
          add(body, chart);
        }
        add(c, body);
      });
    },
  });

  const SAMPLE_WX = () => {
    const now = Date.now();
    const flux = Array.from({ length: 288 }, (_, i) => [now - (288 - i) * 3e5, 1e-6 * (1 + 0.6 * Math.sin(i / 20)) * (i > 200 && i < 215 ? 9 : 1)]);
    return { ok: true, now: { R: 0, S: 0, G: 0 }, days: [{ date: '', rMinor: 25, rMajor: 5, sProb: 1, G: 0 }, { date: '', rMinor: 20, rMajor: 1, sProb: 1, G: 1 }, { date: '', rMinor: 20, rMajor: 1, sProb: 1, G: 0 }],
      flux, flares: [{ cls: 'M1.2', at: now - 7.5 * 3600e3 }, { cls: 'C4.6', at: now - 20 * 3600e3 }, { cls: 'C1.3', at: now - 30 * 3600e3 }, { cls: 'C2.0', at: now - 50 * 3600e3 }],
      alerts: [{ at: now - 5 * 3600e3, text: 'ALERT: X-Ray Flux exceeded M1' }, { at: now - 26 * 3600e3, text: 'WARNING: Geomagnetic K-index of 4 expected' }] };
  };
  const flareClass = (flux) => (flux >= 1e-4 ? 'X' : flux >= 1e-5 ? 'M' : flux >= 1e-6 ? 'C' : flux >= 1e-7 ? 'B' : 'A');

  W.define({
    id: 'sp-space-weather', name: 'Space weather', category: 'space', icon: 'fa-solid fa-sun-plant-wilt',
    desc: 'NOAA\'s radio blackout, radiation and geomagnetic storm levels, the Sun\'s X-ray output today, recent flares and alerts.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [],
    render(c, ctx) {
      const { tile } = ctx;
      c.classList.add('w-sp-space-weather');
      const d = dims(tile);
      withData(c, ctx, 'sp_spacewx', {}, SAMPLE_WX, (f, sample) => {
        const now = Date.now();
        const flux = f.flux || [];
        const last = flux.length ? flux[flux.length - 1][1] : NaN;
        const cls = finite(last) ? `${flareClass(last)}${(last / 10 ** Math.floor(Math.log10(last))).toFixed(1)}` : '—';
        const day = f.flares && f.flares.filter((x) => x.at > now - 864e5);
        const big = (f.flares || []).filter((x) => /^[MX]/.test(x.cls) && x.at > now - 7 * 864e5).length;
        const worst = Math.max(f.now.R || 0, f.now.S || 0, f.now.G || 0);
        top(c, 'SPACE WEATHER', worst ? 'STORM LEVELS' : 'QUIET', sample, worst >= 2 ? 'sp-hot' : '');
        const wide = d.ratio > 2.2;
        const body = add(h('div', `sp-sw-body${wide ? ' sp-wide' : ''}${wide && d.IW < 1000 ? ' sp-stack' : ''}`));
        const scales = add(h('div', 'sp-scales'));
        const scale = (k, lab, v, prob) => add(h('div', `sp-scale sp-lv${v || 0}`), h('div', 'sp-scale-k', `${k}${v || 0}`), h('div', 'sp-scale-l', lab),
          d.IH > 200 && prob !== null ? h('div', 'sp-scale-p', prob) : null);
        const d1 = (f.days || [])[0] || {};
        add(scales, scale('R', 'Radio', f.now.R, finite(d1.rMinor) ? `${d1.rMinor}% M-flare` : null),
          scale('S', 'Radiation', f.now.S, finite(d1.sProb) ? `${d1.sProb}% S1` : null),
          scale('G', 'Geomagnetic', f.now.G, finite(d1.G) ? `G${d1.G} next` : null));
        add(body, scales);
        const right = add(h('div', 'sp-sw-right'));
        if (d.IH > 150 || wide) {
          const box = add(h('div', 'sp-xr'));
          const { s, fill } = chartSvg('sp-xr-svg');
          const ly = (v) => clamp((Math.log10(v) + 8) / 4, 0, 1);  // 1e-8 .. 1e-4
          for (const [lv, lab] of [[1e-7, 'B'], [1e-6, 'C'], [1e-5, 'M'], [1e-4, 'X']]) {
            const yy = (1 - ly(lv)) * 300;
            s.append(svg('line', { x1: 0, x2: 1000, y1: yy, y2: yy, class: `sp-grid sp-xr-${lab}`, 'vector-effect': 'non-scaling-stroke' }));
          }
          if (flux.length > 1) {
            const t0 = flux[0][0], t1 = flux[flux.length - 1][0];
            const pa = areaPath(flux.map(([t, v]) => [(t - t0) / (t1 - t0 || 1), ly(v)]), 1000, 300);
            s.append(svg('path', { d: pa.area, fill, class: 'sp-area' }), svg('path', { d: pa.line, class: 'sp-line', 'vector-effect': 'non-scaling-stroke' }));
          }
          const labs = add(h('div', 'sp-xr-labs'), ...['X', 'M', 'C', 'B'].map((x) => h('span', null, x)));
          add(box, add(h('div', 'sp-xr-plot'), s, labs), add(h('div', 'sp-xr-cap'), h('span', null, `X-RAYS 24H · NOW ${cls}`), h('span', null, `${day ? day.length : 0} flares today · ${big} M/X this week`)));
          add(right, box);
        } else {
          add(right, add(h('div', 'sp-xr-now'), stat('X-RAYS', cls), stat('M/X WEEK', String(big))));
        }
        if (d.IH > 300 || (wide && d.IH > 200)) {
          const items = [...(f.flares || []).filter((x) => /^[MX]/.test(x.cls)).slice(0, 3).map((x) => [x.at, `${x.cls} flare`]), ...(f.alerts || []).slice(0, 4).map((a) => [a.at, a.text])]
            .sort((a, b) => b[0] - a[0]);
          const n = Math.min(items.length, Math.max(1, Math.floor((d.IH - headPx(d)) * (wide ? 0.32 : 0.28) / 26)));
          if (items.length) {
            const l = list('sp-sw-list', n);
            for (const [at, text] of items.slice(0, n)) add(l, add(h('div', 'sp-row'), h('span', 'sp-c-date', K.agoText(at)), h('span', 'sp-c-name', text)));
            add(right, l);
          }
        }
        add(body, right);
        add(c, body);
      });
    },
  });

  const SAMPLE_CYCLE = () => {
    const months = [];
    for (let i = 0; i < 228; i++) {
      const y = 2008 + Math.floor(i / 12), m = (i % 12) + 1;
      const x = (i - 72) / 132;
      const base = i < 132 ? 80 * Math.sin(Math.PI * (i / 132)) : 150 * Math.sin(Math.PI * clamp((i - 132) / 140, 0, 1));
      months.push({ m: `${y}-${pad2(m)}`, ssn: Math.max(0, base + 25 * Math.sin(i * 1.7)), smooth: i < 222 ? Math.max(0, base) : null, f107: 70 + base });
      void x;
    }
    return { ok: true, months, forecast: Array.from({ length: 24 }, (_, i) => ({ m: `${2027 + Math.floor((i + 0) / 12)}-${pad2((i % 12) + 1)}`, ssn: 80 - i * 2.2, lo: 70 - i * 2.2, hi: 90 - i * 2 })) };
  };

  W.define({
    id: 'sp-solar-cycle', name: 'Solar cycle', category: 'space', icon: 'fa-solid fa-chart-area',
    desc: 'Monthly sunspot numbers since 2008 with the smoothed curve and NOAA\'s forecast: where we are in the Sun\'s 11-year cycle.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [],
    render(c, ctx) {
      const { tile } = ctx;
      c.classList.add('w-sp-solar-cycle');
      const d = dims(tile);
      withData(c, ctx, 'sp_cycle', {}, SAMPLE_CYCLE, (f, sample) => {
        const months = f.months || [];
        const fc = f.forecast || [];
        const last = months[months.length - 1];
        const lastSm = [...months].reverse().find((x) => finite(x.smooth));
        const maxM = months.filter((x) => x.m >= '2019-12').reduce((a, b) => (finite(b.smooth) && b.smooth > (a ? a.smooth : -1) ? b : a), null);
        top(c, 'SOLAR CYCLE 25', last ? fdate(new Date(`${last.m}-15T12:00:00Z`), { month: 'short', year: 'numeric' }).toUpperCase() : '', sample);
        const wide = d.ratio > 2.4;
        const body = add(h('div', `sp-sc-body${wide ? ' sp-wide' : ''}`));
        add(body, add(h('div', 'sp-sc-info'),
          stat('SUNSPOTS', last ? num(last.ssn) : '—', 'month'),
          d.IH > 170 || wide ? stat('SMOOTHED', lastSm ? num(lastSm.smooth) : '—', lastSm ? lastSm.m.slice(2).replace('-', '/') : '') : null,
          (d.IH > 260 || (wide && d.IH > 170)) && maxM ? stat('CYCLE PEAK', num(maxM.smooth), maxM.m.slice(0, 4)) : null,
          (d.IH > 340 || (wide && d.IH > 250)) && last && finite(last.f107) ? stat('F10.7', num(last.f107), 'sfu') : null));
        const all = [...months.map((x) => x.m), ...fc.map((x) => x.m)].filter((v, i, a) => a.indexOf(v) === i).sort();
        const idx = (m) => all.indexOf(m) / (all.length - 1 || 1);
        const top0 = Math.max(50, ...months.map((x) => x.ssn), ...fc.map((x) => x.hi || x.ssn || 0)) * 1.05;
        const box = add(h('div', 'sp-sc-chart'));
        const { s, fill } = chartSvg();
        for (const v of [50, 100, 150, 200, 250].filter((v) => v < top0)) {
          const yy = (1 - v / top0) * 300;
          s.append(svg('line', { x1: 0, x2: 1000, y1: yy.toFixed(1), y2: yy.toFixed(1), class: 'sp-grid', 'vector-effect': 'non-scaling-stroke' }));
        }
        const bw = 1000 / all.length;
        for (const x of months) {
          const hh = (x.ssn / top0) * 300;
          s.append(svg('rect', { x: (idx(x.m) * 1000 - bw / 2).toFixed(1), y: (300 - hh).toFixed(1), width: Math.max(1, bw * 0.7).toFixed(2), height: hh.toFixed(1), class: 'sp-sc-bar' }));
        }
        if (fc.length > 1) {
          const band = fc.filter((x) => finite(x.lo) && finite(x.hi));
          if (band.length > 1) {
            const up = band.map((x) => `${(idx(x.m) * 1000).toFixed(1)},${((1 - x.hi / top0) * 300).toFixed(1)}`);
            const dn = band.slice().reverse().map((x) => `${(idx(x.m) * 1000).toFixed(1)},${((1 - x.lo / top0) * 300).toFixed(1)}`);
            s.append(svg('path', { d: `M${up.join('L')}L${dn.join('L')}Z`, class: 'sp-sc-band' }));
          }
          const pf = areaPath(fc.map((x) => [idx(x.m), x.ssn / top0]), 1000, 300);
          s.append(svg('path', { d: pf.line, class: 'sp-sc-fc', 'vector-effect': 'non-scaling-stroke' }));
        }
        const sm = months.filter((x) => finite(x.smooth));
        if (sm.length > 1) {
          const pa = areaPath(sm.map((x) => [idx(x.m), x.smooth / top0]), 1000, 300);
          s.append(svg('path', { d: pa.area, fill, class: 'sp-area' }), svg('path', { d: pa.line, class: 'sp-line', 'vector-effect': 'non-scaling-stroke' }));
        }
        add(box, s);
        const axis = add(h('div', 'sp-axis'));
        const y0 = Number(all[0].slice(0, 4)), y1 = Number(all[all.length - 1].slice(0, 4));
        const every = d.IW > 1100 ? 2 : d.IW > 600 ? 4 : 6;
        for (let y = Math.ceil(y0 / every) * every; y <= y1; y += every) {
          const sp = h('span', null, String(y));
          const at = idx(`${y}-01`);
          sp.style.left = `${at * 100}%`;
          // The first and last labels sit inside the chart, not half off it.
          if (at < 0.04) sp.style.transform = 'none';
          else if (at > 0.96) sp.style.transform = 'translateX(-100%)';
          axis.append(sp);
        }
        axis.classList.add('sp-axis-abs');
        add(body, add(h('div', 'sp-sc-chartbox'), box, axis));
        add(c, body);
      });
    },
  });

  W.define({
    id: 'sp-sun', name: 'The Sun now', category: 'space', icon: 'fa-regular fa-sun',
    desc: 'The latest picture of the Sun from NASA\'s Solar Dynamics Observatory in the channel you pick. Tap to change the channel.',
    size: { min: [2, 2], def: [5, 3], max: [12, 6] },
    props: [{ key: 'band', label: 'Channel', type: 'select', default: '0171', options: Object.entries(SUN_BANDS).map(([k, v]) => [k, `${v.name} · ${v.what}`]) }],
    render(c, ctx) {
      const { tile } = ctx;
      c.classList.add('w-sp-sun');
      const d = dims(tile);
      const { p, save } = persisted(ctx, 'sun');
      const band = SUN_BANDS[p.band] ? p.band : '0171';
      const info = SUN_BANDS[band];
      const sample = () => ({ ok: true, band, image: '', url: '' });
      withData(c, ctx, 'sp_sun', { band }, sample, (f, isSample) => {
        const keys = Object.keys(SUN_BANDS);
        const nextBand = keys[(keys.indexOf(band) + 1) % keys.length];
        const side = d.IW - (d.IH - headPx(d)) > 160;
        top(c, 'THE SUN NOW', side ? '' : info.name, isSample);
        const body = add(h('div', `sp-sun-body${side ? ' sp-wide' : ''}`));
        const pic = button('sp-sun-pic', null, () => save({ band: nextBand }));
        if (!side) { const sz = `${Math.floor(Math.min(d.IW, d.IH - headPx(d)))}px`; pic.style.width = sz; pic.style.height = sz; pic.style.alignSelf = 'center'; }
        pic.style.setProperty('--tint', info.tint);
        if (f.image) {
          const img = h('img', 'sp-sun-img');
          img.setAttribute('src', f.image);
          img.setAttribute('alt', `The Sun, ${info.name}`);
          add(pic, img);
        } else add(pic, h('div', 'sp-sun-fake'));
        add(body, pic);
        if (side) {
          const chips = d.IH > 260 ? add(h('div', 'sp-chips'), ...keys.slice(0, d.IW > 900 ? 8 : 4).map((k) => button(`sp-chipb${k === band ? ' on' : ''}`, SUN_BANDS[k].name.replace(/^AIA /, ''), () => save({ band: k })))) : null;
          add(body, add(h('div', 'sp-sun-side'), h('div', 'sp-sun-name', info.name), h('div', 'sp-sun-what', info.what),
            info.temp ? stat('PLASMA', info.temp) : null, chips, h('div', 'sp-sun-cr dim', 'NASA / SDO · tap for the next channel')));
        }
        add(c, body);
      }, 2);
    },
  });

  // ============================================================ the rest

  // A rough size from the absolute magnitude, for albedos 0.25 and 0.05.
  function sizeOf(hmag, diameterKm) {
    if (finite(diameterKm) && diameterKm > 0) return { lo: diameterKm * 1000, hi: diameterKm * 1000 };
    if (!finite(hmag)) return null;
    const dm = (p) => (1329 / Math.sqrt(p)) * 10 ** (-hmag / 5) * 1000;
    return { lo: dm(0.25), hi: dm(0.05) };
  }
  const metres = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`);
  const sizeText = (sz) => (!sz ? '—' : sz.lo === sz.hi ? metres(sz.lo) : `${metres(sz.lo)}–${metres(sz.hi)}`.replace(/ m–(\d+) m$/, '–$1 m'));
  // Something the size of… for the hero line.
  function likeOf(m) {
    if (!finite(m)) return '';
    if (m < 8) return 'a car';
    if (m < 20) return 'a bus';
    if (m < 45) return 'a house';
    if (m < 120) return 'a football pitch';
    if (m < 350) return 'a stadium';
    return 'a mountain';
  }
  const SAMPLE_NEO = () => {
    const now = Date.now();
    return { ok: true, days: 14, ld: 20, items: [
      ['2026 XB2', 1.3, 0.42, 12.4, 26.9], ['2026 WT5', 3.6, 1.6, 8.1, 25.1], ['2026 XC4', 4.2, 2.4, 17.5, 27.6], ['2019 YB4', 6.9, 3.9, 6.6, 23.2],
      ['2026 XE1', 8.8, 5.1, 21.0, 28.3], ['2026 WN6', 11.7, 7.3, 10.4, 24.4], ['2003 UV11', 15.2, 9.8, 14.7, 19.4], ['2026 XA3', 18.9, 12.2, 9.3, 26.2],
    ].map(([name, ld, days, v, hm]) => ({ name, des: name, ld, km: ld * 384400, at: now + days * 864e5, v, h: hm, diameter: null })) };
  };

  W.define({
    id: 'sp-asteroids', name: 'Asteroid flybys', category: 'space', icon: 'fa-solid fa-circle-dot',
    desc: 'Asteroids passing close to the Earth in the coming days, from JPL: when, how close in Moon distances, how fast and roughly how big.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [
      { key: 'days', label: 'Days ahead', type: 'select', default: '14', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days']] },
      { key: 'ld', label: 'Closer than', type: 'select', default: '20', options: [['5', '5 lunar distances'], ['10', '10 lunar distances'], ['20', '20 lunar distances'], ['50', '50 lunar distances']] },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-asteroids');
      const d = dims(tile);
      const params = { days: Number(p.days) || 14, ld: Number(p.ld) || 20 };
      withData(c, ctx, 'sp_neo', params, SAMPLE_NEO, (f, sample) => {
        const now = Date.now();
        const items = (f.items || []).filter((x) => x.at > now - 6 * 3600e3);
        top(c, 'ASTEROID FLYBYS', `${items.length} IN ${params.days} DAYS`, sample);
        if (!items.length) return none(c, 'Nothing close this time', `No known asteroid comes within ${params.ld} lunar distances in the next ${params.days} days.`);
        const near = items.reduce((a, b) => (b.ld < a.ld ? b : a));
        const wide = d.ratio > 2.2;
        const body = add(h('div', `sp-ne-body${wide ? ' sp-wide' : ''}`));
        // The distance diagram: Earth on the left, the Moon's orbit, each rock.
        if (d.IH > 150 || wide) {
          const dia = add(h('div', 'sp-ne-dia'));
          const maxLd = Math.max(params.ld, ...items.map((x) => x.ld));
          const pos = (ld) => `${(Math.sqrt(ld / maxLd) * 92 + 4).toFixed(2)}%`;
          add(dia, h('span', 'sp-ne-earth'));
          const moon = h('span', 'sp-ne-moon');
          moon.style.left = pos(1);
          const ml = h('span', 'sp-ne-ml', 'MOON');
          ml.style.left = pos(1);
          add(dia, moon, ml);
          items.slice(0, 30).forEach((x, i) => {
            const r = h('span', `sp-ne-rock${x === near ? ' on' : ''}`);
            r.style.left = pos(x.ld);
            r.style.top = `${18 + ((i * 37) % 64)}%`;
            dia.append(r);
          });
          add(body, dia);
        }
        const sz = sizeOf(near.h, near.diameter);
        const mid = sz ? Math.sqrt(sz.lo * sz.hi) : NaN;
        const hero = add(h('div', 'sp-hero'), h('div', 'sp-hero-k', `CLOSEST · ${when(near.at, now).toUpperCase()}`),
          add(h('div', 'sp-hero-v'), h('span', null, near.ld < 10 ? near.ld.toFixed(1) : num(near.ld)), h('span', 'sp-unit', 'lunar distances')),
          h('div', 'sp-hero-s', `${near.name} · ${num(near.km)} km · ${near.v.toFixed(1)} km/s${sz ? ` · ${sizeText(sz)}, about ${likeOf(mid)}` : ''}`));
        const n = Math.min(items.length, rowsFit(d.IH - headPx(d) - (wide ? 150 : 160), 42));
        if (d.IH > 260 || (wide && d.IH > 150)) {
          const l = list('sp-ne-list', n);
          // Columns that fit: the row type follows the row height, so count in ems.
          const fpx = clamp(((d.IH - headPx(d) - (wide ? 150 : 160)) / Math.max(1, n)) * 0.36, 12, 24);
          const ems = ((wide ? d.IW * 0.56 - 20 : d.IW)) / fpx;
          for (const x of items.slice(0, n)) {
            add(l, add(h('div', `sp-row${x === near ? ' on' : ''}`), h('span', 'sp-c-date', `${dayMon(x.at)} ${hhmm(x.at)}`), h('span', 'sp-c-name', x.name),
              h('span', 'sp-c-num', `${x.ld.toFixed(1)} LD`), ems > 26 ? h('span', 'sp-c-v', `${x.v.toFixed(1)} km/s`) : null,
              ems > 34 ? h('span', 'sp-c-size', sizeText(sizeOf(x.h, x.diameter))) : null));
          }
          add(body, add(h('div', 'sp-ne-right'), hero, l));
        } else add(body, hero);
        add(c, body);
      });
    },
  });

  W.define({
    id: 'sp-mars', name: 'Mars rover', category: 'space', icon: 'fa-solid fa-shuttle-space',
    desc: 'The newest picture NASA\'s Perseverance rover sent back from Jezero crater, with the sol, the camera and when it was taken.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [{ key: 'open', label: 'Tap opens the picture page', type: 'bool', default: true }],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-sp-mars');
      const d = dims(tile);
      const open = opener(ctx);
      const sample = () => ({ ok: true, image: '', sol: 2064, camera: 'Navigation camera', taken: Date.now() - 30 * 3600e3, total: 579974, credit: 'NASA/JPL-Caltech', url: '' });
      withData(c, ctx, 'sp_mars', {}, sample, (f, isSample) => {
        top(c, 'MARS · PERSEVERANCE', d.IW > 420 ? 'JEZERO CRATER' : '', isSample);
        const pic = p.open && f.url ? button('sp-mars-pic tap', null, () => open(f.url)) : h('div', 'sp-mars-pic');
        if (f.image) {
          const img = h('img', 'sp-mars-img');
          img.setAttribute('src', f.image);
          img.setAttribute('alt', `Mars, sol ${f.sol}`);
          add(pic, img);
        } else add(pic, h('div', 'sp-mars-fake'));
        const side = d.ratio > 2.6;
        const cap = add(h('div', `sp-mars-cap${side ? ' sp-side' : ''}`),
          add(h('div', 'sp-mars-sol'), h('span', 'sp-unit', 'SOL'), h('span', null, num(f.sol))),
          h('div', 'sp-mars-cam', f.camera || ''),
          h('div', 'sp-mars-when dim', f.taken ? `${dayMon(f.taken)} · ${K.agoText(f.taken)} ago`.replace('now ago', 'just now') : ''));
        if (side && d.IH > 200) add(cap, stat('PICTURES SO FAR', compact(f.total || 0)), h('div', 'sp-mars-cr dim', 'NASA/JPL-Caltech · Perseverance'));
        c.classList.add(side ? 'sp-wide' : 'sp-over');
        add(c, add(h('div', 'sp-mars-body'), pic, cap));
      }, 2);
    },
  });

  const SAMPLE_EXO = () => ({ ok: true, total: 6153, byYear: Array.from({ length: 35 }, (_, i) => [1992 + i, Math.round([2, 1, 1, 6, 1, 6, 13, 16, 12, 29, 22, 27, 36, 32, 52, 62, 87, 93, 141, 144, 128, 872, 155, 1503, 152, 308, 194, 234, 564, 367, 323, 260, 246, 210, 120][i] || 50)]),
    methods: [['Transit', 4400], ['Radial Velocity', 1150], ['Microlensing', 250], ['Imaging', 85], ['Transit Timing Variations', 35]],
    latest: [{ name: 'TOI-7550 b', host: 'TOI-7550', method: 'Transit', radius: 2.9, mass: 8.75, period: 4.98, dist: 103.4, pub: '2026-08' }, { name: 'TOI-2158 c', host: 'TOI-2158', method: 'Radial Velocity', radius: 13.5, mass: 515, period: 414.5, dist: 198.5, pub: '2026-09' }] });

  W.define({
    id: 'sp-exoplanets', name: 'Exoplanets', category: 'space', icon: 'fa-solid fa-globe',
    desc: 'How many planets around other stars are confirmed, discoveries year by year, how they were found, and the latest additions.',
    size: { min: [2, 2], def: [6, 3], max: [16, 6] },
    props: [],
    render(c, ctx) {
      const { tile } = ctx;
      c.classList.add('w-sp-exoplanets');
      const d = dims(tile);
      withData(c, ctx, 'sp_exoplanets', {}, SAMPLE_EXO, (f, sample) => {
        const yr = new Date().getFullYear();
        const thisYear = (f.byYear.find(([y]) => y === yr) || [0, 0])[1];
        top(c, 'EXOPLANETS', `${num(thisYear)} IN ${yr}`, sample);
        const wide = d.ratio > 2.2;
        const body = add(h('div', `sp-ex-body${wide ? ' sp-wide' : ''}`));
        const hero = add(h('div', 'sp-ex-hero'), h('div', 'sp-ex-n', num(f.total)), h('div', 'sp-ex-l', 'confirmed planets'));
        if (d.IH > 200 && f.methods && f.methods.length) {
          const tot = f.methods.reduce((s, [, n]) => s + n, 0) || 1;
          const mb = add(h('div', 'sp-ex-methods'));
          const m4 = f.methods.slice(0, 4);
          for (const [nm, n] of m4) {
            const seg = h('span', 'sp-ex-seg');
            seg.style.flex = String(Math.max(n / tot, 0.02));
            mb.append(seg);
          }
          add(hero, mb, add(h('div', 'sp-ex-mlab'), ...m4.slice(0, d.IW > 700 ? 4 : 2).map(([nm, n]) => h('span', null, `${nm.replace('Radial Velocity', 'Radial velocity')} ${Math.round((n / tot) * 100)}%`))));
        }
        add(body, hero);
        if ((d.IW > 300 || d.IH > 400) && (d.IH > 150 || wide)) {
          const chart = add(h('div', 'sp-ex-chart'));
          const ys = f.byYear.filter(([y]) => y >= 1995);
          const mx = Math.max(...ys.map(([, n]) => n), 1);
          const bars = add(h('div', 'sp-ex-bars'));
          for (const [y, n] of ys) {
            const b = h('span', `sp-ex-bar${y === yr ? ' on' : ''}`);
            b.style.height = `${Math.max(1.5, Math.sqrt(n / mx) * 100)}%`;
            b.title = `${y}: ${n}`;
            bars.append(b);
          }
          const axis = add(h('div', 'sp-axis'), h('span', null, String(ys[0] ? ys[0][0] : '')), h('span', null, 'per year (√ scale)'), h('span', null, String(ys.length ? ys[ys.length - 1][0] : '')));
          add(chart, bars, axis);
          const latest = f.latest || [];
          if (d.IH > 300 && latest.length) {
            const n = Math.min(latest.length, rowsFit((d.IH - headPx(d)) * 0.4, 42));
            const l = list('sp-ex-list', n);
            for (const x of latest.slice(0, n)) {
              add(l, add(h('div', 'sp-row'), h('span', 'sp-c-name', x.name), h('span', 'sp-c-where', x.method),
                d.IW > 640 ? h('span', 'sp-c-num', finite(x.radius) ? `${x.radius.toFixed(1)} R⊕` : '—') : null,
                d.IW > 800 ? h('span', 'sp-c-v', finite(x.dist) ? `${num(x.dist * 3.2616)} ly` : '—') : null));
            }
            add(chart, l);
          }
          add(body, chart);
        }
        add(c, body);
      });
    },
  });

  // ---------------------------------------------------------- the elements
  const dayIndex = (now) => Math.floor((dayStart(now) - Date.UTC(2026, 0, 1)) / 864e5);

  W.define({
    id: 'sp-element', name: 'Element of the day', category: 'space', icon: 'fa-solid fa-atom',
    desc: 'A chemical element each day: symbol, atomic number and weight, family, electron shells and configuration. Large tiles show the whole table.',
    size: { min: [2, 2], def: [5, 3], max: [16, 6] },
    props: [{ key: 'z', label: 'Pin one element (atomic number, 0 for the daily one)', type: 'number', default: 0, min: 0, max: 118 }],
    render(c, ctx) {
      const { tile, props: p0 } = ctx;
      c.classList.add('w-sp-element');
      const d = dims(tile);
      const st = state(`sp-el:${tile ? tile.id : ''}`, { off: 0, at: 0 });
      if (Date.now() - st.at > 120000) st.off = 0;
      const now = Date.now();
      const pinned = Math.round(Number(p0.z)) || 0;
      const base = pinned >= 1 && pinned <= 118 ? pinned - 1 : ((dayIndex(now) * 47) % 118 + 118) % 118;
      const el = ELEMENTS[(((base + st.off) % 118) + 118) % 118];
      const cfg = configOf(el.z);
      const step = (k) => { st.off += k; st.at = Date.now(); if (ctx.rerender) ctx.rerender(); };
      top(c, pinned ? 'ELEMENT' : st.off ? 'ELEMENTS' : d.IW > 330 ? 'ELEMENT OF THE DAY' : 'ELEMENT', d.IW > 260 ? `${el.z} / 118` : '');
      const bigTable = d.IW > 1200 && d.IH > 150;
      const tableText = d.IH > 250;
      const body = add(h('div', `sp-el-body sp-f-${el.fam}${d.ratio > 1.9 ? ' sp-wide' : ''}${bigTable ? ' sp-table' : ''}`));
      const card = add(button(`sp-el-card sp-f-${el.fam}`, null, () => step(1)),
        h('div', 'sp-el-z', String(el.z)), h('div', 'sp-el-sym', el.sym), h('div', 'sp-el-name', el.name), h('div', 'sp-el-mass', el.mass));
      add(body, card);
      if (d.IW <= 330) { card.style.height = `${Math.floor(Math.min(d.IW, d.IH - headPx(d)))}px`; card.style.alignSelf = 'center'; }
      if (d.IW > 330) {
        const info = add(h('div', 'sp-el-info'), h('div', 'sp-el-fam', FAMILY[el.fam]),
          add(h('div', 'sp-el-facts'), stat('PHASE', phaseOf(el.z), null, 'sp-word'), stat('SHELLS', cfg.shells.join(' · '), null, 'sp-word'),
            d.IH > 200 || d.IW > 700 ? stat('CONFIG', cfg.text || '1s¹', null, 'sp-word sp-cfg') : null));
        if (!bigTable && d.IH > 200 && d.IW > 560 && d.ratio > 2.4) {
          // A Bohr diagram of the shells.
          const s = svg('svg', { class: 'sp-bohr', viewBox: '-100 -100 200 200' });
          s.append(svg('circle', { r: 9, class: 'sp-bohr-n' }));
          const nSh = cfg.shells.length;
          cfg.shells.forEach((cnt, i) => {
            const r = 22 + (i * 72) / Math.max(1, nSh - 1 || 1);
            s.append(svg('circle', { r: r.toFixed(1), class: 'sp-bohr-o' }));
            for (let k = 0; k < cnt; k++) {
              const a = (k / cnt) * 2 * Math.PI + i * 0.4;
              s.append(svg('circle', { cx: (r * Math.cos(a)).toFixed(1), cy: (r * Math.sin(a)).toFixed(1), r: 2.6, class: 'sp-bohr-e' }));
            }
          });
          add(body, info, add(h('div', 'sp-bohr-box'), s));
        } else add(body, info);
        add(info, add(h('div', 'sp-el-nav'), button('sp-chipb', '‹ Prev', () => step(-1)), button('sp-chipb', 'Next ›', () => step(1))));
      }
      if (bigTable) {
        const tb = add(h('div', 'sp-ptable'));
        tb.style.maxWidth = `${Math.round((d.IH - headPx(d)) * 2.1)}px`;
        for (const e of ELEMENTS) {
          const [r, col] = cellOf(e.z);
          const cell = h('span', `sp-pt sp-f-${e.fam}${e.z === el.z ? ' on' : ''}`, tableText || e.z === el.z ? e.sym : '');
          cell.style.gridRow = String(r >= 8 ? r + 1 : r);
          cell.style.gridColumn = String(col);
          tb.append(cell);
        }
        add(body, tb);
      }
      add(c, body);
    },
  });

  W.define({
    id: 'sp-constants', name: 'Physical constants', category: 'space', icon: 'fa-solid fa-square-root-variable',
    desc: 'The constants of nature with their exact or best-known values and units, one at a time or as a reference card. Tap for the next.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [{ key: 'every', label: 'Change every', type: 'select', default: '60', options: [['1', 'minute'], ['60', 'hour'], ['1440', 'day'], ['0', 'never (tap)']] }],
    render(c, ctx) {
      const { tile, props: p } = ctx;
      c.classList.add('w-sp-constants');
      const d = dims(tile);
      const st = state(`sp-k:${tile ? tile.id : ''}`, { off: 0 });
      const every = Number(p.every) || 0;
      const base = every ? Math.floor(Date.now() / (every * 60000)) : 0;
      const i0 = (((base + st.off) % CONSTANTS.length) + CONSTANTS.length) % CONSTANTS.length;
      const step = () => { st.off++; if (ctx.rerender) ctx.rerender(); };
      const side = d.ratio > 3.6 && d.IW > 1000;
      const cols = side ? (d.IW > 2000 ? 2 : 1) : d.IW > 1100 ? 3 : d.IW > 700 ? 2 : 1;
      const perCol = side ? rowsFit(d.IH - headPx(d), 34) : d.IH > 260 ? rowsFit(d.IH - headPx(d) - (d.IH > 400 ? 150 : 110), 34) : 0;
      top(c, 'PHYSICAL CONSTANTS', `${i0 + 1} / ${CONSTANTS.length}`);
      const k = CONSTANTS[i0];
      const body = add(h('div', `sp-k-body${side ? ' sp-wide' : ''}`));
      const hero = add(button('sp-k-hero', null, step), add(h('div', 'sp-k-top'), h('span', 'sp-k-sym', k.sym), h('span', 'sp-k-name', k.name),
        k.exact ? h('span', 'sp-badge on', 'EXACT') : null),
      add(h('div', 'sp-k-val'), h('span', null, sciFull(k.v)), h('span', 'sp-unit', k.unit)),
      d.IH > 170 ? h('div', 'sp-k-note', k.note) : null);
      add(body, hero);
      if (perCol > 0) {
        const n = Math.min(CONSTANTS.length - 1, perCol * cols);
        const l = list(`sp-k-list${cols > 1 ? ` sp-${cols}col` : ''}`, Math.ceil(n / cols));
        for (let j = 1; j <= n; j++) {
          const x = CONSTANTS[(i0 + j) % CONSTANTS.length];
          add(l, add(h('div', 'sp-row'), h('span', 'sp-k-s', x.sym), h('span', 'sp-c-name', x.name), h('span', 'sp-c-num', sci(x.v, 4)), h('span', 'sp-c-unit', x.unit)));
        }
        add(body, l);
      }
      add(c, body);
    },
  });

  // A constant with all the digits it is known to: 299,792,458 or 6.62607015 × 10⁻³⁴.
  function sciFull(v) {
    if (Number.isInteger(v) && Math.abs(v) < 1e12) return num(v);
    const [m, e] = v.toExponential().split('e');
    const ex = Number(e);
    if (ex >= -2 && ex <= 4) return String(v);
    return `${m} × 10${String(ex).split('').map((ch) => SUP[ch]).join('')}`;
  }

  // ------------------------------------------------------ light and Voyager
  function lightTargets(now) {
    return cached(`light|${Math.floor(now / 6e4)}`, () => {
      const km = (au) => au * AU_KM;
      const out = [
        { name: 'Moon', km: moonPos(now).dist },
        { name: 'Sun', km: km(sunPos(now).r) },
        ...['venus', 'mars', 'jupiter', 'saturn', 'neptune'].map((id) => ({ name: PLANET[id].name, km: km(planetPos(id, now).dist), color: PLANET[id].color })),
        { name: 'Voyager 1', km: km(voyagerAt(VOYAGERS[0], now).earthAu) },
        { name: 'Proxima Centauri', km: 4.2465 * 9.4607e12 },
        { name: 'Sirius', km: 8.6 * 9.4607e12 },
        { name: 'Betelgeuse', km: 548 * 9.4607e12 },
        { name: 'Galactic centre', km: 26670 * 9.4607e12 },
        { name: 'Andromeda galaxy', km: 2.5e6 * 9.4607e12 },
      ];
      return out.map((x) => ({ ...x, sec: x.km / C_KMS }));
    });
  }
  function lightText(sec) {
    if (sec < 60) return `${sec.toFixed(sec < 10 ? 2 : 1)} s`;
    if (sec < 3600) return `${Math.floor(sec / 60)}m ${pad2(Math.round(sec % 60) % 60)}s`;
    if (sec < 86400 * 2) return `${Math.floor(sec / 3600)}h ${pad2(Math.round((sec % 3600) / 60) % 60)}m`;
    const yrs = sec / (365.25 * 86400);
    if (yrs < 1) return `${Math.round(sec / 86400)} days`;
    return `${compact(yrs, yrs < 10 ? 1 : 0)} years`;
  }

  W.define({
    id: 'sp-light-time', name: 'Light travel time', category: 'space', icon: 'fa-solid fa-bolt',
    desc: 'How long light takes to reach us from the Moon, the Sun, the planets today, Voyager 1, nearby stars and other galaxies.',
    size: { min: [3, 2], def: [7, 3], max: [16, 6] },
    props: [],
    render(c, { tile }) {
      c.classList.add('w-sp-light-time');
      const d = dims(tile);
      const now = Date.now();
      const T = lightTargets(now);
      top(c, 'LIGHT TRAVEL TIME', 'TODAY');
      const body = add(h('div', 'sp-lt-body'));
      const lmin = Math.log10(0.9), lmax = Math.log10(T[T.length - 1].sec * 1.4);
      const at = (sec) => ((Math.log10(sec) - lmin) / (lmax - lmin)) * 100;
      // A log ruler with every target on it.
      const ruler = add(h('div', 'sp-lt-ruler'), h('span', 'sp-lt-line'));
      const marks = [[1, '1 s'], [60, '1 min'], [3600, '1 h'], [86400, '1 day'], [31557600, '1 yr'], [31557600e3, '1 000 yr'], [31557600e6, '1 Myr']];
      for (const [sec, lab] of marks) {
        const m = h('span', 'sp-lt-mark', d.IW > 600 ? lab : '');
        m.style.left = `${at(sec)}%`;
        ruler.append(m);
      }
      T.forEach((x, i) => {
        const dot = h('span', `sp-lt-dot${i % 2 ? ' sp-lo' : ''}`);
        dot.style.left = `${at(x.sec)}%`;
        if (x.color) dot.style.setProperty('--pc', x.color);
        ruler.append(dot);
      });
      add(body, ruler);
      const rowsH = d.IH - headPx(d) - 52;
      const cols = d.IW > 1100 ? 3 : d.IW > 640 ? 2 : 1;
      const per = rowsFit(rowsH, 42);
      const n = Math.min(T.length, per * cols);
      const pick = n >= T.length ? T : [T[0], T[1], T[3], T[7], T[8], T[10], T[11], T[12]].slice(0, n);
      const l = list(`sp-lt-list${cols > 1 ? ` sp-${cols}col` : ''}`, Math.ceil(pick.length / cols));
      for (const x of pick) add(l, add(h('div', 'sp-row'), h('span', 'sp-c-name', x.name), h('span', 'sp-c-num', lightText(x.sec))));
      add(body, l);
      add(c, body);
    },
  });

  W.define({
    id: 'sp-voyager', name: 'Voyagers', category: 'space', icon: 'fa-solid fa-satellite-dish',
    desc: 'How far Voyager 1 and 2 are from the Sun and from us right now, how long their signals take, and how fast they leave.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'units', label: 'Distance in', type: 'select', default: 'km', options: [['km', 'kilometres'], ['mi', 'miles'], ['au', 'astronomical units']] }],
    render(c, { tile, props: p }) {
      c.classList.add('w-sp-voyager');
      const d = dims(tile);
      const now = Date.now();
      top(c, 'VOYAGERS', 'LIVE ESTIMATE');
      const wide = d.ratio > 2.4;
      const compact = d.IH < 230 && !wide;
      const body = add(h('div', `sp-vy-body${wide ? ' sp-wide' : ''}`));
      const dist = (au) => (p.units === 'au' ? `${au.toFixed(3)}` : num(au * AU_KM * (p.units === 'mi' ? 0.621371 : 1)));
      const unit = p.units === 'au' ? 'AU' : p.units === 'mi' ? 'mi' : 'km';
      const V = VOYAGERS.map((v) => ({ v, at: voyagerAt(v, now) }));
      for (const { v, at } of V) {
        const yrs = (now - v.launch) / (365.25 * 864e5);
        add(body, add(h('div', 'sp-vy-card'),
          add(h('div', 'sp-vy-name'), h('span', null, v.name), h('span', 'dim', compact ? `signal ${lightText(at.lightH * 3600)}` : d.IW > 520 ? `from the Sun · ${Math.floor(yrs)} years out` : 'from the Sun')),
          add(h('div', 'sp-vy-dist'), h('span', null, dist(at.au)), h('span', 'sp-unit', unit)),
          compact ? null : add(h('div', 'sp-vy-facts'), stat('FROM EARTH', `${at.earthAu.toFixed(1)}`, 'AU'), stat('SIGNAL', lightText(at.lightH * 3600)),
            d.IW > 700 || d.IH > 260 ? stat('SPEED', v.kms.toFixed(1), 'km/s') : null,
            d.IW > 1100 ? stat('INTERSTELLAR', String(new Date(v.helio).getUTCFullYear())) : null)));
      }
      if (d.IH > 200) {
        // Scale: the planets to Neptune, the heliopause and both Voyagers.
        const mx = Math.max(...V.map((x) => x.at.au)) * 1.06;
        const sc = add(h('div', 'sp-vy-scale'), h('span', 'sp-vy-line'));
        const put = (au, cls, lab) => { const m = h('span', cls, lab || ''); m.style.left = `${(au / mx) * 100}%`; sc.append(m); };
        put(0, 'sp-vy-sun');
        for (const [au, nm] of [[5.2, 'J'], [9.5, 'S'], [19.2, 'U'], [30.1, 'N']]) put(au, 'sp-vy-pl', nm);
        put(121, 'sp-vy-hp', 'heliopause');
        for (const { v, at } of V) put(at.au, 'sp-vy-v', v.id === 'v1' ? 'V1' : 'V2');
        add(body, sc);
      }
      add(c, body);
    },
  });

  // Pure helpers for the tests and for other widget files.
  W.space = { sunPos, moonPos, moonPhase, nextPhase, planetPos, altAz, gmst, riseSet, tonight, orbitOf, satAt, lookAngles, sunlit, passes,
    configOf, cellOf, ELEMENTS, CONSTANTS, ECLIPSES, SHOWERS, showerList, voyagerAt, VOYAGERS, isLand, magLat, kpNeeded, sci, dayLengths, skyData, sizeOf };
})(typeof window !== 'undefined' ? window : globalThis);
