'use strict';
// widgets-extra-b: the 16 new widgets are registered, complete and unique; each
// draws at its smallest, default and largest size, in the editor's preview and
// on the panel, while its feed loads, after it fails and with data; and the
// feed and meter helpers behave. Offline: no network, a tiny fake DOM.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');

// ------------------------------------------------------------- a fake DOM
class Node {
  constructor(tag, ns) {
    this.tagName = String(tag).toUpperCase(); this.ns = ns || null; this.children = []; this.attrs = {}; this.listeners = {};
    this.className = ''; this._text = ''; this.parentNode = null; this.dataset = {};
    const props = {};
    this.style = { setProperty: (k, v) => { props[k] = String(v); }, getPropertyValue: (k) => props[k] || '' };
    const self = this;
    this.classList = {
      add: (...c) => { const s = new Set(self.className.split(/\s+/).filter(Boolean)); c.forEach((x) => s.add(x)); self.className = [...s].join(' '); },
      remove: (...c) => { self.className = self.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); },
      toggle: (c, on) => { const has = self.classList.contains(c); if (on === undefined ? !has : on) self.classList.add(c); else self.classList.remove(c); },
      contains: (c) => self.className.split(/\s+/).includes(c),
    };
  }
  append(...kids) { for (const k of kids) { const n = typeof k === 'string' ? new TextNode(k) : k; n.parentNode = this; this.children.push(n); } }
  appendChild(k) { this.append(k); return k; }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); }
  get firstChild() { return this.children[0] || null; }
  get childElementCount() { return this.children.filter((c) => !(c instanceof TextNode)).length; }
  set textContent(v) { this.children = []; this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, clientX: 0 }); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 20 }; }
  setPointerCapture() {}
  walk(fn) { fn(this); for (const c of this.children) if (c.walk) c.walk(fn); }
}
class TextNode { constructor(t) { this.textContent = String(t); } }
const document = {
  createElement: (t) => new Node(t),
  createElementNS: (ns, t) => new Node(t, ns),
  createTextNode: (t) => new TextNode(t),
  addEventListener() {}, querySelector: () => null, documentElement: new Node('html'), body: new Node('body'),
};

// ------------------------------------------- the registry, as dashboard.html
const ctx = { console, Date, Math, Intl, JSON, Promise, setTimeout, clearTimeout, document, Event: class {} };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const html = fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8');
const widgetFiles = [...html.matchAll(/src="(widgets-[^"]+\.js)"/g)].map((m) => m[1]);
assert.ok(widgetFiles.includes('widgets-extra-b.js'), 'dashboard.html loads widgets-extra-b.js');
for (const f of ['palette.js', 'widget-kit.js', ...widgetFiles, 'stage.js']) {
  const src = fs.readFileSync(path.join(RENDERER, f), 'utf8');
  new vm.Script(src, { filename: f });   // syntax first, with the file named in the error
  vm.runInContext(src, ctx, { filename: f });
}
const W = ctx.EdgeWidgets;
let n = 0;
// Objects from the widgets' realm: compare by value.
const same = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);
const t = (name, fn) => { try { fn(); n++; } catch (err) { err.message = `${name}: ${err.message}`; throw err; } };

const MINE = {
  web: ['wikipedia', 'rss-reader', 'lobsters', 'epic-free-games', 'steam-deals', 'fear-greed', 'hourly-forecast', 'earthquakes', 'fx-trend', 'public-holidays', 'rocket-launches'],
  desktop: ['desktop-scenes', 'shutdown-timer'],
  system: ['hour-heatmap', 'session-peaks', 'data-usage'],
};
const ALL = Object.values(MINE).flat();

