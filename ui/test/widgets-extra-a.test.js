'use strict';
// The widgets in renderer/widgets-extra-a.js: they register with unique ids
// and complete metadata, sensible settings, scoped CSS, and every one renders
// without throwing at its smallest, default and largest size, in the editor's
// preview and on the panel, with data and without, and when each of its
// buttons is pressed. A tiny fake DOM stands in for the browser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
// Values made inside the vm have its own Array and Object: compare as JSON.
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
const MINE = 'widgets-extra-a.js';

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

// Timers never keep the test alive (a sleep timer arms itself for minutes).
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
const defined = new Map();      // id -> [files that defined it]
let current = '';
const define = W.define;
W.define = (d) => { defined.set(d.id, [...(defined.get(d.id) || []), current]); return define(d); };

// Every widgets-*.js in the order dashboard.html loads them; then stage.js.
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/<script src="(widgets-[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
assert.ok(files.includes(MINE), `dashboard.html loads ${MINE}`);
assert.ok(fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`), `index.html loads ${MINE}`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-extra-a: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
let n = 0;

// ------------------------------------------------------------- metadata

const want = { tools: 9, time: 1, info: 6, controls: 4 };
const got = {};
for (const id of mine) got[W.registry[id].category] = (got[W.registry[id].category] || 0) + 1;
same(got, want, 'new widgets per category');
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'sensor'];
for (const id of mine) {
  const d = W.registry[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here (also in: ${defined.get(id)})`);
  assert.ok(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case id`);
  assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 200, `${id}: desc`);
  assert.ok(/^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
  assert.ok(W.CATEGORIES.some((c) => c.id === d.category), `${id}: known category`);
  assert.ok(typeof d.render === 'function', `${id}: render`);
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

// The CSS: each widget has rules, and every rule is scoped to one of them.
const css = fs.readFileSync(path.join(RENDERER, 'widgets-extra-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
const scoped = new RegExp(`^\\.w-(${mine.join('|')})(?![\\w-])`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%)/.test(sel)) continue;            // keyframe steps
  for (const part of sel.split(',')) assert.ok(scoped.test(part.trim()), `CSS selector not scoped to a widget: ${part.trim()}`);
}
n++;

// ------------------------------------------------------------- behaviour

const R = W.registry;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
assert.ok(near(R['unit-converter'].convert('length', 1, 'km', 'mi'), 0.621371192), 'km to mi');
assert.ok(near(R['unit-converter'].convert('temperature', 100, '°C', '°F'), 212), '°C to °F');
assert.ok(near(R['unit-converter'].convert('temperature', 0, 'K', '°C'), -273.15), 'K to °C');
assert.ok(near(R['unit-converter'].convert('data', 1, 'GiB', 'GB'), 1.073741824), 'GiB to GB');
assert.ok(near(R['unit-converter'].convert('mass', 1, 'lb', 'kg'), 0.45359237), 'lb to kg');
n++;

const sec = (p) => R.passphrase.makeSecret({ ...W.propsOf(R.passphrase, {}), ...p });
const words = sec({ mode: 'words', words: 6, sep: '-', digit: false });
assert.strictEqual(words.text.split('-').length, 6, 'six words');
assert.ok(words.bits > 45, 'passphrase entropy');
const pw = sec({ mode: 'password', length: 24, symbols: true, clear: true });
assert.strictEqual(pw.text.length, 24, 'password length');
assert.ok(/[a-z]/.test(pw.text) && /[A-Z]/.test(pw.text) && /\d/.test(pw.text) && /[!@#$%^&*\-_=+?]/.test(pw.text), 'every character class');
assert.ok(!/[Il1O0o]/.test(pw.text), 'no look-alikes');
assert.ok(/^\d{6}$/.test(sec({ mode: 'pin', length: 6 }).text), 'six-digit PIN');
n++;

// QR: structure of a small code (finder corners, timing line, dark module).
const q = W.qrEncode('https://example.com', 'M');
assert.strictEqual(q.version, 2);
assert.strictEqual(q.size, 25);
const row = (y) => q.modules[y].map((b) => (b ? 1 : 0)).join('');
assert.strictEqual(row(0).slice(0, 7), '1111111', 'finder top-left');
assert.strictEqual(row(0).slice(-7), '1111111', 'finder top-right');
assert.strictEqual(row(6).slice(8, 17), '101010101', 'timing pattern');
assert.ok(q.modules[q.size - 8][8], 'dark module');
assert.ok(W.qrEncode('x'.repeat(4000), 'H') === null, 'too long gives null');
assert.strictEqual(W.qrEncode('é ✓', 'L').version, 1, 'UTF-8 bytes');
n++;

const blocks = R['day-timeline'].parseBlocks('09:00-10:30 Focus\n12:00 Lunch\nnonsense\n8.15-8.45 Walk');
same(blocks.map((b) => [b.a, b.b, b.name]), [[495, 525, 'Walk'], [540, 630, 'Focus'], [720, 750, 'Lunch']]);
same(R.kanban.parseCards('[ ] a\n[>] b\n[x] c\nd').map((c) => c.col), [0, 1, 2, 0]);
same(R['reading-list'].parseBooks('Dune | Frank Herbert | 10/600')[0], { title: 'Dune', author: 'Frank Herbert', read: 10, total: 600 });
const sc = R['panel-scenes'].parseScenes('Movie | brightness 30, profile Cinema, page Media, play, desktop, nonsense');
same(sc[0].steps.map((s) => s.k), ['ddc', 'profile', 'page', 'media', 'desktop']);
same(sc[0].bad, ['nonsense']);
n++;

// ------------------------------------------------------------ render smoke

const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
const ddc = { values: { 10: { value: 60, max: 100 }, 12: { value: 50, max: 100 } } };
const RICH = {
  s: {
    nowPlaying: { valid: true, player: 'spotify', status: 'Playing', title: 'A song', artist: 'Someone', positionUs: 3e7, lengthUs: 2e8 },
    players: [{ valid: true, player: 'spotify', status: 'Playing', volume: 0.6, shuffle: false, loop: 'None', canSeek: true }],
    sessionBusOk: true,
  },
  extra: {
    ddc,
    profiles: { profiles: [{ name: 'Day' }, { name: 'Movie' }], active: 'Day' },
    pages: { pages: [{ id: 'p1', name: 'Work' }, { id: 'p2', name: 'Media' }], active: 'p1' },
    weather: () => null, system: {}, notes: null, activity: null, feed: () => null, icon: () => null,
  },
};
const EMPTY = { s: {}, extra: { ddc: null, profiles: null, pages: null, weather: () => null, system: {}, notes: null, activity: null } };

let renders = 0, presses = 0;
function renderOnce(def, size, props, data, preview, acts, tid = `t-${def.id}`) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const c = {
    ...data, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); def.render(again, c); renders++; },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'}`;
  assert.ok(card.className.includes(`w-${def.id}`), `${where}: card has w-${def.id}`);
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 80)}"`);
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

