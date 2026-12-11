'use strict';
// The Finance & markets widgets (renderer/widgets-finance.js) and their feeds
// (feeds-finance.js): unique ids and complete metadata, scoped CSS, the money
// maths, and every widget rendering without throwing at its smallest, default
// and largest size, in the editor's preview and on the panel, with data,
// while waiting, after a failure and with no feeds at all, and when each of
// its buttons is pressed. A tiny fake DOM stands in for the browser. The feed
// checks refuse bad input before any request, so nothing here needs a network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-finance.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-finance: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-finance: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-finance: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const F = W.finance;
let n = 0;

// ------------------------------------------------------------- metadata

assert.ok(W.CATEGORIES.some((c) => c.id === 'finance' && c.label === 'Finance & markets' && c.icon === 'fa-solid fa-chart-line'), 'finance category');
assert.ok(mine.length >= 16, `at least 16 widgets (${mine.length})`);
for (const id of mine) assert.strictEqual(R[id].category, 'finance', `${id}: in finance`);
n++;

const PROP_TYPES = ['bool', 'select', 'number', 'range', 'text', 'textarea', 'color', 'sensor'];
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here (also in: ${defined.get(id)})`);
  assert.ok(/^fin-[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab-case fin- id`);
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
const css = fs.readFileSync(path.join(RENDERER, 'widgets-finance.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(!css.includes('$ALL'), 'CSS placeholders expanded');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
const idsRe = mine.map((x) => x.replace(/-/g, '\\-')).join('|');
const one = new RegExp(`^\\.w-(${idsRe})(?![\\w-])`);
const isList = new RegExp(`^:is\\(((\\.w-(${idsRe}))(,\\s*)?)+\\)(?![\\w-])`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%)/.test(sel)) continue;
  // Split on top-level commas only (not inside :is()).
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  for (const part of parts) assert.ok(one.test(part.trim()) || isList.test(part.trim()), `CSS selector not scoped to a finance widget: ${part.trim()}`);
}
n++;

// ------------------------------------------------------------- the maths

// Money and percentages are formatted, never raw floats.
assert.ok(!/NaN|undefined/.test(F.money(NaN, 'EUR')), 'money of NaN is a dash');
assert.ok(/1,234\.50/.test(F.money(1234.5, 'USD')), F.money(1234.5, 'USD'));
assert.ok(F.money(-5, 'EUR').includes('−'), 'a true minus sign');
assert.ok(/^\+/.test(F.pct(1.234)), 'signed percent');
assert.ok(F.money(12, 'XX1').includes('12'), 'a bad currency code still shows the amount');
same([F.amountOf('1,200.50'), F.amountOf('1.200,50'), F.amountOf('12,5'), F.amountOf('3.50')], [1200.5, 1200.5, 12.5, 3.5]);
n++;

// A 200 000 loan at 6 % over 30 years pays 1 199.10 a month.
const ln = F.amortize(200000, 6, 30, 0);
assert.ok(near(ln.pay, 1199.1010503, 1e-6), `loan payment ${ln.pay}`);
assert.strictEqual(ln.months, 360);
assert.ok(near(ln.interest, ln.pay * 360 - 200000, 1e-4), 'total interest');
const ln2 = F.amortize(200000, 6, 30, 200);
assert.ok(ln2.months < 360 && ln2.interest < ln.interest, 'paying extra ends sooner and costs less');
assert.ok(near(F.amortize(12000, 0, 1, 0).pay, 1000), 'zero interest');
// 10 000 at 12 % a year, monthly, for a year: 11 268.25.
assert.ok(near(F.compound(10000, 0, 12, 1).value, 11268.25030, 1e-6), 'compound');
assert.ok(near(F.compound(0, 100, 0, 2).paid, 2400), 'contributions');
n++;

// Portfolio: units, cost, and conversion to the base currency.
const hold = F.parseHoldings('AAPL 10 @ 100\nvwce.de 2\nnonsense line\nBTC-USD 0.5 @ 1,000');
same(hold.map((x) => [x.symbol, x.qty]), [['AAPL', 10], ['VWCE.DE', 2], ['BTC-USD', 0.5]]);
const pf = F.valuePortfolio(hold, [
  { symbol: 'AAPL', price: 110, change: 2, pct: 1.85, currency: 'USD' },
  { symbol: 'VWCE.DE', price: 100, change: -1, pct: -1, currency: 'EUR' },
  { symbol: 'BTC-USD', error: 'unknown symbol' },
], { EUR: 1, USD: 0.9 });
assert.ok(near(pf.value, 10 * 110 * 0.9 + 200), `portfolio value ${pf.value}`);
assert.ok(near(pf.day, 10 * 2 * 0.9 - 2), 'day change');
assert.ok(near(pf.gain, 10 * 110 * 0.9 - 10 * 100 * 0.9), 'gain only over holdings with a cost');
assert.ok(pf.rows[2].error, 'a missing quote is marked');
n++;