t('every new widget is registered once, in its category, complete', () => {
  assert.strictEqual(new Set(W.order).size, W.order.length, 'ids unique across all widget files');
  // W.define lets a later file replace an id silently: count them in the sources.
  const defined = new Map();
  for (const f of widgetFiles) {
    for (const m of fs.readFileSync(path.join(RENDERER, f), 'utf8').matchAll(/^\s*id: '([a-z0-9-]+)',.* name: /gm)) defined.set(m[1], [...(defined.get(m[1]) || []), f]);
  }
  for (const id of ALL) assert.strictEqual((defined.get(id) || []).length, 1, `${id} defined in ${(defined.get(id) || []).join(', ') || 'no file'}`);
  const cats = new Set(W.CATEGORIES.map((c) => c.id));
  for (const [cat, ids] of Object.entries(MINE)) {
    for (const id of ids) {
      const d = W.registry[id];
      assert.ok(d, `${id} registered`);
      assert.strictEqual(d.category, cat, `${id} category`);
      assert.ok(cats.has(d.category), `${id}: known category`);
      assert.ok(d.name && d.desc && /^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon), `${id}: name, desc, icon`);
      assert.ok(!/[<>]/.test(d.desc) && d.desc.endsWith('.'), `${id}: one plain sentence`);
      const [a, b] = d.size.min, [c, e] = d.size.def, [f, g] = d.size.max;
      assert.ok(a <= c && c <= f && b <= e && e <= g && f <= 16 && g <= 6 && a >= 1 && b >= 1, `${id}: sizes`);
      const keys = d.props.map((p) => p.key);
      assert.strictEqual(new Set(keys).size, keys.length, `${id}: duplicate setting`);
      for (const p of d.props) assert.ok(p.label && 'default' in p && ['text', 'textarea', 'number', 'select', 'bool'].includes(p.type), `${id}.${p.key}`);
    }
  }
  assert.strictEqual(ALL.length, 16);
});

t('desktop widgets only ask for actions the panel allows', () => {
  const src = fs.readFileSync(path.join(RENDERER, 'widgets-extra-b.js'), 'utf8');
  const allowed = new Set(['desktop.setDnd', 'desktop.setDarkStyle', 'desktop.setNightLight', 'power.setProfile']);
  for (const m of src.matchAll(/\['((?:desktop|power|session|network|audio)\.[A-Za-z]+)'/g)) assert.ok(allowed.has(m[1]), m[1]);
  assert.strictEqual(W.registry['desktop-scenes'].system.join(), 'desktop,power');
  assert.strictEqual(W.registry['shutdown-timer'].system.join(), 'session');
});

// ------------------------------------------------------------- fake inputs
const now = Date.now();
const FEEDS = {
  b_wiki: (p) => (p.mode === 'mostread'
    ? { mode: 'mostread', date: '2026-12-10', items: Array.from({ length: 10 }, (_, i) => ({ title: `Page ${i}`, views: 1e5 * (10 - i), desc: 'a page', url: 'https://en.wikipedia.org/wiki/X' })) }
    : { mode: p.mode, date: '2026-12-11', title: 'Robert de Chesney', desc: 'bishop', extract: 'Long text. '.repeat(60), url: 'https://en.wikipedia.org/wiki/R' }),
  b_rss: () => ({ title: 'LWN.net', host: 'lwn.net', items: Array.from({ length: 20 }, (_, i) => ({ title: `Headline ${i} `.repeat(5), when: now - i * 3600e3, url: i % 2 ? 'https://lwn.net/a' : '' })) }),
  b_lobsters: () => ({ tag: '', items: Array.from({ length: 15 }, (_, i) => ({ title: `Story ${i}`, score: 30 - i, comments: i, tags: ['linux'], host: 'x.org', url: 'https://x.org' })) }),
  b_epic: () => ({ country: 'US', now: [{ title: 'Free Game', until: now + 5 * 864e5, url: 'https://store.epicgames.com/p/x' }], next: [{ title: 'Mystery game', from: now + 6 * 864e5, until: now + 7 * 864e5, url: '' }, { title: 'Next one', from: now + 864e5, until: now + 2 * 864e5, url: '' }] }),
  b_steam: () => ({ list: 'specials', country: 'US', items: Array.from({ length: 10 }, (_, i) => ({ name: `Game ${i}`, discount: i * 10, final: 1999 - i, original: 2999, currency: 'USD', until: now + 864e5, url: 'https://store.steampowered.com/app/1' })) }),
  b_feargreed: () => ({ value: 5, label: 'Extreme Fear', at: now, yesterday: 8, week: 30, month: 77, history: Array.from({ length: 30 }, (_, i) => i * 3) }),
  b_hourly: () => ({ place: 'Bucharest, RO', unit: 'C', hours: Array.from({ length: 48 }, (_, i) => ({ t: String(i % 24).padStart(2, '0'), temp: 3 + Math.sin(i / 4) * 5, pop: (i * 7) % 100, code: [0, 2, 3, 45, 61, 71, 95][i % 7], day: i % 24 > 7 && i % 24 < 17 })) }),
  b_quakes: () => ({ min: '4.5', period: 'day', count: 12, strongest: { mag: 6.1, place: 'Somewhere', time: now }, items: Array.from({ length: 12 }, (_, i) => ({ mag: 4.5 + i * 0.2, place: `${i} km N of Place`, time: now - i * 6e5, tsunami: i === 3, alert: '', url: 'https://earthquake.usgs.gov/x' })) }),
  b_fxtrend: () => ({ base: 'EUR', to: 'USD', days: 30, start: '2026-11-11', end: '2026-12-11', points: Array.from({ length: 22 }, (_, i) => 1.1 + Math.sin(i) / 100), min: 1.09, max: 1.11 }),
  b_holidays: () => ({ country: 'RO', items: [{ date: new Date(now).toISOString().slice(0, 10), name: 'Today Day', local: 'Azi', national: true },
    ...Array.from({ length: 11 }, (_, i) => ({ date: new Date(now + (i + 1) * 9 * 864e5).toISOString().slice(0, 10), name: `Holiday ${i}`, local: `Sărbătoare ${i}`, national: true }))] }),
  b_launches: () => ({ items: Array.from({ length: 8 }, (_, i) => ({ name: `Rocket ${i} | Payload`, net: now + (i + 0.5) * 3600e3 * 7, status: i ? 'TBD' : 'Go', provider: 'Lab', where: 'Pad 1', kind: 'Comms' })) }),
};
const SYSTEM = {
  desktop: { available: true, dnd: false, darkStyle: true, nightLight: { enabled: true, temperature: 3500, active: true, current: 3600 } },
  power: { available: true, profile: { available: true, active: 'balanced', profiles: ['power-saver', 'balanced', 'performance'] }, battery: { present: false } },
  session: { available: true, user: 'u', can: { suspend: 'yes', hibernate: 'no', reboot: 'yes', powerOff: 'yes' } },
};
const sensors = {
  cpuLoadPct: 42, cpuTempC: 61, gpuUtilPct: 88, gpuTempC: 79, ramPct: 55, swapUsedGiB: 0, swapTotalGiB: 2, diskUsedPct: 70,
  netRxMBs: 1.2, netTxMBs: 0.1, diskReadMBs: 3, diskWriteMBs: 1, packageWatts: 45, gpuPowerW: 180, load1: 1.5, fanRpm: 1100,
  gpuMemUsedGiB: 3, gpuMemTotalGiB: 12, netRxTotalGiB: 12.5, netTxTotalGiB: 1.25, netInterface: 'eth0', uptimeSec: 3600,
};
// An hour of samples for the long history, then the kit's own sampler.
for (let i = 0; i < 400; i++) W.xbLong.record({ ...sensors, cpuLoadPct: i % 100, gpuTempC: 60 + (i % 30) }, now - (400 - i) * 9000);
W.kit.sample(sensors);

function draw(id, size, { preview, feedMode, system = SYSTEM, s = sensors, props = {}, tileId = `t-${id}` }) {
  const def = W.registry[id];
  const card = document.createElement('div');
  const acts = [];
  const extra = {
    system,
    feed: (name, params) => {
      assert.ok(/^b_[a-z]+$/.test(name), `${id}: feed ${name}`);
      assert.ok(params && typeof params === 'object', `${id}: feed params`);
      if (feedMode === 'loading') return null;
      if (feedMode === 'error') return { ok: false, error: 'the service did not answer' };
      return { ok: true, at: now, ...FEEDS[name](params) };
    },
  };
  def.render(card, {
    s, preview, extra, tile: { id: tileId, w: size[0], h: size[1] },
    props: W.propsOf(def, props),
    act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve(preview ? { ok: true, preview: true } : { ok: true }); },
    rerender: () => {},
  });
  assert.ok(card.className.includes(`w-${id}`), `${id}: card has w-${id}`);
  assert.ok(card.childElementCount > 0, `${id}: drew something`);
  return { card, acts };
}

