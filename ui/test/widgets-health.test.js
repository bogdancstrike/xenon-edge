'use strict';
// The Health & wellbeing widgets (renderer/widgets-health.js): unique ids and
// complete metadata, scoped CSS with no text under 12 px, the maths behind
// them (breathing steps, the caffeine estimate, the weight trend, day logs),
// and every widget rendering without throwing at its smallest, default and
// largest size (and the two odd corners), in the editor's preview and on the
// panel, with data and without, and when each of its buttons is pressed. The
// preview never saves anything and marks its example data EXAMPLE. A tiny
// fake DOM stands in for the browser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-health.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-health: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-health: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-health: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const H = W.health;
let n = 0;

// ------------------------------------------------------------- metadata

assert.ok(W.CATEGORIES.some((c) => c.id === 'health' && c.label === 'Health & wellbeing' && c.icon === 'fa-solid fa-heart-pulse'), 'health category');
assert.ok(mine.length >= 16, `at least 16 widgets (${mine.length})`);
for (const id of mine) assert.strictEqual(R[id].category, 'health', `${id}: in health`);
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'sensor'];
const fa = fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@fortawesome', 'fontawesome-free', 'css', 'all.min.css'), 'utf8');
const faHas = (cls) => new RegExp(`\\.${cls.replace(/^fa-(solid|regular|brands) /, '')}[,{:]`).test(fa);
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here (also in: ${defined.get(id)})`);
  assert.ok(/^hl-[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case hl- id`);
  assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 200, `${id}: desc (${d.desc.length})`);
  assert.ok(/^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon) && faHas(d.icon), `${id}: icon ${d.icon}`);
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
// Every icon the widgets draw exists in the bundled Font Awesome.
const js = fs.readFileSync(path.join(RENDERER, MINE), 'utf8');
for (const m of js.matchAll(/'(fa-(?:solid|regular|brands) fa-[a-z0-9-]+)/g)) assert.ok(faHas(m[1]), `icon ${m[1]} exists`);
n++;

// The CSS: each widget has rules, every selector is scoped to them, and no
// text is set under 12 px.
const css = fs.readFileSync(path.join(RENDERER, 'widgets-health.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
  for (const part of parts) assert.ok(one.test(part.trim()) || isList.test(part.trim()), `CSS selector not scoped to a health widget: ${part.trim()}`);
}
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const lo = /^clamp\(\s*([\d.]+)px/.exec(v) || /^max\(\s*([\d.]+)px/.exec(v) || /^([\d.]+)px$/.exec(v);
  if (lo) assert.ok(Number(lo[1]) >= 12, `font-size ${v} is under 12 px`);
  else assert.ok(/^[\d.]+em$/.test(v) && Number.parseFloat(v) >= 0.7, `font-size ${v}: only px floors or relative em`);
}
n++;

// ------------------------------------------------------------- the maths

// Box breathing: in for 4 s (lungs filling), hold, out, hold; 16 s a cycle.
const bAt = (t) => H.breathAt([4, 4, 4, 4], t);
same([bAt(0).i, bAt(4.5).i, bAt(8.5).i, bAt(12.5).i, bAt(16.5).i], [0, 1, 2, 3, 0], 'box steps');
assert.ok(near(bAt(2).full, 0.5) && bAt(5).full === 1 && bAt(13).full === 0, 'lungs fill and empty');
assert.ok(near(bAt(1).left, 3), 'seconds left in the step');
same(H.breathAt([5.5, 0, 5.5, 0], 6).i, 2, 'a zero hold is skipped');
// Caffeine: 100 mg peaks near 90+ mg within the hour, then halves every half-life.
const t0 = Date.UTC(2026, 0, 1, 8);
const dose = [{ t: t0, mg: 100 }];
const at = (h) => H.caffeineAt(dose, t0 + h * 3600e3, 5);
assert.strictEqual(at(-1), 0, 'nothing before the drink');
assert.ok(at(1) > 80 && at(1) < 100, `about 1 h later ${at(1)}`);
assert.ok(near(at(11) / at(6), 0.5, 0.02), 'halves in one half-life once absorbed');
assert.ok(H.caffeineAt([{ t: t0, mg: 100 }, { t: t0, mg: 100 }], t0 + 3 * 3600e3, 5) > at(3) * 1.99, 'doses add up');
same(H.parseDrinks('Espresso | 63\nbad\nTea: 47 mg'), [{ name: 'Espresso', mg: 63 }, { name: 'Tea', mg: 47 }]);
// The weight trend moves slowly toward new readings.
const tr = H.trendOf([['2026-01-01', 80], ['2026-01-02', 70]]);
assert.ok(tr[0][1] === 80 && near(tr[1][1], 79), `trend ${tr[1][1]}`);
const tr2 = H.trendOf([['2026-01-01', 80], ['2026-01-11', 70]]);
assert.ok(tr2[1][1] < 77, 'a long gap pulls harder');
// Logs: one value per day, trimmed to the days kept, oldest first.
const days = H.lastDays(3);
assert.strictEqual(days.length, 3);
assert.ok(days[0] < days[1] && days[1] < days[2], 'days in order');
const log = H.readLog(`2001-01-01 5\n${days[2]} 250+500\nnonsense\n${days[1]} 3`);
same([...log.keys()], ['2001-01-01', days[2], days[1]]);
same(H.writeLog(log, 30), `${days[1]} 3\n${days[2]} 250+500`);
same(H.parseSchedule('21:00 Magnesium\n08:00 Vitamin D\nAnytime thing').map((x) => [x.at, x.name]), [[480, 'Vitamin D'], [1260, 'Magnesium'], [null, 'Anytime thing']]);
same([H.hm('23:00'), H.hm('7.30'), H.hm('7'), H.hm('25:00'), H.hm('x')].map((v) => (Number.isFinite(v) ? v : null)), [1380, 450, 420, null, null]);
same([H.span(0.4), H.span(45), H.span(75), H.span(120)], ['<1m', '45m', '1h 15m', '2h']);
n++;

// ------------------------------------------------------------ render smoke

const ds = H.lastDays(7);
const ACTIVITY = {
  source: 'companion', current: { key: 'code', name: 'Code', idle: false, locked: false, sinceMs: Date.now() - 70 * 60000 },
  days: ds.map((date, i) => ({ date, total: (3 + i) * 3600, apps: [] })),
};
const DATA = {
  rich: { s: {}, extra: { activity: ACTIVITY, feed: () => null } },
  away: { s: {}, extra: { activity: { ...ACTIVITY, current: { ...ACTIVITY.current, idle: true } }, feed: () => null } },
  failed: { s: {}, extra: { activity: { error: 'the agent is not running' } } },
  empty: { s: {}, extra: {} },
};
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
function renderOnce(def, size, props, data, preview, acts, tid = `t-${def.id}`) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const c = {
    ...data, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); def.render(again, c); renders++; },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props).slice(0, 60)}`;
  assert.ok(card.className.includes(`w-${def.id}`), `${where}: card has w-${def.id}`);
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
  assert.ok(!/loading…/i.test(card.textContent), `${where}: no bare loading text`);
  // Sizes set from the tile's pixels never go under 12 px of text.
  card.walk((e) => {
    const f = e.style.fontSize;
    if (f) assert.ok(parseFloat(f) >= 12, `${where}: font ${f} on .${e.className}`);
    for (const k of ['width', 'height']) if (e.style[k]) assert.ok(!/NaN|Infinity|-/.test(e.style[k]), `${where}: ${k} ${e.style[k]} on .${e.className}`);
  });
  return { card, c };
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

const today = ds[6];
const EXTRA_VARIANTS = {
  'hl-eye-rest': [{ day: today, count: 7 }, { every: 1, rest: 1 }],
  'hl-move': [{ last: String(Date.now() - 3 * 3600e3), log: `${today} 9,10,11` }, { from: 23, to: 2 }],
  'hl-posture': [{ checks: '' }, { checks: 'One' }],
  'hl-meditate': [{ log: `${today} 25\n${ds[5]} 10` }, { presets: 'x, 0, 999' }, { interval: 5, minutes: 1 }],
  'hl-water': [{ log: `${today} 250+500+250+250+500` }, { from: 20, to: 8 }, { goal: 0, cup: -5 }],
  'hl-steps': [{ log: `${today} 12000\n${ds[5]} 9000\n${ds[4]} 8100` }, { goal: 0 }],
  'hl-sleep': [{ log: `${today} 6.75\n${ds[5]} 8` }, { log: `${ds[3]} 7` }],
  'hl-mood': [{ log: `${today} 2\n${ds[4]} 5` }, { log: `${today} 9` }],
  'hl-caffeine': [{ log: `${Date.now() - 2 * 3600e3} 95\n${Date.now() - 5 * 3600e3} 63` }, { drinks: '' }, { bedtime: 'soon', log: 'garbage\n1 2' }, { bedtime: '01:30' }],
  'hl-meds': [{ schedule: '' }, { log: `${today} Vitamin D|Iron` }, { schedule: Array.from({ length: 14 }, (_, i) => `${String(6 + i).padStart(2, '0')}:00 Pill ${i}`).join('\n') }],
  'hl-food': [{ log: `${today} 40+30+50` }, { goal: 50, amounts: '5, 15, 999999, x' }],
  'hl-weight': [{ log: `${ds[0]} 80\n${ds[3]} 79.4\n${today} 79` }, { goal: 75, log: `${ds[0]} 80\n${today} 79` }, { log: 'bad 1\n2026-01-01 9999' }],
  'hl-gratitude': [{ notes: 'One\nTwo\nThree\nFour\nFive' }, { notes: 'x'.repeat(300) }],
  'hl-screen': [{ every: 15 }],
  'hl-wind-down': [{ bed: '01:00', wake: '09:30' }, { bed: 'x', wake: '' }, { caffeine: 0, wind: 180 }, { bed: '21:00', wake: '05:00', caffeine: 12 }],
};
for (const id of mine) {
  const def = R[id];
  const variants = [{}];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  variants.push(...(EXTRA_VARIANTS[id] || []));
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  for (const size of sizes) {
    for (const props of variants) {
      for (const data of Object.values(DATA)) {
        for (const preview of [true, false]) {
          const acts = [];
          const { card } = renderOnce(def, size, props, data, preview, acts);
          pressAll(card, `${id} ${size}`);
          if (preview) assert.ok(!acts.length, `${id}: acted in the preview (${JSON.stringify(acts).slice(0, 80)})`);
        }
      }
    }
  }
  // An empty tile in the preview shows example data, labelled.
  const { card } = renderOnce(def, def.size.def, {}, DATA.empty, true, [], `ex-${id}`);
  if (!['hl-wind-down'].includes(id)) assert.ok(card.textContent.includes('EXAMPLE'), `${id}: preview example is labelled`);
  // On the panel, nothing is ever labelled an example.
  const { card: real } = renderOnce(def, def.size.def, {}, DATA.rich, false, [], `real-${id}`);
  assert.ok(!real.textContent.includes('EXAMPLE'), `${id}: no EXAMPLE on the panel`);
  n++;
}

// Screen break waits with a skeleton, and says plainly when it cannot read.
{
  const { card } = renderOnce(R['hl-screen'], [5, 3], {}, DATA.empty, false, []);
  assert.ok(/is-waiting/.test(card.className), 'screen break waits with a skeleton');
  const { card: bad } = renderOnce(R['hl-screen'], [5, 3], {}, DATA.failed, false, []);
  assert.ok(/is-failed/.test(bad.className) && /not available/.test(bad.textContent), 'screen break failure card');
}
n++;

// Taps that should save on the panel do.
function tap(id, match, props = {}, size = R[id].size.def, data = DATA.rich) {
  const acts = [];
  const { card } = renderOnce(R[id], size, props, data, false, acts, `tap-${id}-${Math.random()}`);
  let hit = null;
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && (match instanceof RegExp ? match.test(e.textContent.trim()) : e.textContent.trim() === match)) hit = e; });
  assert.ok(hit, `${id}: a "${match}" button`);
  hit.dispatchEvent({ type: 'click', timeStamp: 0, stopPropagation() {} });
  return acts;
}
same(tap('hl-water', '+250 ml')[0], ['props', { log: `${today} 250` }], 'water adds a glass');
same(tap('hl-water', '+250 ml', { log: `${today} 500` })[0], ['props', { log: `${today} 500+250` }], 'water adds to today');
same(tap('hl-steps', '1,000', { log: `${today} 4000` })[0], ['props', { log: `${today} 5000` }], 'steps add');
same(tap('hl-mood', 'Good')[0], ['props', { log: `${today} 4` }], 'mood picks a face');
same(tap('hl-meds', /Vitamin D/)[0], ['props', { log: `${today} Vitamin D` }], 'vitamin ticked');
same(tap('hl-meds', /Vitamin D/, { log: `${today} Vitamin D|Iron` })[0], ['props', { log: `${today} Iron` }], 'vitamin unticked');
same(tap('hl-food', '+20')[0], ['props', { log: `${today} 20` }], 'food adds');
same(tap('hl-sleep', 'Log 8h 00m')[0], ['props', { log: `${today} 8` }], 'sleep logs the goal by default');
const caf = tap('hl-caffeine', 'Espresso 63');
assert.ok(caf[0][0] === 'props' && /^\d{13} 63$/.test(caf[0][1].log), `caffeine logs a drink: ${caf[0][1].log}`);
const moved = tap('hl-move', 'I moved');
assert.ok(new RegExp(`^${today} \\d{1,2}$`).test(moved[0][1].log) && /^\d{13}$/.test(moved[0][1].last), 'move logs the hour');
same(tap('hl-posture', 'Done')[0], ['props', { day: today, count: 1 }], 'posture check-in counted');
same(tap('hl-weight', 'Log', {}, [6, 3])[0], ['props', { log: `${today} 70.00` }], 'weight logged');
same(tap('hl-breath', /Box/)[0], ['props', { pattern: 'relax' }], 'breathing pattern cycles');
same(tap('hl-meditate', '10 min')[0], ['props', { minutes: 15 }], 'meditation length cycles');
n++;

console.log(`widgets-health: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses)`);
