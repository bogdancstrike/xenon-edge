'use strict';
// The AI and software engineering widgets: ten of each, complete and unique;
// every one draws at its smallest, default and largest size, in the editor's
// preview and on the panel, while loading, on an error and with data, and
// survives a tap on each of its buttons. Their pure helpers (cron, decoder,
// token and cost maths, rotation, sprint) and the input checks of their feeds,
// none of which touch the network.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ------------------------------------------------------------ a tiny DOM
class Style { setProperty(k, v) { this[k] = String(v); } removeProperty(k) { delete this[k]; } }
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.style = new Style();
    this.dataset = {}; this.listeners = {}; this._text = ''; this.className = ''; this.parentNode = null;
    const el = this;
    this.classList = {
      add: (...c) => { const s = new Set(el.className.split(/\s+/).filter(Boolean)); c.forEach((x) => s.add(x)); el.className = [...s].join(' '); },
      remove: (...c) => { el.className = el.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); },
      toggle: (c, on) => { const has = el.classList.contains(c); const want = on === undefined ? !has : !!on; if (want && !has) el.classList.add(c); if (!want && has) el.classList.remove(c); return want; },
      contains: (c) => el.className.split(/\s+/).includes(c),
    };
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = v == null ? '' : String(v); this.children = []; }
  append(...kids) {
    for (const k of kids) {
      if (k === null || k === undefined) continue;
      if (typeof k === 'string') { const t = new El('#text'); t._text = k; this.children.push(t); continue; }
      assert.ok(k instanceof El, `append() got ${typeof k}`);
      k.parentNode = this; this.children.push(k);
    }
  }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 40 }; }
  setPointerCapture() {}
  remove() {}
  *walk() { yield this; for (const c of this.children) yield* c.walk(); }
}

const pending = [];
const ctx = {
  console, Date, Math, Intl, JSON, TextDecoder, Promise,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  navigator: { clipboard: { writeText: async () => {}, readText: async () => 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.x' } },
  document: { createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t), documentElement: new El('html'), body: new El('body') },
  Event: class Event { constructor(t) { this.type = t; } },
  dispatchEvent: () => true,
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// Every renderer script the panel loads, in dashboard.html's order. Ours must
// load; another file failing is reported but is not this test's subject.
const dir = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(dir, 'dashboard.html'), 'utf8');
const order = [...html.matchAll(/<script src="([^"/]+\.js)"><\/script>/g)].map((m) => m[1]);
const wanted = ['palette.js', 'widget-kit.js', ...order.filter((f) => /^widgets-.*\.js$/.test(f)), 'stage.js'];
assert.ok(wanted.includes('widgets-ai.js') && wanted.includes('widgets-dev.js'), 'dashboard.html loads widgets-ai.js and widgets-dev.js');
assert.ok(wanted.indexOf('widgets-ai.js') < wanted.indexOf('widgets-dev.js'), 'widgets-ai.js loads before widgets-dev.js');
const definedBy = {};
let current = '';
for (const f of wanted) {
  current = f;
  try {
    vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  } catch (err) {
    if (f === 'widgets-ai.js' || f === 'widgets-dev.js' || f === 'widget-kit.js' || f === 'stage.js') throw err;
    console.warn(`  (skipped ${f}: ${err.message})`);
  }
  if (f === 'widget-kit.js') {
    const define = ctx.EdgeWidgets.define;
    ctx.EdgeWidgets.define = (d) => { (definedBy[d.id] = definedBy[d.id] || []).push(current); return define(d); };
  }
}
const W = ctx.EdgeWidgets;
let n = 0;
const t = (name, fn) => { fn(); n++; };
// Values from the widgets' realm: compared as JSON (their arrays are not this realm's).
const same = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);