// Bills: next due dates.
const bills = F.parseBills('Rent 950 monthly 1\nInsurance 420 yearly 03-14\nGym 9 weekly mon\nQuarterly tax 300 quarterly 01-15\nPhone 18');
same(bills.map((b) => b.every), ['monthly', 'yearly', 'weekly', 'quarterly', 'monthly']);
const day = new Date(2026, 11, 11);  // a Friday
same(bills.map((b) => F.nextDue(b, day).toDateString()), [
  new Date(2027, 0, 1), new Date(2027, 2, 14), new Date(2026, 11, 14), new Date(2027, 0, 15), new Date(2027, 0, 1),
].map((x) => x.toDateString()));
assert.ok(near(F.perMonth(bills[1]), 35) && near(F.perMonth(bills[2]), 39), 'monthly equivalents');
n++;

// Payday: the 25th, moved off a weekend.
const pd = (p, dt) => F.paydays({ rule: 'monthly', day: 25, weekend: 'before', ...p }, dt);
assert.strictEqual(pd({}, day).next.toDateString(), new Date(2026, 11, 25).toDateString());
assert.strictEqual(pd({}, new Date(2027, 3, 2)).next.toDateString(), new Date(2027, 3, 23).toDateString(), 'Sunday 25 April 2027 → Friday 23rd');
assert.strictEqual(pd({ weekend: 'after' }, new Date(2027, 3, 2)).next.toDateString(), new Date(2027, 3, 26).toDateString());
assert.strictEqual(pd({ rule: 'last' }, day).next.toDateString(), new Date(2026, 11, 31).toDateString());
assert.strictEqual(pd({ rule: 'last' }, new Date(2027, 0, 5)).next.toDateString(), new Date(2027, 0, 29).toDateString(), 'Sunday 31 Jan → Friday 29th');
const bw = F.paydays({ rule: 'biweekly', anchor: '2026-01-02' }, day);
assert.strictEqual(bw.next.toDateString(), new Date(2026, 11, 18).toDateString(), 'every two weeks from 2 Jan: 4, 18 Dec');
assert.strictEqual(bw.prev.toDateString(), new Date(2026, 11, 4).toDateString());
assert.strictEqual(F.paydays({ rule: 'weekly', anchor: '2026-01-02' }, day).next.toDateString(), day.toDateString(), 'weekly lands on today');
n++;

// Budget and spending log storage.
const sp = F.parseSpent('2026-12|Groceries=120.5;Eating out=30', '2026-12');
same([...sp], [['Groceries', 120.5], ['Eating out', 30]]);
assert.strictEqual(F.parseSpent('2026-11|Groceries=99', '2026-12').size, 0, 'a new month starts empty');
assert.strictEqual(F.spentText('2026-12', sp), '2026-12|Groceries=120.5;Eating out=30');
same([...F.parseDays('2026-12-11=12.5;bad;2026-12-10=40')], [['2026-12-11', 12.5], ['2026-12-10', 40]]);
assert.strictEqual(['1', '2', '.', '5', '0', '9'].reduce((s, k) => F.editNum(s, k), ''), '12.50', 'two decimals at most');
assert.strictEqual(F.editNum('12', '⌫'), '1');
n++;

// Salary: a full Monday at 60 000 a year earns one working day's share.
const sal = F.earned({ salary: 60000, period: 'year', start: '09:00', end: '17:00', days: '5' }, new Date(2026, 11, 7, 18, 0));
assert.strictEqual(sal.st, 'after');
assert.ok(near(sal.today, sal.perDay) && near(sal.perHour, sal.perDay / 8), 'a finished day');
assert.ok(near(sal.perDay * 261, 60000, 1e-9) || near(sal.perDay * 262, 60000, 1e-9) || sal.perDay > 200, 'spread over the working days');
const half = F.earned({ salary: 60000, period: 'year', start: '09:00', end: '17:00', days: '5' }, new Date(2026, 11, 8, 13, 0));
assert.ok(near(half.today, half.perDay / 2) && near(half.week, half.perDay * 1.5), 'half a Tuesday');
assert.strictEqual(F.earned({ salary: 1, period: 'year', start: '09:00', end: '17:00', days: '5' }, new Date(2026, 11, 12, 12)).st, 'off', 'Saturday');
n++;

