'use strict';
// widgets-clipboard: the Clipboard shelf draws at every size (preview,
// off, empty, full); a tap copies, a star toggles, a hold opens the
// actions; the tabs and filters narrow the list; it lets go when removed.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-clipboard.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-clipboard: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-clipboard: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-clipboard: note: ${f} did not load here (${err.message}); its ids are not checked against`);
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
const tgt = { closest: () => null };
(async () => {
  await check('clipboard shelf: previews draw at every size', () => {
    const d = W.registry['clipboard-shelf'];
    assert.ok(d && d.persistent && d.category === 'desktop');
    same(defined.get('clipboard-shelf'), [MINE]);
    for (const [w, hgt] of [d.size.min, d.size.def, d.size.max]) {
      const card = document.createElement('div');
      d.render(card, { tile: { id: 'p', w, h: hgt }, s: {}, props: W.propsOf(d, {}), preview: true, extra: {} });
      clean(card);
      assert.ok(card.querySelectorAll('cs-item').length === 6, 'six demo items');
    }
  });

  await check('clipboard shelf: off, then on; tap, star, hold, tabs, filters', async () => {
    const calls = [];
    let push = null;
    const view = (over) => ({ ok: true, enabled: true, paused: false, skipped: 1, where: '~/.config/x/clipboard', groups: [], ...over });
    let current = view({ enabled: false, items: [] });
    ctx.edgeline = {
      clip: (op, args) => { calls.push([op, args]); return Promise.resolve(op === 'get' ? current : { ok: true }); },
      onClipboard: (cb) => { push = cb; },
    };
    const d = W.registry['clipboard-shelf'];
    const el = document.createElement('div');
    d.sync(el, { id: 'c1', plugin: 'clipboard-shelf', w: 6, h: 4, props: {} }, {});
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(/Clipboard history is off/.test(el.textContent) && /~\/\.config\/x\/clipboard/.test(el.textContent), el.textContent.slice(0, 160));
    el.querySelector('cs-on').dispatchEvent({ type: 'click', stopPropagation() {} });
    same(calls.pop(), ['enable', { on: true }]);
    const t = Date.now();
    push(view({ items: [
      { id: 'a', kind: 'text', text: 'hello there', at: t - 5000, app: 'Code', fav: false },
      { id: 'b', kind: 'link', text: 'https://example.com/page', at: t - 70000, app: 'Firefox', fav: true },
      { id: 'c', kind: 'image', text: '', w: 800, h: 600, at: t - 9e6, app: '', fav: false, thumb: 'data:image/png;base64,AAAA' },
    ] }));
    clean(el);
    assert.strictEqual(el.querySelectorAll('cs-item').length, 3);
    assert.ok(/example\.com/.test(el.textContent) && /800×600/.test(el.textContent) && /1 secret not kept/.test(el.textContent));
    // A tap copies it and says so.
    const first = el.querySelectorAll('cs-item')[0];
    first.dispatchEvent({ type: 'pointerdown', button: 0, target: tgt });
    first.dispatchEvent({ type: 'pointerup', button: 0, target: tgt });
    same(calls.pop(), ['copy', { id: 'a' }]);
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(/Copied/.test(el.textContent), 'feedback');
    // The star.
    el.querySelectorAll('cs-star')[0].dispatchEvent({ type: 'click', stopPropagation() {} });
    same(calls.pop(), ['fav', { id: 'a' }]);
    // Hold: the actions, and Delete.
    const second = el.querySelectorAll('cs-item')[1];
    second.dispatchEvent({ type: 'pointerdown', button: 0, target: tgt });
    await new Promise((r) => setTimeout(r, 600));
    assert.ok(el.querySelector('cs-acts'), 'actions open after a hold');
    const del = el.querySelectorAll('cs-act').find((b) => /Delete/.test(b.textContent));
    del.dispatchEvent({ type: 'click', stopPropagation() {} });
    same(calls.pop(), ['delete', { id: 'b' }]);
    // A finger that scrolls is neither a tap nor a hold.
    const third = el.querySelectorAll('cs-item')[2];
    const before = calls.length;
    third.dispatchEvent({ type: 'pointerdown', button: 0, target: tgt });
    third.dispatchEvent({ type: 'pointercancel' });
    third.dispatchEvent({ type: 'pointerup', button: 0, target: tgt });
    await new Promise((r) => setTimeout(r, 600));
    assert.strictEqual(calls.length, before);
    assert.ok(!el.querySelector('cs-acts'));
    // Favourites tab, Pictures filter.
    el.querySelectorAll('cs-tab')[1].dispatchEvent({ type: 'click', stopPropagation() {} });
    assert.strictEqual(el.querySelectorAll('cs-item').length, 1);
    el.querySelectorAll('cs-tab')[0].dispatchEvent({ type: 'click', stopPropagation() {} });
    el.querySelectorAll('cs-chip').find((c) => /Pictures/.test(c.textContent)).dispatchEvent({ type: 'click', stopPropagation() {} });
    assert.strictEqual(el.querySelectorAll('cs-item').length, 1);
    assert.ok(/800×600/.test(el.textContent));
    // Paused says so.
    push(view({ paused: true, items: [] }));
    assert.ok(/Paused/.test(el.textContent));
    el._unmount();
    assert.strictEqual(W._clipboard.shelf.tiles.size, 0, 'removed tiles stop listening');
    delete ctx.edgeline;
  });

  console.log(`widgets-clipboard: ${n} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
