'use strict';
// The second wave of Media & alerts and Web & feeds widgets
// (renderer/widgets-media2.js, renderer/widgets-web2.js) and their feeds
// (feeds-mediaweb.js): unique ids and complete metadata, scoped CSS with no
// type under 12 px, the pure helpers, the feeds refusing bad input before any
// request, and every widget rendering without throwing at its smallest,
// default and largest size and both extreme shapes, in the editor's preview
// and on the panel, with data, while waiting, after a failure and with no
// feeds, with and without a song playing, with and without sound in the
// window, and when each of its buttons is pressed. A tiny fake DOM stands in
// for the browser; nothing here needs a network. All data below is made up.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = ['widgets-media2.js', 'widgets-web2.js'];
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);

// ------------------------------------------------------------------ fake DOM

function makeStyle() {
  const st = {};
  Object.defineProperty(st, 'setProperty', { value(k, v) { st[k] = String(v); }, enumerable: false });
  Object.defineProperty(st, 'getPropertyValue', { value(k) { return st[k] || ''; }, enumerable: false });
  Object.defineProperty(st, 'removeProperty', { value(k) { delete st[k]; }, enumerable: false });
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
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get firstChild() { return this.children[0] || null; }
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
  removeAttribute(k) { delete this.attributes[k]; }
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
const timers = new Set();
const ctx = {
  console, Date, Math, Intl, JSON, Promise, Uint32Array, Float32Array, TextEncoder, document, encodeURIComponent, decodeURIComponent,
  setTimeout: (f, ms) => unref(setTimeout(f, ms)), clearTimeout,
  setInterval: (f, ms) => { const t = unref(setInterval(f, ms)); timers.add(t); return t; }, clearInterval: (t) => { timers.delete(t); clearInterval(t); },
  Event: class { constructor(type) { this.type = type; } },
  CustomEvent: class { constructor(type, o) { this.type = type; this.detail = (o || {}).detail; } },
  performance: { now: () => Number(process.hrtime.bigint() / 1000n) / 1000 },
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// Sound, for the second pass: an <audio> and a WebAudio graph that only count.
const sound = { plays: 0, graphs: 0 };
class FakeParam { constructor() { this.value = 0; } setValueAtTime() {} linearRampToValueAtTime() {} exponentialRampToValueAtTime() {} setTargetAtTime() {} cancelScheduledValues() {} }
class FakeNode {
  constructor() { this.gain = new FakeParam(); this.frequency = new FakeParam(); this.Q = new FakeParam(); this.type = ''; this.buffer = null; this.loop = false; }
  connect(n) { return n; } disconnect() {} start() {} stop() {}
}
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 800; this.state = 'running'; this.destination = new FakeNode(); sound.graphs++; }
  createBuffer(ch, len) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { getChannelData: (i) => d[i], length: len }; }
  createBufferSource() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); }
  createGain() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
