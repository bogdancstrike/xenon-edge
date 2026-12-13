'use strict';
// widgets-community: Doodle pad, Energy cost, Cooling health, Fan noise
// coach, Device batteries, Teleprompter, Art gallery and Speed test. Every
// widget at every size draws without undefined or NaN; the pure parts
// (stroke packing, the energy meter, the cooling baseline, the fan ranking)
// behave; the doodle's drawing does not rebuild its tile.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-community.js';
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
  console, Date, Math, Intl, JSON, Promise, Uint32Array, TextEncoder, document, URL, URLSearchParams,
  setTimeout: (f, ms) => unref(setTimeout(f, ms)), clearTimeout,
  setInterval: (f, ms) => unref(setInterval(f, ms)), clearInterval,
  Event: class { constructor(type) { this.type = type; } },
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = (o || {}).detail; } },
  requestAnimationFrame: (f) => unref(setTimeout(f, 0)),
  performance: { now: () => Number(process.hrtime.bigint() / 1000n) / 1000 },
  localStorage: (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; })(),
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
if (!files.includes(MINE)) { console.warn(`widgets-community: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-community: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-community: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}

let n = 0;
const check = async (name, fn) => { await fn(); n++; console.log(`  ${name}`); };
function draw(id, props, { w, hgt, tid = 't1', act } = {}) {
  const d = W.registry[id];
  const card = document.createElement('div');
  const ctx2 = { tile: { id: tid, w: w || d.size.def[0], h: hgt || d.size.def[1] }, s: {}, props: W.propsOf(d, props || {}), preview: false, extra: {},
    act: act || (() => Promise.resolve({ ok: true })) };
  ctx2.rerender = () => { card.replaceChildren(); card.className = ''; d.render(card, ctx2); };
  d.render(card, ctx2);
  return card;
}
const clean = (c) => assert.ok(!/undefined|NaN|\[object|Infinity/.test(c.textContent), c.textContent.slice(0, 200));
const find = (c, cls) => c.querySelector(`.${cls}`);
const IDS = ['doodle', 'energy-cost', 'cooling-health', 'fan-noise', 'device-batteries', 'teleprompter', 'art-gallery', 'speed-test'];
const C = W._community;
const SENS = {
  cpuLoadPct: 4, cpuTempC: 47, packageWatts: -1, fanRpm: -1, fanChip: '', gpuPowerW: 28,
  gpus: [{ name: 'NVIDIA GeForce RTX 3080', fanPct: 0, powerW: 28, utilPct: 12, tempC: 41 }],
};
const POWER = { available: true, battery: { present: false }, onBattery: false, devices: [
  { kind: 'mouse', model: 'Logitech PRO X 2', percent: 58, state: 'discharging' },
  { kind: 'headset', model: 'HyperX Cloud Alpha', percent: 12, state: 'discharging' },
  { kind: 'gaming-input', model: 'Pad', percent: 90, state: 'charging' }] };
function paint(id, props, { w, hgt, s, extra, preview, tid = 't1' } = {}) {
  const d = W.registry[id];
  const card = document.createElement('div');
  const c2 = { tile: { id: tid, w: w || d.size.def[0], h: hgt || d.size.def[1], props: props || {} }, s: s || SENS, props: W.propsOf(d, props || {}),
    preview: !!preview, extra: extra || { system: { power: POWER }, feed: () => null }, act: () => Promise.resolve({ ok: true }) };
  d.render(card, c2);
  return card;
}
const text = (c) => c.textContent;

(async () => {
  await check('all eight defined once, here, in known categories', () => {
    const cats = new Set(['time', 'system', 'media', 'controls', 'desktop', 'info', 'tools', 'web', 'space', 'dev', 'finance', 'gaming', 'ai', 'health']);
    for (const id of IDS) {
      assert.ok(W.registry[id], `${id} is defined`);
      same(defined.get(id), [MINE], `${id} defined once, in ${MINE}`);
      assert.ok(cats.has(W.registry[id].category), `${id}: category ${W.registry[id].category}`);
      const z = W.registry[id].size;
      assert.ok(z.min[0] <= z.def[0] && z.def[0] <= z.max[0] && z.min[1] <= z.def[1] && z.def[1] <= z.max[1], `${id}: sizes in order`);
    }
  });

  await check('every widget draws at min, default and max without undefined or NaN', () => {
    for (const id of IDS) {
      const z = W.registry[id].size;
      for (const [w, hgt] of [z.min, z.def, z.max]) {
        for (const preview of [false, true]) clean(paint(id, {}, { w, hgt, preview }));
      }
    }
  });

  await check('doodle: pages pack, parse and keep under the limit', () => {
    same(C.parsePage(''), []);
    same(C.parsePage('not json'), []);
    same(C.parsePage('[[1,1,10,20,30,40],[2],"x",[0,0,"a",4]]'), [[1, 1, 10, 20, 30, 40]]);
    const stroke = [1, 1, ...Array.from({ length: 4000 }, (_, i) => i % 1000)];
    const many = Array.from({ length: 30 }, () => stroke);
    const packed = C.packPage(many);
    assert.ok(packed.length <= 150000, `packed ${packed.length}`);
    const back = C.parsePage(packed);
    assert.ok(back.length > 0 && back.length < 30, 'the oldest strokes drop first');
    same(back[back.length - 1], stroke);
  });

  await check('doodle: saving the drawing does not rebuild the tile', () => {
    const d = W.registry.doodle;
    const el = document.createElement('div');
    const c2 = { s: SENS, extra: {}, act: () => Promise.resolve({ ok: true }) };
    d.sync(el, { id: 'dd1', plugin: 'doodle', w: 6, h: 3, props: { paper: 'dots' } }, c2);
    const first = el._media;
    d.sync(el, { id: 'dd1', plugin: 'doodle', w: 6, h: 3, props: { paper: 'dots', d1: '[[1,1,5,5,9,9]]' } }, c2);
    assert.strictEqual(el._media, first, 'same card after a stroke is saved');
    d.sync(el, { id: 'dd1', plugin: 'doodle', w: 6, h: 3, props: { paper: 'lines' } }, c2);
    assert.notStrictEqual(el._media, first, 'a settings change rebuilds it');
    el._unmount();
  });

  await check('energy: measured or estimated watts, and kWh adding up', () => {
    const p = { tariff: 0.3, baseW: 70, cpuW: 120, gpu: true };
    assert.equal(C.energyNow({}, p).total, null);
    assert.notEqual(C.energyNow(SENS, p).key, C.energyNow(SENS, { ...p, baseW: 40 }).key);
    const est = C.energyNow({ ...SENS, cpuLoadPct: 50 }, p);
    assert.ok(!est.measured && near(est.cpuW, 120 * (0.18 + 0.82 * 0.5)));
    assert.ok(near(est.total, est.cpuW + 28 + 70));
    const meas = C.energyNow({ ...SENS, packageWatts: 65 }, { ...p, gpu: false });
    assert.ok(meas.measured && meas.cpuW === 65 && meas.gpuW === 0 && near(meas.total, 135));
    ctx.localStorage.clear();
    const t0 = new Date(2026, 11, 12, 10, 0, 0).getTime();
    const e = { total: 3600 };
    C.energyTick(e, t0);
    C.energyTick(e, t0 + 1000);
    let d = C.energyTick(e, t0 + 1200);            // two tiles in one second: counted once
    assert.ok(near(d.dayWh, 1), `1 Wh after a second at 3600 W, got ${d.dayWh}`);
    d = C.energyTick(e, t0 + 61200);               // a minute's gap (sleep): not counted
    assert.ok(near(d.dayWh, 1));
    d = C.energyTick(e, new Date(2026, 11, 13, 0, 0, 1).getTime());
    assert.ok(d.dayWh === 0 && near(d.monthWh, 1), 'a new day starts at zero, the month keeps counting');
    ctx.localStorage.clear();
  });

  await check('cooling: learns at idle, once a minute, then compares', () => {
    ctx.localStorage.clear();
    let t = new Date(2026, 11, 1, 9, 0, 0).getTime();
    C.coolSample({ cpuLoadPct: 60, cpuTempC: 70 }, t);   // busy: not sampled
    let d = C.coolSample({ cpuLoadPct: 3, cpuTempC: 40 }, t + 60000);
    assert.ok(d.base && d.base.n === 1);
    d = C.coolSample({ cpuLoadPct: 3, cpuTempC: 40 }, t + 70000);   // too soon
    assert.ok(d.base.n === 1);
    for (let i = 2; i <= 130; i++) d = C.coolSample({ cpuLoadPct: 3, cpuTempC: 40 }, t + i * 60000);
    assert.strictEqual(d.base.n, 120, 'the baseline stops at two idle hours');
    let v = C.coolVerdict(d, 4);
    assert.ok(!v.learning && near(v.base, 40) && v.tone === 'ok');
    t = new Date(2026, 11, 20, 9, 0, 0).getTime();
    for (let i = 0; i < 10; i++) d = C.coolSample({ cpuLoadPct: 2, cpuTempC: 47 }, t + i * 60000);
    v = C.coolVerdict(d, 4);
    assert.ok(v.delta > 4 && (v.tone === 'warn' || v.tone === 'hot'), `warmer at idle: ${v.delta} ${v.tone}`);
    clean(paint('cooling-health', {}, { hgt: 4 }));
    assert.ok(/Getting warmer|Time to clean/.test(text(paint('cooling-health', {}, { hgt: 4 }))));
    ctx.localStorage.clear();
    assert.ok(/Learning/.test(text(paint('cooling-health', {}))));
  });

  await check('fan coach: loudest first, and the reason', () => {
    const s = { ...SENS, fanRpm: 900, fanChip: 'nct6799', gpus: [{ name: 'NVIDIA GeForce RTX 3080', fanPct: 85, utilPct: 96, tempC: 72 }] };
    const fans = C.fanList(s, { maxRpm: 2000 });
    same(fans.map((f) => f.name), ['RTX 3080', 'Board (nct6799)']);
    assert.ok(/GPU is at 96% load/.test(C.noiseCause(s, fans[0])));
    const loud = text(paint('fan-noise', {}, { s }));
    assert.ok(/High/.test(loud) && /the GPU is at 96% load/.test(loud), loud);
    assert.ok(/Low/.test(text(paint('fan-noise', {}))) && /stopped/.test(text(paint('fan-noise', {}))));
    assert.ok(/No fan readings/.test(text(paint('fan-noise', {}, { s: { ...SENS, gpus: [] } }))));
  });

  await check('device batteries: lowest first, low count, charging bolt', () => {
    const c = paint('device-batteries', {});
    const names = c.querySelectorAll('db-name').map((e) => e.textContent);
    same(names, ['HyperX Cloud Alpha', 'Logitech PRO X 2', 'Pad']);
    assert.ok(/1 low/.test(text(c)));
    assert.ok(c.querySelectorAll('db-dev').some((e) => e.className.includes('charging')));
    assert.ok(/No devices report a battery/.test(text(paint('device-batteries', {}, { extra: { system: { power: { available: true, devices: [] } } } }))));
    assert.ok(/Reading devices/.test(text(paint('device-batteries', {}, { extra: {} }))));
  });

  await check('speed test: calm until run, then the numbers and the bands', () => {
    ctx.localStorage.clear();
    const calls = [];
    const feed = (n, p) => { calls.push([n, p]); return null; };
    const c = paint('speed-test', {}, { extra: { feed } });
    assert.ok(/Measure your connection/.test(text(c)) && calls.length === 0, 'no test on its own');
    const go = c.querySelector('sp-go');
    go.listeners.click[0]({ stopPropagation() {} });
    paint('speed-test', {}, { extra: { feed } });
    assert.ok(calls.length === 1 && calls[0][0] === 'speedtest' && calls[0][1].run > 0, 'a tap runs it');
    const res = { ok: true, ping: 8.2, jitter: 1.5, loss: 0, down: 562, up: 548, at: Date.now(), server: 'Cloudflare' };
    const done = paint('speed-test', {}, { extra: { feed: () => res } });
    assert.ok(/562/.test(text(done)) && /548/.test(text(done)) && /latency 8.2 ms/.test(text(done)), text(done));
    assert.ok(done.querySelectorAll('sp-chip').every((e) => / ok$/.test(e.className)), 'all good bands');
    // Kept for the next start.
    assert.ok(/562/.test(text(paint('speed-test', {}, { extra: { feed: () => null } }))));
    ctx.localStorage.clear();
  });

  await check('speed test: what the connection is good for', () => {
    const grades = (v) => Object.fromEntries(C.speedUses(v).map(([n, , ok]) => [n, ok]));
    same(grades({ down: 560, up: 540, ping: 8, jitter: 2, loss: 0 }), { 'Video calls': 'ok', '4K streaming': 'ok', 'Online games': 'ok', 'Big uploads': 'ok' });
    same(grades({ down: 12, up: 2, ping: 120, jitter: 40, loss: 0.02 }), { 'Video calls': 'warn', '4K streaming': 'warn', 'Online games': 'hot', 'Big uploads': 'hot' });
    clean(paint('speed-test', {}, { hgt: 4, extra: { feed: () => ({ ok: true, ping: 9, jitter: 1, loss: 0, down: 300, up: 40, at: Date.now(), server: 'Cloudflare' }) } }));
    ctx.localStorage.clear();
  });

  await check('art gallery: hangs the work and its title card', () => {
    const d = W.registry['art-gallery'];
    const el = document.createElement('div');
    const art = { ok: true, title: 'Jane Avril', artist: 'Henri de Toulouse-Lautrec', date: '1893', image: 'data:image/jpeg;base64,AAAA', source: 'Art Institute of Chicago' };
    let asked = null;
    d.sync(el, { id: 'a1', plugin: 'art-gallery', w: 4, h: 4, props: {} }, { extra: { feed: (n, p) => { asked = [n, p]; return art; } } });
    assert.ok(asked[0] === 'artwork' && asked[1].theme === 'impressionism' && asked[1].slot > 0);
    const card = el.children[0];
    assert.strictEqual(card.querySelector('ag-img').src, art.image);
    assert.ok(/Jane Avril/.test(text(card)) && /Toulouse-Lautrec, 1893/.test(text(card)));
    el._unmount();
    const el2 = document.createElement('div');
    d.sync(el2, { id: 'a2', plugin: 'art-gallery', w: 4, h: 4, props: {} }, { extra: { feed: () => ({ ok: false, error: 'x' }) } });
    assert.ok(/closed/.test(text(el2.children[0])));
    el2._unmount();
  });

  await check('teleprompter: one span per word, an empty script says so', () => {
    const c = paint('teleprompter', { text: 'one two three\n\nfour five' });
    assert.strictEqual(c.querySelectorAll('tp-w').length, 5);
    assert.ok(/wpm/.test(text(c)));
    assert.ok(/No script yet/.test(text(paint('teleprompter', { text: '   ' }))));
  });

  await check('feeds: speed stats and the TCP round trip', () => {
    const F = require('../feeds-community.js')._test;
    const st = F.stats([10, 12, 11, -1, 13]);
    assert.ok(near(st.ping, 12) && near(st.jitter, (2 + 1 + 2) / 3));
    same(F.stats([-1, -1]), { ping: -1, jitter: -1 });
    assert.ok(near(F.tcpRtt('cfL4;desc="?proto=TCP&rtt=2430&min_rtt=2362"'), 2.43));
    assert.strictEqual(F.tcpRtt(''), -1);
    assert.ok(F.hash(1) !== F.hash(2) && F.hash(5) === F.hash(5));
    assert.ok(Object.keys(F.THEMES).length >= 8);
  });

  console.log(`widgets-community: ${n} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