for (const id of mine) {
  const def = R[id];
  const variants = [{}];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  if (id === 'qr-code') variants.push({ mode: 'wifi', ssid: 'Home', password: 'p;w', security: 'WPA' }, { text: '' }, { text: 'y'.repeat(3000), ecc: 'H' });
  if (id === 'meeting-planner') variants.push({ zones: 'Nowhere | Mars/Base\nDelhi | Asia/Kolkata', h24: false }, { zones: '', here: false });
  for (const size of [def.size.min, def.size.def, def.size.max]) {
    for (const props of variants) {
      for (const data of [RICH, EMPTY]) {
        for (const preview of [true, false]) {
          const acts = [];
          const { card } = renderOnce(def, size, props, data, preview, acts);
          pressAll(card, `${id} ${size}`);
          if (preview) assert.ok(!acts.some(([k]) => k === 'props'), `${id}: saved props in the preview`);
        }
      }
    }
  }
  n++;
}

// Taps that should act on the panel do.
function tapText(id, label, props = {}, size = R[id].size.def) {
  const acts = [];
  const { card } = renderOnce(R[id], size, props, RICH, false, acts, `tap-${id}`);
  let hit = null;
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && e.textContent.trim() === label) hit = e; });
  assert.ok(hit, `${id}: a "${label}" button`);
  hit.dispatchEvent({ type: 'click', timeStamp: 0, stopPropagation() {} });
  return acts;
}
assert.strictEqual(tapText('media-remote', '')[0][0], 'media', 'media remote sends media actions');
assert.strictEqual(tapText('status-sign', 'Recording', {}, [5, 3])[0][0], 'props', 'status sign saves the message');
const counter = tapText('kanban', 'Book the dentist');
assert.strictEqual(counter[0][0], 'props');
assert.ok(counter[0][1].cards.includes('[>] Book the dentist'), 'kanban moves a card on');
const books = tapText('reading-list', '+10');
assert.ok(books[0][1].books.includes('130/352'), 'reading list adds pages');
n++;

// Scenes run their steps in order, a quarter second apart.
(async () => {
  const acts = tapText('panel-scenes', 'Movie☀ 35% · play');
  await new Promise((r) => setTimeout(r, 900));
  same(acts.map((a) => a[0]), ['props', 'ddc', 'media'], 'scene steps');
  same(acts[1][1], { code: 16, value: 35 });
  n++;
  console.log(`widgets-extra-a: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses)`);
})().catch((err) => { console.error(err); process.exit(1); });
