'use strict';
// The Space & science widgets (renderer/widgets-space.js) and their feeds
// (feeds-space.js): unique ids and complete metadata, scoped CSS with no type
// under 12 px, the astronomy against known events, and every widget rendering
// without throwing at its smallest, default and largest size and both
// extreme shapes, in the editor's preview and on the panel, with data, while
// waiting, after a failure and with no feeds, and when each of its buttons is
// pressed. A tiny fake DOM stands in for the browser. The feed checks refuse
// bad input before any request, so nothing here needs a network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-space.js';
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

// ------------------------------------------------------------------ fake DOM

function makeStyle() {
  const st = {};
  Object.defineProperty(st, 'setProperty', { value(k, v) { st[k] = String(v); }, enumerable: false });
  Object.defineProperty(st, 'getPropertyValue', { value(k) { return st[k] || ''; }, enumerable: false });
  return st;
}
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attributes = {};
    this.style = makeStyle();
    this.dataset = {};
    this.listeners = {};
    this.className = '';
    this.parentNode = null;
    this._text = '';
  }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      add(...c) { self.className = [...new Set([...list(), ...c.filter(Boolean)])].join(' '); },
      remove(...c) { self.className = list().filter((x) => !c.includes(x)).join(' '); },
      toggle(c, on) { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want) this.add(c); else this.remove(c); return want; },
      contains(c) { return list().includes(c); },
    };
  }
  get isConnected() { return false; }
  set textContent(v) { this.children = []; this._text = v === null || v === undefined ? '' : String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  append(...kids) {
    for (let k of kids) {
      if (k === null || k === undefined) continue;
      if (typeof k === 'string') { const t = new FakeEl('#text'); t._text = k; k = t; }
      assert.ok(k instanceof FakeEl, `append() got ${typeof k}`);
      k.parentNode = this;
      this.children.push(k);
    }
  }
  appendChild(k) { this.append(k); return k; }
  prepend(...kids) { const old = this.children; this.children = []; this.append(...kids); this.children.push(...old); }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = String(v); }
  getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatchEvent(ev) { for (const fn of this.listeners[ev.type] || []) fn(ev); return true; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 20, right: 200, bottom: 20 }; }
  setPointerCapture() {}
  walk(fn) { fn(this); for (const c of this.children) c.walk(fn); }
  querySelectorAll(sel) {
    const cls = sel.replace(/^\./, '');
    const out = [];
    this.walk((e) => { if (e !== this && e.className.split(/\s+/).includes(cls)) out.push(e); });
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
const document = {
  createElement: (t) => new FakeEl(t),
  createElementNS: (_ns, t) => new FakeEl(t),
  createTextNode: (t) => { const e = new FakeEl('#text'); e._text = String(t); return e; },
  addEventListener() {}, documentElement: new FakeEl('html'), body: new FakeEl('body'),
};
const unref = (t) => { if (t && t.unref) t.unref(); return t; };
const ctx = {
  console, Date, Math, Intl, JSON, Promise, Uint32Array, TextEncoder, document,
  setTimeout: (f, ms) => unref(setTimeout(f, ms)), clearTimeout,
  setInterval: (f, ms) => unref(setInterval(f, ms)), clearInterval,
  Event: class { constructor(type) { this.type = type; } },
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = (o || {}).detail; } },
  performance: { now: () => Number(process.hrtime.bigint() / 1000n) / 1000 },
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// ------------------------------------------------------------ the registry

const run = (f) => vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
run('palette.js');
run('widget-kit.js');
const W = ctx.EdgeWidgets;
const defined = new Map();
let current = '';
const define = W.define;
W.define = (d) => { defined.set(d.id, [...(defined.get(d.id) || []), current]); return define(d); };

