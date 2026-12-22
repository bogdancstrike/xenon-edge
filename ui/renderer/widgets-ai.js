// Xenon-Edge widgets (widgets-ai). SPDX-License-Identifier: GPL-3.0-or-later
//
// The AI category: provider status, trending models, papers and stories, new
// releases of the AI tools you run, a local-LLM view of the GPU, and three
// desk tools (token counter, cost estimator, prompt library). Web data comes
// through the ai_* feeds (feeds-extra.js); nothing here holds a key.
// Codenotch (Claude/Codex sessions and usage) stays a plugin and is not
// repeated here.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, bar, none, head, state, history, spark } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'ai')) W.CATEGORIES.push({ id: 'ai', label: 'AI', icon: 'fa-solid fa-wand-magic-sparkles' });

  // ---------------------------------------------------------------- helpers
  // Shared with widgets-dev.js through W.aiDev (looked up at render time, so
  // the load order of the two files does not matter).

  // The tile's size in pixels: the real rect on the panel and in previews,
  // the grid size in tests.
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 158 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const fs = Math.max(14, Math.min(30, 0.09 * Math.min(TW, TH)));
    const padPx = Math.min(22, 0.18 * Math.min(TW, TH));
    const gap = clampF(4, 0.03 * Math.min(TW, TH), 14);
    return { TW, TH, fs, gap, pad: padPx, IW: TW - 2 * padPx, IH: TH - 2 * padPx };
  }
  const clampF = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
  // Pixel heights of the shared pieces, from the same clamps as the CSS: the
  // head row, and a list row of one or two lines (.aid-row, .aid-list gap).
  const headPx = (d) => clampF(12, 0.62 * d.fs, 18) * 1.3 + d.gap;
  function rowPx(d, n) { const rf = clampF(12, 0.7 * d.fs, 22); return rf * (1.3 * (n || 1) + 0.56 + 0.22); }
  // A bar row (fit and context bars): its text, and the .3em gap between rows.
  const barRowPx = (d) => clampF(11, 0.6 * d.fs, 19) * 1.4 + 0.3 * d.fs;
  function listRows(d, n, usedPx) { return Math.max(1, Math.floor((d.IH - headPx(d) - (usedPx || 0) - 2) / rowPx(d, n))); }
  // How many rows of a given height (in em of the card font) fit below a header.
  function fitRows(d, rowEm, usedEm) {
    return Math.max(1, Math.floor((d.IH - (usedEm || 0) * d.fs) / (rowEm * d.fs)));
  }
  // A head row added to the card; returned so a meta can be added later.
  function topHead(c, kicker, meta) {
    const e = head(kicker, meta);
    c.append(e);
    return e;
  }
  // The kit's: a skeleton while waiting, Try again on failure, a stale chip
  // when the last refresh failed but older data is still shown.
  const withFeed = (c, extra, name, params, draw) => K.withFeed(c, extra, name, params, draw);
  // Opens a link in the default browser, the way the Launcher does.
  function opener(act, preview) {
    return (url) => { if (!preview && /^https:\/\//.test(url || '')) act('launch', { kind: 'url', target: url, browser: '' }); };
  }
  const saver = (preview, act) => (patch) => { if (!preview) act('props', patch); };
  const ago = (iso) => { const t = typeof iso === 'number' ? iso : Date.parse(iso); return t > 0 ? K.agoText(t) : '—'; };
  function compact(n) {
    if (!(n >= 0)) return '—';
    if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
    return String(Math.round(n));
  }
  const lines = (text, max = 40) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
  // A clipboard write, or false when this window may not use it.
  async function copyText(text) {
    try {
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) { await root.navigator.clipboard.writeText(text); return true; }
    } catch { /* not allowed here */ }
    return false;
  }
  async function readClip() {
    try {
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.readText) return await root.navigator.clipboard.readText();
    } catch { /* not allowed here */ }
    return null;
  }

  // ------------------------------------------------------- status board
  // One cell per Statuspage service: a light, the name, its own words, and
  // the open incident when there is room. Used by ai-status and dev-status.
  const TONE = { none: 'ok', minor: 'warn', major: 'hot', critical: 'hot', maintenance: 'info', unknown: 'off' };
  function statusBoard(c, ctx, feedName, kicker) {
    const { props: p, extra, tile, act, preview } = ctx;
    const d = dims(tile);
    const open = opener(act, preview);
    c.classList.add('w-aid-status');
    const hd = topHead(c, kicker);
    withFeed(c, extra, feedName, { ids: p.ids }, (f) => {
      const sv = f.services || [];
      const bad = sv.filter((s) => s.indicator !== 'none');
      hd.append(h('span', `meta ${bad.length ? 'warn' : 'ok'}`, bad.length ? `${bad.length} ISSUE${bad.length > 1 ? 'S' : ''}` : 'ALL OK'));
      const minCell = d.fs * 8.5;
      const cols = Math.max(1, Math.min(sv.length, Math.floor(d.IW / minCell)));
      const rows = Math.ceil(sv.length / cols);
      const cellEm = (d.IH - 1.4 * d.fs) / rows / d.fs;
      const tier = cellEm >= 4.4 ? 'full' : cellEm >= 2.6 ? 'two' : 'one';
      const grid = add(h('div', `aid-grid ${tier}`));
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
      for (const s of sv) {
        const inc = s.incidents && s.incidents[0];
        const tone = TONE[s.indicator] || 'off';
        const cell = button(`aid-cell ${tone}`, null, () => open(inc ? inc.url : s.url));
        add(cell, add(h('div', 'aid-top'), h('span', `aid-dot ${tone}`), h('span', 'aid-name', s.name),
          tier === 'one' ? h('span', 'aid-word', s.error ? 'no answer' : s.indicator === 'none' ? 'OK' : s.indicator.toUpperCase()) : null));
        if (tier !== 'one') add(cell, h('div', 'aid-desc', s.error ? s.description : s.indicator === 'none' ? 'Operational' : s.description));
        if (tier === 'full' && (inc || (s.down && s.down.length) || s.maint)) {
          const txt = inc ? `${inc.name} · ${inc.status} · ${ago(inc.updated)}` : s.down.length ? `${s.down.map((x) => x.name).slice(0, 3).join(', ')}` : 'maintenance in progress';
          add(cell, h('div', 'aid-inc', txt));
        }
        add(grid, cell);
      }
      add(c, grid);
    });
  }

  // ------------------------------------------------------- package board
  // Latest version per package or repository, newest marked. Used by
  // ai-releases and dev-packages.
  const SRC_ICON = { npm: 'fa-brands fa-npm', pypi: 'fa-brands fa-python', gh: 'fa-brands fa-github' };
  const shortName = (it) => (it.src === 'gh' ? it.name.split('/')[1] : it.name.replace(/^@[^/]+\//, ''));
  function packageBoard(c, ctx, feedName, kicker, withDownloads) {
    const { props: p, extra, tile, act, preview } = ctx;
    const d = dims(tile);
    const open = opener(act, preview);
    c.classList.add('w-aid-pkgs');
    const hd = topHead(c, kicker);
    withFeed(c, extra, feedName, { list: p.list }, (f) => {
      const items = (f.items || []).slice();
      const newMs = Math.max(0, Number(p.newDays) || 0) * 864e5;
      const isNew = (it) => newMs > 0 && Date.now() - Date.parse(it.at) < newMs;
      const fresh = items.filter((it) => !it.error && isNew(it)).length;
      hd.append(h('span', 'meta', fresh ? `${fresh} NEW` : `${items.length} WATCHED`));
      const wide = d.IW / Math.max(1, d.IH) > 2.1;
      if (wide) {
        const cols = Math.max(1, Math.min(items.length, Math.floor(d.IW / (d.fs * 6.5))));
        const rows = Math.max(1, Math.min(Math.ceil(items.length / cols), Math.floor((d.IH - 1.4 * d.fs) / (d.fs * 3.6))));
        const grid = add(h('div', 'aid-cards'));
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        for (const it of items.slice(0, cols * rows)) {
          const card = button(`aid-card${isNew(it) ? ' new' : ''}${it.error ? ' err' : ''}`, null, () => open(it.url));
          add(card, add(h('div', 'aid-pname'), h('i', SRC_ICON[it.src] || 'fa-solid fa-box'), h('span', null, shortName(it))),
            h('div', 'aid-ver', it.error ? '—' : it.version),
            add(h('div', 'aid-sub'), isNew(it) ? h('span', 'aid-new', 'NEW') : null,
              h('span', null, it.error ? it.error : ago(it.at)), withDownloads && it.downloads >= 0 ? h('span', 'dim', ` · ${compact(it.downloads)}/wk`) : null));
          add(grid, card);
        }
        return add(c, grid);
      }
      const n = Math.min(items.length, listRows(d, 1));
      const listEl = add(h('div', 'aid-list'));
      for (const it of items.slice(0, n)) {
        add(listEl, add(button(`aid-row${isNew(it) ? ' new' : ''}`, null, () => open(it.url)),
          h('i', `aid-src ${SRC_ICON[it.src] || 'fa-solid fa-box'}`), h('span', 'aid-title', shortName(it)),
          h('span', 'aid-ver', it.error ? '—' : it.version),
          withDownloads && it.downloads >= 0 && d.IW > d.fs * 16 ? h('span', 'dim aid-num', `${compact(it.downloads)}/wk`) : null,
          isNew(it) ? h('span', 'aid-new', 'NEW') : h('span', 'dim aid-age', it.error ? '!' : ago(it.at))));
      }
      return add(c, listEl);
    });
  }

  W.aiDev = { dims, fitRows, listRows, rowPx, headPx, barRowPx, topHead, withFeed, opener, saver, ago, compact, lines, copyText, readClip, statusBoard, packageBoard };

  // ===================================================================== AI

  W.define({
    id: 'ai-status', name: 'AI status', category: 'ai', icon: 'fa-solid fa-signal',
    desc: 'Live status of the AI services you depend on, from their public status pages. Tap one to open its page.',
    size: { min: [2, 2], def: [6, 2], max: [16, 4] },
    props: [{ key: 'ids', label: 'Services (anthropic, openai, cursor, mistral, perplexity, cohere, windsurf, elevenlabs)', type: 'text', default: 'anthropic, openai, cursor, mistral' }],
    render(c, ctx) { statusBoard(c, ctx, 'ai_status', 'AI STATUS'); },
  });

  // ---------------------------------------------------------- local LLM math
  // Rough memory for a model, in GiB (shown with ≈, as the estimate it is):
  // weights at the chosen bits per weight, plus 10 % and 1 GiB for context
  // cache and runtime. An estimate, and labelled as one.
  const BITS = { 4: 4.5, 5: 5.5, 8: 8.5, 16: 16 };
  const needGB = (billions, bits) => (billions * 1e9 * (BITS[bits] || bits) / 8 / 1073741824) * 1.1 + 1;
  function pickGpu(s, which) {
    const all = (s && s.gpus) || [];
    let g = which && which !== 'auto' ? all.find((x) => x.id === which) : null;
    if (!g) g = all.find((x) => x.memTotalGiB > 0) || all[0];
    if (g && g.memTotalGiB > 0) return { id: g.id, name: g.name, total: g.memTotalGiB, used: Math.max(0, g.memUsedGiB), util: g.utilPct, power: g.powerW, temp: g.tempC };
    if (s && s.gpuMemTotalGiB > 0) return { id: '', name: s.gpuName, total: s.gpuMemTotalGiB, used: Math.max(0, s.gpuMemUsedGiB), util: s.gpuUtilPct, power: s.gpuPowerW, temp: s.gpuTempC };
    return null;
  }
  const shortGpu = (n) => String(n || '').replace(/^(NVIDIA|AMD|Advanced Micro Devices,? Inc\.?)\s+/i, '').replace(/^GeForce\s+/i, '').replace(/\s*\[.*\]$/, '');
  const sizeLabel = (b) => (b >= 1 ? `${+b.toFixed(b < 10 ? 1 : 0)}B` : `${Math.round(b * 1000)}M`);

  W.define({
    id: 'ai-models', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'Trending models', category: 'ai', icon: 'fa-solid fa-cubes',
    desc: 'The models trending on Hugging Face, with size, likes and downloads, marked by whether they fit your GPU.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'sort', label: 'Order', type: 'select', default: 'trending', options: [['trending', 'Trending'], ['likes', 'Most liked this week'], ['downloads', 'Most downloaded']] },
      { key: 'task', label: 'Task', type: 'select', default: 'text-generation', options: [['', 'Any'], ['text-generation', 'Text generation'], ['image-text-to-text', 'Vision language'], ['text-to-image', 'Text to image'], ['automatic-speech-recognition', 'Speech to text'], ['text-to-speech', 'Text to speech'], ['feature-extraction', 'Embeddings']] },
      { key: 'count', label: 'Models', type: 'number', default: 8, min: 1, max: 20 },
      { key: 'bits', label: 'Fit check at', type: 'select', default: '4', options: [['4', '4-bit (Q4)'], ['5', '5-bit (Q5)'], ['8', '8-bit (Q8)'], ['16', '16-bit (full)']] },
    ],
    render(c, { props: p, extra, tile, act, preview, s }) {
      c.classList.add('w-ai-models');
      const d = dims(tile);
      const open = opener(act, preview);
      const gpu = pickGpu(s, 'auto');
      const hd = topHead(c, 'HUGGING FACE');
      withFeed(c, extra, 'ai_hf_models', { sort: p.sort, task: p.task, count: p.count }, (f) => {
        hd.append(h('span', 'meta', `${{ trending: 'TRENDING', likes: 'LIKED', downloads: 'DOWNLOADED' }[p.sort] || 'TRENDING'}${gpu ? ` · ${Math.round(gpu.total)} GiB @ ${p.bits}-BIT` : ''}`));
        const items = f.items || [];
        if (!items.length) return none(c, 'no models', 'try another task');
        const per = listRows(d, 1);
        const cols = d.IW > d.fs * 44 && items.length > per ? 2 : 1;
        const listEl = add(h('div', `aid-list${cols > 1 ? ' two' : ''}`));
        const roomy = d.IW / cols > d.fs * 22;
        items.slice(0, per * cols).forEach((m, i) => {
          const [org, name] = m.id.includes('/') ? m.id.split('/') : ['', m.id];
          const b = m.params / 1e9;
          let fit = null;
          if (gpu && b > 0) {
            const need = needGB(b, Number(p.bits));
            fit = need <= gpu.total - gpu.used ? ['ok', 'fits'] : need <= gpu.total ? ['warn', 'tight'] : ['hot', 'too big'];
          }
          add(listEl, add(button('aid-row', null, () => open(`https://huggingface.co/${m.id}`)),
            h('span', 'aid-rank', i + 1),
            add(h('span', 'aid-title'), roomy && org ? h('span', 'dim', `${org}/`) : null, h('span', null, name)),
            b > 0 ? h('span', `aid-chip${fit ? ` ${fit[0]}` : ''}`, fit && roomy ? `${sizeLabel(b)} · ${fit[1]}` : sizeLabel(b)) : null,
            roomy ? h('span', 'dim aid-num', `♥ ${compact(m.likes)}`) : null,
            h('span', 'dim aid-num', `↓ ${compact(m.downloads)}`)));
        });
        return add(c, listEl);
      });
    },
  });

  W.define({
    id: 'ai-papers', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'AI papers', category: 'ai', icon: 'fa-solid fa-scroll',
    desc: 'Today’s most upvoted papers on Hugging Face, or the newest in an arXiv category. Tap one to read it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'source', label: 'Source', type: 'select', default: 'hf', options: [['hf', 'Hugging Face daily papers'], ['arxiv', 'arXiv, newest']] },
      { key: 'cat', label: 'arXiv category', type: 'select', default: 'cs.AI', options: [['cs.AI', 'cs.AI · Artificial intelligence'], ['cs.CL', 'cs.CL · Language'], ['cs.LG', 'cs.LG · Machine learning'], ['cs.CV', 'cs.CV · Vision'], ['cs.MA', 'cs.MA · Multi-agent'], ['cs.SE', 'cs.SE · Software engineering'], ['stat.ML', 'stat.ML · Statistics ML']] },
      { key: 'count', label: 'Papers', type: 'number', default: 6, min: 1, max: 15 },
      { key: 'summary', label: 'Summary of the top paper', type: 'bool', default: true },
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-ai-papers');
      const d = dims(tile);
      const open = opener(act, preview);
      const arxiv = p.source === 'arxiv';
      const hd = topHead(c, arxiv ? `ARXIV ${String(p.cat || 'cs.AI').toUpperCase()}` : 'DAILY PAPERS');
      withFeed(c, extra, 'ai_papers', arxiv ? { source: 'arxiv', cat: p.cat, count: p.count } : { source: 'hf', count: p.count }, (f) => {
        const items = f.items || [];
        hd.append(h('span', 'meta', arxiv ? 'NEWEST' : 'TOP TODAY'));
        if (!items.length) return none(c, 'no papers yet today');
        const twoLine = d.IW < d.fs * 30;
        const rp = rowPx(d, twoLine ? 2 : 1);
        let room = d.IH - headPx(d) - 2;
        const top = items[0];
        const featPx = clampF(13, 0.76 * d.fs, 26) * 1.25 + clampF(11, 0.6 * d.fs, 19) * 2.7 + 0.9 * d.fs + 2 + clampF(4, 0.25 * d.fs, 8) + d.gap;
        if (p.summary && top.summary && room >= featPx + 2 * rp && d.IW > d.fs * 18) {
          add(c, add(button('aid-feature', null, () => open(top.url)), add(h('div', 'aid-ftitle'), h('span', 'aid-up', `▲ ${top.upvotes}`), h('span', null, top.title)),
            h('div', 'aid-fsum', top.summary)));
          room -= featPx;
          items.shift();
        }
        const n = Math.max(1, Math.min(items.length, Math.floor(room / rp)));
        const listEl = add(h('div', `aid-list${twoLine ? ' wrap2' : ''}`));
        for (const it of items.slice(0, n)) {
          add(listEl, add(button('aid-row', null, () => open(it.url)),
            h('span', 'aid-rank', arxiv ? ago(it.published) : `▲${it.upvotes}`), h('span', 'aid-title', it.title)));
        }
        return add(c, listEl);
      });
    },
  });

  W.define({
    id: 'ai-news', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'AI on Hacker News', category: 'ai', icon: 'fa-brands fa-hacker-news',
    desc: 'The best Hacker News stories of the last day that mention the words you pick (LLM, Claude, agents, …).',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'words', label: 'Words to look for (up to 4, comma separated)', type: 'text', default: 'LLM, Claude, OpenAI, agent' },
      { key: 'hours', label: 'From the last (hours)', type: 'number', default: 24, min: 1, max: 168 },
      { key: 'minPoints', label: 'At least (points)', type: 'number', default: 20, min: 0, max: 1000 },
      { key: 'count', label: 'Stories', type: 'number', default: 6, min: 1, max: 15 },
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-ai-news');
      const d = dims(tile);
      const open = opener(act, preview);
      const hd = topHead(c, 'AI ON HN');
      withFeed(c, extra, 'ai_hn', { words: p.words, hours: p.hours, minPoints: p.minPoints, count: p.count }, (f) => {
        hd.append(h('span', 'meta', `${p.hours}H · ${(f.words || []).join(' · ').toUpperCase()}`));
        const items = f.items || [];
        if (!items.length) return none(c, 'nothing yet', 'no story matched; try fewer points or more hours');
        const roomy = d.IW > d.fs * 26;
        const twoLine = roomy && d.IH - headPx(d) >= Math.min(items.length, p.count) * rowPx(d, 2);
        const n = Math.min(items.length, listRows(d, twoLine ? 2 : 1));
        const listEl = add(h('div', `aid-list${twoLine ? ' wrap2' : ''}`));
        for (const it of items.slice(0, n)) {
          add(listEl, add(button('aid-row', null, () => open(it.url)), h('span', 'aid-rank', it.points),
            add(h('span', 'aid-title'), h('span', null, it.title), twoLine ? h('span', 'aid-under', `${it.site} · ${it.comments} comments · ${ago(it.at)}`) : null),
            !twoLine && roomy ? h('span', 'dim aid-num', `${it.comments} 💬`) : null));
        }
        return add(c, listEl);
      });
    },
  });

  W.define({
    id: 'ai-repos', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'Trending AI repos', category: 'ai', icon: 'fa-brands fa-github',
    desc: 'New GitHub repositories on a topic (llm, agents, mcp, rag, …) that gathered the most stars lately.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'topic', label: 'GitHub topic', type: 'text', default: 'llm', placeholder: 'llm, ai-agents, mcp, rag' },
      { key: 'days', label: 'Created in the last (days)', type: 'number', default: 30, min: 1, max: 365 },
      { key: 'count', label: 'Repositories', type: 'number', default: 6, min: 1, max: 15 },
    ],
    render(c, { props: p, extra, tile, act, preview }) {
      c.classList.add('w-ai-repos');
      const d = dims(tile);
      const open = opener(act, preview);
      const hd = topHead(c, `#${String(p.topic || 'llm').toUpperCase()}`);
      withFeed(c, extra, 'ai_gh_trending', { topic: p.topic, days: p.days, count: p.count }, (f) => {
        hd.append(h('span', 'meta', `NEW · ${f.days} DAYS`));
        const items = f.items || [];
        if (!items.length) return none(c, 'no new repositories', 'try a wider topic or more days');
        const withDesc = d.IW > d.fs * 24 && d.IH - headPx(d) >= Math.min(items.length, p.count) * rowPx(d, 2);
        const n = Math.min(items.length, listRows(d, withDesc ? 2 : 1));
        const listEl = add(h('div', `aid-list${withDesc ? ' wrap2' : ''}`));
        for (const r of items.slice(0, n)) {
          const [owner, name] = r.name.split('/');
          add(listEl, add(button('aid-row', null, () => open(r.url)), h('span', 'aid-rank star', `★${compact(r.stars)}`),
            add(h('span', 'aid-title'), add(h('span', null), d.IW > d.fs * 18 ? h('span', 'dim', `${owner}/`) : null, h('span', null, name)),
              withDesc && r.desc ? h('span', 'aid-under', r.desc) : null),
            r.lang && d.IW > d.fs * 20 ? h('span', 'aid-chip', r.lang) : null));
        }
        return add(c, listEl);
      });
    },
  });

  W.define({
    id: 'ai-releases', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'AI tool releases', category: 'ai', icon: 'fa-solid fa-code-branch',
    desc: 'The latest version of the AI tools you run (Claude Code, Codex, Ollama, llama.cpp, vLLM, …), with new releases marked.',
    size: { min: [2, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'list', label: 'Packages: npm:name, pypi:name or gh:owner/repo (up to 8)', type: 'textarea',
        default: 'npm:@anthropic-ai/claude-code\nnpm:@openai/codex\ngh:ollama/ollama\ngh:ggml-org/llama.cpp\npypi:vllm' },
      { key: 'newDays', label: 'Mark as new for (days)', type: 'number', default: 3, min: 0, max: 60 },
    ],
    render(c, ctx) { packageBoard(c, ctx, 'ai_releases', 'AI RELEASES', false); },
  });

  W.define({
    id: 'ai-local-llm', name: 'Local LLM', category: 'ai', icon: 'fa-solid fa-microchip',
    desc: 'An estimate of which model sizes fit in the graphics card\'s free memory, beside its measured memory and load. The load can come from any application.',
    size: { min: [2, 2], def: [6, 2], max: [12, 6] },
    props: [
      { key: 'gpu', label: 'Card', type: 'gpu', default: 'auto' },
      { key: 'sizes', label: 'Model sizes to check (billions of parameters)', type: 'text', default: '3, 8, 14, 32, 70' },
      { key: 'bits', label: 'Quantization', type: 'select', default: '4', options: [['4', '4-bit (Q4)'], ['5', '5-bit (Q5)'], ['8', '8-bit (Q8)'], ['16', '16-bit (full)']] },
      { key: 'busyAt', label: 'High GPU load above (% load)', type: 'number', default: 35, min: 5, max: 100 },
      { key: 'loadedAt', label: 'High memory use above (GiB)', type: 'number', default: 3, min: 0, max: 200 },
    ],
    render(c, { s, props: p, tile }) {
      c.classList.add('w-ai-llm');
      const d = dims(tile);
      const g = pickGpu(s, p.gpu);
      const sizes = String(p.sizes || '').split(/[\s,;]+/).map(Number).filter((x) => x > 0 && x < 2000).slice(0, 8);
      const bits = Number(p.bits) || 4;
      // A two-cell tile has room for the short heading only (the long one stuck out of it).
      const hd = topHead(c, d.IW < 330 ? 'LLM FIT ESTIMATE' : 'LOCAL LLM · FIT ESTIMATE', g ? `${shortGpu(g.name).toUpperCase().slice(0, 22)} · ${Math.round(g.total)} GiB` : `${bits}-BIT`);
      hd.classList.add('aid-head');
      if (d.IW < 330) hd.classList.add('aid-tight');   // the short heading stays whole; the card's name gives way
      const livePx = clampF(11, 0.58 * d.fs, 18) * 1.3 + 1.7 * d.fs + clampF(5, 0.02 * d.TH, 10) + clampF(11, 0.56 * d.fs, 18) * 1.3 + 1.05 * d.fs + d.gap;
      const fits = (stacked) => {
        const box = h('div', 'aid-fits');
        const n = Math.max(1, Math.min(sizes.length, Math.floor((d.IH - headPx(d) - (stacked ? livePx : 0)) / barRowPx(d))));
        for (const b of sizes.slice(0, n)) {
          const need = needGB(b, bits);
          const tone = !g ? '' : need <= g.total - g.used ? 'ok' : need <= g.total ? 'warn' : 'hot';
          const row = add(h('div', `aid-fit ${tone}`), h('span', 'aid-fl', sizeLabel(b)));
          const track = h('div', 'aid-track');
          if (g) {
            const used = h('div', 'aid-used');
            used.style.width = `${Math.min(100, (g.used / g.total) * 100).toFixed(1)}%`;
            const want = h('div', 'aid-want');
            want.style.left = `${Math.min(100, (g.used / g.total) * 100).toFixed(1)}%`;
            want.style.width = `${Math.max(0, Math.min(100 - (g.used / g.total) * 100, (need / g.total) * 100)).toFixed(1)}%`;
            add(track, used, want);
          }
          const fv = h('span', 'aid-fv', `≈${need.toFixed(need < 10 ? 1 : 0)} GiB`);
          fv.title = 'Estimate: weights at this quantization, plus 10 % and 1 GiB for context and runtime';
          add(row, track, fv);
          add(box, row);
        }
        return box;
      };
      if (!g) {
        add(c, h('div', 'why', 'No GPU memory reading (NVIDIA cards report it). Sizes below are what each model needs.'));
        if (d.IH > d.fs * 4) add(c, fits());
        return;
      }
      const busy = g.util >= p.busyAt;
      const loaded = g.used >= Number(p.loadedAt);
      const st = busy ? ['hot', 'GPU BUSY'] : loaded ? ['warn', 'VRAM BUSY'] : ['ok', 'LOW LOAD'];
      if (d.IH < 115) {
        add(c, h('div', 'aid-state', `${st[1]} · ${g.used.toFixed(1)} GiB`));
        return;
      }
      const live = add(h('div', 'aid-live'),
        add(h('div', 'aid-state'), h('span', `aid-dot ${st[0]}${busy ? ' pulse' : ''}`), h('span', `aid-stxt ${st[0]}`, st[1])),
        add(h('div', 'aid-big'), h('span', 'n', g.used.toFixed(1)), h('span', 'u', ` / ${Math.round(g.total)} GiB`)),
        bar(g.used / g.total, g.used / g.total > 0.92 ? 'hot' : g.used / g.total > 0.8 ? 'warn' : ''),
        add(h('div', 'aid-stats'), h('span', null, `${g.util >= 0 ? Math.round(g.util) : '—'}% load`),
          g.power >= 0 ? h('span', null, `${Math.round(g.power)} W`) : null, g.temp >= 0 ? h('span', null, `${Math.round(g.temp)}°C`) : null));
      const hist = history(g.id ? `gpu:${g.id}` : 'm:gpu').slice(-60);
      const wide = d.IW > d.IH * 1.9 && d.IW > d.fs * 17;
      if (wide) {
        if (hist.length > 1 && d.IH > d.fs * 6.5) add(live, add(h('div', 'chart aid-spark'), spark(hist, 'gpu', 100, true)));
        add(c, add(h('div', 'aid-split'), live, fits()));
      } else {
        add(c, live);
        if (d.IH - headPx(d) - livePx >= 2 * barRowPx(d)) add(c, fits(true));
        else if (hist.length > 1 && d.IH > d.fs * 7) add(c, add(h('div', 'chart aid-spark'), spark(hist, 'gpu', 100, true)));
      }
    },
  });

  // ------------------------------------------------------------ token counter
  function parseWindows(text) {
    return lines(text, 8).map((l) => {
      const m = /^(.+?)\s*[=:]\s*([\d.]+)\s*([kKmM]?)\s*$/.exec(l);
      if (!m) return null;
      const n = Number(m[2]) * ({ k: 1e3, K: 1e3, m: 1e6, M: 1e6 }[m[3]] || 1);
      return n > 0 ? { name: m[1].trim().slice(0, 30), tokens: n } : null;
    }).filter(Boolean);
  }
  const plural = (n, w) => `${K.numberText(n)} ${w}${n === 1 ? '' : 's'}`;
  const tokenStats = (text, cpt) => {
    const t = String(text || '');
    return { chars: t.length, words: (t.match(/\S+/g) || []).length, lines: t ? t.split('\n').length : 0, tokens: Math.ceil(t.length / Math.max(1, cpt || 4)) };
  };

  W.define({
    id: 'ai-tokens', name: 'Token estimate', category: 'ai', icon: 'fa-solid fa-ruler-horizontal',
    desc: 'An estimate of how many tokens a text is, from its length (about 4 characters each), and how much of each model’s context it fills. Reads the clipboard on a tap.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'text', label: 'Text to measure (or tap Clipboard on the tile)', type: 'textarea', default: '' },
      { key: 'windows', label: 'Context windows: name = size (k or M), one per line', type: 'textarea',
        default: 'Claude Opus 5.5 = 1M\nClaude Haiku 4.5 = 200k\nLocal 32k = 32k\nLocal 8k = 8k' },
      { key: 'cpt', label: 'Characters per token', type: 'number', default: 4, min: 1, max: 10 },
    ],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-ai-tokens');
      const d = dims(tile);
      const st = state(`ai-tokens:${tile.id}`, { clip: null, msg: '' });
      const text = st.clip !== null ? st.clip : p.text;
      const t = tokenStats(text, p.cpt);
      const hd = topHead(c, st.clip !== null ? 'TOKEN ESTIMATE · CLIPBOARD' : 'TOKEN ESTIMATE', `≈${p.cpt} CHARS/TOKEN`);
      hd.classList.add('aid-head');
      const btns = add(h('div', 'aid-btns'), button('pill accent', 'Clipboard', async () => {
        const v = await readClip();
        if (v === null) { st.msg = 'the clipboard cannot be read here; paste into the tile’s settings'; } else { st.clip = v; st.msg = ''; }
        rerender();
      }), st.clip !== null ? button('pill', 'Clear', () => { st.clip = null; st.msg = ''; rerender(); }) : null);
      add(c, add(h('div', 'aid-tokline'), add(h('div', 'aid-big'), h('span', 'n', `≈${compact(t.tokens)}`), h('span', 'u', ' tokens')), btns));
      if (st.msg) add(c, h('div', 'why', st.msg));
      else if (d.IH > d.fs * 4.6) add(c, h('div', 'dim aid-sub', text ? [plural(t.chars, 'char'), plural(t.words, 'word'), plural(t.lines, 'line')].join(' · ') : 'Paste text in the settings, or tap Clipboard.'));
      const wins = parseWindows(p.windows);
      const subPx = st.msg || d.IH > d.fs * 4.6 ? clampF(11, 0.62 * d.fs, 18) * 2.7 + d.gap : 0;
      const room = Math.floor((d.IH - headPx(d) - 1.7 * d.fs - d.gap - subPx) / barRowPx(d));
      if (!wins.length || room < 1) return;
      const box = h('div', 'aid-fits');
      add(c, box);
      for (const w of wins.slice(0, room)) {
        const f = t.tokens / w.tokens;
        add(box, add(h('div', `aid-fit ${f > 1 ? 'hot' : f > 0.75 ? 'warn' : 'ok'}`), h('span', 'aid-fl wide', w.name),
          bar(Math.min(1, f), f > 1 ? 'hot' : f > 0.75 ? 'warn' : ''),
          h('span', 'aid-fv', f > 1 ? `${f.toFixed(1)}×` : `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`)));
      }
    },
  });

  // ----------------------------------------------------------- cost estimator
  function parsePrices(text) {
    return lines(text, 10).map((l) => {
      const m = /^(.+?)\s*[=:]\s*\$?\s*([\d.]+)\s*[/,|]\s*\$?\s*([\d.]+)\s*$/.exec(l);
      return m ? { name: m[1].trim().slice(0, 30), inP: Number(m[2]), outP: Number(m[3]) } : null;
    }).filter((x) => x && x.inP >= 0 && x.outP >= 0);
  }
  const money = (v) => (v >= 1000 ? `$${compact(v)}` : v >= 100 ? `$${Math.round(v)}` : v >= 1 ? `$${v.toFixed(2)}` : v >= 0.01 ? `$${v.toFixed(3)}` : v > 0 ? `$${v.toPrecision(2)}` : '$0');
  const PERIOD = { request: [1 / 1, 'PER REQUEST'], day: [1, 'PER DAY'], month: [30, 'PER MONTH'] };

  W.define({
    id: 'ai-cost', name: 'LLM cost', category: 'ai', icon: 'fa-solid fa-coins',
    desc: 'What a workload costs per request, day or month on each model, from a price table you can edit.',
    size: { min: [3, 2], def: [5, 3], max: [10, 6] },
    props: [
      { key: 'prices', label: 'Prices in $ per million tokens: name = input / output. Editable defaults (list prices, Nov 2026); check current prices.', type: 'textarea',
        default: 'Claude Opus 5.5 = 4 / 20\nClaude Sonnet 5.5 = 2 / 10\nClaude Haiku 5.5 = 0.10 / 0.50\nLocal model = 0 / 0' },
      { key: 'inTok', label: 'Input tokens per request', type: 'number', default: 20000, min: 0, max: 2000000 },
      { key: 'outTok', label: 'Output tokens per request', type: 'number', default: 2000, min: 0, max: 200000 },
      { key: 'perDay', label: 'Requests per day', type: 'number', default: 200, min: 0, max: 10000000 },
      { key: 'cached', label: 'Input read from cache (%, billed at a tenth)', type: 'number', default: 0, min: 0, max: 100 },
      { key: 'period', label: 'Show cost', type: 'select', default: 'month', options: [['request', 'Per request'], ['day', 'Per day'], ['month', 'Per month (30 days)']] },
    ],
    render(c, { props: p, tile, act, preview }) {
      c.classList.add('w-ai-cost');
      const d = dims(tile);
      const save = saver(preview, act);
      const rows = parsePrices(p.prices);
      const per = PERIOD[p.period] ? p.period : 'month';
      const cacheF = Math.max(0, Math.min(100, Number(p.cached) || 0)) / 100;
      const reqCost = (r) => (p.inTok * (1 - cacheF) * r.inP + p.inTok * cacheF * r.inP * 0.1 + p.outTok * r.outP) / 1e6;
      const mult = per === 'request' ? 1 : p.perDay * PERIOD[per][0];
      add(c, head(`LLM COST · ${PERIOD[per][1]}`, `${compact(p.inTok)} IN · ${compact(p.outTok)} OUT${per === 'request' ? '' : ` · ${compact(p.perDay)}/DAY`}`));
      if (!rows.length) return none(c, 'no prices', 'add lines like “Model = 3 / 15” in the settings');
      const costs = rows.map((r) => ({ ...r, v: reqCost(r) * mult })).sort((a, b) => b.v - a.v);
      const max = Math.max(...costs.map((x) => x.v), 1e-9);
      const showPills = d.IH > d.fs * 5.2 && d.IW > d.fs * 14;
      const n = Math.max(1, Math.min(costs.length, Math.floor((d.IH / d.fs - 1.5 - (showPills ? 2.2 : 0)) / 1.6)));
      const box = add(h('div', 'aid-costs'));
      for (const r of costs.slice(0, n)) {
        add(box, add(h('div', 'aid-cost'), h('span', 'aid-cn', r.name), bar(r.v / max), h('span', 'aid-cv', money(r.v))));
      }
      add(c, box);
      if (showPills) {
        add(c, add(h('div', 'btns aid-pills'), ...Object.keys(PERIOD).map((k) => button(`pill${k === per ? ' accent' : ''}`, k === 'request' ? 'Request' : k === 'day' ? 'Day' : 'Month', () => save({ period: k }))),
          h('span', 'dim aid-note', 'editable prices')));
      }
    },
  });

  // ---------------------------------------------------------- prompt library
  const DEFAULT_PROMPTS = [
    'Review | Review this diff for correctness bugs, edge cases and missing tests. List issues by severity, most serious first.',
    'Explain | Explain what this code does step by step, then point out anything surprising or risky.',
    'Tests | Write focused unit tests for this function, covering edge cases and failure paths. Use the project’s test style.',
    'Commit | Write a conventional commit message for the staged changes: a short subject line, then why the change was made.',
    'Refactor | Refactor this for readability without changing behaviour. Keep the public API and explain each change briefly.',
    'Debug | Here is an error and the code around it. List the likely causes, most likely first, and how to confirm each one.',
  ].join('\n');
  function parsePrompts(text) {
    return lines(text, 24).map((l) => {
      const i = l.indexOf('|');
      return i > 0 ? { title: l.slice(0, i).trim().slice(0, 30), text: l.slice(i + 1).trim().replace(/\\n/g, '\n') } : { title: l.slice(0, 24), text: l };
    }).filter((x) => x.text);
  }

  W.define({
    id: 'ai-prompts', name: 'Prompt library', category: 'ai', icon: 'fa-solid fa-book-bookmark',
    desc: 'Your prompt snippets as buttons: tap one to copy it, ready to paste into Claude Code, Codex or a chat.',
    size: { min: [2, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'items', label: 'One per line: Title | prompt (write \\n for a new line)', type: 'textarea', default: DEFAULT_PROMPTS },
      { key: 'columns', label: 'Columns (0 = fit)', type: 'number', default: 0, min: 0, max: 8 },
    ],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-ai-prompts');
      const d = dims(tile);
      const st = state(`ai-prompts:${tile.id}`, { copied: -1, at: 0, show: -1 });
      const items = parsePrompts(p.items);
      if (!items.length) { add(c, head('PROMPTS')); return none(c, 'no prompts', 'add lines like “Review | Review this diff…” in the settings'); }
      if (st.show >= 0 && items[st.show]) {
        const it = items[st.show];
        add(c, head(`${it.title.toUpperCase()} · COPY BY HAND`, ''));
        add(c, h('div', 'aid-ptext', it.text));
        add(c, add(h('div', 'btns'), button('pill', 'Close', () => { st.show = -1; rerender(); })));
        return;
      }
      const recent = st.copied >= 0 && Date.now() - st.at < 2500;
      const showHead = d.IH > d.fs * 4;
      if (showHead) add(c, head('PROMPTS', recent ? 'COPIED' : 'TAP TO COPY'));
      const cols = p.columns > 0 ? p.columns : Math.max(1, Math.min(items.length, Math.floor(d.IW / (d.fs * 7))));
      const rowsFit = Math.max(1, Math.floor((d.IH / d.fs - (showHead ? 1.5 : 0)) / 2.4));
      const rows = Math.min(Math.ceil(items.length / cols), rowsFit);
      const grid = h('div', 'aid-pgrid');
      add(c, grid);
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
      const tall = (d.IH / d.fs - 1.5) / rows >= 3.6;
      items.slice(0, cols * rows).forEach((it, i) => {
        const done = recent && st.copied === i;
        add(grid, add(button(`aid-prompt${done ? ' done' : ''}`, null, async () => {
          const ok = await copyText(it.text);
          if (ok) { st.copied = i; st.at = Date.now(); setTimeout(rerender, 2600); } else { st.show = i; }
          rerender();
        }), add(h('div', 'aid-ptitle'), h('i', done ? 'fa-solid fa-check' : 'fa-regular fa-copy'), h('span', null, done ? 'Copied' : it.title)),
        tall ? h('div', 'aid-pbody', it.text) : null));
      });
    },
  });

  // Pure helpers, for tests.
  W.registry['ai-tokens'].tokenStats = tokenStats;
  W.registry['ai-tokens'].parseWindows = parseWindows;
  W.registry['ai-cost'].parsePrices = parsePrices;
  W.registry['ai-local-llm'].needGB = needGB;
  W.registry['ai-prompts'].parsePrompts = parsePrompts;
})(typeof window !== 'undefined' ? window : globalThis);
