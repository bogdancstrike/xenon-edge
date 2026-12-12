'use strict';
// widgets-visualizer and audio-levels: the FFT finds a tone in the right
// band, silence is silent, beats are found and rate-limited; every one of
// the 23 effects draws (on a fake canvas that rejects NaN) at three sizes,
// with every palette; pw-record starts with the first tile and stops after
// the last; the chosen effect does not rebuild the tile.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-visualizer.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-visualizer: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-visualizer: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-visualizer: note: ${f} did not load here (${err.message}); its ids are not checked against`);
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
// A 2D context that accepts every call and fails on a NaN or infinite number.
function fakeCtx(log) {
  const grad = { addColorStop(o, c) { assert.ok(Number.isFinite(o) && o >= 0 && o <= 1, `stop ${o}`); assert.ok(!/NaN|undefined/.test(c), `colour ${c}`); } };
  return new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return (...a) => { a.forEach((v) => assert.ok(Number.isFinite(v), `${k} ${a}`)); return grad; };
      if (k === 'drawImage') return () => { log.n++; };
      return (...a) => { log.n++; a.forEach((v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)}(${a.join(',')})`); }); };
    },
    set(t, k, v) { if (typeof v === 'string') assert.ok(!/NaN|undefined/.test(v), `${String(k)} = ${v}`); if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} = ${v}`); t[k] = v; return true; },
  });
}
const origCreate = document.createElement;
document.createElement = (t) => { const e = origCreate(t); if (String(t) === 'canvas') { e.width = 0; e.height = 0; const log = { n: 0 }; e.getContext = () => fakeCtx(log); } return e; };
const V = W._visualizer;
const A = require('../audio-levels.js');
const { EventEmitter } = require('events');