class FakeAudio extends FakeEl {
  constructor() { super('audio'); this.paused = true; this.currentTime = 0; this.duration = NaN; this.volume = 1; this.preload = ''; this.src = ''; }
  play() { sound.plays++; this.paused = false; this.dispatchEvent({ type: 'playing' }); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent({ type: 'pause' }); }
  load() {}
}
const withSound = (on) => {
  ctx.AudioContext = on ? FakeAudioContext : undefined;
  ctx.Audio = on ? FakeAudio : undefined;
};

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
// then these files if the dashboard does not load them yet, then stage.js.
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/<script src="(widgets-[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
const index = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
for (const f of MINE) {
  if (!files.includes(f)) { console.warn(`widgets-media-web2: note: dashboard.html does not load ${f} yet`); files.push(f); }
  if (!index.includes(`src="${f}"`)) console.warn(`widgets-media-web2: note: index.html does not load ${f} yet`);
}
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (MINE.includes(f)) throw err;
    console.warn(`widgets-media-web2: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const R = W.registry;
const mineOf = (f) => [...defined].filter(([, fs2]) => fs2.includes(f)).map(([id]) => id);
const media = mineOf('widgets-media2.js');
const web = mineOf('widgets-web2.js');
const mine = [...media, ...web];
let n = 0;

// ------------------------------------------------------------- metadata

assert.ok(W.CATEGORIES.some((c) => c.id === 'media'), 'media category');
assert.ok(W.CATEGORIES.some((c) => c.id === 'web'), 'web category');
assert.ok(media.length >= 7, `at least 7 media widgets (${media.length})`);
assert.ok(web.length >= 11, `at least 11 web widgets (${web.length})`);
for (const id of media) assert.strictEqual(R[id].category, 'media', `${id}: in media`);
for (const id of web) assert.strictEqual(R[id].category, 'web', `${id}: in web`);
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color'];
for (const id of mine) {
  const d = R[id];
  assert.strictEqual(defined.get(id).length, 1, `${id}: defined once (in ${defined.get(id)})`);
  assert.ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case id`);
  assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 200 && d.desc.endsWith('.'), `${id}: desc (${d.desc.length})`);
  assert.ok(/^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
  const { min, def, max } = d.size;
  for (const k of [0, 1]) {
    assert.ok(min[k] >= 1 && min[k] <= def[k] && def[k] <= max[k], `${id}: size ${min} <= ${def} <= ${max}`);
    assert.ok(max[k] <= [16, 6][k], `${id}: fits a 16x6 page`);
  }
  const keys = new Set();
  for (const p of d.props) {
    assert.ok(p.key && !keys.has(p.key), `${id}: prop key ${p.key} unique`);
    keys.add(p.key);
    assert.ok(PROP_TYPES.includes(p.type), `${id}.${p.key}: type ${p.type}`);
    assert.ok(p.label, `${id}.${p.key}: label`);
    assert.ok('default' in p, `${id}.${p.key}: default`);
    if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default among options`);
    if (p.type === 'number' || p.type === 'range') assert.ok(p.default >= p.min && p.default <= p.max, `${id}.${p.key}: default within min..max`);
    if (p.type === 'bool') assert.strictEqual(typeof p.default, 'boolean', `${id}.${p.key}: bool default`);
  }
  n++;
}

// The CSS: each widget has rules, every selector is scoped to them, and no
// type goes under 12 px.
function checkCss(file, ids) {
  const css = fs.readFileSync(path.join(RENDERER, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\$[A-Z]/.test(css), `${file}: placeholders expanded`);
  for (const id of ids) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
  const idsRe = ids.map((x) => x.replace(/-/g, '\\-')).join('|');
  const one = new RegExp(`^(body\\.reduce-motion\\s+)?\\.w-(${idsRe})(?![\\w-])`);
  const isList = new RegExp(`^(body\\.reduce-motion\\s+)?:is\\(((\\.w-(${idsRe}))(,\\s*)?)+\\)(?![\\w-])`);
  for (const m of css.matchAll(/(^|[{}])\s*([^{}@]+)\{/g)) {
    const sel = m[2].trim();
    if (/^(from|to|\d+(\.\d+)?%)/.test(sel)) continue;
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    for (const part of parts) assert.ok(one.test(part.trim()) || isList.test(part.trim()), `${file}: selector not scoped to these widgets: ${part.trim()}`);
  }
  // A font size is a px floor of 12 or more, a share of at least 1em of a
  // parent that has one, or the row sizes set from the tile in JS.
  for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
    const v = m[1].trim();
    const floor = v.match(/^(clamp|max)\(\s*([\d.]+)px/);
    const px = v.match(/^([\d.]+)px$/);
    const em = v.match(/^([\d.]+)em$/);
    const ok = (floor && Number(floor[2]) >= 12) || (px && Number(px[1]) >= 12) || (em && Number(em[1]) >= 1) || /^(inherit|var\(--[tm]\)|calc\(var\(--t\) \* 1(\.\d+)?\))$/.test(v);
    assert.ok(ok, `${file}: font-size with a 12 px floor: ${v}`);
  }
  // Card positioning belongs to the dashboard: never overridden here.
  assert.ok(!/\.w-[a-z0-9-]+\s*\{[^}]*\bposition\s*:/.test(css), `${file}: a card rule sets position`);
}
checkCss('widgets-media2.css', media);
checkCss('widgets-web2.css', web);
n++;

// ------------------------------------------------------------ pure helpers

const M2 = W.media2;
const W2 = W.web2;
same(M2.parseHistory('1797000000 | Artist A | Song One | Album\nnot a line\n0 | x | y\n1797000100 | | Song Two'), [
  { at: 1797000000000, artist: 'Artist A', title: 'Song One', album: 'Album' },
  { at: 1797000100000, artist: '', title: 'Song Two', album: '' },
], 'history lines');
const st = M2.myStations('Calm FM | https://radio.example.org/stream\nhttp://insecure.example.org/x\nhttps://bare.example.net/live.mp3\njavascript:alert(1)');
same(st.map((s) => [s.name, s.url]), [['Calm FM', 'https://radio.example.org/stream'], ['bare.example.net', 'https://bare.example.net/live.mp3']], 'own stations: https only');
const wv = M2.waveOf('A song', 120);
assert.ok(wv.length === 120 && wv.every((x) => x > 0 && x <= 1), 'waveform heights');
same(M2.waveOf('A song', 120), wv, 'waveform is stable for a song');
assert.notDeepStrictEqual(M2.waveOf('Another song', 120), wv, 'waveform differs between songs');
same([M2.mmss(0), M2.mmss(61), M2.mmss(3725), M2.mmss(-4)], ['0:00', '1:01', '1:02:05', '0:00'], 'mm:ss');
assert.ok(Object.keys(M2.SOUNDS).length >= 5, 'sleep sounds');
same([W2.num(999), W2.num(1234), W2.num(25000), W2.num(2500000)], ['999', '1.2k', '25k', '2.5M'], 'compact numbers');
same([W2.countdown(0), W2.countdown(90e3), W2.countdown(3 * 3600e3 + 5 * 60e3), W2.countdown(2 * 864e5 + 3 * 3600e3)], ['0m', '1m', '3h 5m', '2d 3h'], 'countdown');
const g = W2.fit(20, 1000, 300, 300, 60, 3);
assert.ok(g.cols === 3 && g.rows === 5 && g.shown === 15, `fit ${JSON.stringify(g)}`);
const g2 = W2.fit(2, 1000, 300, 300, 60, 3);
assert.ok(g2.shown === 2 && g2.cols * g2.rows >= 2 && g2.rows <= 2, `fit few ${JSON.stringify(g2)}`);
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(W2.localDate()), 'local date');
assert.ok(W2.teamColor({ abbr: 'X', color: '#000000', alt: '#ffcc00' }) === '#ffcc00' && W2.teamColor({ abbr: 'X', color: '#336699' }) === '#336699', 'team colours read on dark');
n++;

const mod = require('../feeds-mediaweb');
same(mod._parseLrc('[00:01.50]first line\n[00:03.00][00:09.25]again\n[ar:someone]\nno stamp\n[01:02]last'), [[1500, 'first line'], [3000, 'again'], [9250, 'again'], [62000, 'last']], 'LRC');
assert.strictEqual(mod._bareTitle('Song Name (2011 Remaster)'), 'Song Name');
assert.strictEqual(mod._bareTitle('Song Name - Live at Somewhere'), 'Song Name');
assert.strictEqual(mod._bareTitle('Plain'), 'Plain');
const t0 = mod._tileXY(0, 0, 1);
assert.ok(Math.abs(t0.x - 1) < 1e-9 && Math.abs(t0.y - 1) < 1e-9, 'tile of 0,0');
const lon = mod._tileXY(51.5, -0.12, 6);
assert.ok(Math.floor(lon.x) === 31 && Math.floor(lon.y) === 21, `London tile ${JSON.stringify(lon)}`);
const rss = `<rss><channel><item><title>First &amp; best</title><link>https://news.example.org/a</link><description>&lt;p&gt;Some words&lt;/p&gt;</description>
<pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate><media:thumbnail url="https://img.example.org/a.jpg"/></item>
<item><title>Second</title><link>javascript:alert(1)</link></item></channel></rss>`;
const news = mod._parseNews(rss, 10);
assert.ok(news.length === 2 && news[0].title === 'First & best' && news[0].url === 'https://news.example.org/a' && news[0].when === Date.UTC(2026, 11, 11, 10), `news ${JSON.stringify(news[0])}`);
assert.ok(!/^javascript/i.test(news[1].url || ''), 'no script links');
assert.ok(mod._hostOk('mastodon.social') && !mod._hostOk('localhost') && !mod._hostOk('router.local') && !mod._hostOk('10.0.0.1') && !mod._hostOk('a/b.com'), 'host check');
same(mod._pngSize('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAANOCAIAAA'), { w: 512, h: 846 }, 'png size');
same(mod._pngSize('data:image/jpeg;base64,/9j/4AAQ'), { w: 0, h: 0 }, 'no size for others');
n++;

// ------------------------------------------------------------ render smoke

const NOW = Date.now();
const H = 3600e3;
const img = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const team = (abbr, name, score, winner, color) => ({ abbr, name, full: `${name} FC`, score: String(score), color, alt: '#ffffff', record: '', winner });
const FEED_ANSWERS = {
  mw_lyrics: (p) => (p.title === 'Silent Piece' ? { ok: true, at: NOW, found: true, instrumental: true, synced: [], plain: [], track: p.title, artist: p.artist }
    : p.title === 'Unknown Song' ? { ok: true, at: NOW, found: false, instrumental: false, synced: [], plain: [], track: '', artist: '' }
      : p.title === 'Loose Words' ? { ok: true, at: NOW, found: true, instrumental: false, synced: [], plain: ['one line here', '', 'and another line'], track: p.title, artist: p.artist }
        : { ok: true, at: NOW, found: true, instrumental: false, plain: [], track: p.title, artist: p.artist,
          synced: Array.from({ length: 40 }, (_, i) => [i * 4000, i % 7 === 6 ? '' : `Made-up line number ${i + 1}${i === 9 ? ' that is quite a bit longer than all of the others around it' : ''}`]) }),
  mw_radio: () => ({ ok: true, at: NOW, tag: 'jazz', cc: '', stations: Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, name: `Station ${i + 1}`, url: `https://radio.example.org/s${i}`,
    codec: 'MP3', bitrate: 128, country: 'Somewhere', cc: 'XX', tags: ['jazz'], votes: 10, clicks: 5, home: '', logo: i % 2 ? img : '' })) }),
  mw_podcasts: () => ({ ok: true, at: NOW, shows: [{ name: 'Show One', author: 'Someone', art: img, error: '' }, { name: 'Show Two', author: '', art: '', error: 'no podcast called “x”' }],
    items: Array.from({ length: 12 }, (_, i) => ({ title: `Episode ${100 - i}: a made-up title`, at: NOW - i * 20 * H, dur: 1800 + i * 60, audio: i % 3 ? `https://cdn.example.org/e${i}.mp3` : '', url: 'https://pod.example.org/e', show: i % 2 ? 'Show One' : 'Show Two' })) }),
  mw_devto: (p) => ({ ok: true, at: NOW, tag: p.tag, days: p.days, items: Array.from({ length: 12 }, (_, i) => ({ title: `Article ${i + 1} about things`, author: `Writer ${i}`, reactions: 500 - i * 30, comments: 40 - i, minutes: 3 + i, tags: ['javascript'], at: NOW - i * H, url: i % 2 ? 'https://dev.to/x/y' : '' })) }),
  mw_scores: (p) => ({ ok: true, at: NOW, league: 'League', key: p.league, events: p.league === 'mlb' ? [] : p.league === 'nhl' ? [
    { id: 'a', at: NOW + H, state: 'pre', detail: '', clock: '', home: team('AAA', 'Alpha', 0, false, '#000000'), away: team('BBB', 'Beta', 0, false, 'bad'), venue: 'Arena', tv: 'Channel' }] : [
    { id: 'a', at: NOW - H, state: 'in', detail: '2nd 5:00', clock: '5:00', home: team('AAA', 'Alpha', 2, false, '#112233'), away: team('BBB', 'Beta', 1, false, '#445566'), venue: 'Arena', tv: '' },
    { id: 'b', at: NOW - 4 * H, state: 'post', detail: 'Final', clock: '', home: team('CCC', 'Gamma', 3, true, '#778899'), away: team('DDD', 'Delta', 1, false, ''), venue: '', tv: '' },
    ...Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, at: NOW + (i + 1) * 30 * 864e5 / 30, state: 'pre', detail: '', clock: '', home: team(`H${i}`, `Home ${i}`, 0, false, '#204060'), away: team(`A${i}`, `Away ${i}`, 0, false, '#602040'), venue: '', tv: i % 2 ? 'TV' : '' }))] }),
  mw_table: () => ({ ok: true, at: NOW, league: 'League', season: '2026-27', entries: Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, team: `Team ${String.fromCharCode(65 + i)}`, abbr: `T${i}`, played: 14, won: 10 - (i >> 1), drawn: 2, lost: i >> 1, gd: 10 - i, points: 40 - i * 2,
    note: i < 4 ? { color: '#81D6AC', text: 'Top' } : i > 16 ? { color: '#FF7F84', text: 'Down' } : null })) }),
  mw_news: () => ({ ok: true, at: NOW, outlet: 'Some News', key: 'bbc', items: Array.from({ length: 14 }, (_, i) => ({ title: `Headline ${i + 1} about a made-up event`, desc: i < 3 ? 'A short made-up summary.' : '', when: NOW - i * H, url: 'https://news.example.org/x', image: i === 0 ? img : '' })) }),
  mw_radar: (p) => ({ ok: true, at: NOW, place: `${p.city}, XX`, z: p.zoom, cols: 4, rows: 3, px: 500, py: 300, base: Array(12).fill(img), labels: Array(12).fill(img),
    frames: Array.from({ length: p.frames }, (_, i) => ({ time: NOW - (p.frames - 1 - i) * 6e5, tiles: Array(12).fill(img) })) }),
  mw_trending: (p) => ({ ok: true, at: NOW, lang: p.lang, days: p.days, items: Array.from({ length: 12 }, (_, i) => ({ name: `owner${i}/repo-${i}`, desc: i % 4 ? 'A made-up project.' : '', stars: 3000 - i * 200, forks: 30, lang: i % 3 ? 'Rust' : '', created: NOW - i * 864e5, url: 'https://github.com/o/r' })) }),
  mw_xkcd: (p) => ({ ok: true, at: NOW, num: p.mode === 'random' ? 100 + (p.n || 0) : 3000, title: 'A Comic', alt: 'Some hover text.', image: img, w: p.mode === 'random' ? 900 : 300, h: 400, date: '2026-12-11', latest: 3000, url: 'https://xkcd.com/3000/' }),
  mw_fedi: (p) => ({ ok: true, at: NOW, server: p.server, kind: p.kind, items: Array.from({ length: 10 }, (_, i) => (p.kind === 'statuses'
    ? { title: `A made-up post number ${i}`, site: '@someone', boosts: 10 + i, favs: 20 + i, replies: 2, at: NOW - i * H, url: 'https://mastodon.social/@x/1' }
    : p.kind === 'tags' ? { title: `#tag${i}`, uses: [1, 2, 3, 4, 5, 6, 7 + i], url: 'https://mastodon.social/tags/x' }
      : { title: `A shared link ${i}`, desc: 'About it.', site: 'example.org', uses: i === 3 ? [] : [0, 0, 1, 2, 3, 5, 8], url: 'https://example.org/a' })) }),
  mw_tv: (p) => ({ ok: true, at: NOW, cc: p.country, date: p.date, items: Array.from({ length: 16 }, (_, i) => ({ show: `Show ${i + 1}`, ep: `Episode title ${i}`, season: i === 0 ? 999 : 2, number: i + 1, at: NOW + (i - 2) * 1800e3,
    time: '20:00', runtime: i === 1 ? 0 : 60, network: 'Channel', genres: ['Drama'], rating: 7, poster: i % 2 ? img : '', url: 'https://www.tvmaze.com/episodes/1', premiere: i === 3 })) }),
  mw_f1: () => ({ ok: true, at: NOW, season: '2026', rounds: 22, round: 7,
    next: { round: 8, name: 'Made-up Grand Prix', circuit: 'A Circuit', place: 'A Town', at: NOW + 3 * 864e5, sessions: [{ k: 'fp1', at: NOW + 864e5 }, { k: 'sq', at: NOW - H }, { k: 'sprint', at: NOW + 2 * 864e5 }, { k: 'quali', at: NOW + 2.5 * 864e5 }, { k: 'race', at: NOW + 3 * 864e5 }] },
    drivers: Array.from({ length: 20 }, (_, i) => ({ pos: i + 1, code: `D${String(i).padStart(2, '0')}`, name: `Driver ${i + 1}`, team: 'Team', teamId: ['mercedes', 'ferrari', 'unknown_team'][i % 3], points: 300 - i * 12, wins: i < 3 ? 3 - i : 0 })),
    teams: Array.from({ length: 10 }, (_, i) => ({ pos: i + 1, name: `Team ${i + 1}`, id: 'mclaren', points: 500 - i * 40, wins: 1 })),
    last: { name: 'Previous Grand Prix', at: NOW - 7 * 864e5, podium: [{ code: 'D00', name: 'One', team: 'T', teamId: 'ferrari' }, { code: 'D01', name: 'Two', team: 'T', teamId: 'mclaren' }, { code: 'D02', name: 'Three', team: 'T', teamId: 'x' }] } }),
  mw_books: (p) => ({ ok: true, at: NOW, period: p.period, items: Array.from({ length: 16 }, (_, i) => ({ title: `Book ${i + 1}`, author: i % 3 ? `Author ${i}` : '', year: i % 2 ? 1990 + i : 0, editions: 3, url: 'https://openlibrary.org/works/OL1W', image: i % 2 ? img : '' })) }),
};
// The F1 off-season (no next race) is drawn too.
const OFFSEASON = () => ({ ...FEED_ANSWERS.mw_f1(), next: null });
const asked = new Set();
const feeds = {
  rich: (name, params) => { asked.add(name); assert.ok(FEED_ANSWERS[name], `unknown feed ${name}`); return FEED_ANSWERS[name](params || {}); },
  wait: () => null,
  fail: () => ({ ok: false, error: 'the service answered 503' }),
  empty: (name, params) => {
    const r = FEED_ANSWERS[name](params || {});
    for (const k of ['items', 'events', 'entries', 'stations', 'frames', 'drivers']) if (Array.isArray(r[k])) r[k] = [];
    if (name === 'mw_f1') r.next = null;
    return r;
  },
  off: (name, params) => (name === 'mw_f1' ? OFFSEASON() : feeds.rich(name, params)),
};

