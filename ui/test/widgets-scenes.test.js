'use strict';
// The living scenes (renderer/widgets-scenes.js): metadata; every scene and
// every setting runs hundreds of frames on a recording canvas without
// throwing; touch input (wipe, feed, drag) works; rain follows the weather;
// the panel keeps one canvas across redraws and rebuilds only when the
// settings change; the frame loop stops once the tile is gone.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-scenes.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-scenes: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-scenes: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-scenes: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}

// ----------------------------------------------------- a recording canvas

let calls = 0;
const gradient = { addColorStop() {} };
function fakeContext() {
  return new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => { calls++; return gradient; };
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => { calls++; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
ctx.Uint8ClampedArray = Uint8ClampedArray;
const make = document.createElement;
document.createElement = (t) => {
  const e = make(t);
  if (t === 'canvas') {
    e.width = 300; e.height = 150;
    e.getContext = () => fakeContext();
    Object.defineProperty(e, 'isConnected', { value: true, writable: true });
    e.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 300, right: 600, bottom: 300 });
  }
  return e;
};
let frames = [];
ctx.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
ctx.cancelAnimationFrame = () => {};
let clock = 0;
function step(n) {
  for (let i = 0; i < n; i++) {
    const due = frames; frames = [];
    clock += 34;
    for (const f of due) f(clock);
  }
}
const canvasOf = (el) => { let c = null; el.walk((e) => { if (e.tagName === 'CANVAS') c = c || e; }); return c; };
const fire = (el, type, x, y) => el.dispatchEvent({ type, clientX: x, clientY: y, pointerId: 1, stopPropagation() {} });

let n = 0;
const IDS = ['scene-rain', 'scene-aquarium', 'scene-lava'];

// Metadata.
{
  for (const id of IDS) {
    const d = W.registry[id];
    assert.ok(d, `${id} is defined`);
    same(defined.get(id), [MINE], `${id} is defined once, here`);
    assert.strictEqual(d.category, 'tools');
    assert.ok(d.persistent && typeof d.sync === 'function', `${id} keeps its canvas`);
    for (const k of ['min', 'def', 'max']) assert.ok(Array.isArray(d.size[k]) && d.size[k].length === 2);
    assert.ok(d.desc && d.desc.length > 40);
  }
  const css = fs.readFileSync(path.join(RENDERER, 'widgets-scenes.css'), 'utf8');
  for (const m of css.matchAll(/font[^;]*?clamp\((\d+)px/g)) assert.ok(Number(m[1]) >= 12, 'no text under 12 px');
  n++;
}

// Every scene and every select value: 240 frames, touches, no throw, drawn.
{
  for (const id of IDS) {
    const d = W.registry[id];
    const selects = d.props.filter((p) => p.type === 'select');
    const combos = [{}];
    for (const p of selects) for (const [v] of p.options) combos.push({ [p.key]: v });
    combos.push({ fish: 20, plants: false }, { blobs: 14, speed: '1.8' }, { label: false });
    for (const props of combos) {
      const card = document.createElement('div');
      frames = []; calls = 0;
      d.render(card, { s: {}, props: W.propsOf(d, props), tile: { id: 't', w: 6, h: 3 }, extra: {}, act() {} });
      const cv = canvasOf(card);
      assert.ok(cv, `${id} has a canvas`);
      step(60);
      fire(cv, 'pointerdown', 300, 150);
      for (let x = 300; x < 560; x += 20) fire(cv, 'pointermove', x, 150 + (x % 40));
      fire(cv, 'pointerup', 560, 150);
      fire(cv, 'pointerdown', 20, 20); fire(cv, 'pointerup', 20, 20);
      step(180);
      assert.ok(calls > 200, `${id} ${JSON.stringify(props)} draws (${calls} calls)`);
      assert.ok(cv.width > 0 && cv.width <= 8192 && cv.height <= 4096, 'canvas size is bounded');
    }
  }
  n++;
}

// Rain follows the weather and says so.
{
  const d = W.registry['scene-rain'];
  const cases = [[61, 'Rain'], [65, 'Heavy rain'], [71, 'Snow'], [95, 'Thunderstorm'], [45, 'Fog'], [0, 'Dry'], [53, 'Drizzle']];
  for (const [code, label] of cases) {
    const card = document.createElement('div');
    frames = [];
    const extra = { weather: () => ({ ok: true, code, temp: 3.4, place: 'Home' }) };
    d.render(card, { s: {}, props: W.propsOf(d, { mode: 'live', city: 'Home' }), tile: { id: 't', w: 6, h: 3 }, extra, act() {} });
    step(90);
    assert.ok(card.querySelector('sc-tag').textContent.startsWith(`${label} · Home 3°`), `${code} -> ${card.querySelector('sc-tag').textContent}`);
  }
  const card = document.createElement('div');
  d.render(card, { s: {}, props: W.propsOf(d, { mode: 'live', city: '' }), tile: { id: 't', w: 6, h: 3 }, extra: {}, act() {} });
  assert.strictEqual(card.querySelector('sc-tag').textContent, 'Add a city to follow the weather');
  n++;
}

// The panel: one canvas across redraws; new settings rebuild; gone tiles stop.
{
  const d = W.registry['scene-aquarium'];
  const el = document.createElement('div');
  const tile = { id: 'aq', plugin: 'scene-aquarium', w: 6, h: 3, props: {} };
  frames = [];
  d.sync(el, tile, { s: {}, extra: {} });
  const first = canvasOf(el);
  step(5);
  d.sync(el, tile, { s: {}, extra: {} });
  assert.strictEqual(canvasOf(el), first, 'same settings keep the canvas');
  d.sync(el, { ...tile, props: { fish: 3 } }, { s: {}, extra: {} });
  const second = canvasOf(el);
  assert.notStrictEqual(second, first, 'new settings rebuild');
  // A removed canvas stops asking for frames after a while.
  Object.defineProperty(second, 'isConnected', { value: false });
  step(200);
  assert.strictEqual(frames.length, 0, 'the loop stopped');
  el._unmount();
  assert.strictEqual(el._scene, null);
  n++;
}

console.log(`widgets-scenes: ${n} checks passed`);
