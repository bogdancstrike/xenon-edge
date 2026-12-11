'use strict';
// The Gaming widgets (renderer/widgets-gaming.js) and their feeds
// (feeds-gaming.js): unique ids and complete metadata, scoped CSS with no type
// under 12 px, the game rules (word scoring, blackjack hands, chess moves,
// initiative lists), every widget rendering without throwing at its smallest,
// default and largest size and both extreme shapes, in the editor's preview
// and on the panel, with data, while waiting, after a failure and with no
// feeds, and when each of its buttons is pressed; then the local feeds read a
// made-up home folder (MangoHud logs, Steam, Heroic and Lutris files) and the
// web feeds refuse bad input before any request, so nothing here needs a
// network. A tiny fake DOM stands in for the browser.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-gaming.js';
const same = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);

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
const K = W.kit;
const defined = new Map();
let current = '';
const define = W.define;
W.define = (d) => { defined.set(d.id, [...(defined.get(d.id) || []), current]); return define(d); };

// Every widgets-*.js the dashboard loads (so ids are checked against them),
// then this file if the dashboard does not load it yet, then stage.js.
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const files = [...html.matchAll(/<script src="(widgets-[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
if (!files.includes(MINE)) { console.warn(`widgets-gaming: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-gaming: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-gaming: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const G = W.gaming;
let n = 0;

// ------------------------------------------------------------- metadata

assert.ok(W.CATEGORIES.some((c) => c.id === 'gaming' && c.label === 'Gaming' && c.icon === 'fa-solid fa-gamepad'), 'gaming category');
assert.ok(mine.length >= 16, `at least 16 widgets (${mine.length})`);
for (const id of mine) assert.strictEqual(R[id].category, 'gaming', `${id}: in gaming`);
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'sensor'];
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here (also in: ${defined.get(id)})`);
  assert.ok(/^gm-[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case gm- id`);
  assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 200, `${id}: desc (${d.desc.length})`);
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

// The CSS: each widget has rules, and every selector is scoped to them.
const css = fs.readFileSync(path.join(RENDERER, 'widgets-gaming.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(!css.includes('$ALL'), 'CSS placeholders expanded');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
const idsRe = mine.map((x) => x.replace(/-/g, '\\-')).join('|');
const one = new RegExp(`^\\.w-(${idsRe})(?![\\w-])`);
const isList = new RegExp(`^:is\\(((\\.w-(${idsRe}))(,\\s*)?)+\\)(?![\\w-])`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%)/.test(sel)) continue;
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  for (const part of parts) assert.ok(one.test(part.trim()) || isList.test(part.trim()), `CSS selector not scoped to a gaming widget: ${part.trim()}`);
}
n++;
// No text under 12 px: every font-size in the CSS has a floor of 12 px or more.
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const c = v.match(/^clamp\(\s*([\d.]+)px/);
  const mx = v.match(/^max\(\s*([\d.]+)px/);
  const px = v.match(/^([\d.]+)px$/);
  const inh = v === '1em' || v === 'inherit';
  assert.ok(inh || (c && Number(c[1]) >= 12) || (mx && Number(mx[1]) >= 12) || (px && Number(px[1]) >= 12), `font-size with a 12 px floor: ${v}`);
}
n++;

// -------------------------------------------------------------- the rules

// Word scoring counts repeated letters once per letter in the answer.
same(G.score('speed', 'abide'), ['gm-x', 'gm-x', 'gm-y', 'gm-x', 'gm-y'], 'speed vs abide');
same(G.score('eerie', 'there'), ['gm-y', 'gm-x', 'gm-y', 'gm-x', 'gm-g'], 'eerie vs there');
same(G.score('crane', 'crane'), Array(5).fill('gm-g'), 'a win');
assert.ok(G.words.length >= 500 && G.words.every((w) => /^[a-z]{5}$/.test(w)) && new Set(G.words).size === G.words.length, 'the word list: five lowercase letters, no repeats');
n++;
// Blackjack hands: aces count 11 until that would bust.
same(G.handValue([{ r: 'A' }, { r: 'K' }]), { v: 21, soft: true });
same(G.handValue([{ r: 'A' }, { r: 'A' }, { r: '9' }]), { v: 21, soft: true });
same(G.handValue([{ r: 'K' }, { r: 'Q' }, { r: '5' }]), { v: 25, soft: false });
same(G.handValue([{ r: 'A' }, { r: '6' }, { r: '10' }]), { v: 17, soft: false });
n++;
// Chess: castling moves the rook, en passant takes the pawn, promotion keeps the colour.
const castle = G.applyUci(G.fenBoard('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'e1g1');
same(castle[7], ['R', '', '', '', '', 'R', 'K', ''], 'white castles short');
const long = G.applyUci(G.fenBoard('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'), 'e8c8');
same(long[0], ['', '', 'k', 'r', '', '', '', 'r'], 'black castles long');
const ep = G.applyUci(G.fenBoard('8/8/8/3pP3/8/8/8/8 w - d6 0 1'), 'e5d6');
assert.ok(ep[2][3] === 'P' && ep[3][3] === '' && ep[3][4] === '', 'en passant');
const promo = G.applyUci(G.fenBoard('8/P7/8/8/8/8/7p/8 w - - 0 1'), 'a7a8q');
assert.strictEqual(promo[0][0], 'Q', 'white promotes to a queen');
assert.strictEqual(G.applyUci(G.fenBoard('8/P7/8/8/8/8/7p/8 b - - 0 1'), 'h2h1n')[7][7], 'n', 'black under-promotes to a knight');
n++;
// Initiative lists parse, sort by initiative and write back the same.
const party = G.parseParty('Wolf | 6 | 11/11 | 13\nAria | 19 | 27/27 | 15 | Poisoned, Prone, Made up\n | 3\nGoblin | x | 7\nOgre | 12');
same(party.map((x) => x.name), ['Aria', 'Ogre', 'Wolf', 'Goblin'], 'sorted by initiative');
same(party[0].cond, ['Poisoned', 'Prone'], 'only known conditions');
same([party[3].hp, party[3].max, party[3].init], [7, 7, 0], 'bare HP and a bad initiative');
same(G.parseParty(G.partyText(party)), party, 'round trip');
// Releases: a date you know, or a Steam app id to look up.
const rel = G.parseReleases('Iron Harbor | 2027-03-14\n1030300\nsteam:620 | Portal 2\nnonsense line\n | 2027-01-01');
same(rel.map((x) => [x.name, x.appid, !!x.exact]), [['Iron Harbor', '', true], ['', '1030300', false], ['Portal 2', '620', false], ['Untitled', '', true]], 'release lines');
assert.strictEqual(new Date(rel[0].at).getDate(), 14, 'a local date');
// Little formatters.
same([G.span(45), G.span(14 * 60), G.span(2 * 3600 + 14 * 60), G.span(3 * 86400)], ['45s', '14m', '2h 14m', '3d 0h']);
same([G.clock(65), G.clock(3725)], ['1:05', '1:02:05']);
same([G.prettyGame('Cyberpunk2077'), G.prettyGame('HollowKnight'), G.prettyGame('BaldursGate3'), G.prettyGame('cs2')], ['Cyberpunk 2077', 'Hollow Knight', 'Baldurs Gate 3', 'Cs2']);
assert.match(G.verdict({ avg: 140, p1: 120 }).text, /^Smooth/);
assert.match(G.verdict({ avg: 140, p1: 50 }).text, /^Heavy stutter/);
assert.match(G.verdict({}).text, /Not enough/);
n++;

// ------------------------------------------------------------ render smoke

const NOW = Date.now();
const IMG = 'data:image/jpeg;base64,AAAA';
const S = G.samples;
const withImages = (lib) => ({ ...lib, games: lib.games.map((g, i) => ({ ...g, launch: i % 3 === 0 ? `steam://rungameid/${100 + i}` : i % 3 === 1 ? `heroic://launch?appName=Game${i}&runner=legendary` : `lutris:rungameid/${i}`, cover: i % 2 ? IMG : '', hero: i === 0 ? IMG : '' })) });
const FEED_ANSWERS = {
  g_fps: () => ({ ok: true, at: NOW, ...S.g_fps() }),
  g_sessions: () => ({ ok: true, at: NOW, ...S.g_sessions() }),
  g_library: () => ({ ok: true, at: NOW, ...withImages(S.g_library()) }),
  g_news: () => ({ ok: true, at: NOW, ...S.g_news(), capsules: { 1091500: IMG } }),
  g_free: () => { const f = S.g_free(); f.giveaways[0].image = IMG; f.deals[1].image = IMG; return { ok: true, at: NOW, ...f }; },
  g_releases: () => ({ ok: true, at: NOW, items: [{ appid: '1030300', name: 'Hollow Knight: Silksong', at: NOW + 20 * 864e5, coming: true, display: 'date_full', text: '', url: 'https://store.steampowered.com/app/1030300' },
    { appid: '620', name: 'Portal 2', at: NOW - 3 * 864e5, coming: false, display: '', text: '' }, { appid: '999', name: '', missing: true }] }),
  g_dota: () => ({ ok: true, at: NOW, ...S.g_dota(), avatar: IMG }),
  g_helldivers: () => ({ ok: true, at: NOW, ...S.g_helldivers() }),
  g_puzzle: () => ({ ok: true, at: NOW, ...S.g_puzzle() }),
};
// The local feeds with nothing found, and the session after the game closed.
const EMPTY = {
  g_fps: () => ({ ok: true, at: NOW, found: false, folder: '~/.local/share/MangoHud', searched: ['~/.local/share/MangoHud', '~'] }),
  g_sessions: () => ({ ok: true, at: NOW, found: false, folder: '~/.local/share/MangoHud', searched: ['~'], sessions: [] }),
  g_library: () => ({ ok: true, at: NOW, found: { steam: true, heroic: false, lutris: false }, total: 0, games: [] }),
  g_news: () => ({ ok: true, at: NOW, auto: true, apps: [], items: [], capsules: {} }),
  g_free: () => ({ ok: true, at: NOW, show: 'both', giveaways: [], deals: [] }),
  g_releases: () => ({ ok: true, at: NOW, items: [] }),
  g_dota: () => ({ ok: true, at: NOW, name: 'Someone', id: '1', avatar: '', rank: '', leaderboard: 0, wl: { win: 0, lose: 0 }, matches: [], url: 'https://www.opendota.com/players/1' }),
  g_helldivers: () => ({ ok: true, at: NOW, war: 801, players: 0, byFaction: {}, campaigns: [], major: null }),
  g_puzzle: () => ({ ok: true, at: NOW, ...S.g_puzzle(), id: 'other', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', solution: ['g8f8'], themes: [] }),
};
const asked = new Set();
const feeds = {
  rich: (name, params) => { asked.add(name); assert.ok(FEED_ANSWERS[name], `unknown feed ${name}`); return FEED_ANSWERS[name](params || {}); },
  empty: (name) => EMPTY[name](),
  done: (name, params) => (name === 'g_fps' ? { ok: true, at: NOW, ...S.g_fps_done() } : FEED_ANSWERS[name](params || {})),
  wait: () => null,
  fail: () => ({ ok: false, error: 'the service answered 503' }),
};
const SENSORS = [{}, { gpuUtilPct: 97, gpuTempC: 92, cpuTempC: 85, gpuMemUsedGiB: 9.2, gpuMemTotalGiB: 20, cpuLoadPct: 46 }, { gpuUtilPct: -1, gpuTempC: -1, cpuTempC: null }];
const GAME_URI = /^(steam:\/\/rungameid\/\d+|heroic:\/\/launch\?[\w=&%.:-]+|lutris:rungameid\/\d+)$/;
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
function renderOnce(def, size, props, feed, preview, acts, tid = `t-${def.id}`, s = {}) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const extra = feed ? { feed, feedRetry: () => {}, feedMeta: () => null } : {};
  const c = {
    s, extra, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); def.render(again, c); renders++; check(again, `${def.id} rerender`); },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props).slice(0, 60)}`;
  assert.ok(card.className.includes(`w-${def.id}`) || /is-(waiting|failed)/.test(card.className), `${where}: card has w-${def.id}`);
  check(card, where);
  return { card, c };
}
function check(card, where) {
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
  assert.ok(!/loading…/i.test(card.textContent), `${where}: no bare loading text`);
}
function pressAll(card, where) {
  const targets = [];
  card.walk((e) => { if ((e.listeners.click || []).length) targets.push(e); });
  for (const t of targets) {
    const ev = { type: 'click', timeStamp: 0, clientX: 10, clientY: 5, stopPropagation() {}, preventDefault() {} };
    try { t.dispatchEvent(ev); } catch (err) { throw new Error(`${where}: pressing "${t.textContent.slice(0, 30)}" threw ${err.stack}`); }
    presses++;
  }
}

const EXTRA_VARIANTS = {
  'gm-fps': [{ target: 0 }, { target: 144 }, { folder: '' }],
  'gm-debrief': [{ target: 240 }],
  'gm-break': [{ every: 10, length: 1 }, { every: 'x' }],
  'gm-releases': [{ games: 'Iron Harbor | 2027-03-14\n1030300\nsteam:620 | Portal 2\nOld one | 2020-01-01' }, { games: 'Only | 2027-01-01' }, { games: '1030300\n999' }],
  'gm-dota': [{ account: '12345678' }, { account: '76561197972611406' }],
  'gm-patches': [{ apps: '730, 1145360' }],
  'gm-wordle': [{ played: 10, wins: 7, streak: 3 }],
  'gm-blackjack': [{ bank: 0 }, { bank: 5 }, { bank: 'x' }],
  'gm-life': [{ players: '4', life: '40,12,0,-3', names: '' }, { players: '3', start: 40, life: '1,2' }, { start: 'x' }],
  'gm-initiative': [{ party: '' }, { turn: 3, round: 4 }, { party: 'Solo | 10 | 0/10 | 12 | Stunned\nZed | 1 | 5/5 | 10 | Poisoned, Prone, Charmed, Blinded' }, { turn: 99 }],
};

for (const id of mine) {
  const def = R[id];
  const variants = [{}];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  variants.push(...(EXTRA_VARIANTS[id] || []));
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  let k = 0;
  for (const size of sizes) {
    for (const props of variants) {
      for (const feed of [feeds.rich, feeds.empty, feeds.done, feeds.wait, feeds.fail, null]) {
        for (const preview of [true, false]) {
          const acts = [];
          const s = SENSORS[k++ % SENSORS.length];
          const { card } = renderOnce(def, size, props, feed, preview, acts, `t-${id}-${k}`, s);
          pressAll(card, `${id} ${size}`);
          if (preview) assert.ok(!acts.some(([kd]) => kd === 'props' || kd === 'launch'), `${id}: acted in the preview`);
          for (const [kd, p] of acts) {
            assert.ok(['props', 'launch'].includes(kd), `${id}: acts only with props or launch (${kd})`);
            if (kd === 'launch') assert.ok(p.kind === 'url' && (/^https:\/\//.test(p.target) || GAME_URI.test(p.target)), `${id}: opens an https page or starts a game (${p.target})`);
            if (kd === 'props') for (const key of Object.keys(p)) assert.ok(def.props.some((x) => x.key === key), `${id}: saves only its own props (${key})`);
          }
        }
      }
    }
  }
  // In the preview, waiting for a feed shows sample data marked SAMPLE.
  const { card } = renderOnce(def, def.size.def, {}, feeds.wait, true, []);
  if (/withData\(c, ctx, 'g_/.test(def.render.toString())) assert.ok(card.textContent.includes('SAMPLE'), `${id}: preview sample is labelled`);
  n++;
}
same([...asked].sort(), Object.keys(FEED_ANSWERS).sort(), 'feeds the widgets use');
n++;

// ------------------------------------------------------- taps that act

function find(card, match) {
  let hit = null;
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && (match instanceof RegExp ? match.test(e.textContent.trim()) : e.textContent.trim() === match)) hit = e; });
  return hit;
}
const click = (e) => e.dispatchEvent({ type: 'click', timeStamp: 0, stopPropagation() {} });
function tap(id, match, props = {}, size = R[id].size.def, feed = feeds.rich) {
  const acts = [];
  const tid = `tap-${id}-${Math.random()}`;
  const { card } = renderOnce(R[id], size, props, feed, false, acts, tid);
  const hit = find(card, match);
  assert.ok(hit, `${id}: a "${match}" button in "${card.textContent.slice(0, 200)}" (${card.className})`);
  click(hit);
  return { acts, tid, card };
}
// A cover starts its game through the launcher.
const lib = tap('gm-library', /Cyberpunk 2077/).acts;
same(lib[0], ['launch', { kind: 'url', target: 'steam://rungameid/100', browser: '' }], 'a cover starts the game');
same(tap('gm-continue', /Cyberpunk 2077/).acts[0][1].target, 'steam://rungameid/100', 'continue: the hero starts the last game');
// A sample library without launch addresses starts nothing.
assert.strictEqual(tap('gm-library', /Cyberpunk 2077/, {}, [8, 3], (name) => ({ ok: true, at: NOW, ...S[name]() })).acts.length, 0, 'no launch without an address');
// News and deals open their page.
assert.match(tap('gm-patches', /Hotfix 2\.31/).acts[0][1].target, /^https:\/\/store\.steampowered\.com\//);
assert.match(tap('gm-free', /Tunnel Runner/).acts[0][1].target, /^https:\/\/www\.gamerpower\.com\//);
assert.strictEqual(find(renderOnce(R['gm-patches'], [6, 3], { open: false }, feeds.rich, false, []).card, /Hotfix 2\.31/), null, 'open off: posts are not buttons');
n++;
// The life counter and the initiative tracker keep their state in props.
same(tap('gm-life', '+5', { players: '2', start: 20 }, [6, 3]).acts[0], ['props', { life: '25,20' }], 'life +5');
same(tap('gm-initiative', /Next/).acts[0], ['props', { turn: 1, round: 1 }], 'next turn');
same(tap('gm-initiative', /Next/, { turn: 4 }).acts[0], ['props', { turn: 0, round: 2 }], 'a new round');
// Damage from the HP bar rewrites the party line.
{
  const acts = [];
  const { card, c } = renderOnce(R['gm-initiative'], [8, 3], {}, null, false, acts, 'init-hp');
  click(find(card, /Goblin boss/));
  const again = new FakeEl('div');
  R['gm-initiative'].render(again, c);
  click(find(again, '−5'));
  assert.ok(acts.length === 1 && /Goblin boss \| 15 \| 16\/21 \| 17/.test(acts[0][1].party), `damage saved: ${JSON.stringify(acts)}`);
}
// Blackjack: a deal takes the bet from the chips.
{
  const { acts } = tap('gm-blackjack', /^Deal 25$/, { bank: 1000 }, [6, 3], null);
  assert.ok(acts.length >= 1 && acts[0][0] === 'props' && acts[0][1].bank === 975, `deal: ${JSON.stringify(acts)}`);
  same(tap('gm-blackjack', /New 1,000 chips/, { bank: 3 }, [6, 3], null).acts[0], ['props', { bank: 1000 }], 'out of chips');
}
n++;
// Five letters: typing the answer wins and counts the game.
{
  const acts = [];
  const { card, c, tid } = (() => { const t = 'wordle-win'; const r = renderOnce(R['gm-wordle'], [8, 4], { mode: 'endless' }, null, false, acts, t); return { ...r, tid: t }; })();
  const st = K.state(`gm-wd:${tid}`);
  assert.ok(G.words.includes(st.answer), 'the answer is a word from the list');
  for (const ch of st.answer) click(find(card, ch.toUpperCase()));
  click(find(card, 'ENTER'));
  assert.strictEqual(st.done, 'won');
  same(acts[0], ['props', { played: 1, wins: 1, streak: 1 }], 'a win is counted');
  const again = new FakeEl('div');
  R['gm-wordle'].render(again, c);
  assert.ok(again.textContent.includes(st.answer.toUpperCase()), 'the word is shown at the end');
  // Six wrong guesses lose and reset the streak.
  const acts2 = [];
  const r2 = renderOnce(R['gm-wordle'], [8, 4], { mode: 'endless', played: 4, wins: 4, streak: 4 }, null, false, acts2, 'wordle-lose');
  const st2 = K.state('gm-wd:wordle-lose');
  const wrong = G.words.find((w) => w !== st2.answer);
  for (let i = 0; i < 6; i++) { for (const ch of wrong) click(find(r2.card, ch.toUpperCase())); click(find(r2.card, 'ENTER')); }
  assert.strictEqual(st2.done, 'lost');
  same(acts2[0], ['props', { played: 5, wins: 4, streak: 0 }], 'a loss is counted');
}
// Daily mode gives everyone the same word on the same day.
{
  renderOnce(R['gm-wordle'], [8, 4], {}, null, false, [], 'wd-a');
  renderOnce(R['gm-wordle'], [8, 4], {}, null, false, [], 'wd-b');
  assert.strictEqual(K.state('gm-wd:wd-a').answer, K.state('gm-wd:wd-b').answer, 'one word a day');
}
n++;
// Minesweeper: the first tap is safe and opens space around it.
{
  const { card } = renderOnce(R['gm-mines'], [6, 4], { level: 'hard' }, null, false, [], 'ms-1');
  const cells = [];
  card.walk((e) => { if (e.className.split(' ').includes('gm-ms-c')) cells.push(e); });
  const st = K.state('gm-ms:ms-1');
  click(cells[Math.floor(st.rows / 2) * st.cols + Math.floor(st.cols / 2)]);
  assert.ok(st.gen && st.over !== 'lost', 'first tap safe');
  assert.strictEqual(st.cells.filter((x) => x.m).length, st.mines, 'the mine count');
  assert.ok(st.cells.filter((x) => x.o).length >= 9, 'opened the neighbourhood');
  assert.ok(st.cells.every((x, i) => x.m || x.n === [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([dx, dy]) => (dx || dy)).filter(([dx, dy]) => {
    const X = (i % st.cols) + dx, Y = Math.floor(i / st.cols) + dy;
    return X >= 0 && X < st.cols && Y >= 0 && Y < st.rows && st.cells[Y * st.cols + X].m;
  }).length), 'numbers count the mines around');
}
// Stacker: a tap drops the row.
{
  const { card } = renderOnce(R['gm-stacker'], [3, 5], {}, null, false, [], 'stk-1');
  click(find(card, ''));
  assert.strictEqual(K.state('gm-st:stk-1').placed.length, 1, 'one row placed');
}
// The chess puzzle: the right move is played; a wrong one is refused.
{
  const pz = S.g_puzzle();
  const { card } = renderOnce(R['gm-chess-puzzle'], [6, 4], {}, feeds.rich, false, [], 'pz-1');
  const st = K.state('gm-pz:pz-1');
  const sq = [];
  card.walk((e) => { if (e.className.split(' ').includes('gm-sq')) sq.push(e); });
  assert.strictEqual(sq.length, 64, 'a full board');
  const at = (name) => sq[(8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97)];   // white at the bottom
  click(at('a2')); click(at('a3'));
  assert.strictEqual(st.ply, 0, 'a wrong move is refused');
  assert.ok(st.wrong === 1 && st.msg, 'and said so');
  click(at(pz.solution[0].slice(0, 2))); click(at(pz.solution[0].slice(2, 4)));
  assert.strictEqual(st.ply, 1, 'the right move is played');
  assert.strictEqual(st.board[4][6], 'P', 'the pawn moved to g4');
}
n++;

// ----------------------------------------------------------- feed checks

const { FEEDS, TTL, feed } = require('../feeds');
const mod = require('../feeds-gaming');
const WIRED = ['g_fps', 'g_sessions', 'g_library', 'g_news', 'g_free', 'g_releases', 'g_dota', 'g_helldivers', 'g_puzzle'];

// A made-up home folder with MangoHud logs and Steam, Heroic and Lutris files.
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-gaming-'));
const put = (rel, text) => { const f = path.join(HOME, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const stamp = (t) => { const d = new Date(t); const p2 = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`; };
const HEADER = 'v1\n0.8.1\n---------------------SYSTEM INFO---------------------\nos,cpu,gpu,ram,kernel,driver,cpuscheduler\nTest OS,Test CPU,Test GPU,32GB,6.12,Mesa 25,\n--------------------FRAME METRICS--------------------\n'
  + 'fps,frametime,cpu_load,cpu_power,gpu_load,cpu_temp,gpu_temp,gpu_core_clock,gpu_mem_clock,gpu_vram_used,gpu_power,ram_used,swap_used,process_rss,cpu_mhz,elapsed\n';
// One row every 100 ms: 100 fps, with a 40 fps hitch every 50th row.
function rows(count, from = 0) {
  let s = '';
  for (let i = from; i < from + count; i++) {
    const fps = i % 50 === 25 ? 40 : 100;
    s += `${fps},${(1000 / fps).toFixed(2)},${40 + (i % 7)},55,${90 + (i % 9)},${70 + (i % 5)},${65 + (i % 11)},2400,1200,${(8 + (i % 3) / 10).toFixed(1)},240,14.1,0,3.2,4800,${(i + 1) * 100000000}\n`;
  }
  return s;
}
const T0 = Math.floor((NOW - 3 * 3600e3) / 1000) * 1000;
const ended = put(`.local/share/MangoHud/Hades_${stamp(T0)}.csv`, HEADER + rows(1200));        // 120 s, closed
fs.utimesSync(ended, new Date(T0 + 120500), new Date(T0 + 120500));
const T1 = Math.floor((NOW - 30e3) / 1000) * 1000;
const live = put(`.local/share/MangoHud/Cyberpunk2077_${stamp(T1)}.csv`, HEADER + rows(300));   // 30 s, still being written
const T2 = Math.floor((NOW - 30 * 3600e3) / 1000) * 1000;
const old = put(`.local/share/MangoHud/eldenring.exe_${stamp(T2)}.csv`, HEADER + rows(30));
fs.utimesSync(old, new Date(T2 + 600e3), new Date(T2 + 600e3));
put(`.local/share/MangoHud/eldenring.exe_${stamp(T2)}_summary.csv`, '0.1% Min FPS,1% Min FPS,97% Percentile FPS,Average FPS,GPU Load,CPU Load,Average Frame Time,Average GPU Temp,Average CPU Temp,Peak GPU Load,Peak CPU Load,Peak GPU Temp,Peak CPU Temp,Peak VRAM Used\n51.2,55.5,61,59.8,88,40,16.7,66,70,99,71,74,83,9.6\n');
put('.local/share/MangoHud/notes.txt', 'not a log');
// Steam: a game, a Proton runtime (left out), play time and a cover.
const VDF_LIB = '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"PATH"\n\t\t"apps"\n\t\t{\n\t\t\t"620"\t\t"123"\n\t\t}\n\t}\n}\n';
put('.local/share/Steam/steamapps/libraryfolders.vdf', VDF_LIB.replace('PATH', path.join(HOME, '.local/share/Steam').replace(/\\/g, '\\\\')));
put('.local/share/Steam/steamapps/appmanifest_620.acf', '"AppState"\n{\n\t"appid"\t\t"620"\n\t"name"\t\t"Portal 2"\n\t"StateFlags"\t\t"4"\n\t"SizeOnDisk"\t\t"12000000000"\n}\n');
put('.local/share/Steam/steamapps/appmanifest_1493710.acf', '"AppState"\n{\n\t"appid"\t\t"1493710"\n\t"name"\t\t"Proton Experimental"\n\t"StateFlags"\t\t"4"\n}\n');
put('.local/share/Steam/steamapps/appmanifest_400.acf', '"AppState"\n{\n\t"appid"\t\t"400"\n\t"name"\t\t"Portal"\n\t"StateFlags"\t\t"4"\n}\n');
put('.local/share/Steam/userdata/12345/config/localconfig.vdf', `"UserLocalConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n\t\t\t\t\t"620"\n\t\t\t\t\t{\n\t\t\t\t\t\t"LastPlayed"\t\t"${Math.floor(NOW / 1000) - 3600}"\n\t\t\t\t\t\t"Playtime"\t\t"754"\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
fs.mkdirSync(path.join(HOME, '.local/share/Steam/appcache/librarycache/620'), { recursive: true });
fs.writeFileSync(path.join(HOME, '.local/share/Steam/appcache/librarycache/620/library_600x900.jpg'), JPEG);
// Heroic: an Epic game and a GOG game, with play time for one.
put('.config/heroic/legendaryConfig/legendary/installed.json', JSON.stringify({ Quail: { app_name: 'Quail', title: 'Quail Quest', is_dlc: false }, QuailDLC: { app_name: 'QuailDLC', title: 'Quail DLC', is_dlc: true } }));
put('.config/heroic/gog_store/installed.json', JSON.stringify({ installed: [{ appName: '1207658924', platform: 'linux' }] }));
put('.config/heroic/store_cache/gog_library.json', JSON.stringify({ games: [{ app_name: '1207658924', title: 'Unreal Gold', art_square: 'https://images.gog.com/x.jpg' }] }));
put('.config/heroic/store/timestamp.json', JSON.stringify({ Quail: { lastPlayed: new Date(NOW - 7200e3).toISOString(), totalPlayed: 95 } }));
// Lutris: its database, when python3 is here to write it.
let lutris = false;
try {
  fs.mkdirSync(path.join(HOME, '.local/share/lutris'), { recursive: true });
  execFileSync('python3', ['-I', '-c', 'import sqlite3,sys\nc=sqlite3.connect(sys.argv[1])\nc.execute("create table games (id integer primary key, name text, slug text, runner text, lastplayed integer, playtime real, installed integer)")\n'
    + 'c.executemany("insert into games values (?,?,?,?,?,?,?)", [(7, "Celeste", "celeste", "linux", 1700000000, 2.5, 1), (8, "Gone", "gone", "wine", 0, 0, 0)])\nc.commit()', path.join(HOME, '.local/share/lutris/pga.db')], { timeout: 10000 });
  lutris = true;
} catch { console.warn('widgets-gaming: note: no python3 sqlite here; the Lutris reader is not checked'); }

// Files are removed one by one and folders only once empty.
function cleanup(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p2 = path.join(dir, e.name);
    if (e.isDirectory()) cleanup(p2); else fs.unlinkSync(p2);
  }
  fs.rmdirSync(dir);
}

(async () => {
  let m = 0;
  for (const name of WIRED) {
    assert.ok(FEEDS.includes(name), `feed ${name} registered`);
    assert.ok(TTL[name] > 0 && TTL[name] === mod.TTL[name], `ttl ${name}`);
    m++;
  }
  same(Object.keys(mod.TTL).sort(), [...WIRED].sort(), 'every feed has a TTL');
  // Small parsers.
  same(mod._parseVdf('"a" { "B" "1" // note\n "c" { "d" "x\\"y" } }'), { a: { B: '1', c: { d: 'x"y' } } }, 'VDF');
  assert.strictEqual(mod._vget(mod._parseVdf('"A" { "Bb" "2" }'), 'a', 'bB'), '2', 'VDF lookups ignore case');
  same([mod._dotaId('12345678'), mod._dotaId('76561197972611406'), mod._dotaId('https://www.opendota.com/players/12345678')], ['12345678', '12345678', '12345678'], 'Dota ids');
  assert.throws(() => mod._dotaId('abc'), /friend id/);
  same(mod._appIdsOf('730, steam:620 https://store.steampowered.com/app/1145360/Hades_II/', 10), ['730', '620', '1145360'], 'app ids');
  assert.throws(() => mod._appIdsOf('730; rm', 10), /Steam app ids/);
  assert.strictEqual(mod._newsText('[h2]\\[ MAPS ][/h2][list][*]Fixed a [b]spot[/b][/list] https://x.y/z &amp; more', 200), 'MAPS · Fixed a spot · & more');
  same([mod._gameName('eldenring.exe'), mod._gameName('wine64-preloader'), mod._gameName('my_game.x86_64')], ['eldenring', 'Windows game', 'my game']);
  m += 4;

  const realHome = process.env.HOME;
  process.env.HOME = HOME;
  try {
    assert.strictEqual(os.homedir(), HOME, 'the test home');
    assert.throws(() => mod._folderOf('/etc', '~'), /inside your home folder/);
    assert.throws(() => mod._folderOf('~/../../etc', '~'), /inside your home folder/);
    assert.strictEqual(mod._folderOf('~/logs', '~'), path.join(HOME, 'logs'));
    // The live session: the newest log, still being written.
    const f = await feed('g_fps', {});
    assert.ok(f.ok && f.found, `g_fps: ${JSON.stringify(f).slice(0, 200)}`);
    const s = f.session;
    assert.ok(s.live && s.game === 'Cyberpunk2077' && Math.abs(s.duration - 30) <= 1, `live session ${s.game} ${s.duration}`);
    assert.ok(s.fps.avg > 95 && s.fps.avg < 100 && s.fps.p1 >= 39 && s.fps.p1 <= 41 && s.fps.min >= 39 && s.fps.max >= 99, `fps ${JSON.stringify(s.fps)}`);
    assert.ok(s.peaks.gpuLoad === 98 && s.peaks.cpuTemp === 74 && s.peaks.vram === 8.2, `peaks ${JSON.stringify(s.peaks)}`);
    assert.ok(s.trace.length === 60 && s.trace.filter((x) => x !== null).length >= 28, 'a 60 s trace');
    same(s.sys && s.sys.gpu, 'Test GPU', 'system info');
    assert.strictEqual(f.count, 3, 'three logs');
    assert.strictEqual(f.folder, '~/.local/share/MangoHud', 'folder shown from home');
    // More rows arrive: only the new part is read, and the session grows.
    fs.appendFileSync(live, rows(100, 300));
    const s2 = (await mod.FEEDS.g_fps({})).session;
    assert.ok(Math.abs(s2.duration - 40) <= 1, `grew to ${s2.duration}`);
    // The session list: summary file used when there is one, closed runs measured.
    const ss = await mod.FEEDS.g_sessions({ count: 10 });
    same(ss.sessions.map((x) => x.game), ['Cyberpunk2077', 'Hades', 'eldenring'], 'sessions, newest first');
    assert.ok(!ss.sessions[1].live && Math.abs(ss.sessions[1].duration - 120) <= 1 && ss.sessions[1].fps.p1 <= 41, 'the closed run');
    same([ss.sessions[2].fps.avg, ss.sessions[2].fps.p1, ss.sessions[2].peaks.cpuTemp], [59.8, 55.5, 83], 'from the summary file');
    assert.ok(Object.values(ss.days).reduce((a, b) => a + b, 0) >= 120 + 30 + 600 - 5, 'play time per day');
    // An empty folder: an honest not-found.
    fs.mkdirSync(path.join(HOME, 'empty'));
    const none = await mod.FEEDS.g_fps({ folder: '~/empty' });
    same([none.found, none.folder], [false, '~/empty'], 'no logs');
    const bad = await feed('g_fps', { folder: '/var/log' });
    assert.ok(!bad.ok && /inside your home folder/.test(bad.error), 'a folder outside home is refused');
    m += 6;
    // The library: Steam (without Proton), Heroic (without DLC), Lutris (installed only).
    const L = await mod.FEEDS.g_library({ sort: 'recent', count: 24 });
    const names = L.games.map((g) => g.name);
    assert.ok(names.includes('Portal 2') && names.includes('Portal') && !names.some((x) => /Proton/.test(x)), `steam games ${names}`);
    assert.ok(names.includes('Quail Quest') && names.includes('Unreal Gold') && !names.includes('Quail DLC'), `heroic games ${names}`);
    if (lutris) assert.ok(names.includes('Celeste') && !names.includes('Gone'), `lutris games ${names}`);
    same([L.found.steam, L.found.heroic, L.found.lutris], [true, true, lutris], 'launchers found');
    assert.strictEqual(L.games[0].name, 'Portal 2', 'most recent first');
    const p2g = L.games[0];
    same([p2g.launch, p2g.playtime, p2g.cover.slice(0, 23)], ['steam://rungameid/620', 754, 'data:image/jpeg;base64,'], 'a Steam game');
    const q = L.games.find((g) => g.name === 'Quail Quest');
    same([q.launch, q.playtime], ['heroic://launch?appName=Quail&runner=legendary', 95], 'a Heroic game');
    if (lutris) same(L.games.find((g) => g.name === 'Celeste').launch, 'lutris:rungameid/7', 'a Lutris game');
    assert.ok(L.games.every((g) => GAME_URI.test(g.launch)), 'every game can be started by the widget');
    same((await mod.FEEDS.g_library({ sort: 'name', sources: 'steam' })).games.map((g) => g.name), ['Portal', 'Portal 2'], 'by name, Steam only');
    m += 3;
  } finally {
    process.env.HOME = realHome;
    cleanup(HOME);
  }

  // The web feeds refuse bad input before any request.
  const refuse = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re, `${name}: ${r.error}`); m++; };
  await refuse('g_news', { apps: '730, ../../x' }, /Steam app ids/);
  await refuse('g_releases', { apps: 'hades' }, /Steam app ids/);
  await refuse('g_dota', { account: 'me' }, /friend id/);
  await refuse('g_dota', { account: '' }, /friend id/);
  const empty = await mod.FEEDS.g_releases({ apps: '' });
  same(empty.items, [], 'no ids, no request');
  console.log(`widgets-gaming: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses); feeds: ${m} checks passed`);
})().catch((err) => {
  console.error(err);
  try { if (fs.existsSync(HOME)) cleanup(HOME); } catch { /* already gone */ }
  process.exit(1);
});