const playing = (title) => ({
  nowPlaying: { valid: true, player: 'spotify', status: 'Playing', title, artist: 'Some Artist', album: 'Some Album', positionUs: 42e6, lengthUs: 200e6 },
  players: [{ valid: true, player: 'spotify', status: 'Playing', title, artist: 'Some Artist', album: 'Some Album', positionUs: 42e6, lengthUs: 200e6, canSeek: true, art: 'https://i.example.org/c.jpg' },
    { valid: true, player: 'firefox', status: 'Paused', title: 'A video', artist: '', positionUs: 0, lengthUs: 0 }],
});
const SENSORS = [{}, playing('Plain Song'), playing('Silent Piece'), playing('Unknown Song'), playing('Loose Words'),
  { nowPlaying: { valid: true, player: 'vlc', status: 'Paused', title: 'Paused Song', artist: '', positionUs: 0, lengthUs: 0 }, players: [] }];

const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
function renderOnce(def, size, props, feed, preview, acts, s = {}, tid = `t-${def.id}`) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  page.tiles = [raw];
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  card.dataset.icon = def.icon;
  const extra = feed ? { feed, feedRetry: () => {}, feedMeta: () => null, pages: { pages: [page] } } : {};
  const c = {
    s, extra, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); again.className = 'card'; def.render(again, c); renders++; },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props).slice(0, 60)}`;
  assert.ok(card.className.includes(`w-${def.id}`) || /is-(waiting|failed)/.test(card.className) || card.children.length, `${where}: card has w-${def.id}`);
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 160)}"`);
  assert.ok(!/loading…/i.test(card.textContent), `${where}: no bare loading text`);
  card.walk((e) => {
    for (const [k, v] of Object.entries(e.style)) assert.ok(!/NaN|undefined|Infinity/.test(String(v)), `${where}: style ${k}: ${v} on ${e.className}`);
  });
  return { card, c };
}
function pressAll(card, where) {
  const targets = [];
  card.walk((e) => { if ((e.listeners.click || []).length) targets.push(e); });
  for (const t of targets) {
    const ev = { type: 'click', timeStamp: 0, clientX: 10, clientY: 5, currentTarget: t, target: t, stopPropagation() {}, preventDefault() {} };
    try { t.dispatchEvent(ev); } catch (err) { throw new Error(`${where}: pressing "${t.textContent.slice(0, 30)}" threw ${err.stack}`); }
    presses++;
  }
  return targets.length;
}