// Every widgets-*.js the dashboard loads (so ids are checked against them),
// then this file if the dashboard does not load it yet, then stage.js.
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/<script src="(widgets-[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
if (!files.includes(MINE)) { console.warn(`widgets-space: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-space: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-space: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const A = W.space;
let n = 0;

// ------------------------------------------------------------- metadata

assert.ok(W.CATEGORIES.some((c) => c.id === 'space' && c.label === 'Space & science' && c.icon === 'fa-solid fa-satellite'), 'space category');
assert.ok(mine.length >= 16, `at least 16 widgets (${mine.length})`);
for (const id of mine) assert.strictEqual(R[id].category, 'space', `${id}: in space`);
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'sensor'];
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here (also in: ${defined.get(id)})`);
  assert.ok(/^sp-[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case sp- id`);
  assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 200, `${id}: desc (${d.desc.length})`);
  assert.ok(/^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
  const { min, def, max } = d.size;
  for (const k of [0, 1]) {
    assert.ok(min[k] >= 1 && min[k] <= def[k] && def[k] <= max[k], `${id}: size ${min} <= ${def} <= ${max}`);
    assert.ok(max[k] <= [16, 6][k], `${id}: fits a 16x6 page`);
  }
  const keys = new Set();
  for (const p of d.props) {
    assert.ok(p.key && !keys.has(p.key), `${id}: prop key ${p.key} unique`);
    keys.add(p.key);
    assert.ok(PROP_TYPES.includes(p.type), `${id}.${p.key}: type ${p.type}`);
    assert.ok(p.label, `${id}.${p.key}: label`);
    assert.ok('default' in p, `${id}.${p.key}: default`);
    if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default among options`);
    if (p.type === 'number' || p.type === 'range') assert.ok(p.default >= p.min && p.default <= p.max, `${id}.${p.key}: default within min..max`);
    if (p.type === 'bool') assert.strictEqual(typeof p.default, 'boolean', `${id}.${p.key}: bool default`);
  }
  n++;
}

// The CSS: each widget has rules, and every selector is scoped to them.
const css = fs.readFileSync(path.join(RENDERER, 'widgets-space.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(!css.includes('$ALL'), 'CSS placeholders expanded');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
const idsRe = mine.map((x) => x.replace(/-/g, '\\-')).join('|');
const one = new RegExp(`^\\.w-(${idsRe})(?![\\w-])`);
const isList = new RegExp(`^:is\\(((\\.w-(${idsRe}))(,\\s*)?)+\\)(?![\\w-])`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%)/.test(sel)) continue;
  // Split on top-level commas only (not inside :is()).
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  for (const part of parts) assert.ok(one.test(part.trim()) || isList.test(part.trim()), `CSS selector not scoped to a space widget: ${part.trim()}`);
}
n++;