(async () => {
  await check('audio: a tone lands in its band, silence is silent, it is fast', () => {
    const edges = A.bandEdges();
    assert.strictEqual(edges.length, A.BANDS);
    for (let i = 1; i < edges.length; i++) assert.ok(edges[i][0] >= edges[i - 1][1] - 0 && edges[i][1] > edges[i][0], `band ${i} ${edges[i]}`);
    for (const hz of [60, 440, 1000, 5000]) {
      const s = new Float64Array(A.N).map((_, i) => 0.4 * Math.sin((2 * Math.PI * hz * i) / A.RATE));
      const st = {}; let r;
      for (let k = 0; k < 4; k++) r = A.analyse(s, st);
      const top = r.bands.indexOf(Math.max(...r.bands));
      const [a, b] = edges[top];
      const lo = (a * A.RATE) / A.N, hi = (b * A.RATE) / A.N;
      assert.ok(hz >= lo * 0.85 && hz <= hi * 1.15, `${hz} Hz in band ${top} (${lo}–${hi})`);
      assert.ok(!r.silent && r.rms > 0.5);
      assert.strictEqual(r.wave.length, A.WAVE);
    }
    const z = A.analyse(new Float64Array(A.N), {});
    assert.ok(z.silent && Math.max(...z.bands) === 0 && !z.beat);
  });

  await check('audio: beats on bass hits, not on a steady hum, at most every 180 ms', () => {
    let now = 0;
    const st = { now: () => now };
    const quiet = new Float64Array(A.N).map((_, i) => 0.02 * Math.sin((2 * Math.PI * 70 * i) / A.RATE));
    const loud = new Float64Array(A.N).map((_, i) => 0.6 * Math.sin((2 * Math.PI * 70 * i) / A.RATE));
    for (let k = 0; k < 30; k++) { now += 33; A.analyse(quiet, st); }
    // A steady hum keeps the gain on itself: no beats.
    let beats = 0;
    for (let k = 0; k < 30; k++) { now += 33; if (A.analyse(quiet, st).beat) beats++; }
    assert.strictEqual(beats, 0, 'steady hum');
    // Kick, rest, kick… after a quiet stretch with a lowered gain.
    st.gain = 2;
    let kicks = 0;
    for (let k = 0; k < 40; k++) { now += 33; if (A.analyse(k % 8 === 0 ? loud : quiet, st).beat) kicks++; }
    assert.ok(kicks >= 2, `kicks found: ${kicks}`);
    // A hit 100 ms after a beat is not another beat; 200 ms after, it is.
    assert.strictEqual(A.analyse(loud, { now: () => now, gain: 2, bassAvg: 0.01, lastBeat: now - 100 }).beat, false);
    assert.strictEqual(A.analyse(loud, { now: () => now, gain: 2, bassAvg: 0.01, lastBeat: now - 200 }).beat, true);
  });

  await check('audio: pw-record runs while a tile wants it, mic only if all want it', async () => {
    const runs = [];
    const fakeSpawn = (cmd, args) => {
      const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
      p.kill = () => { p.killed = true; setTimeout(() => p.emit('exit', 0), 0); };
      runs.push({ cmd, args, p });
      return p;
    };
    const sent = [];
    const a = A.create({ send: (m) => sent.push(m), spawnFn: fakeSpawn });
    a.want('t1', true, 'output');
    assert.strictEqual(runs.length, 1);
    assert.ok(runs[0].cmd === 'pw-record' && runs[0].args.join(' ').includes('stream.capture.sink = true'), runs[0].args.join(' '));
    a.want('t2', true, 'output');
    assert.strictEqual(runs.length, 1, 'one recorder for two tiles');
    // 1 kHz in two chunks, one with an odd byte left over.
    const pcm = Buffer.alloc(A.N * 2);
    for (let i = 0; i < A.N; i++) pcm.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 1000 * i) / A.RATE)), i * 2);
    runs[0].p.stdout.emit('data', pcm.subarray(0, 1001));
    runs[0].p.stdout.emit('data', pcm.subarray(1001));
    await new Promise((r) => setTimeout(r, 80));
    const last = sent[sent.length - 1];
    assert.ok(last && last.ok && !last.silent && last.bands.length === 64, JSON.stringify(last).slice(0, 120));
    a.want('t1', false); a.want('t2', true, 'mic');
    assert.ok(runs.length === 2 && !runs[1].args.join(' ').includes('capture.sink'), 'mic when every tile asks for it');
    a.want('t2', false);
    await new Promise((r) => setTimeout(r, 3200));
    assert.ok(runs[1].p.killed && !a.running, 'stops after the last tile goes');
    // No pw-record: the tiles hear why.
    const b = A.create({ send: (m) => sent.push(m), spawnFn: () => { const e = new Error('nope'); e.code = 'ENOENT'; const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.kill = () => {}; setTimeout(() => p.emit('error', e), 0); return p; } });
    b.want('x', true, 'output');
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(/pw-record is not installed/.test(sent[sent.length - 1].error || ''));
    b.want('x', false); b.stop(); a.stop();
  });

  await check('visualizer: 23 effects in five families, all drawable, every palette', () => {
    assert.strictEqual(V.EFFECTS.length, 23);
    same([...new Set(V.EFFECTS.map((e) => e[1]))], V.FAMILIES.map((f) => f[0]));
    for (const [id] of V.EFFECTS) assert.ok(typeof V.DRAW[id] === 'function', id);
    const log = { n: 0 };
    for (const [pal] of V.PALETTES) {
      const P = V.makePalette(pal, '#FF5B1E', 200);
      for (const x of [0, 0.3, 1, 1.4, -1]) assert.ok(/^rgba?\(\d+,\d+,\d+(,[\d.]+)?\)$/.test(P.css(x, 0.5)), `${pal} ${P.css(x, 0.5)}`);
    }
    const P = V.makePalette('spectrum', '#FF5B1E', 0);
    for (const [id] of V.EFFECTS) {
      for (const [w, ht] of [[320, 90], [1600, 300], [500, 700]]) {
        const mem = {};
        for (let k = 0; k < 5; k++) {
          const f = V.demoFrame(k * 0.3);
          if (k === 2) f.beat = true;
          V.DRAW[id](fakeCtx(log), w, ht, f, k * 0.3, P, mem, 1);
        }
        // Silence too.
        V.DRAW[id](fakeCtx(log), w, ht, { ok: true, bands: new Array(64).fill(0), wave: new Array(128).fill(0), rms: 0, beat: false }, 2, P, mem, 2);
      }
    }
    assert.ok(log.n > 1000);
    same(V.resample([0, 1, 0.5, 0.25], 2), [1, 0.5]);
    assert.strictEqual(V.circleBands(new Array(64).fill(0.5), 96).length, 96);
  });

  await check('visualizer: preview draws, a saved effect does not rebuild the tile', () => {
    const d = W.registry['audio-visualizer'];
    assert.ok(d && d.persistent && d.category === 'media');
    same(defined.get('audio-visualizer'), [MINE]);
    const z = d.size;
    for (const [w, hgt] of [z.min, z.def, z.max]) {
      const card = document.createElement('div');
      d.render(card, { tile: { id: 'p', w, h: hgt }, s: {}, props: W.propsOf(d, {}), preview: true, extra: {} });
      clean(card);
    }
    const asked = [];
    ctx.edgeline = { audioLevels: (id, on, src) => asked.push([on, src]), onAudioLevels() {} };
    const el = document.createElement('div');
    const c2 = { s: { nowPlaying: { valid: true, title: 'Song', artist: 'Band' } }, act: () => Promise.resolve({ ok: true }) };
    d.sync(el, { id: 'v1', plugin: 'audio-visualizer', w: 8, h: 2, props: { source: 'mic' } }, c2);
    const first = el._media;
    assert.ok(/Song/.test(el.textContent) && /Band/.test(el.textContent), 'the track shows');
    d.sync(el, { id: 'v1', plugin: 'audio-visualizer', w: 8, h: 2, props: { source: 'mic', effect: 'vu' } }, c2);
    assert.strictEqual(el._media, first, 'saving the effect keeps the canvas');
    d.sync(el, { id: 'v1', plugin: 'audio-visualizer', w: 8, h: 2, props: { source: 'output' } }, c2);
    assert.notStrictEqual(el._media, first, 'a new source rebuilds it');
    el._unmount();
    same(asked, [[true, 'mic'], [false, 'mic'], [true, 'output'], [false, 'output']]);
    delete ctx.edgeline;
  });

  console.log(`widgets-visualizer: ${n} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