// Exchange hours.
const ny = F.exchangeStatus('NYSE', new Date(Date.UTC(2026, 11, 8, 15, 0)));  // Tue 10:00 New York
assert.strictEqual(ny.state, 'open');
assert.strictEqual(ny.until, 360, 'closes at 16:00');
const tk = F.exchangeStatus('TSE', new Date(Date.UTC(2026, 11, 8, 3, 0)));    // Tue 12:00 Tokyo
assert.strictEqual(tk.state, 'lunch');
assert.strictEqual(tk.until, 30);
const sat = F.exchangeStatus('LSE', new Date(Date.UTC(2026, 11, 12, 12, 0)));  // Saturday
assert.strictEqual(sat.state, 'closed');
assert.strictEqual(sat.until, 44 * 60, 'opens Monday 08:00');
n++;

// Inflation.
const cpi = { first: 2000, last: 2024, years: { 2000: 100, 2010: 120, 2024: 150 } };
const adj = F.adjust(cpi, 100, 2000);
assert.ok(near(adj.value, 150) && near(adj.change, 50), 'CPI ratio');
assert.ok(near(adj.avg, (Math.pow(1.5, 1 / 24) - 1) * 100), 'average a year');
assert.strictEqual(F.adjust(cpi, 100, 1990).year, 2000, 'clamped to the first year');
n++;

// ------------------------------------------------------------ render smoke

