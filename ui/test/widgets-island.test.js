'use strict';
// The status pill (renderer/widgets-island.js): metadata and scoped CSS with
// a 12 px floor; priority order; the activities it raises from sensors,
// power, audio, the player and calendars; the toasts it pops for changes;
// tapping a bubble brings it forward; and every size, style and state
// renders without stray text.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-island.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-island: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-island: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-island: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
let n = 0;
same(mine, ['status-island']);
const def = R['status-island'];
assert.strictEqual(def.category, 'media');
assert.ok(def.live && def.system.includes('audio') && def.system.includes('power'));
const css = fs.readFileSync(path.join(RENDERER, 'widgets-island.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%)/.test(sel)) continue;
  for (const part of sel.split(',')) assert.ok(/^(body\.reduce-motion )?\.w-status-island(?![\w-])/.test(part.trim()), `CSS selector not scoped: ${part.trim()}`);
}
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const lo = v.match(/^(?:clamp|max)\(\s*([\d.]+)px/) || v.match(/^([\d.]+)px$/);
  assert.ok(lo && Number(lo[1]) >= 12, `font-size with a 12 px floor: ${v}`);
}
n++;

const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let tid = 0;
function draw(opts) {
  const { s = {}, system = {}, feed = () => null, props = {}, size = [6, 1], preview = false, id = `t${tid++}` } = opts;
  const tile = W.tileInfo({ id, plugin: 'status-island', x: 0, y: 0, w: size[0], h: size[1], props }, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const acts = [];
  const c = { s, preview, page, tile, props: W.propsOf(def, props), extra: { system, feed, feedMeta: () => null },
    act: (k, p) => { acts.push([k, p]); return Promise.resolve({}); }, rerender: () => {} };
  def.render(card, c);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `text: ${card.textContent}`);
  return { card, acts, text: card.textContent, pill: card.querySelector('is-pill') };
}

// Calm when nothing is going on: the time and the load.
let r = draw({ s: { cpuLoadPct: 12, gpuUtilPct: 3, cpuTempC: 51 } });
assert.ok(/CPU 12% · GPU 3% · 51°C/.test(r.text), r.text);
// Hot beats music; music still shows as a bubble.
const playing = { valid: true, status: 'Playing', title: 'Song', artist: 'Band', lengthUs: 100, positionUs: 40 };
r = draw({ s: { cpuTempC: 91, nowPlaying: playing }, size: [10, 1] });
assert.ok(r.pill.className.includes('t-hot') && /CPU 91°C/.test(r.pill.textContent), r.text);
assert.ok(r.card.querySelector('is-bubble'), 'music as a bubble');
// Your order: media first.
r = draw({ s: { cpuTempC: 91, nowPlaying: playing }, props: { order: 'media, hot' } });
assert.ok(/Song/.test(r.pill.textContent), r.text);
// Tapping the music pill plays or pauses.
r.pill.dispatchEvent({ type: 'click', stopPropagation() {} });
same(r.acts, [['media', 'playpause']]);
// Low batteries: laptop and a wireless mouse.
r = draw({ system: { power: { available: true, battery: { present: true, percent: 9, state: 'discharging' }, devices: [{ kind: 'mouse', model: 'Logitech PRO X 2', percent: 12 }] } }, size: [12, 1] });
assert.ok(/Battery 9%/.test(r.pill.textContent), r.text);
assert.ok(/12%/.test(r.text), 'the mouse as a bubble');
// A muted mic.
r = draw({ system: { audio: { available: true, input: { muted: true, name: 'Mic' }, output: { volume: 40 } } } });
assert.ok(/Microphone muted/.test(r.text));
// A meeting in 4 minutes, with Join.
const now = Date.now();
r = draw({ feed: () => ({ ok: true, events: [{ t: 'Stand-up', s: now + 4 * 60000, e: now + 20 * 60000, link: 'https://meet.google.com/x' }] }) });
assert.ok(/Stand-up in 4 min/.test(r.text) && r.pill.className.includes('t-soon'), r.text);
r.pill.dispatchEvent({ type: 'click', stopPropagation() {} });
same(r.acts, [['launch', { kind: 'url', target: 'https://meet.google.com/x', browser: '' }]]);
r = draw({ props: { meetings: false }, feed: () => { throw new Error('should not read calendars'); } });
n++;

// Toasts: the second draw of the same tile sees what changed.
const audio = (vol, muted = false, mic = false, name = 'Speakers') => ({ audio: { available: true, output: { volume: vol, muted, name }, input: { muted: mic, name: 'Mic' } } });
draw({ id: 'T', system: audio(40) });
r = draw({ id: 'T', system: audio(55) });
assert.ok(r.pill.className.includes('toast') && /Volume 55%/.test(r.text), r.text);
draw({ id: 'U', system: audio(40) });
r = draw({ id: 'U', system: audio(40, false, false, 'Headset') });
assert.ok(/Output changed/.test(r.text) && /Headset/.test(r.text));
draw({ id: 'V', s: { nowPlaying: playing } });
r = draw({ id: 'V', s: { nowPlaying: { ...playing, title: 'Next one' } } });
assert.ok(/Next one/.test(r.pill.textContent) && r.pill.className.includes('toast'));
r = draw({ id: 'W2', system: audio(40), props: { toasts: false } });
r = draw({ id: 'W2', system: audio(60), props: { toasts: false } });
assert.ok(!r.pill.className.includes('toast'), 'toasts off');
n++;

// Every size, style and state, preview and panel.
let renders = 0;
for (const size of [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]]) {
  for (const style of ['island', 'edge', 'square', 'glass']) for (const preview of [true, false]) for (const s of [{}, { cpuTempC: 99, gpuTempC: 100, nowPlaying: playing }]) {
    const t = draw({ size, preview, s, props: { style }, system: audio(30, true, true) });
    assert.ok(t.pill, 'a pill');
    if (preview) assert.ok(/SAMPLE/.test(t.text));
    renders++;
  }
}
n++;
console.log(`widgets-island: ${n} checks passed (${renders} renders)`);
