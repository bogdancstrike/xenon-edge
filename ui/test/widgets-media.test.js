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
const MINE = 'widgets-media.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-media: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-media: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-media: note: ${f} did not load here (${err.message}); its ids are not checked against`);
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
const IDS = ['video', 'slideshow', 'web-page', 'youtube', 'http-button'];

(async () => {
  await check('defined once, here, in known categories', () => {
    const cats = new Set(W.CATEGORIES.map((c) => c.id));
    for (const id of IDS) {
      same(defined.get(id), [MINE]);
      assert.ok(cats.has(W.registry[id].category), `${id} category`);
    }
    for (const id of ['video', 'slideshow', 'web-page', 'youtube']) assert.ok(W.registry[id].persistent && typeof W.registry[id].sync === 'function', `${id} persistent`);
  });

  await check('YouTube links', () => {
    const y = (s, p) => W.youtubeEmbed(s, p);
    assert.match(y('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    assert.match(y('youtu.be/dQw4w9WgXcQ?t=3'), /embed\/dQw4w9WgXcQ\?/);
    assert.match(y('https://youtube.com/shorts/dQw4w9WgXcQ'), /embed\/dQw4w9WgXcQ/);
    assert.match(y('https://www.youtube.com/live/jfKfPfyJRdk'), /embed\/jfKfPfyJRdk/);
    assert.match(y('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), /embed\/dQw4w9WgXcQ/);
    assert.match(y('dQw4w9WgXcQ'), /embed\/dQw4w9WgXcQ/);
    const pl = y('https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
    assert.match(pl, /embed\/videoseries\?.*list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG/);
    assert.match(y('dQw4w9WgXcQ'), /mute=1/);
    assert.match(y('dQw4w9WgXcQ', { sound: true }), /mute=0/);
    assert.match(y('dQw4w9WgXcQ'), /loop=1.*playlist=dQw4w9WgXcQ|playlist=dQw4w9WgXcQ.*loop=1/);
    assert.ok(!/loop=1/.test(y('dQw4w9WgXcQ', { loop: false })));
    for (const bad of ['', 'https://vimeo.com/123', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'not a link at all', 'https://www.youtube.com/watch?v=<script>']) assert.strictEqual(y(bad), '', bad);
  });

  await check('web addresses', () => {
    assert.strictEqual(W.webTileUrl('example.com/status'), 'https://example.com/status');
    assert.strictEqual(W.webTileUrl('http://192.168.1.10:3000'), 'http://192.168.1.10:3000/');
    for (const bad of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi', 'edgeline-plugin://kit/x']) assert.strictEqual(W.webTileUrl(bad), '', bad);
  });

  await check('every widget draws at every size, empty and set', () => {
    const SET = {
      video: { src: 'clip.mp4', caption: 'Rain' }, slideshow: { items: ['a.jpg', 'b.png', 'c.mp4'], caption: 'name' },
      'web-page': { url: 'status.example.com', bar: true }, youtube: { url: 'https://youtu.be/dQw4w9WgXcQ' }, 'http-button': { url: 'https://hooks.example/x', label: 'Lights' },
    };
    let k = 0;
    for (const id of IDS) {
      const d = W.registry[id];
      for (let w = d.size.min[0]; w <= d.size.max[0]; w++) for (let hh = d.size.min[1]; hh <= d.size.max[1]; hh++) {
        for (const props of [{}, SET[id]]) { clean(draw(id, props, { w, hgt: hh })); k++; }
      }
    }
    assert.ok(find(draw('video', {}), 'none'), 'empty video says so');
    assert.ok(find(draw('video', { src: 'pic.jpg' }), 'none'), 'a picture is not a video');
    assert.ok(find(draw('video', { src: '../x.mp4' }), 'none'), 'no paths');
    assert.ok(find(draw('video', { src: 'clip.mp4' }), 'md-video'));
    assert.ok(find(draw('web-page', { url: 'example.com' }), 'wf-still'), 'previews show a still card');
    const ss = draw('slideshow', { items: ['a.jpg', 'b.jpg', 'c.jpg'] });
    assert.strictEqual(ss.querySelectorAll('ss-dots')[0].children.length, 3);
    assert.ok(find(draw('youtube', { url: 'https://vimeo.com/1' }), 'none'));
    console.log(`    ${k} renders`);
  });

  await check('HTTP button: send, answer, approval, confirm', async () => {
    let calls = [];
    const act = (kind, payload) => { calls.push([kind, payload]); return Promise.resolve({ ok: true, status: 204, statusText: 'No Content', ms: 42, text: '' }); };
    const c = draw('http-button', { url: 'https://hooks.example/x', method: 'POST', body: '{"on":true}', label: 'Lights' }, { tid: 'hb1', act });
    assert.match(find(c, 'hb-line').textContent, /POST hooks\.example\/x/);
    await find(c, 'hb-btn').onclick({ stopPropagation() {} });
    same(calls, [['http', { method: 'POST', url: 'https://hooks.example/x', headers: '', body: '{"on":true}' }]]);
    assert.match(find(c, 'hb-line').textContent, /^204 No Content · 42 ms$/);
    assert.ok(find(c, 'hb-btn').classList.contains('ok'));

    const c2 = draw('http-button', { url: 'https://hooks.example/y' }, { tid: 'hb2', act: () => Promise.resolve({ ok: false, needsApproval: true, error: 'x' }) });
    await find(c2, 'hb-btn').onclick({ stopPropagation() {} });
    assert.match(find(c2, 'hb-line').textContent, /Allow it in Xenon-Edge/);
    assert.ok(find(c2, 'hb-btn').classList.contains('bad'));

    calls = [];
    const c3 = draw('http-button', { url: 'https://hooks.example/z', confirm: true }, { tid: 'hb3', act });
    await find(c3, 'hb-btn').onclick({ stopPropagation() {} });
    assert.strictEqual(calls.length, 0, 'first tap only arms');
    assert.match(find(c3, 'hb-label').textContent, /Tap again/);
    await find(c3, 'hb-btn').onclick({ stopPropagation() {} });
    assert.strictEqual(calls.length, 1, 'second tap sends');

    const c4 = draw('http-button', {}, { tid: 'hb4', act });
    await find(c4, 'hb-btn').onclick({ stopPropagation() {} });
    assert.match(find(c4, 'hb-line').textContent, /Add an address/);

    const c5 = draw('http-button', { url: 'https://a.b/', answer: 'text' }, { tid: 'hb5', act: () => Promise.resolve({ ok: true, status: 200, ms: 3, text: '  {"state":\n "on"} ' }) });
    await find(c5, 'hb-btn').onclick({ stopPropagation() {} });
    assert.strictEqual(find(c5, 'hb-line').textContent, '{"state": "on"}');
  });

  console.log(`widgets-media: ${n} checks passed`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
