'use strict';
// widgets-faces: the Clock face (every face, seconds, 12/24 hours, time
// zones, the side panel on wide tiles), the Sensor list (sets, custom rows
// shown only when chosen, rows that fit), the Sensor pair, the Sensor chart
// (lowest and highest since the page opened) and Week weather (days that fit,
// one scale for every day's range, rain / wind / UV, the empty and failed
// states). Every widget, every option, every size: nothing undefined or NaN.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-faces.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-faces: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-faces: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-faces: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}

let n = 0;
const S = { cpuLoadPct: 37, cpuTempC: 64, gpuUtilPct: 88, gpuTempC: 71, ramPct: 52, gpuMemUsedGiB: 6, gpuMemTotalGiB: 12, diskUsedPct: 43,
  netRxMBs: 2.5, netTxMBs: 0.4, packageWatts: 61, gpuPowerW: 180, load1: 1.25, fanRpm: 900, swapTotalGiB: 0, diskReadMBs: 12, diskWriteMBs: 3 };
const DAILY = Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${String(12 + i).padStart(2, '0')}`, code: [0, 3, 61, 71, 95][i % 5],
  max: 4 + i, min: -3 + (i % 3), sunrise: `2026-12-${12 + i}T07:42`, sunset: `2026-12-${12 + i}T16:36`, rain: i * 10, wind: 10 + i, uv: i % 4 }));
const WX = { ok: true, place: 'Home, XX', temp: 3, feels: 1, code: 3, wind: 9, daily: DAILY };
function draw(id, props, { s = S, w, hgt, tid = 't1', weather = WX, px = null } = {}) {
  const d = W.registry[id];
  const card = document.createElement('div');
  d.render(card, { tile: { id: tid, w: w || d.size.def[0], h: hgt || d.size.def[1], px }, s, props: W.propsOf(d, props || {}), preview: false,
    extra: { weather: () => weather, weatherRetry: () => {} }, act: () => Promise.resolve({ ok: true }) });
  return card;
}
const clean = (c) => assert.ok(!/undefined|NaN|\[object|Infinity/.test(c.textContent), c.textContent.slice(0, 200));
const sizes = (d) => { const out = []; for (let w = d.size.min[0]; w <= d.size.max[0]; w += 2) for (let hh = d.size.min[1]; hh <= d.size.max[1]; hh++) out.push([w, hh]); out.push(d.size.max); return out; };

// Metadata and categories.
{
  for (const id of ['clock-face', 'sensor-list', 'sensor-pair', 'sensor-chart', 'week-weather']) {
    assert.ok(W.registry[id], id);
    same(defined.get(id), [MINE]);
  }
  same(['clock-face', 'sensor-list', 'sensor-pair', 'sensor-chart', 'week-weather'].map((id) => W.registry[id].category), ['time', 'system', 'system', 'system', 'info']);
  const faces = W.registry['clock-face'].props.find((p) => p.key === 'face').options;
  assert.ok(faces.length >= 12, 'at least twelve faces');
  n++;
}

// Clock faces: every face draws; seconds and 12-hour; a zone.
{
  const faces = W.registry['clock-face'].props.find((p) => p.key === 'face').options.map(([v]) => v);
  let renders = 0;
  for (const face of faces) {
    for (const [w, hh] of sizes(W.registry['clock-face'])) {
      for (const extra of [{}, { seconds: false, h24: false }, { date: false, side: false, label: 'OFFICE' }, { tz: 'Asia/Tokyo' }]) {
        const c = draw('clock-face', { face, ...extra }, { w, hgt: hh, tid: `${face}${w}${hh}` });
        clean(c);
        assert.ok(c.className.includes(`face-${face}`));
        assert.ok(c.children.length > 0);
        renders++;
      }
    }
  }
  // 12-hour shows AM/PM on text faces.
  const twelve = draw('clock-face', { face: 'minimal', h24: false });
  assert.ok(/AM|PM/.test(twelve.textContent));
  // Seconds off: no seconds element.
  assert.strictEqual(draw('clock-face', { face: 'neon', seconds: false }).querySelectorAll('cf-s').length, 0);
  assert.strictEqual(draw('clock-face', { face: 'neon', seconds: true }).querySelectorAll('cf-s').length, 1);
  // A wide tile gets the side panel; a narrow one does not.
  assert.ok(draw('clock-face', { face: 'analog-min' }, { w: 8, hgt: 2 }).querySelectorAll('cf-side').length === 1);
  assert.ok(draw('clock-face', { face: 'analog-min' }, { w: 2, hgt: 2 }).querySelectorAll('cf-side').length === 0);
  assert.ok(draw('clock-face', { face: 'analog-min', side: false }, { w: 8, hgt: 2 }).querySelectorAll('cf-side').length === 0);
  // An unknown face falls back to neon; a bad zone still draws.
  assert.ok(draw('clock-face', { face: 'nope' }).className.includes('face-neon'));
  clean(draw('clock-face', { tz: 'Not/AZone' }));
  console.log(`  clock faces: ${faces.length} faces, ${renders} renders`);
  n++;
}

// Sensor list: sets, custom rows (shown only for "My own choice"), missing readings left out.
{
  const d = W.registry['sensor-list'];
  const slot = d.props.find((p) => p.key === 'r1');
  same(slot.when, { key: 'set', is: 'custom' });
  let c = draw('sensor-list', { set: 'gpu' }, { w: 4, hgt: 4 });
  assert.ok(/GPU TEMP/.test(c.textContent) && /VRAM/.test(c.textContent) && !/RAM\s*52/.test(c.textContent));
  c = draw('sensor-list', { set: 'custom', r1: 'netRx', r2: 'fan', r3: '' }, { w: 4, hgt: 4 });
  assert.strictEqual(c.querySelectorAll('sx-row').length, 2);
  assert.ok(c.textContent.includes('DOWN') && c.textContent.includes('FAN'));
  // A custom choice with nothing picked falls back to the essentials.
  assert.ok(draw('sensor-list', { set: 'custom' }).querySelectorAll('sx-row').length > 0);
  // Swap is missing on this machine: the memory set leaves it out.
  assert.ok(!draw('sensor-list', { set: 'memory' }, { w: 4, hgt: 5 }).textContent.includes('SWAP'));
  // Hot and warm rows are marked.
  c = draw('sensor-list', { set: 'gpu' }, { w: 4, hgt: 4, s: { ...S, gpuUtilPct: 97 } });
  assert.ok(c.querySelectorAll('sx-row').some((r) => r.className.includes('hot')));
  // Rows never more than fit: a 2x2 shows a count of what is hidden.
  c = draw('sensor-list', { set: 'all' }, { w: 2, hgt: 2 });
  assert.ok(/\d+ of 10/.test(c.textContent));
  let renders = 0;
  for (const set of d.props.find((p) => p.key === 'set').options.map(([v]) => v))
    for (const style of ['bar', 'line', 'none'])
      for (const [w, hh] of sizes(d)) { clean(draw('sensor-list', { set, style }, { w, hgt: hh })); renders++; }
  console.log(`  sensor list: ${renders} renders`);
  n++;
}

// Sensor pair and Sensor chart.
{
  let c = draw('sensor-pair', { a: 'netRx', b: 'netTx' });
  assert.ok(c.textContent.includes('DOWN') && c.textContent.includes('UP') && c.textContent.includes('Mbit/s'));
  assert.ok(draw('sensor-pair', {}, { w: 2, hgt: 4 }).querySelectorAll('sp-box')[0].className.includes('tall'));
  c = draw('sensor-pair', { a: 'swap' });
  assert.ok(c.textContent.includes('—'), 'a missing reading shows a dash');
  // Low and high since the page opened.
  draw('sensor-chart', { metric: 'cpuTemp' }, { tid: 'ch', s: { ...S, cpuTempC: 60 } });
  draw('sensor-chart', { metric: 'cpuTemp' }, { tid: 'ch', s: { ...S, cpuTempC: 75 } });
  c = draw('sensor-chart', { metric: 'cpuTemp' }, { tid: 'ch', s: { ...S, cpuTempC: 66 } });
  assert.ok(/LOW\s*60/.test(c.textContent) && /HIGH\s*75/.test(c.textContent), c.textContent);
  // A reading this computer does not give says so, with the reason.
  c = draw('sensor-chart', { metric: 'swap' }, { tid: 'ch2' });
  assert.ok(/No reading from this source/.test(c.textContent) && /no swap space/.test(c.textContent), c.textContent);
  let renders = 0;
  for (const id of ['sensor-pair', 'sensor-chart'])
    for (const [m] of W.kit.metricOptions())
      for (const [w, hh] of sizes(W.registry[id])) { clean(draw(id, { a: m, metric: m }, { w, hgt: hh, tid: `${id}${m}${w}${hh}` })); renders++; }
  console.log(`  sensor pair and chart: ${renders} renders`);
  n++;
}

// Week weather.
{
  let c = draw('week-weather', { city: '' });
  assert.ok(c.textContent.includes('Add a city'));
  c = draw('week-weather', {}, { weather: null });
  assert.ok(c.className.includes('is-waiting'));
  c = draw('week-weather', {}, { weather: { ok: false, error: 'the weather service did not answer' } });
  assert.ok(c.className.includes('is-failed'));
  c = draw('week-weather', {}, { w: 16, hgt: 2 });
  assert.strictEqual(c.querySelectorAll('ww-day').length, 10);
  assert.ok(c.textContent.includes('Today') && c.textContent.includes('07:42') && c.textContent.includes('16:36'));
  assert.ok(c.textContent.includes('90%'), 'rain chance');
  c = draw('week-weather', { days: '5', extra: 'uv' }, { w: 16, hgt: 2 });
  assert.strictEqual(c.querySelectorAll('ww-day').length, 5);
  assert.ok(c.textContent.includes('UV 3'));
  // A narrow tile shows only the days that fit; a tall one lists them.
  assert.ok(draw('week-weather', {}, { w: 3, hgt: 2 }).querySelectorAll('ww-day').length < 10);
  assert.ok(draw('week-weather', {}, { w: 3, hgt: 6 }).querySelectorAll('ww-list')[0].className.includes('rows'));
  // One scale: the coldest low sits at the bottom of its bar.
  c = draw('week-weather', {}, { w: 16, hgt: 2 });
  const spans = c.querySelectorAll('ww-range').map((r) => r.children[0].style.bottom);
  assert.ok(spans.includes('0%'));
  let renders = 0;
  for (const extra of ['rain', 'wind', 'uv', 'none'])
    for (const [w, hh] of sizes(W.registry['week-weather'])) { clean(draw('week-weather', { extra }, { w, hgt: hh })); renders++; }
  console.log(`  week weather: ${renders} renders`);
  n++;
}
console.log(`widgets-faces: ${n} checks passed`);