t('every new widget draws at min, default and max size, in every state', () => {
  for (const id of ALL) {
    const def = W.registry[id];
    for (const size of [def.size.min, def.size.def, def.size.max]) {
      for (const preview of [true, false]) {
        for (const feedMode of ['data', 'loading', 'error']) draw(id, size, { preview, feedMode });
        // Desktop data still on its way, and a desktop that has none.
        draw(id, size, { preview, feedMode: 'data', system: {} });
        draw(id, size, { preview, feedMode: 'data', system: { desktop: { available: false, reason: 'not GNOME' }, power: { available: false }, session: { available: false } } });
        draw(id, size, { preview, feedMode: 'data', s: {} });
      }
    }
  }
});

t('lists never show more rows than fit', () => {
  const rows = (card) => { let k = 0; card.walk((x) => { if (x.classList && x.classList.contains('xb-item')) k++; }); return k; };
  assert.ok(rows(draw('rss-reader', [3, 2], { feedMode: 'data', props: { count: 20 } }).card) <= 3);
  assert.ok(rows(draw('rss-reader', [5, 6], { feedMode: 'data', props: { count: 20 } }).card) <= 9);
  assert.strictEqual(rows(draw('lobsters', [5, 4], { feedMode: 'data', props: { count: 3 } }).card), 3);
});

