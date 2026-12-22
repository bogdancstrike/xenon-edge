// Xenon-Edge widgets (widgets-ai2). SPDX-License-Identifier: GPL-3.0-or-later
//
// More of the AI category: the models Ollama has on this computer and what
// is loaded right now, live model prices and context windows (OpenRouter's
// public list), a VRAM planner for local models, a Hugging Face model card,
// buttons that start coding agents in your terminal, a timer for long runs
// and a glossary card. Web data comes through the ai2_* feeds
// (feeds-aidev2.js), keyless; Ollama is read on 127.0.0.1 only. Previews show
// sample data marked SAMPLE until the real answer arrives.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, none, head, state } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'ai')) W.CATEGORIES.push({ id: 'ai', label: 'AI', icon: 'fa-solid fa-wand-magic-sparkles' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  const pad2 = (n) => String(n).padStart(2, '0');

  // The tile in pixels: the real rect on the panel and in previews, the grid
  // cell size otherwise (tests).
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  // The shared head row (15 px type at 1.35) and the card's gap under it.
  const headPx = (d) => 15 * 1.35 + d.gap;
  const rowsFit = (px, minPx) => Math.max(1, Math.floor(px / minPx));

  // A head row with an optional SAMPLE badge before the meta.
  function top(c, kicker, meta, sample, metaCls) {
    const e = head(kicker, null);
    e.append(add(h('span', 'a2-hr'), sample ? h('span', 'a2-sample', 'SAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null));
    c.append(e);
    return e;
  }
  // Live data through the kit's feed reader; in the editor's preview (and
  // for the audit's props.demo) sample data stands in, marked SAMPLE.
  function withData(c, ctx, name, params, sample, draw, rows = 3, failText = 'Not available') {
    const extra = ctx.extra || {};
    if (ctx.preview && ctx.props && ctx.props.demo) return draw(sample(), true);
    const f = typeof extra.feed === 'function' ? extra.feed(name, params) : null;
    if (ctx.preview && !(f && f.ok)) return draw(sample(), true);
    if (K.withFeed) return K.withFeed(c, extra, name, params, (x) => draw(x, false), { rows, failText });
    if (!f) return none(c, 'Loading');
    if (!f.ok) return none(c, failText, f.error || 'no answer');
    return draw(f, false);
  }
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  // Saved settings with a tap's change laid over them for a few seconds, so
  // the tile answers at once instead of after the round trip.
  function persisted(ctx, key) {
    const st = state(`a2-over:${key}:${ctx.tile ? ctx.tile.id : ''}`, { over: {}, at: 0 });
    if (Date.now() - st.at > 4000) st.over = {};
    const p = { ...ctx.props, ...st.over };
    const save = (patch) => {
      if (ctx.preview) return;
      st.over = { ...st.over, ...patch };
      st.at = Date.now();
      ctx.act('props', patch);
      if (ctx.rerender) ctx.rerender();
    };
    return { p, save };
  }
  // A list whose rows share its height: --n rows, type sized from each row.
  function list(cls, n) {
    const l = h('div', `a2-list${cls ? ` ${cls}` : ''}`);
    l.style.setProperty('--n', String(Math.max(1, n)));
    return l;
  }
  function stat(label, value, unit, cls) {
    return add(h('div', `a2-stat${cls ? ` ${cls}` : ''}`), h('div', 'a2-stat-l', label),
      add(h('div', 'a2-stat-v'), h('span', null, value), unit ? h('span', 'a2-unit', unit) : null));
  }
  function compact(n) {
    if (!(n >= 0)) return '—';
    if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
    return String(Math.round(n));
  }
  // A token count the way vendors write it: 8k, 128k, 1M, 1.05M.
  function tokens(n) {
    if (!(n > 0)) return '—';
    const bin = n % 1024 === 0;
    if (n >= 1e6) { const v = bin && n % 1048576 === 0 ? n / 1048576 : n / 1e6; return `${+v.toFixed(2)}M`; }
    if (n >= 1000) return `${Math.round(bin ? n / 1024 : n / 1000)}k`;
    return String(n);
  }
  const ago = (t) => { const ms = typeof t === 'number' ? t : Date.parse(t); return ms > 0 ? K.agoText(ms) : '—'; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Recent dates as an age (3d), older ones as a month (Jul 2025).
  const monthYear = (t) => { const ms = Date.parse(t); if (!(ms > 0)) return '—'; if (Date.now() - ms < 60 * 864e5) return K.agoText(ms); const x = new Date(ms); return `${MON[x.getMonth()]} ${x.getFullYear()}`; };
  const gb = (bytes) => (bytes >= 1e11 ? `${Math.round(bytes / 1e9)}` : (bytes / 1e9).toFixed(1));
  async function copyText(text) {
    try {
      const nav = root.navigator;
      if (nav && nav.clipboard && nav.clipboard.writeText) { await nav.clipboard.writeText(text); return true; }
    } catch { /* not allowed here */ }
    return false;
  }

  // The card in use for local models, from the agent's readings.
  function pickGpu(s, which) {
    const all = (s && s.gpus) || [];
    let g = which && which !== 'auto' ? all.find((x) => x.id === which) : null;
    if (!g) g = all.find((x) => x.memTotalGiB > 0) || null;
    if (g && g.memTotalGiB > 0) return { id: g.id, name: g.name, total: g.memTotalGiB, used: Math.max(0, g.memUsedGiB || 0) };
    if (s && s.gpuMemTotalGiB > 0) return { id: '', name: s.gpuName, total: s.gpuMemTotalGiB, used: Math.max(0, s.gpuMemUsedGiB || 0) };
    return null;
  }
  const shortGpu = (n) => String(n || 'GPU').replace(/^(NVIDIA|AMD|Advanced Micro Devices,? Inc\.?|Intel)\s+/i, '').replace(/^(GeForce|Radeon)\s+/i, '').replace(/\s*\[.*\]$/, '').slice(0, 22);

  // ================================================================ Ollama

  const OLLAMA_SAMPLE = () => {
    const now = Date.now();
    const iso = (ms) => new Date(now - ms).toISOString();
    return {
      version: '0.13.2',
      models: [
        { name: 'qwen3:8b', size: 5.2e9, modified: iso(2 * 864e5), params: '8.2B', quant: 'Q4_K_M', family: 'qwen3' },
        { name: 'qwen3-coder:30b', size: 18.6e9, modified: iso(6 * 864e5), params: '30.5B', quant: 'Q4_K_M', family: 'qwen3moe' },
        { name: 'gemma3:12b', size: 8.1e9, modified: iso(12 * 864e5), params: '12.2B', quant: 'Q4_K_M', family: 'gemma3' },
        { name: 'deepseek-r1:14b', size: 9.0e9, modified: iso(20 * 864e5), params: '14.8B', quant: 'Q4_K_M', family: 'qwen2' },
        { name: 'llama3.2:3b', size: 2.0e9, modified: iso(40 * 864e5), params: '3.2B', quant: 'Q4_K_M', family: 'llama' },
        { name: 'mistral-small3.2:24b', size: 15.1e9, modified: iso(48 * 864e5), params: '24B', quant: 'Q4_K_M', family: 'mistral3' },
        { name: 'nomic-embed-text:latest', size: 0.27e9, modified: iso(90 * 864e5), params: '137M', quant: 'F16', family: 'nomic-bert' },
      ],
      running: [
        { name: 'qwen3:8b', size: 6.4e9, vram: 6.4e9, expires: new Date(now + 4 * 60e3 + 12e3).toISOString(), params: '8.2B', quant: 'Q4_K_M', ctx: 8192 },
        { name: 'nomic-embed-text:latest', size: 0.6e9, vram: 0.6e9, expires: new Date(now + 2 * 60e3).toISOString(), params: '137M', quant: 'F16', ctx: 2048 },
      ],
    };
  };
  function nameParts(n) {
    const s = String(n || '');
    const i = s.lastIndexOf(':');
    return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : [s, ''];
  }
  function untilText(iso) {
    const t = Date.parse(iso);
    if (!(t > 0)) return '';
    const s = Math.round((t - Date.now()) / 1000);
    if (s > 86400 * 365) return 'kept loaded';
    if (s <= 0) return 'unloading';
    if (s < 60) return `${s}s left`;
    if (s < 3600) return `${Math.floor(s / 60)}:${pad2(s % 60)} left`;
    return `${Math.floor(s / 3600)}h ${pad2(Math.floor((s % 3600) / 60))}m left`;
  }

  W.define({
    id: 'ai-ollama', rows: '.a2-list', name: 'Ollama models', category: 'ai', icon: 'fa-solid fa-server',
    desc: 'The models Ollama has on this computer, and which are loaded in memory right now, with their size and GPU share.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'port', label: 'Ollama port on this computer', type: 'number', default: 11434, min: 1, max: 65535 },
      { key: 'order', label: 'Order installed models by', type: 'select', default: 'recent', options: [['recent', 'Most recently pulled'], ['size', 'Size on disk'], ['name', 'Name']] },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-ai-ollama');
      const d = dims(tile);
      // Ollama not running is a normal state, not a failure: say how to start it.
      const pre = !ctx.preview && ctx.extra && typeof ctx.extra.feed === 'function' ? ctx.extra.feed('ai2_ollama', { port: p.port }) : null;
      if (pre && !pre.ok && /not running/.test(pre.error || '')) {
        top(c, 'OLLAMA', `127.0.0.1:${Math.round(Number(p.port) || 11434)}`);
        return none(c, 'Ollama is not running', 'Start it with “ollama serve” (or the Ollama app); this tile checks every minute.');
      }
      withData(c, ctx, 'ai2_ollama', { port: p.port }, OLLAMA_SAMPLE, (f, sample) => {
        const running = f.running || [];
        const loaded = new Set(running.map((r) => r.name));
        const models = (f.models || []).slice().sort(p.order === 'size' ? (a, b) => b.size - a.size
          : p.order === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => Date.parse(b.modified || 0) - Date.parse(a.modified || 0));
        const disk = models.reduce((a, m) => a + (m.size || 0), 0);
        top(c, 'OLLAMA', `${running.length ? `${running.length} LOADED · ` : ''}${models.length} MODEL${models.length === 1 ? '' : 'S'}${f.version && d.IW > 420 ? ` · v${f.version}` : ''}`, sample, running.length ? 'a2-okm' : '');
        if (!models.length && !running.length) return none(c, 'No models yet', 'pull one with “ollama pull qwen3:8b”');
        const avail = d.IH - headPx(d);
        const wide = d.ratio > 2.1 && d.IW > 560;
        const live = (cls) => {
          const box = h('div', `a2-ol-live${cls ? ` ${cls}` : ''}`);
          if (!running.length) {
            add(box, add(h('div', 'a2-ol-idle'), h('span', 'a2-dot'), h('span', null, 'Nothing loaded')),
              h('div', 'a2-ol-hint', 'A model loads on its first request.'));
            return box;
          }
          const n = Math.min(running.length, rowsFit(cls === 'side' ? avail : avail * 0.5, 64));
          box.style.setProperty('--n', String(n));
          for (const r of running.slice(0, n)) {
            const [base, tag] = nameParts(r.name);
            const gpu = r.size > 0 ? clamp(r.vram / r.size, 0, 1) : 0;
            const where = gpu >= 0.995 ? '100% GPU' : gpu <= 0.005 ? '100% CPU' : `${Math.round(gpu * 100)}% GPU`;
            const fill = h('div', 'a2-ol-fill');
            fill.style.width = `${(gpu * 100).toFixed(1)}%`;
            add(box, add(h('div', 'a2-ol-run'),
              add(h('div', 'a2-ol-rn'), h('span', 'a2-dot on'), add(h('span', 'a2-ol-nm'), h('span', 'a2-ol-base', base), tag ? h('span', 'a2-ol-tag', `:${tag}`) : null)),
              add(h('div', 'a2-ol-bar'), fill),
              add(h('div', 'a2-ol-rs'), h('span', 'a2-ol-v', `${gb(r.size)} GB`), h('span', null, where),
                r.ctx > 0 && (cls === 'side' ? d.IW > 900 : d.IW > 600) ? h('span', null, `${tokens(r.ctx)} ctx`) : null, h('span', 'a2-ol-exp', untilText(r.expires)))));
          }
          return box;
        };
        const installed = (px, wideRows) => {
          const n = Math.min(models.length, rowsFit(px, 30));
          const l = list('a2-ol-list', n);
          for (const m of models.slice(0, n)) {
            const [base, tag] = nameParts(m.name);
            add(l, add(h('div', `a2-row${loaded.has(m.name) ? ' a2-on' : ''}`),
              h('span', `a2-dot${loaded.has(m.name) ? ' on' : ''}`),
              add(h('span', 'a2-grow'), h('span', 'a2-ol-base', base), tag && tag !== 'latest' ? h('span', 'a2-ol-tag', `:${tag}`) : null),
              wideRows && m.params ? h('span', 'a2-chip', m.params) : null,
              wideRows && m.quant ? h('span', 'a2-chip dim', m.quant) : null,
              h('span', 'a2-num', `${gb(m.size)} GB`),
              wideRows ? h('span', 'a2-num dim a2-w3', ago(m.modified)) : null));
          }
          return l;
        };
        if (wide) {
          const side = live('side');
          const right = add(h('div', 'a2-ol-right'), installed(avail, d.IW * 0.6 > 520));
          add(c, add(h('div', 'a2-ol-split'), side, right));
          if (d.IH > 300) add(side, add(h('div', 'a2-ol-disk'), stat('ON DISK', gb(disk), 'GB'), stat('INSTALLED', String(models.length))));
          return;
        }
        if (running.length && avail > 150) {
          add(c, live(''));
          const lv = Math.min(running.length, rowsFit(avail * 0.5, 64));
          add(c, installed(avail - lv * 64 - d.gap, d.IW > 520));
        } else {
          add(c, installed(avail, d.IW > 520));
        }
      }, 4, 'Ollama is not answering');
    },
  });

  // ============================================================ OpenRouter

  const OR_SAMPLE = () => {
    const now = Date.now();
    const m = (id, name, ctx, inP, outP, days, maxOut, cacheP) => ({ id, name, vendor: id.split('/')[0], ctx, inP, outP, created: now - days * 864e5, maxOut, cacheP, vision: true, open: /deepseek|qwen|llama|mistral/.test(id) });
    return {
      total: 9,
      items: [
        m('anthropic/claude-opus-5.5', 'Claude Opus 5.5', 1e6, 4, 20, 9, 128000, 0.4),
        m('openai/gpt-6.3-astra', 'GPT-6.3 Astra', 1050000, 8, 40, 1, 128000, 0.4),
        m('google/gemini-4-neon', 'Gemini 4 Neon', 1048576, 3, 15, 23, 65536, 0.15),
        m('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 1e6, 2, 10, 9, 128000, 0.2),
        m('deepseek/deepseek-v4.1', 'DeepSeek V4.1', 1048576, 0.27, 1.1, 40, 65536, 0.03),
        m('qwen/qwen4-235b-a22b', 'Qwen4 235B A22B', 262144, 0.2, 0.8, 55, 32768, -1),
        m('mistralai/mistral-large-3', 'Mistral Large 3', 262144, 0.5, 1.5, 70, 32768, -1),
        m('anthropic/claude-haiku-5.5', 'Claude Haiku 5.5', 400000, 0.1, 0.5, 9, 64000, 0.01),
        m('x-ai/grok-5', 'Grok 5', 2e6, 3, 15, 30, 64000, 0.75),
      ],
    };
  };
  const money = (v) => (!(v >= 0) ? '—' : v === 0 ? 'free' : v >= 100 ? `$${Math.round(v)}` : v >= 10 ? `$${v.toFixed(1)}` : v >= 0.1 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`);
  const SORTS = { new: 'NEWEST', in: 'CHEAPEST IN', out: 'CHEAPEST OUT', ctx: 'LONGEST CONTEXT' };
  function sortRows(items, sort) {
    const by = { in: (a, b) => a.inP - b.inP || a.outP - b.outP, out: (a, b) => a.outP - b.outP || a.inP - b.inP, ctx: (a, b) => b.ctx - a.ctx || a.inP - b.inP, new: (a, b) => b.created - a.created };
    return items.slice().sort(by[sort] || by.new);
  }

  W.define({
    id: 'ai-prices', rows: '.a2-list', name: 'Model prices', category: 'ai', icon: 'fa-solid fa-tags',
    desc: 'Live prices and context windows of hosted models from OpenRouter’s public list, per million tokens. Tap a row to open it.',
    size: { min: [4, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'vendors', label: 'Vendors (OpenRouter names, empty for all)', type: 'text', default: 'anthropic, openai, google, deepseek, qwen, mistralai, x-ai' },
      { key: 'q', label: 'Only models whose name has', type: 'text', default: '' },
      { key: 'sort', label: 'Order', type: 'select', default: 'new', options: [['new', 'Newest first'], ['in', 'Cheapest input'], ['out', 'Cheapest output'], ['ctx', 'Longest context']] },
      { key: 'count', label: 'Models at most', type: 'number', default: 16, min: 3, max: 40 },
      { key: 'free', label: 'Include free variants', type: 'bool', default: false },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-ai-prices');
      const d = dims(tile);
      const open = opener(ctx);
      const params = { vendors: p.vendors, q: p.q, sort: p.sort, count: p.count, free: !!p.free };
      withData(c, ctx, 'ai2_openrouter', params, () => { const s = OR_SAMPLE(); s.items = sortRows(s.items, p.sort); return s; }, (f, sample) => {
        const items = (f.items || []).slice(0, p.count);
        top(c, 'MODEL PRICES', `${SORTS[p.sort] || 'NEWEST'} · $ / 1M TOKENS`, sample);
        if (!items.length) return none(c, 'No models match', 'widen the vendors or clear the name filter');
        const cols = d.IW > 1500 && items.length > 8 ? 2 : 1;
        const colW = (d.IW - (cols - 1) * 40) / cols;
        const show = { ctx: colW > 470, max: colW > 760, cache: colW > 900, age: colW > 640 };
        const avail = d.IH - headPx(d);
        const per = Math.min(Math.ceil(items.length / cols), rowsFit(avail, 30) - 1);
        const n = Math.max(1, per);
        const grid = add(h('div', `a2-pr-cols${cols > 1 ? ' two' : ''}`));
        const tpl = ['minmax(0, 1fr)', show.ctx ? '5.6em' : null, show.max ? '5.6em' : null, '5em', '5em', show.cache ? '5.2em' : null, show.age ? '3.2em' : null].filter(Boolean).join(' ');
        for (let ci = 0; ci < cols; ci++) {
          const part = items.slice(ci * n, ci * n + n);
          if (!part.length) break;
          const l = list('a2-pr-list', n + 1);
          l.style.setProperty('--cols', tpl);
          add(l, add(h('div', 'a2-row a2-th'), h('span', null, 'MODEL'), show.ctx ? h('span', 'r', 'CONTEXT') : null, show.max ? h('span', 'r', 'MAX OUT') : null,
            h('span', 'r', 'INPUT'), h('span', 'r', 'OUTPUT'), show.cache ? h('span', 'r', 'CACHED') : null, show.age ? h('span', 'r', 'NEW') : null));
          for (const m of part) {
            add(l, add(button('a2-row a2-tap', null, () => open(`https://openrouter.ai/${m.id}`)),
              add(h('span', 'a2-grow'), h('span', 'a2-pr-v', `${m.vendor} `), h('span', 'a2-pr-n', m.name)),
              show.ctx ? h('span', 'a2-num r', tokens(m.ctx)) : null,
              show.max ? h('span', 'a2-num r dim', tokens(m.maxOut)) : null,
              h('span', 'a2-num r a2-pin', money(m.inP)),
              h('span', 'a2-num r a2-pout', money(m.outP)),
              show.cache ? h('span', 'a2-num r dim', money(m.cacheP)) : null,
              show.age ? h('span', 'a2-num r dim', ago(m.created)) : null));
          }
          add(grid, l);
        }
        add(c, grid);
      }, 4, 'Prices not available');
    },
  });

  // ======================================================= context windows

  const LOG_LO = Math.log10(4000), LOG_HI = Math.log10(2.2e6);
  const logFrac = (n) => clamp((Math.log10(Math.max(1, n)) - LOG_LO) / (LOG_HI - LOG_LO), 0, 1);
  // Roughly: a token is three quarters of a word, a page is 500 words.
  const pagesOf = (n) => Math.round((n * 0.75) / 500);

  W.define({
    id: 'ai-context', rows: '.a2-list', name: 'Context windows', category: 'ai', icon: 'fa-solid fa-ruler-combined',
    desc: 'How much each vendor’s newest (or largest) models can read at once, on one scale, with the size in pages of text.',
    size: { min: [4, 2], def: [8, 3], max: [16, 6] },
    props: [
      { key: 'vendors', label: 'Vendors (OpenRouter names)', type: 'text', default: 'anthropic, openai, google, deepseek, qwen, mistralai, x-ai, meta-llama' },
      { key: 'pick', label: 'Which model of each vendor', type: 'select', default: 'new', options: [['new', 'Newest'], ['ctx', 'Largest context']] },
      { key: 'perVendor', label: 'Models per vendor', type: 'number', default: 1, min: 1, max: 3 },
      { key: 'pages', label: 'Show the size in pages', type: 'bool', default: true },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-ai-context');
      const d = dims(tile);
      const params = { vendors: p.vendors, sort: p.pick === 'ctx' ? 'ctx' : 'new', perVendor: p.perVendor, count: 24 };
      const sample = () => {
        const s = sortRows(OR_SAMPLE().items, params.sort);
        const seen = {};
        return { items: s.filter((m) => { seen[m.vendor] = (seen[m.vendor] || 0) + 1; return seen[m.vendor] <= p.perVendor; }) };
      };
      withData(c, ctx, 'ai2_openrouter', params, sample, (f, isSample) => {
        const items = (f.items || []).filter((m) => m.ctx > 0).sort((a, b) => b.ctx - a.ctx);
        top(c, 'CONTEXT WINDOWS', p.pick === 'ctx' ? 'LARGEST PER VENDOR' : 'NEWEST PER VENDOR', isSample);
        if (!items.length) return none(c, 'No models found', 'check the vendor names in the settings');
        const avail = d.IH - headPx(d);
        const n = Math.min(items.length, rowsFit(avail - 22, 28));
        const labW = clamp(d.IW * 0.26, 110, 300);
        const showPages = p.pages && d.IW > 560;
        const wrap = h('div', 'a2-cx');
        wrap.style.setProperty('--lab', `${Math.round(labW)}px`);
        wrap.style.setProperty('--tail', showPages ? '4.2em 5em' : '4.2em');
        // The scale: faint lines at familiar sizes.
        const axis = add(h('div', 'a2-cx-axis'), h('span', 'a2-cx-axl'));
        const ticks = h('div', 'a2-cx-ticks');
        for (const [v, t] of [[8192, '8k'], [32768, '32k'], [131072, '128k'], [524288, '512k'], [1048576, '1M'], [2097152, '2M']]) {
          if ((d.IW < 760 && (v === 524288 || v === 2097152)) || (d.IW < 520 && v === 8192)) continue;
          const tk = h('span', 'a2-cx-tick', t);
          tk.style.left = `${(logFrac(v) * 100).toFixed(2)}%`;
          add(ticks, tk);
        }
        add(axis, ticks, h('span', 'a2-cx-axr', 'TOKENS'), showPages ? h('span', 'a2-cx-axr', 'PAGES') : null);
        add(wrap, axis);
        const l = list('a2-cx-list', n);
        for (const m of items.slice(0, n)) {
          const fill = h('div', 'a2-cx-fill');
          fill.style.width = `${(logFrac(m.ctx) * 100).toFixed(2)}%`;
          add(l, add(h('div', 'a2-row'),
            add(h('span', 'a2-cx-name'), h('span', 'a2-pr-v', `${m.vendor} `), h('span', null, m.name)),
            add(h('div', 'a2-cx-track'), fill), h('span', 'a2-num r a2-cx-val', tokens(m.ctx)),
            showPages ? h('span', 'a2-num r dim a2-cx-pg', `≈${K.numberText(pagesOf(m.ctx))}`) : null));
        }
        add(wrap, l);
        add(c, wrap);
      }, 4, 'Model list not available');
    },
  });

  // ============================================================ VRAM planner

  // Bits per weight of common GGUF quantisations (llama.cpp's figures).
  const QUANTS = [['Q3_K_M', 3.91], ['Q4_K_M', 4.85], ['Q5_K_M', 5.69], ['Q6_K', 6.59], ['Q8_0', 8.5], ['F16', 16]];
  // KV cache per token at f16, from the shape of typical models of that size
  // (grouped-query attention): about 36 kB × billions^0.55.
  const kvGiB = (billions, ctxTok) => (36e3 * Math.pow(billions, 0.55) * ctxTok) / 1073741824;
  const weightsGiB = (billions, bpw) => (billions * 1e9 * bpw) / 8 / 1073741824;
  const needGiB = (billions, bpw, ctxTok) => weightsGiB(billions, bpw) + kvGiB(billions, ctxTok) + 0.5;
  const sizeLabel = (b) => (b >= 1 ? `${+b.toFixed(b < 10 ? 1 : 0)}B` : `${Math.round(b * 1000)}M`);

  W.define({
    id: 'ai-vram', name: 'VRAM planner', category: 'ai', icon: 'fa-solid fa-memory',
    desc: 'Which model sizes and quantisations fit your GPU’s memory, with the context cache counted. An estimate, cell by cell.',
    size: { min: [4, 2], def: [7, 3], max: [16, 6] },
    props: [
      { key: 'gpu', label: 'Card', type: 'gpu', default: 'auto' },
      { key: 'vram', label: 'Memory in GiB when the card reports none (0 = use the reading)', type: 'number', default: 0, min: 0, max: 512 },
      { key: 'sizes', label: 'Model sizes (billions of parameters)', type: 'text', default: '1.5, 3, 8, 14, 32, 70, 123' },
      { key: 'ctx', label: 'Context length', type: 'select', default: '8192', options: [['2048', '2k tokens'], ['8192', '8k tokens'], ['32768', '32k tokens'], ['131072', '128k tokens']] },
      { key: 'freeOnly', label: 'Count only the memory free right now', type: 'bool', default: false },
    ],
    render(c, ctx) {
      const { props: p, tile, s, preview } = ctx;
      c.classList.add('w-ai-vram');
      const d = dims(tile);
      let g = pickGpu(s, p.gpu);
      let sample = false;
      if (Number(p.vram) > 0) g = { name: g ? g.name : 'GPU', total: Number(p.vram), used: g ? Math.min(g.used, Number(p.vram)) : 0 };
      if (!g && preview) { g = { name: 'RTX 4090', total: 24, used: 1.6 }; sample = true; }
      const sizes = String(p.sizes || '').split(/[\s,;]+/).map(Number).filter((x) => x > 0 && x < 2000).slice(0, 10);
      const ctxTok = Number(p.ctx) || 8192;
      top(c, 'VRAM PLANNER', g ? `${shortGpu(g.name).toUpperCase()} · ${Math.round(g.total)} GiB · ${tokens(ctxTok).toUpperCase()} CTX` : `${tokens(ctxTok).toUpperCase()} CTX`, sample);
      if (!sizes.length) return none(c, 'No model sizes', 'list sizes like “8, 14, 32” in the settings');
      const free = g ? (p.freeOnly ? g.total - g.used : g.total) : 0;
      const avail = d.IH - headPx(d);
      const side = d.IW > 1050 && d.ratio > 2.4;
      const n = Math.min(sizes.length, rowsFit(avail, 26) - 1);
      const qs = d.IW < 470 ? QUANTS.filter(([q]) => q !== 'Q3_K_M' && q !== 'Q6_K') : QUANTS;
      const grid = h('div', 'a2-vr-grid');
      grid.style.setProperty('--n', String(n + 1));
      grid.style.setProperty('--q', String(qs.length));
      add(grid, h('span', 'a2-vr-h a2-vr-c0', 'SIZE'));
      for (const [q] of qs) add(grid, h('span', 'a2-vr-h', q.replace('_K_M', '').replace('_K', '').replace('_0', '')));
      let best = null;
      for (const b of sizes.slice(0, n)) {
        add(grid, h('span', 'a2-vr-size', sizeLabel(b)));
        let bestQ = -1;
        if (g) qs.forEach(([, bpw], i) => { if (needGiB(b, bpw, ctxTok) <= free) bestQ = i; });
        qs.forEach(([q, bpw], i) => {
          const need = needGiB(b, bpw, ctxTok);
          const tone = !g ? '' : need <= free ? (need <= free * 0.85 ? 'ok' : 'warn') : 'hot';
          add(grid, add(h('span', `a2-vr-cell ${tone}${i === bestQ ? ' best' : ''}`), h('span', null, need >= 100 ? Math.round(need) : need.toFixed(1))));
          if (g && need <= free && (!best || b > best.b || (b === best.b && bpw > best.bpw))) best = { b, q, bpw, need };
        });
      }
      if (!side) return add(c, grid);
      const panel = h('div', 'a2-vr-side');
      add(panel, add(h('div', 'a2-vr-big'), h('div', 'a2-stat-l', 'LARGEST THAT FITS'),
        h('div', 'a2-vr-bv', best ? sizeLabel(best.b) : '—'),
        h('div', 'a2-vr-bs', best ? `at ${best.q} · ≈${best.need.toFixed(1)} of ${Math.round(free)} GiB` : g ? 'none of these sizes' : 'no GPU memory reading')));
      if (g) {
        const uf = h('div');
        uf.style.width = `${clamp((g.used / g.total) * 100, 0, 100).toFixed(1)}%`;
        add(panel, add(h('div', 'a2-vr-use'), add(h('div', 'a2-vr-ul'), h('span', 'a2-stat-l', 'IN USE NOW'), h('span', 'a2-num', `${g.used.toFixed(1)} / ${Math.round(g.total)} GiB`)), add(h('div', 'a2-vr-ub'), uf)));
      }
      add(panel, add(h('div', 'a2-vr-key'),
        add(h('span', 'ok'), h('i'), h('span', null, 'fits')), add(h('span', 'warn'), h('i'), h('span', null, 'tight')),
        add(h('span', 'hot'), h('i'), h('span', null, 'too big')), add(h('span', 'best'), h('i'), h('span', null, 'best quality'))));
      add(panel, h('div', 'a2-vr-note', 'GiB = weights + context cache + runtime. Estimates.'));
      add(c, add(h('div', 'a2-vr-split'), grid, panel));
    },
  });

  // ============================================================== model card

  const HF_SAMPLE = () => ({
    id: 'Qwen/Qwen3-8B', author: 'Qwen', task: 'text-generation', library: 'transformers', license: 'apache-2.0', gated: false,
    downloads: 5310738, likes: 1567, params: 8190735360, dtypes: ['BF16'], base: 'Qwen/Qwen3-8B-Base',
    tags: ['safetensors', 'qwen3', 'conversational', 'text-generation-inference'], created: '2025-04-27T03:42:21.000Z',
    modified: '2025-07-26T03:49:13.000Z', storage: 45450222438, files: 15, url: 'https://huggingface.co/Qwen/Qwen3-8B',
  });

  W.define({
    id: 'ai-model-card', name: 'Model card', category: 'ai', icon: 'fa-solid fa-id-card',
    desc: 'One Hugging Face model at a glance: size, licence, downloads, likes, and the memory it needs at each precision.',
    size: { min: [4, 2], def: [6, 3], max: [12, 6] },
    props: [{ key: 'model', label: 'Model (owner/name)', type: 'text', default: 'Qwen/Qwen3-8B' }],
    render(c, ctx) {
      const { props: p, tile, s } = ctx;
      c.classList.add('w-ai-model-card');
      const d = dims(tile);
      const open = opener(ctx);
      withData(c, ctx, 'ai2_hf_model', { id: p.model }, HF_SAMPLE, (m, sample) => {
        top(c, 'MODEL CARD', (m.task || 'model').replace(/-/g, ' ').toUpperCase(), sample);
        const [org, name] = m.id.includes('/') ? m.id.split('/') : ['', m.id];
        const title = add(button('a2-mc-title', null, () => open(m.url)), org ? h('span', 'a2-mc-org', `${org} /`) : null, h('span', 'a2-mc-name', name));
        const chips = add(h('div', 'a2-mc-chips'), m.license ? h('span', 'a2-chip', m.license) : null, m.library ? h('span', 'a2-chip dim', m.library) : null,
          m.gated ? add(h('span', 'a2-chip warn'), h('i', 'fa-solid fa-lock'), h('span', null, ' gated')) : null,
          m.dtypes && m.dtypes.length ? h('span', 'a2-chip dim', m.dtypes.join(' ')) : null);
        const b = m.params / 1e9;
        const stats = add(h('div', 'a2-mc-stats'),
          stat('PARAMS', b > 0 ? sizeLabel(b) : '—'), stat('DOWNLOADS', compact(m.downloads)), stat('LIKES', compact(m.likes)),
          d.IW > 520 ? stat('UPDATED', monthYear(m.modified)) : null,
          d.IH > 400 ? stat('CREATED', monthYear(m.created)) : null, d.IH > 400 ? stat('FILES', String(m.files || 0)) : null,
          d.IH > 400 ? stat('STORAGE', m.storage > 0 ? gb(m.storage) : '—', m.storage > 0 ? 'GB' : '') : null,
          d.IH > 400 && d.IW > 520 ? stat('PRECISION', (m.dtypes && m.dtypes[0]) || '—') : null);
        if (d.IH > 400) stats.classList.add('two');
        add(c, add(h('div', 'a2-mc-top'), title, d.IH > 190 ? chips : null));
        add(c, stats);
        const g = pickGpu(s, 'auto');
        if (b > 0 && d.IH > 260) {
          const mem = h('div', 'a2-mc-mem');
          for (const [q, bpw] of [['Q4', 4.85], ['Q8', 8.5], ['16-bit', 16]]) {
            const need = needGiB(b, bpw, 4096);
            const tone = g ? (need <= g.total - g.used ? 'ok' : need <= g.total ? 'warn' : 'hot') : '';
            add(mem, add(h('span', `a2-mc-q ${tone}`), h('span', 'a2-stat-l', q), h('span', 'a2-mc-qv', `≈${need.toFixed(need < 10 ? 1 : 0)} GiB`)));
          }
          add(c, mem);
        }
        if (d.IH > 400 && ((m.tags && m.tags.length) || m.base)) {
          add(c, add(h('div', 'a2-mc-more'), m.base ? h('div', 'a2-mc-base', `Fine-tuned from ${m.base}`) : null,
            add(h('div', 'a2-mc-tags'), ...(m.tags || []).slice(0, 8).map((t) => h('span', 'a2-chip dim', t)))));
        }
      }, 3, 'Model not available');
    },
  });

  // ========================================================== agent launcher

  const AGENTS_DEFAULT = 'Claude Code | claude\nCodex | codex\nGemini CLI | gemini\nAider | aider';
  const DIR_OK = /^~?[A-Za-z0-9_./ -]*$/;
  function parseAgents(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => {
      const i = l.indexOf('|');
      const label = (i > 0 ? l.slice(0, i) : l).trim().slice(0, 24);
      const target = (i > 0 ? l.slice(i + 1) : l).trim().slice(0, 300);
      if (/^https:\/\//.test(target)) return { label, kind: 'url', target };
      if (/^app:/.test(target)) return { label, kind: 'app', target: target.slice(4).trim() };
      return { label, kind: 'command', target };
    }).filter((x) => x.label && x.target);
  }
  function agentIcon(it) {
    const t = `${it.label} ${it.target}`.toLowerCase();
    if (it.kind === 'url') return 'fa-solid fa-globe';
    if (/claude/.test(t)) return 'fa-solid fa-asterisk';
    if (/gemini|google/.test(t)) return 'fa-brands fa-google';
    if (/codex|openai|gpt/.test(t)) return 'fa-solid fa-terminal';
    if (/aider/.test(t)) return 'fa-solid fa-code-branch';
    if (/ollama|llama/.test(t)) return 'fa-solid fa-server';
    if (/cursor|code|zed/.test(t)) return 'fa-solid fa-code';
    return 'fa-solid fa-robot';
  }
  // The command a button runs: in the chosen folder, in a terminal.
  function agentSpec(it, dir) {
    if (it.kind !== 'command') return { kind: it.kind, target: it.target, browser: '' };
    const d = String(dir || '').trim();
    const cd = d && d !== '~' && DIR_OK.test(d) ? `cd ${d.includes(' ') ? `"${d.replace(/^~\//, '$HOME/')}"` : d} && ` : '';
    return { kind: 'command', target: `${cd}${it.target}`, terminal: true, hold: true };
  }

  W.define({
    id: 'ai-agents', name: 'Agent launcher', category: 'ai', icon: 'fa-solid fa-terminal',
    desc: 'Buttons that start your coding agents (Claude Code, Codex, Gemini CLI, Aider…) in a terminal, in your project folder.',
    size: { min: [2, 2], def: [6, 2], max: [16, 4] },
    props: [
      { key: 'items', label: 'One per line: Label | command (or https://… or app:name)', type: 'textarea', default: AGENTS_DEFAULT },
      { key: 'dir', label: 'Project folder to start in (~ for home)', type: 'text', default: '~' },
      { key: 'showCmd', label: 'Show the command under each name', type: 'bool', default: true },
    ],
    parseAgents, agentSpec,
    render(c, ctx) {
      const { props: p, tile, preview, act, rerender } = ctx;
      c.classList.add('w-ai-agents');
      const d = dims(tile);
      const items = parseAgents(p.items);
      const st = state(`a2-agents:${tile.id}`, { msg: '', tone: '', at: 0, busy: -1 });
      const dir = String(p.dir || '~').trim() || '~';
      const showHead = d.IH > 150;
      const msg = Date.now() - st.at < 8000 ? st.msg : '';
      if (showHead) top(c, 'AGENTS', msg ? null : dir === '~' ? 'IN HOME FOLDER' : `IN ${dir.split('/').filter(Boolean).pop() || dir}`.toUpperCase(), false);
      if (!items.length) return none(c, 'No agents', 'add lines like “Claude Code | claude” in the settings');
      const avail = d.IH - (showHead ? headPx(d) : 0) - (msg ? 26 : 0);
      let cols = 1, best = Infinity;
      for (let k = 1; k <= items.length; k++) {
        const rows = Math.ceil(items.length / k);
        const sc = Math.abs(Math.log((d.IW / k) / (avail / rows) / 2.6)) + (k * rows - items.length) * 0.35 + (d.IW / k < 150 ? 1.5 : 0) + (avail / rows < 34 ? 2 : 0);
        if (sc < best) { best = sc; cols = k; }
      }
      const compact = avail < 110 || d.IW < 340;
      if (compact) cols = Math.max(1, Math.min(items.length, Math.floor(d.IW / 120)));
      const rows = Math.ceil(items.length / cols);
      const grid = h('div', `a2-ag-grid${compact ? ' compact' : ''}`);
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${rows}, minmax(${compact ? '44px' : '0'}, 1fr))`;
      items.forEach((it, i) => {
        const b = button(`a2-ag-btn${st.busy === i ? ' busy' : ''}`, null, () => {
          if (preview) return;
          st.busy = i; st.msg = `Starting ${it.label}…`; st.tone = ''; st.at = Date.now();
          if (rerender) rerender();
          Promise.resolve(act('launch', agentSpec(it, dir))).then((r) => {
            st.busy = -1; st.at = Date.now();
            if (r && r.ok === false) {
              st.tone = 'hot';
              st.msg = r.needsApproval ? `Approve “${agentSpec(it, dir).target}” once as a command in a Launcher tile’s settings` : `${it.label}: ${r.error || 'did not start'}`;
            } else { st.tone = 'ok'; st.msg = `${it.label} started${it.kind === 'command' ? ' in a terminal' : ''}`; }
            if (rerender) { rerender(); setTimeout(rerender, 8100); }
          }, () => { st.busy = -1; st.tone = 'hot'; st.msg = `${it.label} did not start`; st.at = Date.now(); if (rerender) rerender(); });
        });
        add(b, add(h('span', 'a2-ag-ic'), h('i', agentIcon(it))),
          add(h('span', 'a2-ag-tx'), h('span', 'a2-ag-l', it.label),
            p.showCmd && it.kind === 'command' ? h('span', 'a2-ag-c', it.target) : p.showCmd && it.kind === 'url' ? h('span', 'a2-ag-c', it.target.replace(/^https:\/\//, '')) : null));
        add(grid, b);
      });
      add(c, grid);
      if (msg) add(c, add(h('div', `a2-ag-msg ${st.tone}`), h('i', st.tone === 'hot' ? 'fa-solid fa-circle-exclamation' : st.tone === 'ok' ? 'fa-solid fa-circle-check' : 'fa-solid fa-rotate'), h('span', null, msg)));
    },
  });

  // ================================================================ run timer

  function hms(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
    return hh ? `${hh}:${pad2(mm)}:${pad2(s % 60)}` : `${mm}:${pad2(s % 60)}`;
  }
  const spanMin = (ms) => {
    const m = Math.round(Math.abs(ms) / 60000);
    return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  };
  const clock = (t) => { const x = new Date(t); return `${pad2(x.getHours())}:${pad2(x.getMinutes())}`; };

  W.define({
    id: 'ai-run-timer', name: 'Run timer', category: 'ai', icon: 'fa-solid fa-hourglass-half',
    desc: 'Times a long run (a training job, an eval, an agent task) against how long you expect it to take. Survives a restart.',
    size: { min: [2, 2], def: [4, 2], max: [8, 4] },
    props: [
      { key: 'label', label: 'What is running', type: 'text', default: 'Fine-tune run' },
      { key: 'expect', label: 'Expected minutes (0 = no estimate)', type: 'number', default: 45, min: 0, max: 10080 },
      { key: 'startedAt', label: 'Started (set by the tile; 0 = not running)', type: 'number', default: 0, min: 0, max: 9e15 },
      { key: 'stoppedAt', label: 'Stopped (set by the tile)', type: 'number', default: 0, min: 0, max: 9e15 },
    ],
    render(c, ctx) {
      const { tile, preview } = ctx;
      c.classList.add('w-ai-run-timer');
      const d = dims(tile);
      const { p, save } = persisted(ctx, 'run');
      const now = Date.now();
      let start = Number(p.startedAt) || 0, stop = Number(p.stoppedAt) || 0;
      const sample = preview && !start;
      if (sample) { start = now - (27 * 60 + 14) * 1000; stop = 0; }
      const exp = Math.max(0, Number(p.expect) || 0) * 60000;
      const running = start > 0 && !stop;
      const el = start > 0 ? (stop || now) - start : 0;
      const frac = exp > 0 ? el / exp : -1;
      const over = exp > 0 && el > exp;
      const stateTxt = !start ? 'READY' : running ? (over ? 'OVER TIME' : 'RUNNING') : 'FINISHED';
      top(c, String(p.label || 'RUN').toUpperCase().slice(0, 28), d.IW > 340 ? stateTxt : null, sample, running ? (over ? 'a2-warnm' : 'a2-okm') : '');
      const wide = d.ratio > 2.3 && d.IW > 380;
      const main = h('div', 'a2-rt-main');
      add(main, h('div', `a2-rt-time${over ? ' warn' : !running && start ? ' done' : ''}`, hms(el)));
      let sub = '';
      if (!start) sub = exp ? `expected ${spanMin(exp)}` : 'open-ended';
      else if (running) sub = exp ? (over ? `over by ${spanMin(el - exp)}` : `done ≈ ${clock(start + exp)} · ${spanMin(exp - el)} left`) : `since ${clock(start)}`;
      else sub = `finished ${clock(stop)}${exp ? ` · ${over ? `${spanMin(el - exp)} over` : `${spanMin(exp - el)} early`}` : ''}`;
      if (exp > 0 && d.IH > 120) {
        const fill = h('div', 'a2-rt-fill');
        fill.style.width = `${(clamp(frac, 0, 1) * 100).toFixed(1)}%`;
        add(main, add(h('div', `a2-rt-bar${over ? ' warn' : !running && start ? ' done' : ''}`), fill));
      }
      add(main, h('div', 'a2-rt-sub', sub));
      const btns = h('div', 'a2-rt-btns');
      if (!running) add(btns, add(button('pill accent', null, () => save({ startedAt: Date.now(), stoppedAt: 0 })), h('i', 'fa-solid fa-play'), h('span', null, start ? ' Again' : ' Start')));
      else add(btns, add(button('pill', null, () => save({ stoppedAt: Date.now() })), h('i', 'fa-solid fa-stop'), h('span', null, ' Stop')));
      if (running && exp > 0 && (wide || d.IW > 330)) add(btns, button('pill', '+15m', () => save({ expect: Math.round(exp / 60000) + 15 })));
      if (!running && start && !sample) add(btns, button('pill', 'Clear', () => save({ startedAt: 0, stoppedAt: 0 })));
      add(c, add(h('div', `a2-rt${wide ? ' wide' : ''}`), main, btns));
    },
  });

  // ================================================================= glossary

  const TERMS = [
    ['Token', 'Basics', 'The unit a model reads and writes: a word, part of a word or a symbol. English averages about four characters per token.', ['Context window', 'Tokenizer']],
    ['Context window', 'Basics', 'How many tokens a model can consider at once, prompt and answer together. Past it, the oldest text must be dropped or summarised.', ['Token', 'KV cache']],
    ['Temperature', 'Sampling', 'How adventurous the next-token choice is. Near 0 the model picks the likeliest token; higher values spread the choice for more varied text.', ['Top-p', 'Tokenizer']],
    ['Top-p', 'Sampling', 'Sampling only from the smallest set of tokens whose probabilities add up to p, which cuts off the long tail of unlikely choices.', ['Temperature']],
    ['Embedding', 'Retrieval', 'A list of numbers standing for a text’s meaning, so similar texts land near each other and can be found by distance.', ['Vector database', 'RAG']],
    ['RAG', 'Retrieval', 'Retrieval-augmented generation: fetch relevant documents first and put them in the prompt, so answers rest on sources rather than memory.', ['Embedding', 'Chunking']],
    ['Chunking', 'Retrieval', 'Splitting documents into passages small enough to embed and retrieve, ideally along natural boundaries like headings.', ['RAG']],
    ['Vector database', 'Retrieval', 'A store that finds the embeddings nearest to a query embedding quickly, using approximate nearest-neighbour indexes.', ['Embedding']],
    ['Fine-tuning', 'Training', 'Further training a pre-trained model on your own examples so it adopts a task, style or format.', ['LoRA', 'Pre-training']],
    ['LoRA', 'Training', 'Low-rank adaptation: train small add-on matrices instead of all the weights, so fine-tuning fits on one GPU and adapters stay tiny.', ['Fine-tuning', 'QLoRA']],
    ['QLoRA', 'Training', 'LoRA on top of a 4-bit quantised base model, cutting fine-tuning memory further with little loss of quality.', ['LoRA', 'Quantisation']],
    ['Quantisation', 'Inference', 'Storing weights in fewer bits (8, 5, 4…) so a model needs less memory and runs faster, at some cost in accuracy.', ['GGUF', 'VRAM']],
    ['GGUF', 'Inference', 'The file format of llama.cpp and Ollama: one file holding a quantised model’s weights, tokenizer and settings.', ['Quantisation']],
    ['KV cache', 'Inference', 'Saved attention keys and values of earlier tokens, so each new token does not recompute them. It grows with the context length.', ['Context window', 'Attention']],
    ['Attention', 'Architecture', 'The mechanism that lets each token weigh every earlier token when computing its representation; the core of a transformer.', ['Transformer', 'KV cache']],
    ['Transformer', 'Architecture', 'The neural network design behind modern language models: stacked layers of attention and feed-forward blocks.', ['Attention']],
    ['Mixture of experts', 'Architecture', 'A model with many expert sub-networks of which only a few run per token, so it is large in total but cheap per token.', ['Parameters']],
    ['Parameters', 'Basics', 'The learned numbers (weights) of a model. “8B” means eight billion; memory needed scales with them and their precision.', ['Quantisation']],
    ['Pre-training', 'Training', 'The first, largest training stage: predicting the next token over a huge text corpus, which gives the model its general knowledge.', ['Fine-tuning', 'RLHF']],
    ['RLHF', 'Training', 'Reinforcement learning from human feedback: people rank answers, a reward model learns their preferences, and the model is tuned toward them.', ['Pre-training', 'DPO']],
    ['DPO', 'Training', 'Direct preference optimisation: learning from pairs of preferred and rejected answers without a separate reward model.', ['RLHF']],
    ['Distillation', 'Training', 'Training a small “student” model to imitate a large “teacher”, keeping much of the quality at a fraction of the cost.', ['Fine-tuning']],
    ['Hallucination', 'Behaviour', 'A fluent, confident statement that is false or unsupported. Grounding with sources and asking for citations reduces it.', ['RAG', 'Grounding']],
    ['Grounding', 'Behaviour', 'Tying a model’s answer to given sources or tool results, so claims can be checked against them.', ['RAG', 'Hallucination']],
    ['System prompt', 'Prompting', 'Instructions set before the conversation that frame the model’s role, rules and tone for every turn.', ['Prompt caching']],
    ['Few-shot', 'Prompting', 'Putting a few worked examples in the prompt so the model copies their pattern, without any training.', ['Zero-shot']],
    ['Zero-shot', 'Prompting', 'Asking for a task with instructions only, no examples. Works well for tasks the model already knows.', ['Few-shot']],
    ['Chain of thought', 'Prompting', 'Letting a model reason step by step before answering, which helps with maths, logic and multi-step problems.', ['Reasoning model']],
    ['Reasoning model', 'Behaviour', 'A model trained to think at length before it answers, trading time and tokens for accuracy on hard problems.', ['Chain of thought']],
    ['Tool use', 'Agents', 'A model calling functions you define (search, code, APIs) and using their results, instead of answering from memory alone.', ['Agent', 'MCP']],
    ['Agent', 'Agents', 'A model in a loop: it plans, calls tools, reads the results and continues until the task is done or it needs you.', ['Tool use']],
    ['MCP', 'Agents', 'Model Context Protocol: an open standard for connecting models to tools and data sources through small servers.', ['Tool use', 'Agent']],
    ['Prompt caching', 'Inference', 'Reusing the processed form of a long, repeated prompt prefix, which makes later calls faster and much cheaper.', ['KV cache', 'System prompt']],
    ['Structured output', 'Prompting', 'Constraining a model to answer in a given format such as a JSON schema, so programs can read the result reliably.', ['Tool use']],
    ['Eval', 'Practice', 'A repeatable test set with a score, used to compare prompts, models and versions before trusting a change.', ['Benchmark']],
    ['Benchmark', 'Practice', 'A public eval many models are scored on. Useful for comparison, but scores can be gamed or leak into training data.', ['Eval']],
    ['Tokenizer', 'Basics', 'The component that splits text into tokens and back. Different models tokenize differently, so token counts vary.', ['Token']],
    ['Perplexity', 'Practice', 'How surprised a model is by a text; lower is better. Used to measure language modelling and quantisation loss.', ['Quantisation']],
    ['Speculative decoding', 'Inference', 'A small draft model guesses several tokens and the large model checks them at once, speeding generation without changing output.', ['Inference']],
    ['Inference', 'Inference', 'Running a trained model to produce output, as opposed to training it. Most of a model’s lifetime cost.', ['Quantisation', 'VRAM']],
    ['VRAM', 'Inference', 'The GPU’s own memory. A local model runs fast only if its weights and KV cache fit in it.', ['Quantisation', 'KV cache']],
    ['Multimodal', 'Basics', 'A model that takes or produces more than text: images, audio or video alongside words.', ['Vision language model']],
    ['Vision language model', 'Basics', 'A model that reads images as well as text, so it can describe, compare or answer questions about pictures.', ['Multimodal']],
    ['Guardrails', 'Practice', 'Checks around a model (input filters, output validation, policies) that keep its behaviour within bounds.', ['Eval']],
    ['Prompt injection', 'Security', 'Hidden instructions in content a model reads (a web page, a file) that try to override what the user asked.', ['Guardrails', 'Agent']],
    ['Synthetic data', 'Training', 'Training examples generated by models rather than people, used to fill gaps or teach specific skills.', ['Distillation']],
  ];
  const dayIndex = (now) => Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / 864e5);

  W.define({
    id: 'ai-glossary', name: 'AI glossary', category: 'ai', icon: 'fa-solid fa-book-open',
    desc: 'An AI term a day, from tokens to speculative decoding, explained in plain words. Tap for the next one.',
    size: { min: [3, 2], def: [5, 2], max: [10, 4] },
    props: [{ key: 'related', label: 'Show related terms', type: 'bool', default: true }],
    terms: TERMS,
    render(c, ctx) {
      const { props: p, tile, rerender } = ctx;
      c.classList.add('w-ai-glossary');
      const d = dims(tile);
      const st = state(`a2-gl:${tile.id}`, { off: 0 });
      const i = (((dayIndex(Date.now()) + st.off) % TERMS.length) + TERMS.length) % TERMS.length;
      const [term, cat, def, rel] = TERMS[i];
      top(c, 'AI GLOSSARY', `${cat.toUpperCase()}${d.IW > 380 ? ` · ${i + 1} OF ${TERMS.length}` : ''}`);
      const step = (k) => (e) => { if (e && e.stopPropagation) e.stopPropagation(); st.off += k; if (rerender) rerender(); };
      const termEl = h('div', 'a2-gl-term', term);
      const showRel = p.related && d.IH > 200 && rel && rel.length;
      const termPx = clamp(Math.min(d.IH * 0.2, d.IW * 0.08), 18, 56) * 1.15;
      const body = h('div', 'a2-gl-def');
      if (K.fitText) K.fitText(body, def, tile, { minusH: headPx(d) + termPx + d.gap * 2 + (showRel ? 34 : 0), fill: 0.62, max: 30 });
      body.textContent = def;
      const prev = add(button('a2-gl-b', null, step(-1)), h('i', 'fa-solid fa-chevron-left'));
      const next = add(button('a2-gl-b', null, step(1)), h('i', 'fa-solid fa-chevron-right'));
      add(c, add(h('div', 'a2-gl-tl'), termEl, add(h('span', 'a2-gl-nav'), prev, next)));
      termEl.style.fontSize = `${(termPx / 1.15).toFixed(1)}px`;
      add(c, body);
      if (showRel) {
        add(c, add(h('div', 'a2-gl-rel'), h('span', 'a2-stat-l', 'SEE ALSO'), ...rel.map((r) => button('a2-chip a2-tap', r, (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          const j = TERMS.findIndex((t) => t[0] === r);
          if (j >= 0) { st.off += j - i; if (rerender) rerender(); }
        }))));
      }
    },
  });

  // Pure helpers, for tests.
  W.registry['ai-vram'].needGiB = needGiB;
  W.registry['ai-context'].pagesOf = pagesOf;
  W.registry['ai-prices'].money = money;
})(typeof window !== 'undefined' ? window : globalThis);