// ------------------------------------------------------------- registry
// This test covers the widgets of widgets-ai.js and widgets-dev.js; later
// files (widgets-ai2.js, widgets-dev2.js) add to the same categories and
// have their own test.
const mine = (id) => (definedBy[id] || []).some((f) => f === 'widgets-ai.js' || f === 'widgets-dev.js');
const AI = W.order.filter((id) => W.registry[id].category === 'ai' && mine(id));
const DEV = W.order.filter((id) => W.registry[id].category === 'dev' && mine(id));
t('ten AI and ten software engineering widgets', () => {
  assert.strictEqual(AI.length, 10, `ai: ${AI.join(', ')}`);
  assert.strictEqual(DEV.length, 10, `dev: ${DEV.join(', ')}`);
});
t('both categories are listed once, with a label and an icon', () => {
  for (const id of ['ai', 'dev']) {
    const cats = W.CATEGORIES.filter((c) => c.id === id);
    assert.strictEqual(cats.length, 1, id);
    assert.ok(cats[0].label && /^fa-/.test(cats[0].icon), id);
  }
});
t('ids are unique, defined once and only by our files', () => {
  assert.strictEqual(new Set(W.order).size, W.order.length);
  for (const id of [...AI, ...DEV]) {
    assert.deepStrictEqual(definedBy[id], [AI.includes(id) ? 'widgets-ai.js' : 'widgets-dev.js'], `${id} defined by ${definedBy[id]}`);
    assert.ok(/^(ai|dev)-[a-z0-9-]+$/.test(id), `${id}: kebab case with its prefix`);
  }
});
t('every definition is complete', () => {
  for (const id of [...AI, ...DEV]) {
    const d = W.registry[id];
    assert.ok(d.name && d.desc && /^fa-(solid|regular|brands) fa-/.test(d.icon), `${id}: name, desc, icon`);
    assert.ok(d.desc.length < 200 && /\.$/.test(d.desc), `${id}: one plain sentence`);
    assert.strictEqual(typeof d.render, 'function');
    const [a, b] = d.size.min, [c, e] = d.size.def, [f, g] = d.size.max;
    assert.ok(a <= c && c <= f && b <= e && e <= g && f <= 16 && g <= 6 && a >= 1 && b >= 1, `${id}: sizes`);
    const keys = d.props.map((p) => p.key);
    assert.strictEqual(new Set(keys).size, keys.length, `${id}: duplicate setting`);
    for (const p of d.props) {
      assert.ok(p.label && p.type, `${id}.${p.key}: label and type`);
      if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default is an option`);
      if (p.type === 'number') assert.ok(p.default >= p.min && p.default <= p.max, `${id}.${p.key}: default in range`);
    }
  }
});

// ------------------------------------------------------------ render smoke
const iso = (ms) => new Date(Date.now() - ms).toISOString();
const FAKE = {
  ai_status: { services: [
    { id: 'anthropic', name: 'Claude', url: 'https://status.claude.com', indicator: 'none', description: 'All Systems Operational', down: [], incidents: [], maint: 0 },
    { id: 'openai', name: 'OpenAI', url: 'https://status.openai.com', indicator: 'major', description: 'Partial outage', down: [{ name: 'API', status: 'major_outage' }], incidents: [{ name: 'Elevated errors', impact: 'major', status: 'investigating', updated: iso(6e5), url: 'https://status.openai.com' }], maint: 0 },
    { id: 'cursor', name: 'Cursor', url: 'https://status.cursor.com', indicator: 'unknown', description: 'unreachable', down: [], incidents: [], maint: 0, error: true },
  ] },
  ai_hf_models: { items: [{ id: 'Qwen/Qwen4-35B-A3B', task: 'text-generation', likes: 8443, downloads: 244580, trend: 3201, params: 35e9, updated: iso(1e8) },
    { id: 'tiny-model', task: 'text-generation', likes: 3, downloads: 10, trend: 1, params: 0, updated: iso(1e6) }] },
  ai_papers: { source: 'hf', items: [{ id: '2612.1', title: 'A paper', upvotes: 109, published: iso(864e5), summary: 'It does things.', url: 'https://huggingface.co/papers/2612.1' },
    { id: '2612.2', title: 'Another paper with a much longer title that wraps over two lines on a small tile', upvotes: 3, published: iso(864e5), summary: '', url: 'https://huggingface.co/papers/2612.2' }] },
  ai_hn: { words: ['LLM'], items: [{ title: 'A story', points: 420, comments: 99, at: Date.now() - 36e5, site: 'example.com', url: 'https://news.ycombinator.com/item?id=1' }] },
  ai_gh_trending: { topic: 'llm', days: 30, items: [{ name: 'a/b', desc: 'a repo', stars: 7048, lang: 'Rust', created: iso(1e9), url: 'https://github.com/a/b' }] },
  ai_releases: { items: [{ src: 'npm', name: '@anthropic-ai/claude-code', version: '2.1.341', at: iso(36e5), downloads: -1, url: 'https://www.npmjs.com/package/@anthropic-ai/claude-code' },
    { src: 'gh', name: 'ollama/ollama', version: 'v0.40.22', at: iso(864e6), downloads: -1, url: 'https://github.com/ollama/ollama/releases' },
    { src: 'pypi', name: 'vllm', version: '', at: '', downloads: -1, error: 'not found' }] },
  dev_status: null,
  dev_packages: null,
  dev_ci: { repo: 'o/r', total: 3, runs: [
    { name: 'CI', title: 'feat: x', branch: 'main', event: 'push', status: 'in_progress', conclusion: '', num: 3, actor: 'me', started: iso(6e4), updated: iso(1e3), sha: 'abc1234', url: 'https://github.com/o/r/actions/runs/3' },
    { name: 'CI', title: 'fix: y', branch: 'main', event: 'push', status: 'completed', conclusion: 'failure', num: 2, actor: 'me', started: iso(9e5), updated: iso(7e5), sha: 'abc1233', url: 'https://github.com/o/r/actions/runs/2' },
    { name: 'CI', title: 'docs', branch: 'dev', event: 'pull_request', status: 'completed', conclusion: 'success', num: 1, actor: 'me', started: iso(2e6), updated: iso(19e5), sha: 'abc1232', url: 'https://github.com/o/r/actions/runs/1' }] },
  dev_pulls: { repo: 'o/r', openPrs: 2, openIssues: 4, items: [
    { num: 12, title: 'Add a thing', author: 'me', draft: false, updated: iso(1e9), created: iso(2e9), labels: ['enhancement'], url: 'https://github.com/o/r/pull/12' },
    { num: 13, title: 'WIP', author: 'you', draft: true, updated: iso(1e5), created: iso(1e5), labels: [], url: 'https://github.com/o/r/pull/13' }] },
  dev_eol: { products: [
    { name: 'nodejs', cycles: [{ cycle: '26', latest: '26.15.0', released: '2026-05-05', eol: '2029-04-30', support: '2027-10-27', lts: true, codename: '' },
      { cycle: '25', latest: '25.9.0', released: '2025-10-15', eol: '2026-06-01', support: true, lts: false, codename: '' }] },
    { name: 'python', cycles: [{ cycle: '3.15', latest: '3.15.3', eol: false, lts: false }] },
    { name: 'nope', cycles: [], error: 'not found' }] },
};
FAKE.dev_status = FAKE.ai_status;
FAKE.dev_packages = { items: FAKE.ai_releases.items.map((x) => ({ ...x, downloads: 12345678 })) };
const EMPTY = { ai_status: { services: [] }, dev_status: { services: [] }, ai_hf_models: { items: [] }, ai_papers: { items: [] }, ai_hn: { items: [] },
  ai_gh_trending: { items: [] }, ai_releases: { items: [] }, dev_packages: { items: [] }, dev_ci: { runs: [] }, dev_pulls: { openPrs: 0, openIssues: 0, items: [] }, dev_eol: { products: [] } };

const GPU = { id: 'nv0', name: 'NVIDIA GeForce RTX 4090', utilPct: 87, memUsedGiB: 14.2, memTotalGiB: 24, powerW: 320, tempC: 71 };
const SENSORS = [{}, { gpus: [GPU], gpuMemTotalGiB: 24, gpuMemUsedGiB: 14.2, gpuUtilPct: 87, gpuPowerW: 320, gpuName: GPU.name }];
for (let i = 0; i < 30; i++) W.kit.sample(SENSORS[1]);

const MODES = ['loading', 'error', 'data', 'empty'];
const feedFor = (mode) => (name) => {
  assert.ok(/^(ai|dev)_/.test(name), `feed name ${name}`);
  if (mode === 'loading') return null;
  if (mode === 'error') return { ok: false, error: 'the service did not answer' };
  const v = mode === 'empty' ? EMPTY[name] : FAKE[name];
  assert.ok(v, `no fake data for ${name}`);
  return { ok: true, at: Date.now(), ...JSON.parse(JSON.stringify(v)) };
};
// Extra settings that steer widgets down their other paths.
const VARIANTS = {
  'ai-papers': [{ source: 'arxiv', cat: 'cs.CL' }],
  'ai-tokens': [{ text: 'hello world '.repeat(500), windows: 'Tiny = 1k\nBig = 1M\nbad line' }],
  'ai-cost': [{ prices: 'nothing useful' }, { period: 'request', cached: 50 }],
  'ai-prompts': [{ items: '' }, { items: 'Just text without a title', columns: 3 }],
  'ai-local-llm': [{ sizes: '', bits: '16' }],
  'dev-cron': [{ expr: '61 * * * *' }, { expr: '@daily' }, { expr: '0 0 30 2 *' }, { expr: '0 9 1,15 * mon' }],
  'dev-epoch': [{ ts: '1700000000', ms: true, zones: 'Not/AZone, Europe/Bucharest' }, { ts: 'garbage' }, { ts: '2026-01-01T00:00:00Z' }],
  'dev-decode': [{ text: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0IiwiZXhwIjoxNjAwMDAwMDAwLCJpYXQiOjE1OTk5OTk5OTl9.c2ln' },
    { text: '{"a":1,"b":[1,2]}' }, { text: 'aGVsbG8gd29ybGQ=' }, { text: '{broken' }, { text: 'a%20b' }, { text: 'deadbeefcafe' }, { text: 'plain words' }],
  'dev-oncall': [{ freezes: `${new Date(Date.now() - 864e5).toISOString().slice(0, 10)} to ${new Date(Date.now() + 864e5).toISOString().slice(0, 10)} Release week`, me: 'Alex' },
    { people: '', start: 'bad' }, { every: 'daily', people: 'Solo' }],
  'dev-sprint': [{ start: '2999-01-01' }, { start: '' }, { workdays: false, release: new Date().toISOString().slice(0, 10) }],
  'dev-prs': [{ drafts: false }],
  'dev-ci': [{ branch: 'main' }],
};

const sizesOf = (d) => [d.size.min, d.size.def, d.size.max];
const box = (w, hgt, withPx) => ({ id: 't1', w, h: hgt, px: withPx ? { left: 0, top: 0, width: w * 158 - 14, height: hgt * 115 - 14 } : null });
let renders = 0, taps = 0;
t('every widget draws in every size, mode and state, and its buttons answer a tap', () => {
  for (const id of [...AI, ...DEV]) {
    const def = W.registry[id];
    const propSets = [{}, ...(VARIANTS[id] || [])];
    for (const [w, hgt] of sizesOf(def)) {
      for (const preview of [true, false]) {
        for (const mode of MODES) {
          for (const s of SENSORS) {
            for (const extraProps of propSets) {
              for (const withPx of [true, false]) {
                const acts = [];
                const card = new El('div');
                card.className = 'card';
                const c = {
                  s, preview, extra: { feed: feedFor(mode), activity: null, system: {} },
                  tile: box(w, hgt, withPx), props: W.propsOf(def, extraProps),
                  act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve({ ok: true }); },
                  rerender: () => {},
                };
                const where = `${id} ${w}x${hgt} preview=${preview} ${mode} props=${JSON.stringify(extraProps).slice(0, 40)}`;
                try { def.render(card, c); } catch (err) { err.message = `${where}: ${err.message}`; throw err; }
                renders++;
                assert.ok(card.children.length > 0, `${where}: drew nothing`);
                assert.ok(card.className.split(' ').some((x) => /^w-/.test(x)), `${where}: no w- class`);
                for (const el of card.walk()) {
                  for (const fn of el.listeners.click || []) {
                    const r = fn({ stopPropagation() {}, clientX: 10, clientY: 10, button: 0 });
                    if (r && typeof r.then === 'function') pending.push(r.catch((err) => { throw new Error(`${where}: tap: ${err.message}`); }));
                    taps++;
                  }
                }
                for (const [kind, payload] of acts) {
                  assert.ok(!preview, `${where}: acted in the preview`);
                  if (kind === 'launch') assert.ok(payload.kind === 'url' && /^https:\/\//.test(payload.target), `${where}: opens ${payload.target}`);
                  else assert.strictEqual(kind, 'props', `${where}: act ${kind}`);
                }
              }
            }
          }
        }
      }
    }
  }
});

// ---------------------------------------------------------- pure helpers
const R = W.registry;
t('cron: parse, next runs, plain words', () => {
  const { parseCron, nextRuns, describeCron } = R['dev-cron'];
  const from = new Date(2026, 11, 11, 16, 7, 30); // a Friday
  const cr = parseCron('*/15 9-17 * * 1-5');
  const next = nextRuns(cr, from, 3);
  same(next.map((d) => [d.getDate(), d.getHours(), d.getMinutes()]), [[11, 16, 15], [11, 16, 30], [11, 16, 45]]);
  assert.strictEqual(describeCron(cr), 'Every 15 minutes, 09:00–17:59, Monday to Friday.');
  const weekend = nextRuns(parseCron('0 9 * * 1-5'), new Date(2026, 11, 11, 10, 0), 1)[0];
  same([weekend.getDay(), weekend.getDate(), weekend.getHours()], [1, 14, 9]);
  assert.strictEqual(describeCron(parseCron('@daily')), 'At 00:00.');
  assert.strictEqual(describeCron(parseCron('30 2 1 jan,jul *')), 'At 02:30, on day 1 of the month, in Jan, Jul.');
  assert.strictEqual(nextRuns(parseCron('0 0 30 2 *'), from, 1).length, 0, 'never on 30 February');
  const or = nextRuns(parseCron('0 0 13 * 5'), new Date(2026, 0, 1), 3).map((d) => d.getDate());
  same(or, [2, 9, 13], 'the 13th or a Friday');
  assert.strictEqual(parseCron('0 0 * * 7').dow.set.has(0), true, '7 is Sunday');
  for (const bad of ['', '* * * *', '60 * * * *', '* 24 * * *', '*/0 * * * *', 'a b c d e', '* * * * * *']) assert.throws(() => parseCron(bad), bad);
});
t('decoder: JWT, JSON, Base64, URL, hex, time, plain text', () => {
  const { decode } = R['dev-decode'];
  const now = Date.UTC(2026, 11, 11);
  const jwt = decode('Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0IiwiZXhwIjoxNjAwMDAwMDAwfQ.c2ln', now);
  assert.strictEqual(jwt.kind, 'JWT');
  assert.strictEqual(jwt.status, 'expired');
  assert.ok(jwt.rows.some(([k, v, tone]) => k === 'exp' && tone === 'hot' && /2020-09-13/.test(v)));
  assert.ok(/not checked/i.test(jwt.note));
  assert.strictEqual(decode('{"a":1}', now).kind, 'JSON');
  assert.strictEqual(decode('{oops', now).tone, 'hot');
  const b = decode('aGVsbG8gd29ybGQ=', now);
  same([b.kind, b.rows[0][1]], ['BASE64', 'hello world']);
  assert.strictEqual(decode(Buffer.from('{"k":"v"}').toString('base64'), now).kind, 'BASE64 JSON');
  assert.strictEqual(decode('a%20b%2Fc', now).rows[0][1], 'a b/c');
  assert.strictEqual(decode('48656c6c6f21', now).rows[1][1], 'Hello!');
  assert.strictEqual(decode('1700000000', now).rows[0][1], '2023-11-14 22:13:20 UTC');
  assert.strictEqual(decode('just words', now).kind, 'TEXT');
  assert.strictEqual(decode('   ', now), null);
});
t('tokens, context windows, cost, model memory', () => {
  const ts = R['ai-tokens'].tokenStats('abcd'.repeat(25) + '\nx', 4);
  same([ts.chars, ts.tokens, ts.lines, ts.words], [102, 26, 2, 2]);
  same(R['ai-tokens'].parseWindows('A = 200k\nB: 1M\nC = 8192\nbroken').map((w) => w.tokens), [200000, 1000000, 8192]);
  const prices = R['ai-cost'].parsePrices('Opus = 4 / 20\nHaiku: $0.10, $0.50\nbad');
  same(prices.map((x) => [x.name, x.inP, x.outP]), [['Opus', 4, 20], ['Haiku', 0.1, 0.5]]);
  const need = R['ai-local-llm'].needGB;
  assert.ok(need(8, 4) > 5 && need(8, 4) < 7, `8B at 4-bit needs ${need(8, 4)}`);
  assert.ok(need(70, 16) > 140 && need(70, 16) < 150, '70B at 16-bit');
  same(R['ai-prompts'].parsePrompts('A | one\\ntwo\nplain').map((x) => [x.title, x.text]), [['A', 'one\ntwo'], ['plain', 'plain']]);
});
t('on-call rotation, freezes, sprint, timestamps', () => {
  const { parseFreezes, rotation } = R['dev-oncall'];
  const fz = parseFreezes('2026-12-19 18:00 to 2027-01-05 09:00 Holiday\n2026-03-01 to 2026-03-02\nnonsense');
  assert.strictEqual(fz.length, 2);
  assert.strictEqual(fz[1].reason, 'Holiday');
  assert.strictEqual(fz[0].to - fz[0].from, 2 * 864e5, 'a day without a time runs to its end');
  const start = new Date(2026, 0, 5, 10).getTime();
  const p = { people: 'A\nB\nC', start: '2026-01-05', hour: 10, every: 'weekly' };
  assert.strictEqual(rotation(p, start + 1000).who, 'A');
  assert.strictEqual(rotation(p, start + 7 * 864e5 + 1000).who, 'B');
  assert.strictEqual(rotation(p, start + 21 * 864e5 + 1000).who, 'A');
  assert.strictEqual(rotation(p, start - 1000).who, 'C', 'before the start wraps backwards');
  assert.strictEqual(rotation({ ...p, people: '' }, start), null);
  const sp = R['dev-sprint'].sprintAt({ start: '2026-11-30', weeks: 2, first: 1, workdays: true }, new Date(2026, 11, 11, 12));
  same([sp.num, sp.days.length, sp.idx + 1, sp.left], [1, 10, 10, 0]);
  const sp2 = R['dev-sprint'].sprintAt({ start: '2026-11-30', weeks: 2, first: 7, workdays: false }, new Date(2026, 11, 15, 12));
  same([sp2.num, sp2.days.length, sp2.idx + 1], [8, 14, 2]);
  const ps = R['dev-epoch'].parseStamp;
  same([ps('1700000000').ms, ps('1700000000000').from, ps('nope')], [1700000000000, 'ms', null]);
});
console.log(`widgets-ai-dev: ${n} checks passed (${AI.length} AI, ${DEV.length} dev; ${renders} renders, ${taps} taps)`);

// ----------------------------------------------------------- feed checks
// Bad input is refused before any request, so these need no network.
const { feed, FEEDS, TTL } = require('../feeds');
(async () => {
  await Promise.all(pending);
  let m = 0;
  const ours = ['ai_status', 'dev_status', 'ai_hf_models', 'ai_papers', 'ai_hn', 'ai_gh_trending', 'ai_releases', 'dev_packages', 'dev_ci', 'dev_pulls', 'dev_eol'];
  for (const f of ours) { assert.ok(FEEDS.includes(f), `feed ${f}`); assert.ok(TTL[f] >= 1, `ttl ${f}`); m++; }
  // Every feed a widget asks for exists.
  const asked = new Set();
  for (const id of [...AI, ...DEV]) {
    const def = W.registry[id];
    const card = new El('div');
    def.render(card, { s: {}, preview: true, extra: { feed: (name) => { asked.add(name); return null; } }, tile: box(...def.size.def, true), props: W.propsOf(def, {}), act: () => {}, rerender: () => {} });
  }
  for (const name of asked) assert.ok(ours.includes(name), `widget asks for unknown feed ${name}`);
  assert.strictEqual(asked.size, ours.length, `feeds used: ${[...asked].join(', ')}`); m++;
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, name); assert.match(r.error, re, name); m++; };
  await bad('ai_status', { ids: 'nope, example.com' }, /pick services/);
  await bad('dev_status', { ids: '../../x' }, /pick services/);
  await bad('dev_ci', { repo: '../../etc/passwd' }, /owner\/name/);
  await bad('dev_ci', { repo: 'a/b', branch: 'main;rm' }, /branch/);
  await bad('dev_pulls', { repo: 'a/b?x=1' }, /owner\/name/);
  await bad('ai_gh_trending', { topic: 'LLM stuff!' }, /topic/);
  await bad('ai_papers', { source: 'arxiv', cat: 'cs.AI&x=1' }, /category/);
  await bad('ai_hf_models', { task: 'text gen!' }, /pipeline tag/);
  await bad('ai_releases', { list: 'http://evil, ../x, npm:' }, /npm:name/);
  await bad('dev_packages', { list: '!!!' }, /npm:name/);
  await bad('dev_eol', { products: '../.., !!' }, /endoflife/);
  await bad('ai_hn', { words: '!!! ???' }, /words/);
  console.log(`ai/dev feeds: ${m} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