const EXTRA_VARIANTS = {
  'synced-lyrics': [{ offset: 5000 }, { offset: -5000 }],
  'internet-radio': [{ stations: 'Mine | https://my.example.org/live\nnot a url' }, { tag: '', country: 'DE' }, { volume: 0 }, { volume: 100 }],
  'recently-played': [{ history: `${Math.floor(NOW / 1000) - 60} | A | One | X\n${Math.floor(NOW / 1000) - 7200} | B | Two | Y\n${Math.floor(NOW / 1000) - 86400 * 3} | C | Three |` }, { keep: 1 }],
  'podcast-episodes': [{ shows: '' }],
  'live-scores': [{ league: 'nba', follow: 'Gamma' }, { follow: 'nobody' }],
  'league-table': [{ follow: 'Team T' }, { follow: 'T19' }],
  'rain-radar': [{ city: '' }, { frames: 1 }, { zoom: 3 }],
  'github-trending': [{ lang: 'C++' }],
  'fediverse-trends': [{ server: '' }],
  'tv-tonight': [{ from: 0 }, { from: 23 }],
};
const okActs = ['props', 'launch', 'media'];

for (const id of mine) {
  const def = R[id];
  const variants = [{}];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  variants.push(...(EXTRA_VARIANTS[id] || []));
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  const isMedia = media.includes(id);
  for (const [k, size] of sizes.entries()) {
    for (const props of variants) {
      for (const feed of [feeds.rich, feeds.wait, feeds.fail, feeds.empty, feeds.off, null]) {
        for (const preview of [true, false]) {
          for (const s of isMedia ? SENSORS : [{}]) {
            // Every size with the default props; the other props at two sizes.
            if (props !== variants[0] && k > 1) continue;
            const acts = [];
            const { card } = renderOnce(def, size, props, feed, preview, acts, s);
            pressAll(card, `${id} ${size}`);
            if (preview) assert.ok(!acts.some(([kk]) => ['props', 'launch', 'media'].includes(kk)), `${id}: acted in the preview (${JSON.stringify(acts[0])})`);
            for (const [kk, p] of acts) {
              assert.ok(okActs.includes(kk), `${id}: acts only with ${okActs} (${kk})`);
              if (kk === 'launch') assert.ok(p.kind === 'url' && /^https:\/\//.test(p.target), `${id}: opens an https page (${p.target})`);
              if (kk === 'media') assert.ok(typeof p.action === 'string' && p.action, `${id}: a media action`);
              if (kk === 'props') assert.ok(p && typeof p === 'object' && !Array.isArray(p), `${id}: props patch`);
            }
          }
        }
      }
    }
  }
  // In the preview, waiting for a feed shows sample data marked SAMPLE.
  if (/withData\(c, ctx, 'mw_/.test(def.render.toString())) {
    const { card } = renderOnce(def, def.size.def, {}, feeds.wait, true, [], {});
    assert.ok(card.textContent.includes('SAMPLE') || /none|Nothing/.test(card.textContent), `${id}: preview sample is labelled`);
  }
  n++;
}
same([...asked].sort(), Object.keys(FEED_ANSWERS).sort(), 'feeds the widgets use');
n++;

// With sound in the window: the radio and podcasts play through one <audio>,
// sleep sounds build a WebAudio graph, and pressing again stops them.
withSound(true);
function tap(id, match, props = {}, size = R[id].size.def, s = {}) {
  const acts = [];
  const { card } = renderOnce(R[id], size, props, feeds.rich, false, acts, s, `tap-${id}`);
  let hit = null;
  const classes = (e) => { const out = []; e.walk((x) => out.push(x.className)); return out.join(' '); };
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && (match instanceof RegExp ? match.test(e.textContent.trim()) || match.test(classes(e)) : e.textContent.trim() === match)) hit = e; });
  assert.ok(hit, `${id}: a "${match}" button`);
  hit.dispatchEvent({ type: 'click', timeStamp: 0, clientX: 150, stopPropagation() {}, preventDefault() {} });
  return acts;
}
tap('internet-radio', /Station 2/);
assert.ok(sound.plays >= 1 && ctx.__m2Audio.state !== 'idle' && ctx.__m2Audio.src === 'https://radio.example.org/s1', `radio plays (${ctx.__m2Audio.state} ${ctx.__m2Audio.src})`);
for (const id of ['internet-radio', 'podcast-episodes']) for (const size of [R[id].size.min, R[id].size.def, R[id].size.max]) {
  const { card } = renderOnce(R[id], size, {}, feeds.rich, false, [], {}, `tap-${id}`);
  pressAll(card, `${id} ${size} with sound`);
}
const before = sound.graphs;
tap('sleep-sounds', /m2-sl-orb/);
assert.ok(sound.graphs > before, 'sleep sounds start a WebAudio graph');
for (const size of [R['sleep-sounds'].size.min, R['sleep-sounds'].size.def, R['sleep-sounds'].size.max]) {
  const { card } = renderOnce(R['sleep-sounds'], size, { minutes: '15' }, feeds.rich, false, [], {}, 'tap-sleep-sounds');
  assert.ok(!/No sound here/.test(card.textContent), 'sleep sounds can play here');
  pressAll(card, `sleep-sounds ${size} with sound`);
}
// Media controls reach the player that is playing.
const ctl = tap('album-poster', /fa-forward-step|m2-ap-next|next/i, {}, R['album-poster'].size.def, playing('Plain Song'));
assert.ok(ctl.some(([k, p]) => k === 'media' && p.player === 'spotify'), `album poster controls the player (${JSON.stringify(ctl)})`);
// A history entry is saved through props once a song has played a while.
const hist = [];
renderOnce(R['recently-played'], [8, 2], { after: 0 }, feeds.rich, false, hist, playing('Plain Song'), 'hist');
renderOnce(R['recently-played'], [8, 2], { after: 0 }, feeds.rich, false, hist, playing('Plain Song'), 'hist');
assert.ok(hist.every(([k]) => k === 'props'), 'history saves only props');
withSound(false);
for (const t of timers) clearInterval(t);
n++;