t('taps: links open only on the panel; scenes and the timer act only there', () => {
  const tapFirst = (card, cls) => { let hit = null; card.walk((x) => { if (!hit && x.classList && x.classList.contains(cls) && (x.listeners.click || []).length) hit = x; }); assert.ok(hit, cls); hit.click(); };
  let r = draw('lobsters', [5, 4], { preview: false, feedMode: 'data' });
  tapFirst(r.card, 'xb-item');
  same(r.acts[0], ['launch', { kind: 'url', target: 'https://x.org' }]);
  r = draw('lobsters', [5, 4], { preview: true, feedMode: 'data' });
  tapFirst(r.card, 'xb-item');
  assert.strictEqual(r.acts.length, 0);
  // Scene 1 (Focus): Do Not Disturb on and performance, from dnd off / balanced.
  r = draw('desktop-scenes', [6, 2], { preview: false, feedMode: 'data' });
  tapFirst(r.card, 'xb-scene');   // the first step is asked for at once
  same(r.acts[0], ['system', { method: 'desktop.setDnd', params: { on: true } }]);
});

t('a scene that matches the desktop is lit and does nothing', () => {
  const sys = { ...SYSTEM, desktop: { ...SYSTEM.desktop, dnd: false, darkStyle: false, nightLight: { enabled: false } } };
  const r = draw('desktop-scenes', [6, 2], { preview: false, feedMode: 'data', system: sys });
  let lit = 0;
  r.card.walk((x) => { if (x.classList && x.classList.contains('xb-scene') && x.classList.contains('on')) lit++; });
  assert.strictEqual(lit, 1, 'Day is active');
});

t('the shutdown timer does not start in the preview, and hides a forbidden action', () => {
  const r = draw('shutdown-timer', [4, 2], { preview: true, feedMode: 'data' });
  let preset = null;
  r.card.walk((x) => { if (!preset && x.classList && x.classList.contains('xb-preset')) preset = x; });
  preset.click();
  assert.ok(r.card.textContent.includes('min'));
  const hib = draw('shutdown-timer', [4, 2], { preview: false, feedMode: 'data', props: { action: 'hibernate' } });
  assert.ok(hib.card.textContent.includes('not allowed'));
});

t('data usage: counts on across a reboot and starts again with the period', () => {
  const { meterStep, periodKey } = W.registry['data-usage'];
  const t0 = new Date(2026, 11, 11, 12).getTime();
  const key = periodKey('month', 1, t0);
  assert.strictEqual(key, 'm2026-12-01');
  assert.strictEqual(periodKey('month', 15, t0), 'm2026-11-15');
  assert.strictEqual(periodKey('week', 1, t0), 'w2026-12-07');
  let st = meterStep(null, { rx: 10, tx: 1 }, key, t0, t0);
  assert.ok(st.save);
  st = meterStep(st.meter, { rx: 15, tx: 2 }, key, t0 + 60e3, t0);
  assert.ok(!st.save, 'no write every second');
  st = meterStep(st.meter, { rx: 15, tx: 2 }, key, t0 + 11 * 60e3, t0);
  assert.ok(!st.save, 'nothing new to write');
  st = meterStep(st.meter, { rx: 18, tx: 2 }, key, t0 + 12 * 60e3, t0);
  assert.ok(st.save, 'a write after ten minutes');
  // Reboot: the counters start from zero again.
  st = meterStep(st.meter, { rx: 0.5, tx: 0.1 }, key, t0 + 20 * 60e3, t0);
  assert.ok(st.save);
  const m = st.meter;
  const used = { rx: m.acc.rx + (0.5 - m.base.rx), tx: m.acc.tx + (0.1 - m.base.tx) };
  assert.ok(Math.abs(used.rx - 8.5) < 1e-9 && Math.abs(used.tx - 1.1) < 1e-9, JSON.stringify(used));
  st = meterStep(st.meter, { rx: 1, tx: 0.2 }, 'm2027-01-01', t0 + 30 * 864e5, t0);
  same(st.meter.acc, { rx: 0, tx: 0 });
  assert.ok(st.save);
  // On the tile: saved in props on the panel, never from the preview.
  const live = draw('data-usage', [4, 2], { preview: false, feedMode: 'data', props: { cap: 50 }, tileId: 'fresh-1' });
  assert.ok(live.acts.some(([k, v]) => k === 'props' && v.meter && v.meter.base.rx === sensors.netRxTotalGiB));
  const pre = draw('data-usage', [4, 2], { preview: true, feedMode: 'data', tileId: 'fresh-2' });
  assert.strictEqual(pre.acts.length, 0);
});

