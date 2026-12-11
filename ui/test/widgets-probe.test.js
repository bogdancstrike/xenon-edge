'use strict';
// Your-own-data widgets (renderer/widgets-probe.js) and their feeds
// (feeds-probe.js): which addresses are allowed, header parsing, JSON paths,
// value typing; metadata and scoped CSS with a 12 px floor; and every widget
// rendering at every size in the preview and on the panel, unconfigured,
// waiting, failed and with data (numbers, words, lines crossed, many series).
// Nothing here touches the network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-probe.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-probe: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-probe: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-probe: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const P = require('../feeds-probe.js');
let n = 0;

// ------------------------------------------------------------ feeds
const ok = (u) => !!P.checkTarget(u).url;
for (const u of ['https://api.github.com/x', 'https://1.2.3.4/a', 'http://127.0.0.1:8123/api', 'http://localhost:9090', 'http://192.168.1.5', 'http://10.0.0.2',
  'http://172.20.1.1', 'http://100.101.1.1', 'http://nas:5000', 'http://grafana.lan', 'http://pi.local', 'http://ha.home.arpa']) assert.ok(ok(u), `allowed: ${u}`);
for (const u of ['http://example.com', 'http://8.8.8.8', 'http://172.32.0.1', 'http://169.254.169.254/latest', 'https://169.254.169.254', 'ftp://x/y', 'file:///etc/passwd',
  'https://user:pw@x.com', 'javascript:alert(1)', '', 'not a url']) assert.ok(!ok(u), `refused: ${u}`);
same(P.parseHeaders('Authorization: Bearer abc\nX-Key:  9 \nbad line\n: novalue\nA\r\nB: c'), { Authorization: 'Bearer abc', 'X-Key': '9', B: 'c' });
const o = { data: { result: [{ value: [1, '42.5'] }, { value: [2, '7'] }], items: [1, 2, 3], 'a.b': 5 }, ok: true };
assert.strictEqual(P.pick(o, 'data.result[0].value[1]'), '42.5');
assert.strictEqual(P.pick(o, '$.data.result[-1].value[1]'), '7');
assert.strictEqual(P.pick(o, 'data.items.length'), 3);
assert.strictEqual(P.pick(o, '/data/items/1'), 2);
assert.strictEqual(P.pick(o, 'data["a.b"]'), 5);
assert.strictEqual(P.pick(o, 'nope.x'), undefined);
assert.strictEqual(P.pick(o, '__proto__'), undefined, 'no prototype walk');
same(P.asValue('42.5'), { kind: 'number', value: 42.5 });
same(P.asValue('TRUE'), { kind: 'bool', value: true });
same(P.asValue(undefined), { kind: 'missing' });
assert.strictEqual(P.asValue('x'.repeat(500)).value.length, 200);
assert.strictEqual(P.promLabel({ __name__: 'up', instance: 'nas', job: 'node' }), 'up {instance=nas, job=node}');
n++;

