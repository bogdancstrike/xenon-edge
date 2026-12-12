'use strict';
// The widgets in renderer/widgets-ai2.js and widgets-dev2.js: eight AI and
// eight software engineering widgets. They register once with unique ids and
// complete metadata, their CSS is scoped to them, and every one draws at its
// smallest, default and largest size, in the editor's preview and on the
// panel, while loading, on an error, with data and with none, and survives a
// tap on each of its buttons. Their pure helpers (semver, regex, colour, ids,
// VRAM maths) and the input checks of their feeds, none of which touch the
// network. A tiny fake DOM stands in for the browser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const nodeCrypto = require('crypto');

const DIR = path.join(__dirname, '..', 'renderer');
const MINE = ['widgets-ai2.js', 'widgets-dev2.js'];

// ------------------------------------------------------------ a tiny DOM
class Style { setProperty(k, v) { this[k] = String(v); } removeProperty(k) { delete this[k]; } }
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.style = new Style();
    this.dataset = {}; this.listeners = {}; this._text = ''; this.className = ''; this.parentNode = null; this.title = '';
    const el = this;
    this.classList = {
      add: (...c) => { const s = new Set(el.className.split(/\s+/).filter(Boolean)); c.forEach((x) => x && s.add(x)); el.className = [...s].join(' '); },
      remove: (...c) => { el.className = el.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); },
      toggle: (c, on) => { const has = el.classList.contains(c); const want = on === undefined ? !has : !!on; if (want && !has) el.classList.add(c); if (!want && has) el.classList.remove(c); return want; },
      contains: (c) => el.className.split(/\s+/).includes(c),
    };
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this._text = v == null ? '' : String(v); this.children = []; }
  get isConnected() { return false; }
  append(...kids) {
    for (const k of kids) {
      if (k === null || k === undefined) continue;
      if (typeof k === 'string') { const t = new El('#text'); t._text = k; this.children.push(t); continue; }
      assert.ok(k instanceof El, `append() got ${typeof k}`);
      k.parentNode = this; this.children.push(k);
    }
  }
  appendChild(k) { this.append(k); return k; }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 40, right: 200, bottom: 40 }; }
  setPointerCapture() {}
  remove() {}
  *walk() { yield this; for (const c of this.children) yield* c.walk(); }
}

const pending = [];
let clipText = 'Release 1.2.3 on 2026-12-11';
const ctx = {
  console, Date, Math, Intl, JSON, Promise, URL, Uint8Array, Uint32Array, TextEncoder, TextDecoder,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  crypto: { getRandomValues: (a) => nodeCrypto.getRandomValues(a) },
  navigator: { clipboard: { writeText: async () => {}, readText: async () => clipText } },
  document: { createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t), documentElement: new El('html'), body: new El('body') },
  Event: class Event { constructor(t) { this.type = t; } },
  dispatchEvent: () => true,
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// Every widget script the panel loads (dashboard.html's order), and ours
// whether or not they are wired in yet, so ids are checked against them all.
const html = fs.readFileSync(path.join(DIR, 'dashboard.html'), 'utf8');
const order = [...html.matchAll(/<script src="(widgets-[^"/]+\.js)"><\/script>/g)].map((m) => m[1]);
const files = ['palette.js', 'widget-kit.js', ...order.filter((f) => !MINE.includes(f)), ...MINE, 'stage.js'];
const definedBy = {};
let current = '';
for (const f of files) {
  current = f;
  try {
    vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f });
  } catch (err) {
    if (MINE.includes(f) || f === 'widget-kit.js' || f === 'stage.js' || f === 'palette.js') throw err;
    console.warn(`  (skipped ${f}: ${err.message})`);
  }
  if (f === 'widget-kit.js') {
    const define = ctx.EdgeWidgets.define;
    ctx.EdgeWidgets.define = (d) => { (definedBy[d.id] = definedBy[d.id] || []).push(current); return define(d); };
  }
}
const W = ctx.EdgeWidgets;
const R = W.registry;
let n = 0;
const t = (name, fn) => { try { fn(); } catch (err) { err.message = `${name}: ${err.message}`; throw err; } n++; };
const same = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);