// No text under 12 px: every font-size in the CSS has a floor of 12 px or more.
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const c = v.match(/^clamp\(\s*([\d.]+)px/);
  const mx = v.match(/^max\(\s*([\d.]+)px/);
  const px = v.match(/^([\d.]+)px$/);
  assert.ok((c && Number(c[1]) >= 12) || (mx && Number(mx[1]) >= 12) || (px && Number(px[1]) >= 12), `font-size with a 12 px floor: ${v}`);
}
n++;

// ---------------------------------------------------------- the astronomy

const iso = (t) => new Date(t).toISOString().slice(0, 16);
const mins = (a, b) => Math.abs(a - b) / 60000;
// Moon phases of December 2026 (USNO: new 9 Dec 00:52, full 24 Dec 01:28 UTC).
assert.ok(mins(A.nextPhase(Date.UTC(2026, 11, 1), 0), Date.UTC(2026, 11, 9, 0, 52)) < 10, `new moon ${iso(A.nextPhase(Date.UTC(2026, 11, 1), 0))}`);
assert.ok(mins(A.nextPhase(Date.UTC(2026, 11, 1), 180), Date.UTC(2026, 11, 24, 1, 28)) < 10, 'full moon');
// The total lunar eclipse of 3 March 2026 is a full Moon near 11:38 UTC.
assert.ok(mins(A.nextPhase(Date.UTC(2026, 1, 25), 180), Date.UTC(2026, 2, 3, 11, 38)) < 10, 'full moon of the March 2026 eclipse');
const ph = A.moonPhase(Date.UTC(2026, 11, 24, 1, 28));
assert.ok(ph.illum > 0.99, `full moon lit ${ph.illum}`);
n++;
// The Sun at the December solstice; planets at known elongations and oppositions.
assert.ok(Math.abs(A.sunPos(Date.UTC(2026, 11, 21, 20, 50)).dec + 23.44) < 0.02, 'solstice declination');
assert.ok(Math.abs(A.planetPos('venus', Date.UTC(2025, 0, 10)).elong - 47.2) < 0.5, 'Venus greatest elongation, Jan 2025');
assert.ok(A.planetPos('mars', Date.UTC(2025, 0, 16)).elong > 174, 'Mars opposition, Jan 2025');
assert.ok(A.planetPos('jupiter', Date.UTC(2026, 0, 10)).elong > 178, 'Jupiter opposition, Jan 2026');
assert.ok(A.planetPos('saturn', Date.UTC(2025, 8, 21)).elong > 176, 'Saturn opposition, Sep 2025');
n++;
// Sunrise and sunset in Bucharest on 11 Dec 2026 (05:41 and 14:35 UTC).
const rs = A.riseSet('sun', 44.43, 26.1, Date.UTC(2026, 11, 11), Date.UTC(2026, 11, 12), -0.833);
assert.ok(rs.rise.length === 1 && mins(rs.rise[0], Date.UTC(2026, 11, 11, 5, 41)) < 3, `sunrise ${rs.rise.map(iso)}`);
assert.ok(rs.set.length === 1 && mins(rs.set[0], Date.UTC(2026, 11, 11, 14, 35)) < 3, `sunset ${rs.set.map(iso)}`);
// Day length: longest at the June solstice, about 15 h 33 m in Bucharest; polar night in Tromsø in December.
const dl = A.dayLengths(44.43, 2026);
assert.strictEqual(dl.length, 365);
const longest = Math.max(...dl), shortest = Math.min(...dl);
assert.ok(Math.abs(longest - (15 + 33 / 60)) < 0.1 && Math.abs(shortest - (8 + 50 / 60)) < 0.1, `day lengths ${longest} ${shortest}`);
assert.ok(dl.indexOf(longest) > 165 && dl.indexOf(longest) < 178, 'longest day near the June solstice');
assert.ok(Math.min(...A.dayLengths(69.65, 2026)) === 0 && Math.max(...A.dayLengths(69.65, 2026)) === 24, 'polar night and midnight sun in Tromsø');
const arctic = A.tonight(78.2, 15.6, Date.UTC(2026, 11, 20, 12));
assert.ok(arctic.polar && !arctic.polarDay, 'polar night in Svalbard');
const lowLat = A.tonight(44.43, 26.1, Date.UTC(2026, 11, 11, 12));
assert.ok(!lowLat.polar && lowLat.dawn > lowLat.dusk && lowLat.astro.start > lowLat.dusk, 'an ordinary night in Bucharest');
n++;
// The ISS: an orbit at about 420 km, 92 minutes round, and passes found over three days.
const gp = { epoch: Date.UTC(2026, 11, 10, 22), n: 15.49835425, e: 0.0007179, i: 51.6306, raan: 142.7775, argp: 117.8172, M: 242.3545, ndot: 0.00007947 };
const o = A.orbitOf(gp);
const sat = A.satAt(o, Date.UTC(2026, 11, 11, 12));
assert.ok(sat.alt > 380 && sat.alt < 460 && Math.abs(sat.lat) <= 51.7, `ISS height ${sat.alt} lat ${sat.lat}`);
assert.ok(Math.abs(sat.v * 3600 - 27600) < 300, `ISS speed ${sat.v * 3600}`);
const P = A.passes(o, 44.43, 26.1, Date.UTC(2026, 11, 11, 12), 3);
assert.ok(P.length >= 6 && P.every((x) => x.max >= 10 && x.end > x.start && x.end - x.start < 15 * 60000), `passes ${P.length}`);
const look = A.lookAngles(sat, 44.43, 26.1, Date.UTC(2026, 11, 11, 12));
assert.ok(Number.isFinite(look.el) && look.az >= 0 && look.az < 360, 'look angles');
n++;
// Elements: electron configurations and periodic-table cells.
same(A.configOf(26).shells, [2, 8, 14, 2], 'iron shells');
same(A.configOf(79).shells, [2, 8, 18, 32, 18, 1], 'gold shells (an exception)');
assert.ok(A.configOf(26).text.startsWith('[Ar]'), A.configOf(26).text);
same([A.cellOf(1), A.cellOf(13), A.cellOf(57), A.cellOf(72), A.cellOf(118)], [[1, 1], [3, 13], [8, 3], [6, 4], [7, 18]], 'table cells');
assert.strictEqual(A.ELEMENTS.length, 118);
assert.ok(A.ELEMENTS.every((e, i) => e.z === i + 1 && e.sym && e.name), 'elements in order');
n++;
// Tables: eclipses 2026-2030 in time order, showers, constants.
assert.ok(A.ECLIPSES.length >= 20 && A.ECLIPSES.every((e, i) => i === 0 || e.at > A.ECLIPSES[i - 1].at), 'eclipses sorted');
assert.ok(A.ECLIPSES.some((e) => e.body === 'solar' && e.kind === 'total' && new Date(e.at).toISOString().startsWith('2026-08-12')), 'the total solar eclipse of 12 Aug 2026');
assert.ok(A.SHOWERS.some((s) => /Perseids/.test(s.name)) && A.showerList(Date.UTC(2026, 11, 11), 44.43, 26.1).length >= 3, 'showers');
const c = A.CONSTANTS.find((k) => /light/i.test(k.name) && k.v === 299792458);
assert.ok(c && c.exact, 'speed of light is exact');
assert.ok(!/NaN|undefined/.test(A.sci(6.62607015e-34)) && !/NaN|undefined/.test(A.sci(NaN)), 'sci formatting');
n++;
// Voyager 1 is about 24 light-hours out at the end of 2026; aurora rules of thumb.
const v1 = A.voyagerAt(A.VOYAGERS[0], Date.UTC(2026, 11, 11));
assert.ok(v1.au > 170 && v1.au < 176 && v1.lightH > 23 && v1.lightH < 25, `Voyager 1 ${v1.au} AU`);
assert.ok(A.kpNeeded(A.magLat(44.43, 26.1)) > 7 && A.kpNeeded(A.magLat(69.65, 18.96)) < 2, 'Kp needed: Bucharest high, Tromsø low');
assert.ok(A.isLand(48.8, 2.3) && !A.isLand(0, -140) && A.isLand(-25, 135), 'land mask');
n++;

// ------------------------------------------------------------ render smoke

const NOW = Date.now();
const H = 3600e3;
const FEED_ANSWERS = {
  sp_iss: () => ({ ok: true, at: NOW, source: 'CelesTrak', gp: { ...gp, epoch: NOW - 6 * H, name: 'ISS (ZARYA)', rev: 59923 } }),
  sp_crew: () => ({ ok: true, at: NOW, count: 10, expedition: 75, people: Array.from({ length: 10 }, (_, i) => ({
    name: `Astronaut ${i + 1}`, country: 'Somewhere', flag: ['us', 'ru', 'cn', ''][i % 4], agency: 'NASA', role: i ? 'Flight engineer' : 'Commander',
    craft: i < 7 ? 'Crew-13 Dragon' : 'Shenzhou 24', iss: i < 7, launched: NOW - (20 + i * 9) * 864e5, days: 20 + i * 9, url: i % 2 ? 'https://en.wikipedia.org/wiki/X' : '' })) }),
  sp_aurora: () => ({ ok: true, at: NOW, kp: Array.from({ length: 56 }, (_, i) => ({ t: NOW - 4 * 864e5 + i * 3 * H, kp: (i * 7 % 10) * 0.8, obs: i < 32, est: i === 32 })), chance: 12, oval: 58, ovationAt: NOW, wind: 512, bz: -6.5, bt: 9 }),
  sp_spacewx: () => ({ ok: true, at: NOW, now: { date: '2026-12-11', R: 1, S: 0, G: 2, rMinor: 40, rMajor: 5, sProb: 1 },
    days: [{ date: '2026-12-11', G: 2, rMinor: 40, rMajor: 5, sProb: 1 }, { date: '2026-12-12', G: 1, rMinor: 30, rMajor: 1, sProb: 1 }, { date: '2026-12-13', G: 0, rMinor: 25, rMajor: 1, sProb: 1 }],
    flux: Array.from({ length: 288 }, (_, i) => [NOW - 864e5 + i * 3e5, 1e-7 * (1 + (i % 50) / 5)]),
    flares: [{ cls: 'M1.2', at: NOW - 5 * H, flux: 1.2e-5 }, { cls: 'C3.4', at: NOW - 30 * H, flux: 3.4e-6 }, { cls: 'X1.0', at: NOW - 90 * H, flux: 1e-4 }],
    alerts: [{ at: NOW - H, text: 'ALERT: Geomagnetic K-index of 6' }, { at: NOW - 30 * H, text: 'WARNING: Proton event' }] }),
  sp_cycle: () => ({ ok: true, at: NOW, months: Array.from({ length: 227 }, (_, i) => ({ m: `${2008 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`, ssn: 80 + 70 * Math.sin(i / 20), smooth: i < 220 ? 80 + 60 * Math.sin(i / 20) : null, f107: 120 })),
    forecast: Array.from({ length: 40 }, (_, i) => ({ m: `${2026 + Math.floor((i + 11) / 12)}-${String((i + 11) % 12 + 1).padStart(2, '0')}`, ssn: 80 - i, lo: 70 - i, hi: 90 - i })) }),
  sp_sun: (p) => ({ ok: true, at: NOW, band: p.band, image: 'data:image/jpeg;base64,AAAA', url: 'https://sdo.gsfc.nasa.gov/data/' }),
  sp_neo: (p) => ({ ok: true, at: NOW, days: p.days, ld: p.ld, items: Array.from({ length: 24 }, (_, i) => ({ name: `2026 X${i}`, des: `2026 X${i}`, at: NOW + i * 9 * H, ld: 0.5 + i * 0.7, km: (0.5 + i * 0.7) * 384400, v: 4 + i, h: 24 + (i % 5), diameter: i % 6 ? null : 0.12 })) }),
  sp_mars: () => ({ ok: true, at: NOW, image: 'data:image/jpeg;base64,AAAA', sol: 2064, camera: 'Navigation camera', taken: NOW - 30 * H, total: 579974, credit: 'NASA/JPL-Caltech', url: 'https://mars.nasa.gov/x' }),
  sp_exoplanets: () => ({ ok: true, at: NOW, total: 6477, byYear: Array.from({ length: 34 }, (_, i) => [1992 + i, 1 + i * 9]),
    methods: [['Transit', 4800], ['Radial Velocity', 1206], ['Microlensing', 250], ['Imaging', 90], ['Other', 30]],
    latest: Array.from({ length: 12 }, (_, i) => ({ name: `TOI-${1000 + i} b`, host: `TOI-${1000 + i}`, year: 2026, method: 'Transit', radius: i % 3 ? 2.1 : null, mass: null, period: 4.2, dist: i % 4 ? 100 + i : null, pub: '2026-09' })) }),
};
const asked = new Set();
const feeds = {
  rich: (name, params) => { asked.add(name); assert.ok(FEED_ANSWERS[name], `unknown feed ${name}`); return FEED_ANSWERS[name](params || {}); },
  wait: () => null,
  fail: () => ({ ok: false, error: 'NOAA SWPC answered 503' }),
};
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
function renderOnce(def, size, props, feed, preview, acts, tid = `t-${def.id}`) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const extra = feed ? { feed, feedRetry: () => {}, feedMeta: () => null } : {};
  const c = {
    s: {}, extra, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); def.render(again, c); renders++; },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props).slice(0, 60)}`;
  assert.ok(card.className.includes(`w-${def.id}`) || /is-(waiting|failed)/.test(card.className), `${where}: card has w-${def.id}`);
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
  assert.ok(!/loading…/i.test(card.textContent), `${where}: no bare loading text`);
  return { card, c };
}
function pressAll(card, where) {
  const targets = [];
  card.walk((e) => { if ((e.listeners.click || []).length) targets.push(e); });
  for (const t of targets) {
    const ev = { type: 'click', timeStamp: 0, clientX: 10, clientY: 5, stopPropagation() {}, preventDefault() {} };
    try { t.dispatchEvent(ev); } catch (err) { throw new Error(`${where}: pressing "${t.textContent.slice(0, 30)}" threw ${err.stack}`); }
    presses++;
  }
}

const EXTRA_VARIANTS = {
  'sp-iss': [{ lat: -33.9, lon: 151.2 }, { lat: 'x', lon: 999 }],
  'sp-iss-passes': [{ lat: 78.2, lon: 15.6 }, { lat: -89, lon: 0 }],
  'sp-planets': [{ lat: 69.65, lon: 18.96 }, { lat: -33.9, lon: 151.2 }],
  'sp-sky': [{ lat: 0, lon: 0 }, { lat: -45, lon: 170 }],
  'sp-moon-month': [{ lat: -33.9, lon: 151.2 }],
  'sp-dark-sky': [{ lat: 69.65, lon: 18.96 }, { lat: 78.2, lon: 15.6 }, { lat: -77.8, lon: 166.7 }],
  'sp-day-length': [{ lat: 69.65, lon: 18.96 }, { lat: 0, lon: 0 }, { lat: -89.9, lon: 0 }],
  'sp-meteors': [{ lat: -33.9, lon: 151.2 }],
  'sp-eclipses': [{ lat: -33.9, lon: 151.2 }],
  'sp-aurora': [{ lat: 69.65, lon: 18.96 }],
  'sp-element': [{ z: 1 }, { z: 118 }, { z: 57 }, { z: 999 }, { z: 'x' }],
};

for (const id of mine) {
  const def = R[id];
  const variants = [{}];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  variants.push(...(EXTRA_VARIANTS[id] || []));
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  for (const size of sizes) {
    for (const props of variants) {
      for (const feed of [feeds.rich, feeds.wait, feeds.fail, null]) {
        for (const preview of [true, false]) {
          const acts = [];
          const { card } = renderOnce(def, size, props, feed, preview, acts);
          pressAll(card, `${id} ${size}`);
          if (preview) assert.ok(!acts.some(([k]) => k === 'props' || k === 'launch'), `${id}: acted in the preview`);
          for (const [k, p] of acts) {
            assert.ok(['props', 'launch'].includes(k), `${id}: acts only with props or launch (${k})`);
            if (k === 'launch') assert.ok(p.kind === 'url' && /^https:\/\//.test(p.target), `${id}: opens an https page`);
          }
        }
      }
    }
  }
  // In the preview, waiting for a feed shows sample data marked SAMPLE.
  const { card } = renderOnce(def, def.size.def, {}, feeds.wait, true, []);
  if (/withData\(c, ctx, 'sp_/.test(def.render.toString())) assert.ok(card.textContent.includes('SAMPLE'), `${id}: preview sample is labelled`);
  n++;
}
same([...asked].sort(), Object.keys(FEED_ANSWERS).sort(), 'feeds the widgets use');
n++;

// Taps that should act on the panel do.
function tap(id, match, props = {}, size = R[id].size.def) {
  const acts = [];
  const { card } = renderOnce(R[id], size, props, feeds.rich, false, acts, `tap-${id}-${Math.random()}`);
  let hit = null;
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && (match instanceof RegExp ? match.test(e.textContent.trim()) : e.textContent.trim() === match)) hit = e; });
  assert.ok(hit, `${id}: a "${match}" button`);
  hit.dispatchEvent({ type: 'click', timeStamp: 0, stopPropagation() {} });
  return acts;
}
same(tap('sp-sun', /^193/, {}, [5, 3])[0], ['props', { band: '0193' }], 'the Sun: a channel chip');
assert.strictEqual(tap('sp-mars', /SOL|^$/, {}, [5, 3]).length <= 1, true, 'the rover picture opens at most one page');
const crewTap = tap('sp-crew', /Astronaut 2/, {}, [5, 3]);
assert.ok(crewTap.length === 1 && crewTap[0][0] === 'launch', 'a crew member opens their page');
n++;

// ----------------------------------------------------------- feed checks
const { FEEDS, TTL, feed } = require('../feeds');
const mod = require('../feeds-space');
(async () => {
  let m = 0;
  for (const name of Object.keys(FEED_ANSWERS)) {
    assert.ok(FEEDS.includes(name), `feed ${name} registered`);
    assert.ok(TTL[name] >= 10 && TTL[name] === mod.TTL[name], `ttl ${name}`);
    m++;
  }
  same(mod._thin([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [1, 4, 7, 10]);
  assert.strictEqual(mod._latOf('44.43'), 44.43);
  assert.throws(() => mod._lonOf(181), /longitude/);
  const L1 = '1 25544U 98067A   26344.92076000  .00007947  00000-0  14544-3 0  9990';
  const L2 = '2 25544  51.6306 142.7775 0007179 117.8172 242.3545 15.49835425599230';
  const t = mod._fromTle(L1, L2);
  assert.ok(Math.abs(t.n - 15.49835425) < 1e-8 && Math.abs(t.i - 51.6306) < 1e-6 && Math.abs(t.e - 0.0007179) < 1e-9, 'TLE fields');
  assert.strictEqual(new Date(t.epoch).toISOString().slice(0, 10), '2026-12-10', 'TLE epoch');
  assert.throws(() => mod._fromTle(L1.replace('25544', '99999'), L2), /ISS/);
  assert.throws(() => mod._fromTle('rm', 'x'), /ISS/);
  m += 3;
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re, `${name}: ${r.error}`); m++; };
  await bad('sp_aurora', { lat: 200, lon: 0 }, /latitude/);
  await bad('sp_aurora', { lat: 10, lon: 'east' }, /longitude/);
  await bad('sp_sun', { band: '../../x' }, /channel/);
  await bad('sp_sun', { band: '' }, /channel/);
  console.log(`widgets-space: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses); feeds: ${m} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
