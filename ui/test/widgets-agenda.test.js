'use strict';
// The calendar widgets (renderer/widgets-agenda.js) and their feed
// (feeds-agenda.js): the ICS reader against time zones, DST, recurrence
// rules, exceptions and overrides; unique ids and complete metadata; scoped
// CSS with no type under 12 px; every widget rendering at every size, in the
// preview and on the panel, with events, while waiting, after a failure,
// unconfigured and with an empty calendar, and every button pressed. The feed
// refuses bad sources before any request, so nothing here needs a network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const MINE = 'widgets-agenda.js';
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
if (!files.includes(MINE)) { console.warn(`widgets-agenda: note: dashboard.html does not load ${MINE} yet`); files.push(MINE); }
if (!fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8').includes(`src="${MINE}"`)) console.warn(`widgets-agenda: note: index.html does not load ${MINE} yet`);
for (const f of files) {
  current = f;
  try { run(f); } catch (err) {
    if (f === MINE) throw err;
    console.warn(`widgets-agenda: note: ${f} did not load here (${err.message}); its ids are not checked against`);
  }
}
current = '';
run('stage.js');

const mine = [...defined].filter(([, fs2]) => fs2.includes(MINE)).map(([id]) => id);
const R = W.registry;
const A = require('../feeds-agenda.js');
let n = 0;

// ------------------------------------------------------------ the ICS reader

const ICS = [
  'BEGIN:VCALENDAR', 'X-WR-CALNAME:Work',
  'BEGIN:VEVENT', 'UID:standup', 'SUMMARY:Stand-up',
  'DTSTART;TZID=Europe/Berlin:20261005T093000', 'DTEND;TZID=Europe/Berlin:20261005T094500',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', 'EXDATE;TZID=Europe/Berlin:20261103T093000',
  'DESCRIPTION:Join: https://meet.google.com/abc-defg-hij\\nthanks',
  'BEGIN:VALARM', 'TRIGGER:-PT10M', 'SUMMARY:not the event', 'END:VALARM', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:standup', 'RECURRENCE-ID;TZID=Europe/Berlin:20261104T093000', 'SUMMARY:Stand-up (moved)',
  'DTSTART;TZID=Europe/Berlin:20261104T113000', 'DTEND;TZID=Europe/Berlin:20261104T114500', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:standup', 'RECURRENCE-ID;TZID=Europe/Berlin:20261105T093000', 'STATUS:CANCELLED',
  'DTSTART;TZID=Europe/Berlin:20261105T093000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:review', 'SUMMARY:Monthly review', 'DTSTART;TZID=W. Europe Standard Time:20260901T150000',
  'DURATION:PT1H', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=6', 'LOCATION:https://acme.zoom.us/j/123456789?pwd=x', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:hol', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261102', 'DTEND;VALUE=DATE:20261103', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:bday', 'SUMMARY:Ana\\, birthday', 'DTSTART;VALUE=DATE:19950714', 'RRULE:FREQ=YEARLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:utc', 'SUMMARY:Release', 'DTSTART:20261030T120000Z', 'DTEND:20261030T13', '0000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:gone', 'SUMMARY:Cancelled', 'STATUS:CANCELLED', 'DTSTART:20261029T120000Z', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n').replace('DTEND:20261030T13\r\n0000Z', 'DTEND:20261030T13\r\n 0000Z');
const cal = A.parseIcs(ICS);
assert.strictEqual(cal.name, 'Work');
assert.strictEqual(cal.events.length, 8, 'eight VEVENTs (the alarm is not one)');
assert.strictEqual(cal.events.find((e) => e.uid === 'bday').title, 'Ana, birthday', 'escaped comma');
assert.strictEqual(A.joinLink(cal.events[0]), 'https://meet.google.com/abc-defg-hij', 'Meet link from the description');
const evs = A.expandAll([cal], Date.UTC(2026, 9, 23), Date.UTC(2026, 10, 8));
const at = (title) => evs.filter((e) => e.t === title).map((e) => new Date(e.s).toISOString().slice(0, 16));
// Berlin 09:30 is 07:30Z in summer time and 08:30Z after 25 Oct.
same(at('Stand-up'), ['2026-10-23T07:30', '2026-10-26T08:30', '2026-10-27T08:30', '2026-10-28T08:30', '2026-10-29T08:30', '2026-10-30T08:30', '2026-11-02T08:30', '2026-11-04T08:30', '2026-11-06T08:30'].filter((x) => x !== '2026-11-04T08:30'), 'weekdays, DST, EXDATE, moved and cancelled occurrences');
same(at('Stand-up (moved)'), ['2026-11-04T10:30'], 'the override');
assert.strictEqual(evs.find((e) => e.t === 'Stand-up (moved)').link, 'https://meet.google.com/abc-defg-hij', 'an override keeps the series link');
same(at('Monthly review'), ['2026-10-30T14:00'], 'last Friday, Outlook zone name');
assert.strictEqual(evs.find((e) => e.t === 'Monthly review').e - evs.find((e) => e.t === 'Monthly review').s, 3600000, 'DURATION');
assert.ok(evs.find((e) => e.t === 'Holiday').all, 'all-day');
same(at('Release'), ['2026-10-30T12:00'], 'UTC and a folded line');
assert.ok(!evs.some((e) => e.t === 'Cancelled'), 'cancelled events left out');
const bd = A.expandAll([cal], Date.UTC(2031, 6, 13), Date.UTC(2031, 6, 16)).filter((e) => e.t === 'Ana, birthday');
assert.strictEqual(bd.length, 1, 'yearly');
const six = A.expandAll([cal], Date.UTC(2026, 8, 1), Date.UTC(2027, 11, 1)).filter((e) => e.t === 'Monthly review');
assert.strictEqual(six.length, 6, 'COUNT');
n++;

// Sources are checked before anything is read.
same(A.sourceOf('webcal://p01-caldav.icloud.com/x.ics'), { kind: 'url', ref: 'https://p01-caldav.icloud.com/x.ics' });
assert.ok(A.sourceOf('/etc/hostname').error, 'outside home refused');
assert.ok(A.sourceOf('~/notes.txt').error, 'not .ics refused');
assert.ok(A.sourceOf('ftp://x/y.ics').error, 'ftp refused');
assert.ok(A.sourceOf('file:///x.ics').error, 'file: refused');
assert.strictEqual(A.tzValid('Not/AZone'), null, 'unknown zone');
n++;

// ------------------------------------------------------------ metadata and CSS

assert.ok(mine.length >= 5, `at least 5 widgets (${mine.length})`);
const PROP_TYPES = ['bool', 'select', 'number', 'text', 'textarea'];
for (const id of mine) {
  const d = R[id];
  same(defined.get(id), [MINE], `${id}: defined once, only here`);
  assert.ok(/^cal-[a-z0-9-]+$/.test(id), `${id}: cal- id`);
  assert.strictEqual(d.category, 'time', `${id}: in Time & date`);
  assert.ok(typeof d.desc === 'string' && d.desc.length > 20 && d.desc.length < 240, `${id}: desc`);
  assert.ok(/^fa-(solid|regular) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
  const { min, def, max } = d.size;
  for (const k of [0, 1]) assert.ok(min[k] >= 1 && min[k] <= def[k] && def[k] <= max[k] && max[k] <= [16, 6][k], `${id}: sizes`);
  const keys = new Set();
  for (const p of d.props) {
    assert.ok(p.key && !keys.has(p.key) && PROP_TYPES.includes(p.type) && p.label && 'default' in p, `${id}.${p.key}`);
    keys.add(p.key);
    if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default among options`);
    if (p.type === 'number') assert.ok(p.default >= p.min && p.default <= p.max, `${id}.${p.key}: default within range`);
  }
  n++;
}
const css = fs.readFileSync(path.join(RENDERER, 'widgets-agenda.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const id of mine) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
for (const m of css.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
  const sel = m[2].trim();
  if (/^(from|to|\d+%|0%, 100%)/.test(sel)) continue;
  for (const part of sel.split(',')) assert.ok(/^\.(cal|w-cal-[a-z]+)(?![\w-])/.test(part.trim()), `CSS selector not scoped: ${part.trim()}`);
}
for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
  const v = m[1].trim();
  const lo = v.match(/^(?:clamp|max)\(\s*([\d.]+)px/) || v.match(/^([\d.]+)px$/);
  assert.ok(lo && Number(lo[1]) >= 12, `font-size with a 12 px floor: ${v}`);
}
n++;

// ------------------------------------------------------------ rendering

const now = Date.now();
const day0 = new Date(now).setHours(0, 0, 0, 0);
const stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const LIVE_ICS = ['BEGIN:VCALENDAR',
  ...[[-50, 30, 'Earlier'], [-10, 40, 'Now meeting'], [3, 30, 'Soon'], [90, 60, 'Later'], [26 * 60, 45, 'Tomorrow thing'], [3 * 24 * 60, 30, 'Far']].flatMap(([m, len, t], i) => [
    'BEGIN:VEVENT', `UID:e${i}`, `SUMMARY:${t}`, `DTSTART:${stamp(now + m * 60000)}`, `DTEND:${stamp(now + (m + len) * 60000)}`,
    i === 1 || i === 2 ? 'LOCATION:https://meet.google.com/aaa-bbbb-ccc' : 'LOCATION:Room 4', 'END:VEVENT']),
  'BEGIN:VEVENT', 'UID:ad', 'SUMMARY:Offsite', `DTSTART;VALUE=DATE:${stamp(day0 + 36e5 * 30).slice(0, 8)}`, 'END:VEVENT',
  'END:VCALENDAR'].join('\r\n');
const rich = { ok: true, at: now, cals: [{ name: 'Work', n: 7 }, { name: 'Home', n: 0, error: 'the calendar did not answer', stale: true }], events: A.expandAll([A.parseIcs(LIVE_ICS)], day0 - 864e5, day0 + 16 * 864e5), days: 14 };
const feeds = {
  rich: () => rich,
  empty: () => ({ ok: true, at: now, cals: [{ name: 'Work', n: 0 }], events: [], days: 14 }),
  wait: () => null,
  fail: () => ({ ok: false, error: 'the calendar server answered 503' }),
  setup: () => ({ ok: false, error: 'add a calendar address (ICS or webcal) in the tile\'s settings' }),
};
const page = { grid: { cols: 16, rows: 6 }, tiles: [] };
let renders = 0, presses = 0;
for (const id of mine) {
  const def = R[id];
  const variants = [{}, { feeds: 'https://example.com/cal.ics', local: false }, { local: false }, { h24: false }];
  for (const p of def.props) if (p.type === 'select') for (const [v] of p.options) if (v !== p.default) variants.push({ [p.key]: v });
  for (const p of def.props) if (p.type === 'bool') variants.push({ [p.key]: !p.default });
  const sizes = [def.size.min, def.size.def, def.size.max, [def.size.max[0], def.size.min[1]], [def.size.min[0], def.size.max[1]]];
  for (const size of sizes) for (const props of variants) for (const fk of Object.keys(feeds)) for (const preview of [true, false]) {
    const raw = { id: `t-${id}`, plugin: id, x: 0, y: 0, w: size[0], h: size[1], props };
    const tile = W.tileInfo(raw, page);
    const card = new FakeEl('div');
    card.className = 'card';
    const acts = [];
    const c = {
      s: {}, extra: { feed: feeds[fk], feedRetry: () => {}, feedMeta: () => null }, preview, page, tile, props: W.propsOf(def, props),
      act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
      rerender: () => { def.render(new FakeEl('div'), c); renders++; },
    };
    def.render(card, c);
    renders++;
    const where = `${id} ${size} ${fk} ${preview ? 'preview' : 'panel'} ${JSON.stringify(props)}`;
    assert.ok(card.children.length > 0, `${where}: drew something`);
    assert.ok(!/undefined|NaN|\[object|Infinity/.test(card.textContent), `${where}: text "${card.textContent.slice(0, 120)}"`);
    if (preview && (fk === 'wait' || fk === 'fail' || fk === 'setup')) assert.ok(card.textContent.includes('SAMPLE'), `${where}: preview shows a labelled sample`);
    if (!preview && fk === 'setup') assert.ok(card.textContent.includes('Connect a calendar'), `${where}: asks for a calendar`);
    card.walk((e) => {
      for (const fn of e.listeners.click || []) { fn({ type: 'click', stopPropagation() {}, preventDefault() {} }); presses++; }
    });
    if (preview) assert.ok(!acts.length, `${where}: acted in the preview`);
    for (const [k, p] of acts) assert.ok(k === 'launch' && p.kind === 'url' && /^https:\/\//.test(p.target), `${where}: only opens https links`);
  }
  n++;
}

// The panel: the meeting in progress, its time left and a Join for its call.
{
  const def = R['cal-next'];
  const tile = W.tileInfo({ id: 't1', plugin: 'cal-next', x: 0, y: 0, w: 6, h: 2, props: {} }, page);
  const card = new FakeEl('div');
  const acts = [];
  def.render(card, { s: {}, extra: { feed: feeds.rich, feedMeta: () => null }, preview: false, page, tile, props: W.propsOf(def, {}), act: (k, p) => { acts.push([k, p]); return Promise.resolve({}); }, rerender: () => {} });
  assert.ok(/NOW/.test(card.textContent) && /left/.test(card.textContent) && /Now meeting/.test(card.textContent), `in a meeting: ${card.textContent.slice(0, 120)}`);
  const join = card.querySelector('.cal-join');
  assert.ok(join, 'a Join button');
  join.dispatchEvent({ type: 'click', stopPropagation() {} });
  same(acts, [['launch', { kind: 'url', target: 'https://meet.google.com/aaa-bbbb-ccc', browser: '' }]], 'Join opens the call');
  assert.ok(card.textContent.includes('1 calendar not updating'), 'a stale calendar is named');
  n++;
}

console.log(`widgets-agenda: ${n} checks passed (${mine.length} widgets, ${renders} renders, ${presses} presses)`);