const AI = Object.keys(definedBy).filter((id) => definedBy[id].includes('widgets-ai2.js'));
const DEV = Object.keys(definedBy).filter((id) => definedBy[id].includes('widgets-dev2.js'));
const ALL = [...AI, ...DEV];

// ------------------------------------------------------------- registry
t('eight AI and eight software engineering widgets', () => {
  same(AI, ['ai-ollama', 'ai-prices', 'ai-context', 'ai-vram', 'ai-model-card', 'ai-agents', 'ai-run-timer', 'ai-glossary']);
  same(DEV, ['dev-so', 'dev-uptime', 'dev-regex', 'dev-semver', 'dev-color', 'dev-ids', 'dev-http-codes', 'dev-docker']);
  for (const id of AI) assert.strictEqual(R[id].category, 'ai', id);
  for (const id of DEV) assert.strictEqual(R[id].category, 'dev', id);
});
t('the categories are listed once', () => {
  for (const id of ['ai', 'dev']) assert.strictEqual(W.CATEGORIES.filter((c) => c.id === id).length, 1, id);
});
t('ids are new: defined once, only here', () => {
  assert.strictEqual(new Set(W.order).size, W.order.length);
  for (const id of ALL) {
    assert.strictEqual(definedBy[id].length, 1, `${id} defined by ${definedBy[id]}`);
    assert.ok(/^(ai|dev)-[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `${id}: kebab case with its prefix`);
  }
});
const PROP_TYPES = ['bool', 'select', 'number', 'text', 'textarea', 'gpu'];
const ICONS = fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@fortawesome', 'fontawesome-free', 'css', 'all.min.css'), 'utf8');
t('every definition is complete', () => {
  for (const id of ALL) {
    const d = R[id];
    assert.ok(d.name && typeof d.name === 'string', `${id}: name`);
    assert.ok(d.desc.length > 30 && d.desc.length < 200 && /\.$/.test(d.desc), `${id}: desc`);
    assert.ok(/^fa-(solid|regular|brands) fa-[a-z0-9-]+$/.test(d.icon), `${id}: icon`);
    assert.ok(ICONS.includes(`.${d.icon.split(' ')[1]}{`) || ICONS.includes(`.${d.icon.split(' ')[1]}:`) || ICONS.includes(`.${d.icon.split(' ')[1]},`), `${id}: icon ${d.icon} exists`);
    const { min, def, max } = d.size;
    for (const k of [0, 1]) {
      assert.ok(min[k] >= 1 && min[k] <= def[k] && def[k] <= max[k], `${id}: size ${min} <= ${def} <= ${max}`);
      assert.ok(max[k] <= [16, 6][k], `${id}: fits a 16x6 page`);
    }
    const keys = new Set();
    for (const p of d.props) {
      assert.ok(p.key && !keys.has(p.key), `${id}: prop ${p.key} unique`);
      keys.add(p.key);
      assert.ok(PROP_TYPES.includes(p.type), `${id}.${p.key}: type ${p.type}`);
      assert.ok(p.label && 'default' in p, `${id}.${p.key}: label and default`);
      if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.default), `${id}.${p.key}: default among options`);
      if (p.type === 'number') assert.ok(p.default >= p.min && p.default <= p.max, `${id}.${p.key}: default in range`);
      if (p.type === 'bool') assert.strictEqual(typeof p.default, 'boolean', `${id}.${p.key}: bool default`);
    }
  }
});
t('CSS: every widget has rules and every rule is scoped to these widgets', () => {
  for (const [file, ids] of [['widgets-ai2.css', AI], ['widgets-dev2.css', DEV]]) {
    const css = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const id of ids) assert.ok(css.includes(`.w-${id}`), `${id}: has CSS`);
    const cls = `\\.w-(?:${ids.join('|')})(?![\\w-])`;
    const scoped = new RegExp(`^(body\\.reduce-motion\\s+)?(${cls}|:is\\(\\s*${cls}(\\s*,\\s*${cls})*\\s*\\))`);
    for (const m of css.matchAll(/(^|[{}])\s*([^{}@]+)\{/g)) {
      const sel = m[2].trim();
      if (/^(from|to|\d+%)$/.test(sel)) continue;
      for (const part of sel.split(/,(?![^(]*\))/)) assert.ok(scoped.test(part.trim()), `${file}: selector not scoped: ${part.trim()}`);
    }
    // No type under 12 px.
    for (const m of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 12, `${file}: font-size ${m[1]}px`);
    for (const m of css.matchAll(/font-size:\s*(?:clamp|max)\((\d+)px/g)) assert.ok(Number(m[1]) >= 12, `${file}: font-size lower bound ${m[1]}px`);
  }
});

// ------------------------------------------------------------ render smoke
const iso = (ms) => new Date(Date.now() - ms).toISOString();
const FAKE = {
  ai2_ollama: { port: 11434, version: '0.13.2', models: [
    { name: 'qwen3:8b', size: 5.2e9, modified: iso(864e5), params: '8.2B', quant: 'Q4_K_M', family: 'qwen3' },
    { name: 'nomic-embed-text:latest', size: 2.7e8, modified: iso(9e8), params: '137M', quant: 'F16', family: 'nomic-bert' },
    { name: 'odd', size: 0, modified: '', params: '', quant: '', family: '' }],
  running: [{ name: 'qwen3:8b', size: 6.4e9, vram: 3.2e9, expires: new Date(Date.now() + 2e5).toISOString(), params: '8.2B', quant: 'Q4_K_M', ctx: 8192 },
    { name: 'forever:1b', size: 1e9, vram: 1e9, expires: '2318-01-01T00:00:00Z', params: '1B', quant: 'Q8_0', ctx: 0 }] },
  ai2_openrouter: { total: 3, items: [
    { id: 'anthropic/claude-opus-5.5', name: 'Claude Opus 5.5', vendor: 'anthropic', ctx: 1e6, created: Date.now() - 9e8, inP: 4, outP: 20, cacheP: 0.4, maxOut: 128000, vision: true, open: false },
    { id: 'qwen/qwen4-8b', name: 'Qwen4 8B', vendor: 'qwen', ctx: 131072, created: Date.now() - 9e9, inP: 0.02, outP: 0.05, cacheP: -1, maxOut: 0, vision: false, open: true },
    { id: 'x/y', name: 'Free thing', vendor: 'x', ctx: 0, created: 0, inP: 0, outP: 0, cacheP: -1, maxOut: 0, vision: false, open: false }] },
  ai2_hf_model: { id: 'Qwen/Qwen3-8B', author: 'Qwen', task: 'text-generation', library: 'transformers', license: 'apache-2.0', gated: true, downloads: 5310738, likes: 1567,
    params: 8190735360, dtypes: ['BF16'], base: 'Qwen/Qwen3-8B-Base', tags: ['qwen3', 'conversational'], created: iso(5e10), modified: iso(3e10), storage: 4.5e10, files: 15, url: 'https://huggingface.co/Qwen/Qwen3-8B' },
  dev2_so: { tag: 'javascript', items: [
    { id: 1, title: 'A question about &lt;things&gt; with a long title that goes on and on', score: 3, answers: 2, views: 120, answered: true, accepted: true, closed: false, tags: ['javascript', 'dom'], at: Date.now() - 6e5, url: 'https://stackoverflow.com/q/1' },
    { id: 2, title: 'Negative one', score: -2, answers: 0, views: 9, answered: false, accepted: false, closed: true, tags: [], at: Date.now() - 6e6, url: 'https://stackoverflow.com/q/2' }] },
  dev2_http: { items: [{ url: 'https://github.com/', status: 200, ms: 135, up: true }, { url: 'https://registry.npmjs.org/', status: 503, ms: 900, up: false },
    { url: 'https://pypi.org/', status: 200, ms: 1500, up: true }] },
  dev2_npm_versions: { name: 'react', tags: { latest: '19.3.1' }, versions: ['17.0.2', '18.0.0', '18.2.0', '18.3.1', '19.0.0-rc.1', '19.0.0', '19.3.1'] },
  dev2_docker_tags: { image: 'node', pulls: 7.7e9, stars: 14216, desc: 'Node', page: 'https://hub.docker.com/_/node', total: 3, items: [
    { name: '26-alpine', at: iso(36e5), size: 5.8e7, archs: ['amd64', 'arm64/v8'], digest: '' }, { name: 'big', at: '', size: 1.2e9, archs: [], digest: '' }, { name: 'nosize', at: iso(1e9), size: 0, archs: [], digest: '' }] },
};
const EMPTY = { ai2_ollama: { models: [], running: [] }, ai2_openrouter: { items: [] }, ai2_hf_model: { id: 'a/b', params: 0, tags: [], dtypes: [] },
  dev2_so: { items: [] }, dev2_http: { items: [] }, dev2_npm_versions: { versions: [], tags: {} }, dev2_docker_tags: { items: [] } };
const FEEDS = Object.keys(FAKE);
const asked = new Set();
const feedFor = (mode) => (name) => {
  asked.add(name);
  assert.ok(FEEDS.includes(name), `unknown feed ${name}`);
  if (mode === 'loading') return null;
  if (mode === 'error') return { ok: false, error: 'the service answered 503' };
  return { ok: true, at: Date.now(), ...JSON.parse(JSON.stringify(mode === 'empty' ? EMPTY[name] : FAKE[name])) };
};
const GPU = { id: 'nv0', name: 'NVIDIA GeForce RTX 4090', utilPct: 37, memUsedGiB: 3.2, memTotalGiB: 24, powerW: 120, tempC: 55 };
const SENSORS = [{}, { gpus: [GPU], gpuMemTotalGiB: 24, gpuMemUsedGiB: 3.2, gpuUtilPct: 37, gpuName: GPU.name }];
const VARIANTS = {
  'ai-ollama': [{ order: 'size' }, { order: 'name' }],
  'ai-prices': [{ sort: 'ctx', free: true }, { sort: 'in' }],
  'ai-context': [{ pick: 'ctx', perVendor: 3, pages: false }],
  'ai-vram': [{ sizes: '' }, { vram: 12, ctx: '131072', freeOnly: true }, { sizes: '0.5, 1000, 7' }],
  'ai-model-card': [{ model: 'nope' }],
  'ai-agents': [{ items: '' }, { items: 'Site | https://claude.ai\nCode | app:code\nPlain', dir: '~/my projects/x', showCmd: false }, { dir: '$(rm x)' }],
  'ai-run-timer': [{ startedAt: Date.now() - 36e5, expect: 30 }, { startedAt: Date.now() - 6e5, stoppedAt: Date.now() - 1e5, expect: 0 }, { startedAt: Date.now() - 6e4, expect: 60 }],
  'ai-glossary': [{ related: false }],
  'dev-so': [{ sort: 'unanswered', tag: 'c#' }, { tag: '' }],
  'dev-uptime': [{ urls: '' }, { urls: 'Bad | ftp://x\nhttps://github.com\nLocal | http://localhost:3000' }],
  'dev-regex': [{ pattern: '(a+)+$' }, { pattern: '[' }, { pattern: '', text: '' }, { pattern: '(?<y>\\d{4})', flags: 'gi' }, { pattern: 'x*', flags: '' }, { text: '' }],
  'dev-semver': [{ pkg: '', range: '>=1.2 <2 || 2.1.x' }, { range: 'nonsense here' }, { range: '' }, { pre: true, range: '^19.0.0-rc.0' }],
  'dev-color': [{ color: 'oklch(70% 0.2 150)' }, { color: 'rgb(10 20 30 / 50%)' }, { color: 'hsl(200 50% 40%)' }, { color: 'not a colour' }, { color: '#fff', steps: false }],
  'dev-ids': [{ uuid4: false, uuid7: false, ulid: false, nanoid: false, hex: false }, { upper: true, objectid: true }],
  'dev-http-codes': [{ pinned: '' }, { pinned: '999, 404, abc' }],
  'dev-docker': [{ image: 'grafana/grafana', filter: 'ubuntu' }],
};
const box = (w, hgt, withPx) => ({ id: 't1', w, h: hgt, px: withPx ? { left: 0, top: 0, width: w * 157.6 - 14, height: hgt * 115 - 14 } : null });
let renders = 0, taps = 0;
t('every widget draws in every size, mode and state, and its buttons answer a tap', () => {
  for (const id of ALL) {
    const def = R[id];
    const propSets = [{}, { demo: true }, ...(VARIANTS[id] || [])];
    for (const [w, hgt] of [def.size.min, def.size.def, def.size.max]) {
      for (const preview of [true, false]) {
        for (const mode of ['loading', 'error', 'data', 'empty']) {
          for (const s of SENSORS) {
            for (const extraProps of propSets) {
              for (const withPx of [true, false]) {
                const acts = [];
                const card = new El('div');
                card.className = 'card';
                card.dataset.icon = def.icon;
                const c = {
                  s, preview, extra: { feed: feedFor(mode), activity: null, system: {} },
                  tile: box(w, hgt, withPx), props: W.propsOf(def, extraProps),
                  act: (kind, payload) => { acts.push([kind, payload]); return Promise.resolve(kind === 'launch' && payload.kind === 'command' ? { ok: false, needsApproval: true, error: 'not approved' } : { ok: true }); },
                  rerender: () => {},
                };
                const where = `${id} ${w}x${hgt} preview=${preview} ${mode} gpu=${!!s.gpus} props=${JSON.stringify(extraProps).slice(0, 50)}`;
                try { def.render(card, c); } catch (err) { err.message = `${where}: ${err.message}`; throw err; }
                renders++;
                assert.ok(card.children.length > 0, `${where}: drew nothing`);
                assert.ok(card.className.includes(`w-${id}`), `${where}: no w-${id} class`);
                const text = card.textContent;
                // dev-ids shows random IDs: a mixed-case one can spell "NaN" by chance.
                const checked = id === 'dev-ids' ? text.replace(/[A-Za-z0-9_-]{16,}/g, '') : text;
                assert.ok(!/undefined|NaN|Infinity|\[object/.test(checked), `${where}: text "${text.slice(0, 120)}"`);
                if (preview && (mode === 'loading' || mode === 'error') && !['ai-vram', 'ai-agents', 'ai-run-timer', 'ai-glossary', 'dev-regex', 'dev-color', 'dev-ids', 'dev-http-codes'].includes(id)
                  && !(id === 'dev-semver' && extraProps.pkg === '') && !(id === 'dev-uptime' && extraProps.urls === '')) {
                  assert.ok(/SAMPLE/.test(text), `${where}: preview shows sample data marked SAMPLE`);
                }
                for (const el of card.walk()) {
                  for (const fn of el.listeners.click || []) {
                    const r = fn({ stopPropagation() {}, clientX: 10, clientY: 10, button: 0 });
                    if (r && typeof r.then === 'function') pending.push(r.catch((err) => { throw new Error(`${where}: tap: ${err.message}`); }));
                    taps++;
                  }
                }
                for (const [kind, payload] of acts) {
                  assert.ok(!preview, `${where}: acted in the preview`);
                  if (kind === 'launch') {
                    if (payload.kind === 'url') assert.ok(/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(payload.target), `${where}: opens ${payload.target}`);
                    else if (payload.kind === 'command') { assert.strictEqual(id, 'ai-agents'); assert.ok(payload.terminal, `${where}: in a terminal`); assert.ok(!/\$\(|`|;/.test(payload.target), `${where}: safe command ${payload.target}`); }
                    else assert.ok(payload.kind === 'app' && id === 'ai-agents', `${where}: launch ${payload.kind}`);
                  } else assert.strictEqual(kind, 'props', `${where}: act ${kind}`);
                }
              }
            }
          }
        }
      }
    }
  }
  same([...asked].sort(), FEEDS.slice().sort(), 'every feed is used');
});

// ---------------------------------------------------------- pure helpers
t('semver ranges', () => {
  const sat = R['dev-semver'].satisfies;
  const yes = [['1.2.3', '^1.2.0'], ['1.9.9', '^1.2.0'], ['0.2.5', '^0.2.3'], ['0.0.3', '^0.0.3'], ['1.2.9', '~1.2.3'], ['1.4.0', '1.x'], ['2.0.0', '*'],
    ['1.5.0', '>=1.2 <2'], ['2.1.7', '>=1.2 <2 || 2.1.x'], ['1.2.3', '1.2.3 - 2.3'], ['2.3.9', '1.2.3 - 2.3'], ['3.0.0', '>2'], ['1.2.4', '>1.2.3'], ['1.3.0', '<=1.3'],
    ['1.2.3-beta.2', '>=1.2.3-beta.1'], ['1.0.0', '>= 1.0.0'], ['1.0.0', '']];
  const no = [['2.0.0', '^1.2.0'], ['0.3.0', '^0.2.3'], ['0.0.4', '^0.0.3'], ['1.3.0', '~1.2.3'], ['2.0.0', '1.x'], ['2.0.0-rc.1', '^1.2.0'], ['2.4.0', '1.2.3 - 2.3'],
    ['2.0.0', '>2'], ['1.2.3', '>1.2.3'], ['1.4.0', '<=1.3'], ['1.2.4-beta.1', '>=1.2.3-beta.1'], ['1.2.3-alpha', '<1.2.3'], ['x', '*']];
  for (const [v, r] of yes) assert.ok(sat(v, r), `${v} satisfies ${r}`);
  for (const [v, r] of no) assert.ok(!sat(v, r), `${v} does not satisfy ${r}`);
  assert.ok(sat('2.0.0-rc.1', '^1.2.0 || >=2.0.0-0', false) === true, 'a pre-release allowed by its own comparator');
  assert.ok(sat('1.3.0-beta', '^1.2.0', true), 'pre-releases when asked for');
  assert.throws(() => R['dev-semver'].parseRange('nonsense here'), /not a version range/);
  assert.strictEqual(R['dev-semver'].rangeWords('^18.2.0'), '≥ 18.2.0  < 19.0.0');
  assert.strictEqual(R['dev-semver'].rangeWords('~1.2 || *'), '≥ 1.2.0  < 1.3.0   or   any version');
});
t('regex runner', () => {
  const run = R['dev-regex'].runRegex;
  const r = run('(\\d{4})-(\\d{2})', 'g', 'a 2026-12 b 2027-01');
  same(r.matches.map((m) => [m.i, m.s, m.groups]), [[2, '2026-12', ['2026', '12']], [12, '2027-01', ['2027', '01']]]);
  assert.strictEqual(run('a', '', 'aaa').matches.length, 1, 'without g, the first match only');
  assert.strictEqual(run('x*', 'g', 'abc').matches.length, 4, 'empty matches advance');
  same(run('(?<y>\\d+)', 'g', 'v12').matches[0].named, { y: '12' });
  assert.match(run('(a+)+$', 'g', 'aaaa').error, /hang/);
  assert.match(run('[', 'g', 'x').error, /./);
  assert.match(run('', 'g', 'x').error, /pattern/);
});
t('colour conversions and contrast', () => {
  const { parseColor, formats, contrast } = R['dev-color'];
  same(parseColor('#ff5b1e').rgb, [255, 91, 30]);
  same(parseColor('#abc').rgb, [170, 187, 204]);
  same(parseColor('rgb(255, 0, 0)').rgb, [255, 0, 0]);
  same(parseColor('hsl(120 100% 25%)').rgb, [0, 128, 0]);
  same(parseColor('white').rgb, [255, 255, 255]);
  const ok = parseColor('oklch(62.8% 0.2577 29.23)').rgb;
  assert.ok(Math.abs(ok[0] - 255) <= 2 && ok[1] <= 3 && ok[2] <= 3, `oklch red: ${ok}`);
  assert.strictEqual(parseColor('nope'), null);
  const f = Object.fromEntries(formats([255, 0, 0]));
  same([f.HEX, f.RGB, f.HSL], ['#FF0000', 'rgb(255 0 0)', 'hsl(0 100% 50%)']);
  assert.match(f.OKLCH, /^oklch\(62\.8% 0\.25\d 29\)$/);
  assert.ok(Math.abs(contrast([0, 0, 0], [255, 255, 255]) - 21) < 1e-9);
});
t('id generators', () => {
  const { uuid4, uuid7, ulid, nanoid, objectId } = R['dev-ids'].makers;
  assert.match(uuid4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const u7 = uuid7(0x0190b6a0c000);
  assert.match(u7, /^0190b6a0-c000-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(ulid(), /^[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.strictEqual(ulid(0).slice(0, 10), '0000000000');
  assert.ok(ulid(1000) < ulid(2000), 'ULIDs sort by time');
  assert.match(nanoid(), /^[A-Za-z0-9_-]{21}$/);
  assert.match(objectId(1700000000000), /^6553f100[0-9a-f]{16}$/);
  assert.notStrictEqual(uuid4(), uuid4());
});
t('VRAM maths, glossary, agents', () => {
  const need = R['ai-vram'].needGiB;
  assert.ok(need(8, 4.85, 8192) > 5 && need(8, 4.85, 8192) < 7, `8B Q4 8k: ${need(8, 4.85, 8192)}`);
  assert.ok(need(70, 16, 8192) > 130 && need(70, 16, 8192) < 140, '70B F16');
  assert.ok(need(8, 4.85, 131072) - need(8, 4.85, 8192) > 3, 'a long context costs memory');
  assert.strictEqual(R['ai-context'].pagesOf(1e6), 1500);
  same(['$0.020', '$4.00', '$15.0', 'free', '—'], [0.02, 4, 15, 0, -1].map(R['ai-prices'].money));
  const terms = R['ai-glossary'].terms;
  assert.ok(terms.length >= 40 && new Set(terms.map((x) => x[0])).size === terms.length, 'unique glossary terms');
  for (const [, , , rel] of terms) for (const r of rel) assert.ok(terms.some((x) => x[0] === r), `related term ${r} exists`);
  const { parseAgents, agentSpec } = R['ai-agents'];
  const ag = parseAgents('Claude | claude\nWeb | https://claude.ai\nEd | app:code\n\n');
  same(ag.map((x) => x.kind), ['command', 'url', 'app']);
  same(agentSpec(ag[0], '~'), { kind: 'command', target: 'claude', terminal: true, hold: true });
  assert.strictEqual(agentSpec(ag[0], '~/src/app').target, 'cd ~/src/app && claude');
  assert.strictEqual(agentSpec(ag[0], '~/my work').target, 'cd "$HOME/my work" && claude');
  assert.strictEqual(agentSpec(ag[0], '$(rm x); y').target, 'claude', 'an unsafe folder is ignored');
  same(R['dev-uptime'].parseTargets('A | https://a.example\nhttps://b.example/x').map((x) => [x.label, x.norm]), [['A', 'https://a.example/'], ['b.example', 'https://b.example/x']]);
});
console.log(`widgets-ai-dev2: ${n} checks passed (${AI.length} AI, ${DEV.length} dev; ${renders} renders, ${taps} taps)`);

// ----------------------------------------------------------- feed checks
// Bad input is refused before any request, so these need no network.
const { feed, FEEDS: NAMES, TTL } = require('../feeds');
const mod = require('../feeds-aidev2');
(async () => {
  await Promise.all(pending);
  let m = 0;
  for (const f of FEEDS) { assert.ok(NAMES.includes(f), `feed ${f} is loaded`); assert.ok(TTL[f] >= 1, `ttl ${f}`); m++; }
  for (const f of Object.keys(mod.FEEDS)) assert.ok(/^(ai2|dev2)_/.test(f), `feed name prefix: ${f}`);
  const bad = async (name, params, re) => { const r = await feed(name, params); assert.strictEqual(r.ok, false, `${name} ${JSON.stringify(params)}`); assert.match(r.error, re, name); m++; };
  await bad('ai2_ollama', { port: 70000 }, /port/);
  await bad('ai2_openrouter', { vendors: '!!! ???' }, /vendors/);
  await bad('ai2_hf_model', { id: '../../etc/passwd' }, /owner\/name/);
  await bad('ai2_hf_model', { id: 'a/b?x=1' }, /owner\/name/);
  await bad('dev2_so', { tag: 'two words' }, /tag/);
  await bad('dev2_so', { tag: 'a&site=x' }, /tag/);
  await bad('dev2_http', { urls: 'ftp://x http://example.com file:///etc/passwd https://user:pw@x.example' }, /https/);
  await bad('dev2_npm_versions', { pkg: '../x' }, /npm package/);
  await bad('dev2_docker_tags', { image: 'a/b/c' }, /Docker Hub image/);
  await bad('dev2_docker_tags', { image: '../../v2' }, /Docker Hub image/);
  const cu = mod._checkUrl;
  same([cu('https://github.com'), cu('http://localhost:3000/x'), cu('http://127.0.0.1:8080'), cu('http://example.com'), cu('https://localhost:8443'), cu('javascript:alert(1)'), cu('https://x')],
    ['https://github.com/', 'http://localhost:3000/x', 'http://127.0.0.1:8080/', null, 'https://localhost:8443/', null, null]);
  m++;
  console.log(`ai2/dev2 feeds: ${m} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
