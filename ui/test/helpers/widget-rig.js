// A small stand-in for the browser, enough to draw widgets under Node: the
// renderer's widget files run in a VM against a fake DOM, and a tile is drawn
// into a fake element whose text and classes the test then reads.
//
//   const { W, K, draw, text, find, clean } = require('./helpers/widget-rig')(['widgets-system.js']);
//   const card = draw('power', { source: 'cpu' }, { s: { packageWatts: 65 } });
//
// New widget tests use this instead of carrying their own copy.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', '..', 'renderer');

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
    this.title = '';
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

// files: the widgets-*.js to load after palette.js and widget-kit.js.
function widgetRig(files = []) {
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
  const run = (f) => vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
  run('palette.js');
  run('widget-kit.js');
  for (const f of files) run(f);
  const W = ctx.EdgeWidgets;

  // Draws one tile. opts: s (sensor snapshot), extra, w, h (grid cells), id.
  function draw(id, props, opts = {}) {
    const d = W.registry[id];
    assert.ok(d, `no widget "${id}"`);
    const card = document.createElement('div');
    const c = {
      tile: { id: opts.id || 't1', w: opts.w || d.size.def[0], h: opts.h || d.size.def[1], props: props || {} },
      s: opts.s || {}, props: W.propsOf(d, props || {}), preview: !!opts.preview, extra: opts.extra || {},
      act: opts.act || (() => Promise.resolve({ ok: true })),
    };
    c.rerender = () => { card.replaceChildren(); card.className = ''; d.render(card, c); };
    d.render(card, c);
    return card;
  }
  const find = (c, cls) => c.querySelector(`.${cls}`);
  const text = (c, cls) => { const e = cls ? find(c, cls) : c; return e ? e.textContent : ''; };
  // Nothing a person should never read on a tile.
  const clean = (c) => assert.ok(!/undefined|NaN|\[object|Infinity/.test(c.textContent), c.textContent.slice(0, 200));
  // Values made inside the VM belong to another realm, where deepStrictEqual
  // sees a different Array and Object: compare what they hold.
  const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
  return { W, K: W.kit, ctx, document, run, draw, find, text, clean, same, FakeEl };
}

module.exports = Object.assign(widgetRig, { FakeEl });