// ----------------------------------------------------------- feed checks
const { FEEDS, TTL, feed } = require('../feeds');
(async () => {
  let m = 0;
  for (const name of Object.keys(FEED_ANSWERS)) {
    assert.ok(FEEDS.includes(name), `feed ${name} registered`);
    assert.ok(TTL[name] >= 1 && TTL[name] === mod.TTL[name], `ttl ${name}`);
    m++;
  }
  for (const name of Object.keys(mod.FEEDS)) assert.ok(/^mw_/.test(name) && FEED_ANSWERS[name], `feed ${name} is used and prefixed`);
  // Bad input is refused before any request is made.
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re, `${name}: ${r.error}`); m++; };
  await bad('mw_lyrics', { title: '', artist: 'x' }, /playing/);
  await bad('mw_radio', { tag: '<script>' }, /genre/);
  await bad('mw_radio', { tag: 'jazz', country: 'Germany' }, /two letters/);
  await bad('mw_podcasts', { shows: '' }, /show/);
  await bad('mw_podcasts', { shows: 'http://plain.example.org/feed' }, /https/);
  await bad('mw_podcasts', { shows: 'https://localhost/feed.xml' }, /https/);
  await bad('mw_devto', { tag: 'two words' }, /one word/);
  await bad('mw_radar', { city: '' }, /city/);
  await bad('mw_radar', { city: '../../etc' }, /city/);
  await bad('mw_trending', { lang: 'x"; drop' }, /language/);
  await bad('mw_fedi', { server: 'localhost', kind: 'links' }, /host name/);
  await bad('mw_fedi', { server: '192.168.1.1', kind: 'links' }, /host name/);
  await bad('mw_tv', { country: 'USA' }, /two letters/);
  // Fixed hosts only: no feed builds a request from a free-form address
  // other than the podcast feeds and the Mastodon server, both checked above.
  const src = fs.readFileSync(path.join(__dirname, '..', 'feeds-mediaweb.js'), 'utf8');
  assert.ok(!/api[_-]?key|token\s*[:=]\s*['"][^'"]+['"]|secret/i.test(src.replace(/API key|apikey/gi, '')), 'no keys or secrets in the feeds');
  assert.ok((src.match(/AbortSignal\.timeout/g) || []).length >= 1, 'requests time out');
  m += 2;
  console.log(`widgets-media-web2: ${n} checks passed (${media.length} media + ${web.length} web widgets, ${renders} renders, ${presses} presses); feeds: ${m} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