function quotes(params) {
  const syms = String(params.symbols || '').split(',').filter(Boolean);
  const items = syms.map((s, i) => (s === 'NOPE' ? { symbol: s, error: 'unknown symbol' } : {
    symbol: s, name: `${s} Inc.`, long: `${s} Incorporated`, currency: i % 3 === 1 ? 'EUR' : 'USD', exchange: 'NasdaqGS', type: 'EQUITY',
    price: 100 + i * 37.3, prev: 99 + i * 37, change: i % 2 ? -1.25 : 2.5, pct: i % 2 ? -1.1 : 2.4, rangeBase: 90, rangePct: 11.2,
    dayHigh: 103 + i * 37.3, dayLow: 98 + i * 37.3, hi52: 150 + i * 40, lo52: 70 + i * 30, time: Date.now(), open: i % 2 === 0, closesAt: 0,
    points: Array.from({ length: 40 }, (_, k) => 95 + Math.sin(k / 4) * 5 + i), times: Array.from({ length: 40 }, (_, k) => Date.now() - (40 - k) * 3e5),
  }));
  const out = { ok: true, at: Date.now(), range: params.range, items };
  if (params.fx) { out.base = params.fx; out.fx = { [params.fx]: 1, USD: 0.92, EUR: params.fx === 'EUR' ? 1 : 1.08 }; }
  return out;
}
const FEED_ANSWERS = {
  fin_quotes: quotes,
  fin_crypto: () => ({ ok: true, vs: 'USD', coins: Array.from({ length: 30 }, (_, i) => ({ id: `coin${i}`, symbol: i === 2 ? 'USDT' : `C${i}`, name: `Coin ${i}`, rank: i + 1, price: 10 / (i + 1), cap: 1e9, h1: i - 15, h24: (i - 12) * 1.5, d7: i % 2 ? 9 : -9, spark: [1, 2, 3, 2, 4] })) }),
  fin_metals: () => ({ ok: true, currency: 'USD', range: '1mo', source: 'COMEX futures', items: [
    { code: 'XAU', name: 'Gold', price: 2650, change: 12, pct: 0.45, points: [2600, 2620, 2650], rangePct: 2 },
    { code: 'XAG', name: 'Silver', price: 31, change: -0.2, pct: -0.6, points: [30, 31.5, 31], rangePct: -1 },
    { code: 'XPT', name: 'Platinum', error: 'no answer' },
    { code: 'XPD', name: 'Palladium', price: 1000, change: null, pct: null, points: [] }] }),
  fin_cpi: () => ({ ok: true, country: 'US', name: 'United States', first: 1990, last: 2024, years: Object.fromEntries(Array.from({ length: 35 }, (_, i) => [1990 + i, 60 * Math.pow(1.025, i) * (i === 20 ? 0.99 : 1)])) }),
  currency: (p) => ({ ok: true, base: p.base, date: '2026-12-11', rates: Object.fromEntries(String(p.to).split(',').map((x, i) => [x, 1 + i * 0.3])) }),
};
const asked = new Set();
const feeds = {
  rich: (name, params) => { asked.add(name); assert.ok(FEED_ANSWERS[name], `unknown feed ${name}`); return FEED_ANSWERS[name](params || {}); },
  wait: () => null,
  fail: () => ({ ok: false, error: 'rate limited by Yahoo Finance; it will retry later' }),
};
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
function renderOnce(def, size, props, feed, preview, acts, tid = `t-${def.id}`) {
  const raw = { id: tid, plugin: def.id, x: 0, y: 0, w: size[0], h: size[1], props };
  const tile = W.tileInfo(raw, page);
  const card = new FakeEl('div');
  card.className = 'card';
  const extra = feed ? { feed, feedRetry: () => {}, feedMeta: () => null } : {};
  const c = {
    s: {}, extra, preview, page, tile, props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
    rerender: () => { const again = new FakeEl('div'); def.render(again, c); renders++; },
  };
  def.render(card, c);
  renders++;
  const where = `${def.id} ${size} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props).slice(0, 60)}`;
  assert.ok(card.className.includes(`w-${def.id}`) || /is-(waiting|failed)/.test(card.className), `${where}: card has w-${def.id}`);
  assert.ok(card.children.length > 0, `${where}: drew something`);
  assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
  assert.ok(!/loading…/i.test(card.textContent), `${where}: no bare loading text`);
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

const EXTRA_VARIANTS = {
  'fin-quote': [{ symbol: '^GSPC' }, { symbol: 'NOPE' }, { symbol: '!!!' }],
  'fin-watchlist': [{ symbols: '' }, { symbols: 'AAPL, NOPE' }],
  'fin-movers': [{ symbols: '' }, { symbols: 'NOPE' }],
  'fin-world-markets': [{ set: 'custom', custom: '' }],
  'fin-portfolio': [{ holdings: '' }, { holdings: 'AAPL 1\nNOPE 2 @ 3' }, { currency: 'GBP' }],
  'fin-converter': [{ currencies: 'EUR', from: 'xx', to: '' }, { from: 'USD', to: 'USD' }],
  'fin-budget': [{ categories: '' }, { spent: '2026-01|Groceries=5' }, { spent: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}|Groceries=900;Fun=10` }],
  'fin-spend-log': [{ buttons: '' }, { daily: 20, log: `${new Date().toISOString().slice(0, 10)}=55` }],
  'fin-savings-goal': [{ saved: 2500 }, { deadline: '2020-01-01' }, { deadline: '2099-12-31' }, { target: 0, saved: -5 }],
  'fin-bills': [{ bills: '' }, { bills: 'A 1 weekly sun\nB 2 yearly 13-45' }],
  'fin-loan': [{ rate: 0 }, { extra: 500 }, { principal: 1e9, years: 50, rate: 40 }],
  'fin-compound': [{ rate: -5 }, { inflation: 0, years: 60 }],
  'fin-net-worth': [{ items: '' }, { items: 'Debt -500' }, { history: '2026-01=1000;2026-12=5;bad' }],
  'fin-salary': [{ start: 'x', end: '25:99' }, { period: 'hour', salary: 30 }],
  'fin-inflation': [{ year: 1900 }, { year: 2100, amount: 0 }],
  'fin-payday': [{ anchor: 'nope' }, { dates: 'Past thing 2001-01-01\nnonsense' }, { day: 31 }],
  'fin-market-hours': [{ list: '' }, { list: 'TADAWUL, NZX, SSE' }, { h24: false }],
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
      for (const feed of [feeds.rich, feeds.wait, feeds.fail, null]) {
        for (const preview of [true, false]) {
          const acts = [];
          const { card } = renderOnce(def, size, props, feed, preview, acts);
          pressAll(card, `${id} ${size}`);
          if (preview) assert.ok(!acts.some(([k]) => k === 'props' || k === 'launch'), `${id}: acted in the preview`);
        }
      }
    }
  }
  // In the preview, waiting for a feed shows sample data marked SAMPLE.
  const { card } = renderOnce(def, def.size.def, {}, feeds.wait, true, []);
  if (/fin_|currency/.test(def.render.toString()) && def.render.toString().includes('withData'))
    assert.ok(card.textContent.includes('SAMPLE'), `${id}: preview sample is labelled`);
  n++;
}
const usedFeeds = [...asked].sort();
same(usedFeeds, ['currency', 'fin_cpi', 'fin_crypto', 'fin_metals', 'fin_quotes'], 'feeds the widgets use');
n++;

// Taps that should act on the panel do.
function tap(id, match, props = {}, size = R[id].size.def) {
  const acts = [];
  const { card } = renderOnce(R[id], size, props, feeds.rich, false, acts, `tap-${id}-${Math.random()}`);
  let hit = null;
  card.walk((e) => { if (!hit && (e.listeners.click || []).length && (match instanceof RegExp ? match.test(e.textContent.trim()) : e.textContent.trim() === match)) hit = e; });
  assert.ok(hit, `${id}: a "${match}" button`);
  hit.dispatchEvent({ type: 'click', timeStamp: 0, stopPropagation() {} });
  return acts;
}
const goal = tap('fin-savings-goal', '+50');
same(goal[0], ['props', { saved: 700 }], 'savings goal adds a step');
const rng = tap('fin-quote', '1Y', {}, [6, 4]);
same(rng[0], ['props', { range: '1y' }], 'quote range chip');
assert.strictEqual(tap('fin-watchlist', /^AAPL/)[0][0], 'launch', 'watchlist opens the quote');
const spend = tap('fin-spend-log', /^Coffee/);
assert.ok(spend[0][1].log.startsWith(`${new Date().getFullYear()}-`) && /=3\.5/.test(spend[0][1].log), `spending log adds: ${spend[0][1].log}`);
const swap = tap('fin-converter', '', {}, [6, 3]);
assert.ok(swap.length === 0 || swap[0][0] === 'props', 'converter key or swap');
const cyc = tap('fin-converter', 'USD', {}, [6, 3]);
same(cyc[0], ['props', { to: 'GBP' }], 'tapping the currency cycles it');
const rec = tap('fin-net-worth', /^RECORD/, {}, [6, 4]);
assert.ok(/^\d{4}-\d{2}=\d+$/.test(rec[0][1].history), 'net worth records the month');
// Budget: select a category, then log an amount.
{
  const def = R['fin-budget'];
  const acts = [];
  const { card, c } = renderOnce(def, [5, 4], {}, feeds.rich, false, acts, 'budget-flow');
  let row = null;
  card.walk((e) => { if (!row && e.className.includes('fn-bd-row')) row = e; });
  row.dispatchEvent({ type: 'click', stopPropagation() {} });
  const again = new FakeEl('div');
  def.render(again, c);
  let plus = null;
  again.walk((e) => { if (!plus && (e.listeners.click || []).length && e.textContent === '+10') plus = e; });
  assert.ok(plus, 'amount buttons after picking a category');
  plus.dispatchEvent({ type: 'click', stopPropagation() {} });
  assert.ok(/\|Groceries=10$/.test(acts[0][1].spent), `budget logs: ${acts[0][1].spent}`);
}
n++;

// ----------------------------------------------------------- feed checks
const { FEEDS, TTL, feed } = require('../feeds');
const mod = require('../feeds-finance');
(async () => {
  let m = 0;
  for (const name of ['fin_quotes', 'fin_crypto', 'fin_metals', 'fin_cpi']) {
    assert.ok(FEEDS.includes(name), `feed ${name} registered`);
    assert.ok(TTL[name] >= 1 && TTL[name] === mod.TTL[name], `ttl ${name}`);
    m++;
  }
  same(mod._symbolsOf('aapl, vwce.de ^gspc;GC=F btc-usd aapl'), ['AAPL', 'VWCE.DE', '^GSPC', 'GC=F', 'BTC-USD']);
  same(mod._thin([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [1, 4, 7, 10]);
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re, `${name}: ${r.error}`); m++; };
  await bad('fin_quotes', { symbols: '../../etc/passwd' }, /not a ticker/);
  await bad('fin_quotes', { symbols: 'AAPL?x=1' }, /not a ticker/);
  await bad('fin_quotes', { symbols: '' }, /ticker symbols/);
  await bad('fin_quotes', { symbols: 'AAPL', range: '7y' }, /range/);
  await bad('fin_crypto', { vs: 'us dollar' }, /currency/);
  await bad('fin_metals', { currency: 'gold!' }, /currency code/);
  await bad('fin_cpi', { country: '../x' }, /country code/);
  console.log(`widgets-finance: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses); feeds: ${m} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
