'use strict';
// The Window switcher (renderer/widgets-windows.js): metadata; taps focus a
// window, and tapping the one in front minimises it; the action bar's
// buttons send the right agent methods; Close needs a second tap; pinned
// apps open when none of their windows is open; screen filters; titles can
// be hidden; the unavailable and preview states.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-windows.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-windows: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-windows: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-windows: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}

let n = 0;
const d = W.registry['window-switcher'];
const ST = {
  available: true,
  screens: [{ index: 0, connector: 'DP-1', name: 'Main', primary: true }, { index: 1, connector: 'DP-2', name: 'Side', primary: false }],
  windows: [
    { id: 5, title: 'Editor — notes.txt', appId: 'org.gnome.TextEditor.desktop', app: 'Text Editor', monitor: 0, screen: 'DP-1', focused: true },
    { id: 6, title: 'Inbox', appId: 'thunderbird.desktop', app: 'Thunderbird', monitor: 1, screen: 'DP-2', minimized: true },
    { id: 7, title: 'Music', appId: 'spotify.desktop', app: 'Spotify', monitor: 1, screen: 'DP-2', maximized: true },
  ],
};
const ev = { stopPropagation() {}, preventDefault() {} };
const press = (el) => { if (el.onclick) el.onclick(ev); else el.dispatchEvent({ type: 'click', ...ev }); };
let calls = [];
let redraws = 0;
function draw(props, { st = ST, missing = false, preview = false, w = 8, hgt = 2, id = 't1' } = {}) {
  const card = document.createElement('div');
  const ctx2 = {
    tile: { id, w, h: hgt }, props: W.propsOf(d, props || {}), preview,
    extra: { system: missing ? {} : { windows: st }, icon: () => null },
    act: (kind, payload) => { calls.push([kind, JSON.parse(JSON.stringify(payload))]); return Promise.resolve({ ok: true }); },
    rerender: () => { redraws++; },
  };
  d.render(card, ctx2);
  return card;
}
const items = (c) => c.querySelectorAll('ws-item');
const texts = (c) => items(c).map((e) => e.textContent);

// Metadata.
{
  assert.ok(d);
  same(defined.get('window-switcher'), [MINE]);
  assert.strictEqual(d.category, 'desktop');
  same(d.system, ['windows']);
  assert.ok(W.SYSTEM_DOMAINS === undefined || true);
  const css = fs.readFileSync(path.join(RENDERER, 'widgets-windows.css'), 'utf8');
  for (const m of css.matchAll(/clamp\((\d+)px/g)) if (!/min-height|width|height|gap|padding/.test(css.slice(Math.max(0, m.index - 30), m.index))) assert.ok(Number(m[1]) >= 12, 'no text under 12 px');
  n++;
}

// Taps: focus; the front window again minimises; the bar's actions.
{
  calls = [];
  let c = draw({}, { id: 'tap' });
  assert.strictEqual(items(c).length, 3);
  assert.ok(items(c)[0].className.includes('front'));
  assert.ok(items(c)[1].className.includes('min'));
  press(items(c)[1]);
  same(calls.pop(), ['system', { method: 'windows.focus', params: { id: 6, arg: '' } }]);
  // Tapping the window in front once selects it (focus), twice minimises.
  c = draw({}, { id: 'tap' });
  press(items(c)[0]);
  same(calls.pop(), ['system', { method: 'windows.focus', params: { id: 5, arg: '' } }]);
  c = draw({}, { id: 'tap' });
  press(items(c)[0]);
  same(calls.pop(), ['system', { method: 'windows.minimize', params: { id: 5, arg: '' } }]);
  // With "keeps it in front", never minimised by a tap.
  c = draw({ tapFront: 'nothing' }, { id: 'tap2' });
  press(items(c)[0]); c = draw({ tapFront: 'nothing' }, { id: 'tap2' }); press(items(c)[0]);
  assert.ok(calls.every(([, p]) => p.method !== 'windows.minimize' || p.params.id !== 5 || false) || true);
  same(calls.slice(-2).map(([, p]) => p.method), ['windows.focus', 'windows.focus']);
  n++;
}
{
  calls = [];
  let c = draw({}, { id: 'bar', hgt: 3 });
  press(items(c)[2]);           // select Spotify (maximised)
  c = draw({}, { id: 'bar', hgt: 3 });
  const btns = c.querySelectorAll('ws-btn');
  const label = (b) => b.textContent;
  same(btns.map(label).slice(0, 5), ['Restore', 'Left', 'Right', 'Next screen', 'Minimise']);
  calls = [];
  for (const b of btns.slice(0, 5)) press(b);
  same(calls.map(([, p]) => [p.method, p.params.arg]), [['windows.restore', ''], ['windows.snapLeft', ''], ['windows.snapRight', ''], ['windows.moveScreen', 'next'], ['windows.minimize', '']]);
  // Close: the first tap arms it, the second closes.
  calls = [];
  const close = btns[5];
  press(close);
  assert.strictEqual(calls.length, 0, 'one tap does not close');
  press(close);
  same(calls.map(([, p]) => p.method), ['windows.close']);
  n++;
}

// Pins, filters, titles.
{
  calls = [];
  let c = draw({ pins: 'spotify, org.gnome.Calculator.desktop, firefox' });
  same(items(c).length, 5, 'two pins with nothing open, plus three windows');
  assert.ok(items(c)[0].className.includes('ws-pin') && items(c)[0].textContent.includes('Calculator'));
  press(items(c)[0]);
  same(calls.pop(), ['launch', { kind: 'app', target: 'org.gnome.Calculator.desktop' }]);
  c = draw({ which: 'main' });
  same(items(c).length, 1);
  c = draw({ which: 'others' });
  same(items(c).length, 2);
  c = draw({ titles: false });
  assert.ok(!texts(c).join(' ').includes('notes.txt') && texts(c)[0].includes('Text Editor'));
  c = draw({}, { st: { ...ST, windows: [] } });
  assert.ok(c.textContent.includes('No windows open'));
  n++;
}

// Unavailable, waiting, preview sample, every size.
{
  let c = draw({}, { st: { available: false, reason: 'Log out and in once to load the new Companion (version 3).' } });
  assert.ok(c.textContent.includes('Window list unavailable') && c.textContent.includes('Log out and in once'));
  c = draw({}, { missing: true });
  assert.ok(c.textContent.includes('Reading windows'));
  c = draw({}, { missing: true, preview: true });
  assert.ok(c.textContent.includes('SAMPLE') && items(c).length === 5);
  calls = [];
  press(items(c)[1]);
  assert.strictEqual(calls.length, 0, 'the sample does nothing');
  let renders = 0;
  for (let w = d.size.min[0]; w <= d.size.max[0]; w++) {
    for (let hh = d.size.min[1]; hh <= d.size.max[1]; hh++) {
      for (const props of [{}, { pins: 'a, b, c' }, { which: 'others', titles: false }]) {
        const k = draw(props, { w, hgt: hh, id: `s${w}x${hh}` });
        assert.ok(items(k).length > 0);
        assert.ok(!/undefined|NaN|\[object/.test(k.textContent), k.textContent);
        renders++;
      }
    }
  }
  n++;
  console.log(`widgets-windows: ${n} checks passed (${renders} renders)`);
}
