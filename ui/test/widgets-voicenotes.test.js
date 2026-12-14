'use strict';
// widgets-voicenotes: the Voice notes tile draws at every size (preview,
// empty, full); the mic starts and stops a recording, Cancel throws it away;
// play, pause and delete work; recording updates do not rebuild the list;
// it lets go when removed.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-voicenotes.js';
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
  Audio: class { constructor() { this.paused = true; this.currentTime = 0; this.duration = 6; this.readyState = 1; this.l = {}; } addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); } emit(t) { for (const f of this.l[t] || []) f(); } play() { this.paused = false; this.emit('play'); return Promise.resolve(); } pause() { this.paused = true; this.emit('pause'); } removeAttribute() {} },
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
if (!files.includes(MINE)) { console.warn(`widgets-voicenotes: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-voicenotes: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-voicenotes: note: ${f} did not load here (${err.message}); its ids are not checked against`);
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
  const click = (e) => e.dispatchEvent({ type: 'click', stopPropagation() {}, clientX: 150 });
  await check('voice notes: previews draw at every size', () => {
    const d = W.registry['voice-notes'];
    assert.ok(d && d.persistent && d.category === 'info');
    same(defined.get('voice-notes'), [MINE]);
    for (const [w, hgt] of [d.size.min, d.size.def, d.size.max]) {
      const card = document.createElement('div');
      d.render(card, { tile: { id: 'p', w, h: hgt }, s: {}, props: W.propsOf(d, {}), preview: true, extra: {} });
      clean(card);
      assert.strictEqual(card.querySelectorAll('vn-note').length, 4, 'four demo notes');
      assert.ok(/Groceries/.test(card.textContent) && /Tap to record/.test(card.textContent));
    }
  });

  await check('voice notes: record, cancel, play, pause, delete, unmount', async () => {
    const calls = [];
    let push = null;
    const t = Date.now();
    const notes = [{ id: 'vaaaaaa1', at: t - 60000, ms: 6000, name: '' }, { id: 'vaaaaaa2', at: t - 9e6, ms: 125000, name: 'Groceries' }];
    ctx.edgeline = {
      voice: (op, args) => { calls.push([op, args]); return Promise.resolve(op === 'get' ? { ok: true, recording: null, notes: [] } : { ok: true }); },
      onVoiceNotes: (cb) => { push = cb; },
    };
    const d = W.registry['voice-notes'];
    const el = document.createElement('div');
    d.sync(el, { id: 'v1', plugin: 'voice-notes', w: 6, h: 3, props: {} }, {});
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(/No notes yet/.test(el.textContent), el.textContent.slice(0, 120));
    same(calls.splice(0), [['get', null]]);
    push({ ok: true, recording: null, notes });
    clean(el);
    assert.strictEqual(el.querySelectorAll('vn-note').length, 2);
    assert.ok(/Groceries/.test(el.textContent) && /2:05/.test(el.textContent) && /2 · 2:11/.test(el.textContent));
    // The mic starts a recording; updates move the clock without rebuilding the list.
    click(el.querySelector('vn-mic'));
    same(calls.pop(), ['start', null]);
    const row = el.querySelector('vn-note');
    push({ ok: true, recording: { id: 'vrec0001', ms: 3200, level: 0.7, max: 600000 }, notes });
    assert.ok(el.querySelector('w-voice-notes').classList.contains('vn-rec'));
    assert.strictEqual(el.querySelector('vn-time').textContent, '0:03');
    assert.strictEqual(el.querySelector('vn-note'), row, 'list kept');
    push({ ok: true, recording: { id: 'vrec0001', ms: 545000, level: 0.2, max: 600000 }, notes });
    assert.ok(/0:55 left/.test(el.textContent));
    click(el.querySelector('vn-cancel'));
    same(calls.pop(), ['cancel', null]);
    push({ ok: true, recording: null, notes });
    assert.ok(!el.querySelector('w-voice-notes').classList.contains('vn-rec'));
    // Play, then pause.
    click(el.querySelector('vn-play'));
    assert.ok(el.querySelector('vn-note').classList.contains('on'));
    click(el.querySelector('vn-play'));
    assert.ok(!el.querySelector('vn-note').classList.contains('on'));
    // Delete asks first.
    const del = el.querySelectorAll('vn-del')[1];
    click(del);
    assert.ok(!calls.length && /Delete\?/.test(del.textContent));
    click(del);
    same(calls.pop(), ['delete', { id: 'vaaaaaa2' }]);
    // An error from the recorder is shown.
    push({ ok: false, error: 'pw-record is not installed (PipeWire)', recording: null, notes });
    assert.ok(/pw-record is not installed/.test(el.textContent));
    el._unmount();
    assert.strictEqual(W._voice.shelf.tiles.size, 0, 'removed tiles stop listening');
    delete ctx.edgeline;
  });

  await check('voice notes: dates and clocks read naturally', () => {
    const V = W._voice;
    assert.strictEqual(V.clock(0), '0:00');
    assert.strictEqual(V.clock(65400), '1:05');
    const now = new Date(2026, 11, 12, 15, 0).getTime();
    assert.strictEqual(V.when(new Date(2026, 11, 12, 9, 5).getTime(), now), 'Today 09:05');
    assert.strictEqual(V.when(new Date(2026, 11, 11, 23, 59).getTime(), now), 'Yesterday 23:59');
    // Day and month in the order of the app's language (1 Nov, or Nov 1 on a US system).
    assert.ok(/^(\d{1,2} \w{3}|\w{3} \d{1,2}) 10:00$/.test(V.when(new Date(2026, 10, 1, 10, 0).getTime(), now)));
  });

  console.log(`widgets-voicenotes: ${n} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