t('the long history fills the last hour and the peaks', () => {
  const r = draw('hour-heatmap', [6, 2], { preview: false, feedMode: 'data' });
  let hot = 0, cells = 0;
  r.card.walk((x) => { if (x.tagName === 'I' && x.parentNode && x.parentNode.classList.contains('xb-strip')) { cells++; if (x.style.getPropertyValue('--f')) hot++; } });
  assert.ok(cells >= 4 * 15 && hot > cells / 2, `${hot}/${cells}`);
  const pk = W.xbLong.peaks.gpuTemp;
  assert.ok(pk.max >= 89 && pk.min <= 61, JSON.stringify(pk));
});

// ------------------------------------------------- feeds: offline checks only
const extraFeeds = require('../feeds-extra');
t('the feed names are new and b_-prefixed, with a refresh time', () => {
  const mine = Object.keys(extraFeeds.FEEDS).filter((k) => k.startsWith('b_'));
  assert.deepStrictEqual(mine.sort(), ['b_epic', 'b_feargreed', 'b_fxtrend', 'b_holidays', 'b_hourly', 'b_launches', 'b_lobsters', 'b_quakes', 'b_rss', 'b_steam', 'b_wiki']);
  for (const k of mine) assert.ok(extraFeeds.TTL[k] > 0, k);
  const src = fs.readFileSync(path.join(RENDERER, 'widgets-extra-b.js'), 'utf8');
  for (const m of src.matchAll(/'(b_[a-z]+)'/g)) assert.ok(mine.includes(m[1]), `widget uses unknown feed ${m[1]}`);
});

t('the RSS and Atom reader reads titles, links and dates and never keeps markup', () => {
  const parse = extraFeeds._parseFeedB;
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>My &amp; Feed</title>
    <item><title><![CDATA[First <b>bold</b> post]]></title><link>https://ex.org/1</link><pubDate>Thu, 10 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Second &#8211; one &lt;script&gt;x&lt;/script&gt;</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const a = parse(rss, 5);
  assert.strictEqual(a.title, 'My & Feed');
  assert.strictEqual(a.items[0].title, 'First bold post');
  assert.strictEqual(a.items[0].url, 'https://ex.org/1');
  assert.strictEqual(a.items[0].when, Date.UTC(2026, 11, 10, 10));
  assert.ok(!/[<>]/.test(a.items[1].title), a.items[1].title);
  assert.strictEqual(a.items[1].url, '');
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom one</title>
    <entry><title type="html">An &lt;i&gt;entry&lt;/i&gt;</title><link rel="replies" href="https://ex.org/c"/><link rel="alternate" href="https://ex.org/e"/><updated>2026-12-01T00:00:00Z</updated></entry></feed>`;
  const b = parse(atom, 5);
  assert.strictEqual(b.title, 'Atom one');
  same(b.items[0], { title: 'An entry', when: Date.UTC(2026, 11, 1), url: 'https://ex.org/e' });
});

const { feed } = require('../feeds');
(async () => {
  let m = 0;
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, `${name} ${JSON.stringify(params)}`); assert.match(r.error, re); m++; };
  await bad('b_rss', { url: 'http://lwn.net/headlines/rss' }, /https/);
  await bad('b_rss', { url: 'https://127.0.0.1/feed' }, /public site/);
  await bad('b_rss', { url: 'https://localhost/feed' }, /public site/);
  await bad('b_rss', { url: 'https://nas.local/feed' }, /public site/);
  await bad('b_rss', { url: 'https://user:pw@example.com/feed' }, /public site/);
  await bad('b_rss', { url: 'https://example.com:8080/feed' }, /public site/);
  await bad('b_lobsters', { tag: '../x' }, /one word/);
  await bad('b_epic', { country: '1x' }, /two-letter/);
  await bad('b_steam', { country: '!' }, /two-letter/);
  await bad('b_fxtrend', { base: 'EUR', to: 'EUR' }, /different/);
  await bad('b_fxtrend', { base: 'E', to: 'USD' }, /three-letter/);
  await bad('b_holidays', { country: 'R0' }, /two-letter/);
  console.log(`widgets-extra-b: ${n} checks passed, ${m} feed refusals (${ALL.length} widgets: ${ALL.join(', ')})`);
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