// ------------------------------------------------------------ metadata, CSS
assert.ok(mine.length >= 3, `three widgets (${mine.length})`);
const PROP_TYPES = ['bool', 'select', 'number', 'text', 'textarea'];
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once`);
  assert.strictEqual(d.category, 'dev', `${id}: in Software engineering`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 240, `${id}: desc`);
  assert.ok(/^fa-(solid|regular) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
  const { min, def, max } = d.size;
  for (const k of [0, 1]) assert.ok(min[k] >= 1 && min[k] <= def[k] && def[k] <= max[k] && max[k] <= [16, 6][k], `${id}: sizes`);
  const keys = new Set();
  for (const p of d.props) {
    assert.ok(p.key && !keys.has(p.key) && PROP_TYPES.includes(p.type) && p.label && 'default' in p, `${id}.${p.key}`);
    keys.add(p.key);
    if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default among options`);
  }
  n++;
}
const css = fs.readFileSync(path.join(RENDERER, 'widgets-probe.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  assert.ok(/^(:is\((\.w-(api-value|api-list|prom-value)(,\s*)?)+\)|\.w-(api-value|api-list|prom-value))/.test(sel), `CSS selector not scoped: ${sel}`);
}
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const lo = v.match(/^(?:clamp|max)\(\s*([\d.]+)px/) || v.match(/^([\d.]+)px$/);
  assert.ok(lo && Number(lo[1]) >= 12, `font-size with a 12 px floor: ${v}`);
}
n++;

// ------------------------------------------------------------ rendering
const at = Date.now();
const FEEDS = {
  probe_value: [{ ok: true, at, kind: 'number', value: 1234567.891, host: 'h' }, { ok: true, at: at + 1, kind: 'text', value: 'all systems normal', host: 'h' },
    { ok: true, at: at + 2, kind: 'bool', value: false, host: 'h' }, { ok: true, at: at + 3, kind: 'number', value: -0.004, host: 'h' }],
  probe_list: [{ ok: true, at, fields: ['name', 'state', 'who'], rows: Array.from({ length: 40 }, (_, i) => [`job ${i}`, i % 3 ? 'passing' : 'failed', '']), total: 40, host: 'h' },
    { ok: true, at, fields: ['value'], rows: [['a']], total: 1, host: 'h' }, { ok: true, at, fields: ['x'], rows: [], total: 0, host: 'h' }],
  probe_prom: [{ ok: true, at, series: [{ label: 'up {instance=a}', value: 1 }], history: [1, 1, 0, 1], total: 1, host: 'h' },
    { ok: true, at, series: Array.from({ length: 12 }, (_, i) => ({ label: `load {instance=n${i}}`, value: i * 0.7 })), history: [], total: 12, host: 'h' },
    { ok: true, at, series: [], history: [], total: 0, host: 'h' }],
};
let which = 0;
const modes = {
  data: (name) => FEEDS[name][which % FEEDS[name].length],
  wait: () => null,
  fail: () => ({ ok: false, error: 'refused (401): check the token in Headers' }),
};
const CONFIG = { 'api-value': { url: 'https://x.dev/a', path: 'a' }, 'api-list': { url: 'https://x.dev/a' }, 'prom-value': { server: 'http://prom.lan:9090', query: 'up' } };
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
for (const id of mine) {
  const def = R[id];
  const variants = [{}, { ...CONFIG[id] }, { ...CONFIG[id], warn: '0', hot: '1e9' }, { ...CONFIG[id], warn: '5', op: 'below', unit: '°C', decimals: '2', label: 'Living room' }, { ...CONFIG[id], graph: false }];
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  for (const size of sizes) for (const props of variants) for (const mode of Object.keys(modes)) for (const preview of [true, false]) for (which = 0; which < 4; which++) {
    const tile = W.tileInfo({ id: `t-${id}`, plugin: id, x: 0, y: 0, w: size[0], h: size[1], props }, page);
    const card = new FakeEl('div');
    card.className = 'card';
    const c = { s: {}, extra: { feed: modes[mode], feedRetry: () => {}, feedMeta: () => null }, preview, page, tile, props: W.propsOf(def, props),
      act: () => { throw new Error('these widgets do not act'); }, rerender: () => {} };
    def.render(card, c);
    renders++;
    const where = `${id} ${size} ${mode} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props)}`;
    assert.ok(card.children.length > 0, `${where}: drew something`);
    assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
    const configured = props.url || props.server;
    if (preview && (!configured || mode !== 'data')) assert.ok(card.textContent.includes('SAMPLE') || mode === 'wait' && configured, `${where}: preview sample`);
    if (!preview && !configured) assert.ok(/settings/.test(card.textContent), `${where}: says how to set it up`);
    card.walk((e) => { for (const fn of e.listeners.click || []) { fn({ type: 'click', stopPropagation() {}, preventDefault() {} }); presses++; } });
  }
  n++;
}
// Lines turn the value amber or red; the history grows one point per answer.
{
  const def = R['api-value'];
  const tile = W.tileInfo({ id: 'tone', plugin: 'api-value', x: 0, y: 0, w: 4, h: 3, props: {} }, page);
  const draw = (value, t, props) => { const card = new FakeEl('div'); def.render(card, { s: {}, extra: { feed: () => ({ ok: true, at: t, kind: 'number', value, host: 'h' }) }, preview: false, page, tile, props: W.propsOf(def, { ...CONFIG['api-value'], ...props }), act() {}, rerender() {} }); return card; };
  assert.ok(draw(50, 1, { warn: '40', hot: '80' }).className.includes('pb-warn'));
  assert.ok(draw(90, 2, { warn: '40', hot: '80' }).className.includes('pb-hot'));
  assert.ok(!/pb-(warn|hot)/.test(draw(30, 3, { warn: '40', hot: '80' }).className));
  assert.ok(draw(3, 4, { warn: '10', op: 'below' }).className.includes('pb-warn'));
  const card = draw(10, 5, {});
  assert.ok(card.querySelector('pb-delta') && /▲ 7/.test(card.textContent), `delta from the last answer: ${card.textContent}`);
  assert.ok(card.querySelector('pb-spark'), 'a sparkline');
  n++;
}
console.log(`widgets-probe: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses)`);
