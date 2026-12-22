// Xenon-Edge widgets (widgets-dev2). SPDX-License-Identifier: GPL-3.0-or-later
//
// More of the software engineering category: Stack Overflow questions for a
// tag, an uptime board for a few addresses, a regex tester, a semver range
// checker against a package's real versions, a colour converter, an ID
// generator, an HTTP status code reference and Docker Hub image tags. Web
// data comes through the dev2_* feeds (feeds-aidev2.js), keyless. Previews
// show sample data marked SAMPLE until the real answer arrives.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, button, none, head, state } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'dev')) W.CATEGORIES.push({ id: 'dev', label: 'Software engineering', icon: 'fa-solid fa-code' });

  // ================================================================ helpers

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function dims(tile) {
    const px = tile && tile.px;
    const TW = px && px.width > 0 ? px.width : ((tile && tile.w) || 4) * 157.6 - 14;
    const TH = px && px.height > 0 ? px.height : ((tile && tile.h) || 2) * 115 - 14;
    const m = Math.min(TW, TH);
    const pad = Math.min(22, 0.18 * m);
    const gap = clamp(0.03 * m, 4, 14);
    return { TW, TH, pad, gap, IW: TW - 2 * pad, IH: TH - 2 * pad, ratio: TW / TH };
  }
  const headPx = (d) => 15 * 1.35 + d.gap;
  const rowsFit = (px, minPx) => Math.max(1, Math.floor(px / minPx));
  function top(c, kicker, meta, sample, metaCls, extraEl) {
    const e = head(kicker, null);
    e.append(add(h('span', 'd2-hr'), sample ? h('span', 'd2-sample', 'SAMPLE') : null,
      meta ? h('span', `meta${metaCls ? ` ${metaCls}` : ''}`, meta) : null, extraEl || null));
    c.append(e);
    return e;
  }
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
  const opener = (ctx) => (url) => { if (!ctx.preview && /^https?:\/\//.test(url || '')) ctx.act('launch', { kind: 'url', target: url, browser: '' }); };
  function persisted(ctx, key) {
    const st = state(`d2-over:${key}:${ctx.tile ? ctx.tile.id : ''}`, { over: {}, at: 0 });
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
  function list(cls, n) {
    const l = h('div', `d2-list${cls ? ` ${cls}` : ''}`);
    l.style.setProperty('--n', String(Math.max(1, n)));
    return l;
  }
  function compact(n) {
    if (!(n >= 0)) return '—';
    if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
    return String(Math.round(n));
  }
  const ago = (t) => { const ms = typeof t === 'number' ? t : Date.parse(t); return ms > 0 ? K.agoText(ms) : '—'; };
  async function copyText(text) {
    try {
      const nav = root.navigator;
      if (nav && nav.clipboard && nav.clipboard.writeText) { await nav.clipboard.writeText(text); return true; }
    } catch { /* not allowed here */ }
    return false;
  }
  async function readClip() {
    try {
      const nav = root.navigator;
      if (nav && nav.clipboard && nav.clipboard.readText) return await nav.clipboard.readText();
    } catch { /* not allowed here */ }
    return null;
  }
  // A row that copies its value on a tap and says so for two seconds.
  function copier(st, rerender) {
    return (key, text) => async () => {
      const ok = await copyText(text);
      st.copied = ok ? key : `!${key}`;
      st.copiedAt = Date.now();
      if (rerender) { rerender(); setTimeout(rerender, 2100); }
    };
  }
  const copiedNow = (st, key) => (Date.now() - (st.copiedAt || 0) < 2000 ? (st.copied === key ? 'ok' : st.copied === `!${key}` ? 'no' : '') : '');

  // ========================================================= Stack Overflow

  const SO_SAMPLE = () => {
    const now = Date.now();
    const q = (title, score, answers, accepted, views, tags, mins) => ({ title, score, answers, accepted, answered: accepted || score > 0 && answers > 0, views, tags, at: now - mins * 60000, closed: false, url: 'https://stackoverflow.com/questions/tagged/javascript' });
    return {
      tag: 'javascript', items: [
        q('Why does Array.prototype.sort mutate the array while toSorted does not?', 4, 2, true, 186, ['javascript', 'arrays'], 6),
        q('Fetch inside a Web Worker never resolves after the page is restored from bfcache', 1, 0, false, 41, ['javascript', 'web-worker', 'fetch-api'], 14),
        q('Temporal.PlainDate difference returns months instead of days', 2, 1, false, 77, ['javascript', 'temporal'], 22),
        q('How to cancel an async iterator cleanly with AbortSignal?', 7, 3, true, 412, ['javascript', 'async-await'], 35),
        q('Event delegation misses clicks on SVG <use> elements', 0, 0, false, 19, ['javascript', 'svg', 'dom-events'], 48),
        q('structuredClone loses class prototypes; best way to rehydrate?', 3, 1, true, 230, ['javascript', 'serialization'], 63),
        q('Import attributes with JSON modules fail in the bundler but work in Node', 1, 1, false, 58, ['javascript', 'node.js', 'esm'], 81),
        q('Intl.NumberFormat compact notation rounds 1,050 to 1.1K; can I keep one decimal?', 5, 2, true, 301, ['javascript', 'intl'], 96),
        q('Why is my Map iteration order different after deleting and re-adding a key?', 2, 1, true, 144, ['javascript', 'dictionary'], 120),
        q('Debounce with requestIdleCallback starves on a busy main thread', 0, 0, false, 12, ['javascript', 'performance'], 141),
      ],
    };
  };

  W.define({
    id: 'dev-so', rows: '.d2-list', name: 'Stack Overflow', category: 'dev', icon: 'fa-brands fa-stack-overflow',
    desc: 'Newest, unanswered or hot Stack Overflow questions for a tag, with votes and answers. Tap one to open it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'tag', label: 'Tag', type: 'text', default: 'javascript' },
      { key: 'sort', label: 'Questions', type: 'select', default: 'newest', options: [['newest', 'Newest'], ['unanswered', 'Without answers'], ['hot', 'Hot'], ['week', 'Top this week'], ['votes', 'Most votes ever']] },
      { key: 'count', label: 'Questions at most', type: 'number', default: 10, min: 1, max: 20 },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-dev-so');
      const d = dims(tile);
      const open = opener(ctx);
      const tag = String(p.tag || '').trim().toLowerCase() || 'javascript';
      withData(c, ctx, 'dev2_so', { tag, sort: p.sort, count: p.count }, SO_SAMPLE, (f, sample) => {
        const items = (f.items || []).slice(0, p.count);
        top(c, `[${tag}]`.toUpperCase(), { newest: 'NEWEST', unanswered: 'NO ANSWERS YET', hot: 'HOT', week: 'TOP THIS WEEK', votes: 'MOST VOTES' }[p.sort] || 'NEWEST', sample);
        if (!items.length) return none(c, 'No questions', 'nothing for this tag right now');
        const avail = d.IH - headPx(d);
        const cols = d.IW > 1500 && items.length > 6 ? 2 : 1;
        const per = Math.min(Math.ceil(items.length / cols), rowsFit(avail, 34));
        const tall = avail / per >= 70;
        const colW = (d.IW - (cols - 1) * 36) / cols;
        const wrap = h('div', `d2-so-cols${cols > 1 ? ' two' : ''}`);
        for (let ci = 0; ci < cols; ci++) {
          const part = items.slice(ci * per, ci * per + per);
          if (!part.length) break;
          const l = list(`d2-so-list${tall ? ' tall' : ''}`, per);
          for (const q of part) {
            const ans = q.accepted ? 'acc' : q.answers > 0 ? 'has' : 'zero';
            add(l, add(button('d2-row d2-tap', null, () => open(q.url)),
              add(h('span', `d2-so-score${q.score > 0 ? ' up' : q.score < 0 ? ' down' : ''}`), h('b', null, String(q.score)), tall ? h('small', null, 'votes') : null),
              add(h('span', `d2-so-ans ${ans}`), q.accepted ? h('i', 'fa-solid fa-check') : null, h('b', null, String(q.answers)), tall ? h('small', null, q.answers === 1 ? 'answer' : 'answers') : null),
              add(h('span', 'd2-so-main'), h('span', 'd2-so-t', q.title),
                tall && q.tags && q.tags.length ? add(h('span', 'd2-so-tags'), ...q.tags.filter((t) => t !== tag).slice(0, 4).map((t) => h('span', 'd2-tag', t))) : null),
              colW > 560 ? h('span', 'd2-num dim d2-so-v', `${compact(q.views)} views`) : null,
              h('span', 'd2-num dim d2-so-age', ago(q.at))));
          }
          add(wrap, l);
        }
        add(c, wrap);
      }, 4, 'Questions not available');
    },
  });

  // ============================================================ uptime board

  function parseTargets(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10).map((l) => {
      const i = l.indexOf('|');
      const url = (i > 0 ? l.slice(i + 1) : l).trim();
      let norm = url, label = (i > 0 ? l.slice(0, i) : '').trim();
      try { const u = new URL(url); norm = u.toString(); if (!label) label = u.host; } catch { if (!label) label = url; }
      return { label: label.slice(0, 28), url, norm };
    });
  }
  const UP_DEFAULT = 'GitHub | https://github.com\nnpm registry | https://registry.npmjs.org\nPyPI | https://pypi.org\nDocker Hub | https://hub.docker.com';
  const UP_SAMPLE = (targets) => () => {
    const ms = [135, 34, 88, 212, 61, 140, 95, 180, 70, 120];
    return {
      items: targets.map((t, i) => (/localhost|127\.0\.0\.1/.test(t.url) && i % 2
        ? { url: t.norm, status: 0, ms: -1, up: false, error: 'connection refused' }
        : { url: t.norm, status: 200, ms: ms[i % ms.length], up: true })),
      sampleHist: true,
    };
  };

  W.define({
    id: 'dev-uptime', name: 'Uptime board', category: 'dev', icon: 'fa-solid fa-heart-pulse',
    desc: 'A few web addresses checked every minute: up or down, the HTTP status and how fast they answer, with a latency trend.',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'urls', label: 'One per line: Name | https://address (http only for localhost)', type: 'textarea', default: UP_DEFAULT },
      { key: 'expected', label: 'Healthy HTTP responses (e.g. 200-299,301,302)', type: 'text', default: '200-399' },
      { key: 'slow', label: 'Counts as slow above (ms)', type: 'number', default: 800, min: 50, max: 10000 },
    ],
    parseTargets,
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-dev-uptime');
      const d = dims(tile);
      const open = opener(ctx);
      const targets = parseTargets(p.urls);
      if (!targets.length) { top(c, 'UPTIME'); return none(c, 'No addresses', 'add lines like “Site | https://example.com”'); }
      const st = state(`d2-up:${tile.id}`, { hist: {}, last: 0 });
      withData(c, ctx, 'dev2_http', { expected: p.expected, urls: targets.map((t) => t.url).join('\n') }, UP_SAMPLE(targets), (f, sample) => {
        const byUrl = new Map((f.items || []).map((x) => [x.url, x]));
        if (!sample && f.at && f.at !== st.last) {
          st.last = f.at;
          for (const x of f.items || []) {
            const a = st.hist[x.url] || (st.hist[x.url] = []);
            a.push({ ms: x.up ? x.ms : -1, up: !!x.up });
            while (a.length > 60) a.shift();
          }
        }
        const rows = targets.map((t) => ({ t, r: byUrl.get(t.norm) || null }));
        const down = rows.filter((x) => !x.r || !x.r.up).length;
        top(c, 'UPTIME', down ? `${down} DOWN` : 'ALL UP', sample, down ? 'd2-hotm' : 'd2-okm');
        const avail = d.IH - headPx(d);
        let cols = 1, best = Infinity;
        for (let k = 1; k <= rows.length; k++) {
          const rr = Math.ceil(rows.length / k);
          const sc = Math.abs(Math.log((d.IW / k) / (avail / rr) / 2.6)) + (k * rr - rows.length) * 0.5 + (d.IW / k < 200 ? 2 : 0);
          if (sc < best) { best = sc; cols = k; }
        }
        const rr = Math.ceil(rows.length / cols);
        const cellH = avail / rr, cellW = d.IW / cols;
        const grid = h('div', 'd2-up-grid');
        grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        grid.style.gridTemplateRows = `repeat(${rr}, minmax(0, 1fr))`;
        for (const { t, r } of rows) {
          const up = r && r.up;
          const slow = up && r.ms > p.slow;
          const tone = !r ? 'off' : !up ? 'hot' : slow ? 'warn' : 'ok';
          let hist = (st.hist[t.norm] || []);
          if (sample) hist = Array.from({ length: 30 }, (_, i) => ({ ms: up ? Math.round(r.ms * (0.8 + 0.4 * Math.abs(Math.sin(i * 1.7 + t.label.length)))) : -1, up }));
          const okN = hist.filter((x) => x.up).length;
          const cell = button(`d2-up-cell ${tone}`, null, () => open(t.url));
          add(cell, add(h('div', 'd2-up-top'), h('span', `d2-dot ${tone}`), h('span', 'd2-up-name', t.label),
            r && r.status ? h('span', `d2-up-code ${tone}`, String(r.status)) : null));
          const big = add(h('div', 'd2-up-big'),
            add(h('span', 'd2-up-ms'), h('span', null, !r ? '—' : up ? String(r.ms) : 'down'), up ? h('span', 'd2-unit', 'ms') : null),
            cellW > 170 && cellH > 84 ? h('span', 'd2-up-sub', !r ? 'not checked' : !up ? (r.error || `HTTP ${r.status}`) : hist.length ? `${Math.round((100 * okN) / hist.length)}% up · ${hist.length} check${hist.length === 1 ? '' : 's'}` : t.url.replace(/^https?:\/\//, '').replace(/\/$/, '')) : null);
          add(cell, big);
          if (cellH > 120 && hist.length > 1) {
            const ms = hist.map((x) => (x.up ? x.ms : 0));
            add(cell, add(h('div', 'd2-up-spark'), K.spark(ms, tone === 'ok' ? '' : 'gpu', Math.max(100, p.slow / 2), true)));
          }
          add(grid, cell);
        }
        add(c, grid);
      }, 3, 'Checks not available');
    },
  });

  // ============================================================ regex tester

  // Nested quantifiers like (a+)+ can take exponential time; the panel draws
  // every second, so such patterns are refused rather than run.
  const RISKY = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d+,?\d*\})/;
  function runRegex(pattern, flags, text) {
    const fl = String(flags || '').replace(/[^dgimsuyv]/g, '');
    if (!pattern) return { error: 'write a pattern in the settings' };
    if (RISKY.test(pattern)) return { error: 'nested repetition like (a+)+ can hang; simplify the pattern' };
    let re;
    try { re = new RegExp(pattern, fl.includes('g') ? fl : `${fl}g`); } catch (err) { return { error: String(err.message || 'not a valid pattern').replace(/^Invalid regular expression: /, '') }; }
    const out = [];
    const t = String(text || '').slice(0, 4000);
    let m;
    while ((m = re.exec(t)) && out.length < 300) {
      out.push({ i: m.index, s: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : null });
      if (m[0] === '') re.lastIndex++;
      if (!fl.includes('g')) break;
    }
    return { matches: out, flags: fl, text: t };
  }
  const RX_TEXT = 'Release 2.4.0 shipped on 2026-12-11.\nHotfix 2.4.1 followed on 2026-12-14.\nNext review: 2027-01-05 (planning).\nContact: build-bot@example.com';

  W.define({
    id: 'dev-regex', rows: '.d2-list', name: 'Regex tester', category: 'dev', icon: 'fa-solid fa-asterisk',
    desc: 'A regular expression run over sample text, every match highlighted and its groups listed. Tests the clipboard on a tap.',
    size: { min: [4, 2], def: [7, 3], max: [16, 6] },
    props: [
      { key: 'pattern', label: 'Pattern (without slashes)', type: 'text', default: '(\\d{4})-(\\d{2})-(\\d{2})' },
      { key: 'flags', label: 'Flags (g, i, m, s, u, y)', type: 'text', default: 'g' },
      { key: 'text', label: 'Text to test', type: 'textarea', default: RX_TEXT },
    ],
    runRegex,
    render(c, ctx) {
      const { props: p, tile, rerender, preview } = ctx;
      c.classList.add('w-dev-regex');
      const d = dims(tile);
      const st = state(`d2-rx:${tile.id}`, { clip: null, msg: '' });
      const text = st.clip !== null ? st.clip : p.text;
      const key = JSON.stringify([p.pattern, p.flags, text]);
      if (st.key !== key) { st.key = key; st.res = runRegex(p.pattern, p.flags, text); }
      const r = st.res;
      const clipBtn = button(`d2-hbtn${st.clip !== null ? ' on' : ''}`, null, async () => {
        if (preview) return;
        if (st.clip !== null) { st.clip = null; st.msg = ''; } else {
          const v = await readClip();
          if (v === null) st.msg = 'the clipboard cannot be read here'; else { st.clip = v; st.msg = ''; }
        }
        if (rerender) rerender();
      });
      add(clipBtn, h('i', st.clip !== null ? 'fa-solid fa-xmark' : 'fa-regular fa-clipboard'), d.IW > 520 ? h('span', null, st.clip !== null ? 'Sample' : 'Clipboard') : null);
      top(c, 'REGEX', r.error ? 'ERROR' : `${r.matches.length}${r.matches.length >= 300 ? '+' : ''} MATCH${r.matches.length === 1 ? '' : 'ES'}`, false, r.error ? 'd2-hotm' : r.matches.length ? 'd2-okm' : '', clipBtn);
      add(c, add(h('div', `d2-rx-pat${r.error ? ' bad' : ''}`), h('span', 'd2-rx-sl', '/'), h('span', 'd2-rx-p', p.pattern || ' '), h('span', 'd2-rx-sl', `/${r.flags || String(p.flags || '')}`)));
      if (st.msg) add(c, h('div', 'd2-rx-msg', st.msg));
      if (r.error) return none(c, 'Pattern does not run', r.error);
      const side = d.IW > 760 && d.ratio > 2;
      const body = h('div', `d2-rx-body${side ? ' side' : ''}`);
      const box = h('div', 'd2-rx-text');
      let at = 0;
      r.matches.forEach((m, k) => {
        if (m.i > at) box.append(r.text.slice(at, m.i));
        add(box, h('mark', `d2-rx-m m${k % 2}`, m.s || '·'));
        at = m.i + m.s.length;
      });
      if (at < r.text.length) box.append(r.text.slice(at));
      if (!r.text) add(box, h('span', 'dim', 'No text: add some in the settings or tap Clipboard.'));
      add(body, box);
      if (side) {
        const avail = d.IH - headPx(d) - 40;
        const n = Math.max(1, Math.min(r.matches.length || 1, rowsFit(avail, 30)));
        const l = list('d2-rx-list', n);
        if (!r.matches.length) add(l, add(h('div', 'd2-row'), h('span', 'dim', 'No match in this text')));
        r.matches.slice(0, n).forEach((m, k) => {
          const named = m.named ? Object.entries(m.named) : null;
          const g = named && named.length ? named.map(([nm, v]) => [nm, v]) : m.groups.map((v, j) => [`$${j + 1}`, v]);
          add(l, add(h('div', 'd2-row'), h('span', 'd2-rx-k', String(k + 1)), h('span', `d2-rx-ms m${k % 2}`, m.s || '(empty)'),
            add(h('span', 'd2-rx-gs'), ...g.slice(0, 4).map(([nm, v]) => add(h('span', 'd2-rx-g'), h('i', null, nm), h('span', null, v === undefined ? '∅' : v || '""'))))));
        });
        add(body, l);
      }
      add(c, body);
    },
  });

  // ======================================================== semver checker

  function parseVer(v) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(v || '').trim());
    return m ? { maj: +m[1], min: +m[2], pat: +m[3], pre: m[4] ? m[4].split('.') : [] } : null;
  }
  function cmpPre(a, b) {
    if (!a.length && !b.length) return 0;
    if (!a.length) return 1;
    if (!b.length) return -1;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] === undefined) return -1;
      if (b[i] === undefined) return 1;
      const na = /^\d+$/.test(a[i]), nb = /^\d+$/.test(b[i]);
      if (na && nb) { const x = +a[i] - +b[i]; if (x) return x < 0 ? -1 : 1; } else if (na) return -1; else if (nb) return 1;
      else if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
  }
  function cmpVer(a, b) { return a.maj - b.maj || a.min - b.min || a.pat - b.pat || cmpPre(a.pre, b.pre); }
  const V = (maj, min, pat, pre) => ({ maj, min, pat, pre: pre || [] });
  // A partial version: 1, 1.2, 1.2.3, with x or * for any part.
  function partial(s) {
    const m = /^v?(\d+|[xX*])?(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
    if (!m) return null;
    const n = (x) => (x === undefined || /^[xX*]$/.test(x) ? null : +x);
    const maj = n(m[1]), min = maj === null ? null : n(m[2]), pat = min === null ? null : n(m[3]);
    return { maj, min, pat, pre: m[4] && pat !== null ? m[4].split('.') : [] };
  }
  // One comparator token into plain [op, version] pairs.
  function desugar(tok) {
    const m = /^(\^|~>?|>=|<=|>|<|=)?\s*(.*)$/.exec(tok);
    const op = m[1] || '';
    const p = partial(m[2]);
    if (!p) throw new Error(`“${tok}” is not a version range`);
    const { maj, min, pat, pre } = p;
    const lo = V(maj || 0, min || 0, pat || 0, pre);
    if (maj === null) return op === '<' || op === '>' ? [['<', V(0, 0, 0, ['0'])]] : [];
    if (op === '^') {
      if (maj > 0 || min === null) return [['>=', lo], ['<', V(maj + 1, 0, 0, ['0'])]];
      if (min > 0 || pat === null) return [['>=', lo], ['<', V(0, min + 1, 0, ['0'])]];
      return [['>=', lo], ['<', V(0, 0, pat + 1, ['0'])]];
    }
    if (op === '~' || op === '~>') return min === null ? [['>=', lo], ['<', V(maj + 1, 0, 0, ['0'])]] : [['>=', lo], ['<', V(maj, min + 1, 0, ['0'])]];
    if (op === '>') return min === null ? [['>=', V(maj + 1, 0, 0)]] : pat === null ? [['>=', V(maj, min + 1, 0)]] : [['>', lo]];
    if (op === '>=') return [['>=', lo]];
    if (op === '<') return [['<', min === null || pat === null ? V(maj, min || 0, 0, ['0']) : lo]];
    if (op === '<=') return min === null ? [['<', V(maj + 1, 0, 0, ['0'])]] : pat === null ? [['<', V(maj, min + 1, 0, ['0'])]] : [['<=', lo]];
    if (min === null) return [['>=', lo], ['<', V(maj + 1, 0, 0, ['0'])]];
    if (pat === null) return [['>=', lo], ['<', V(maj, min + 1, 0, ['0'])]];
    return [['=', lo]];
  }
  function parseRange(range) {
    const text = String(range || '').trim();
    return (text ? text.split('||') : ['*']).map((part) => {
      const s = part.trim().replace(/(>=|<=|>|<|=|\^|~>?)\s+/g, '$1');
      const hy = /^(\S+)\s+-\s+(\S+)$/.exec(s);
      if (hy) {
        const a = partial(hy[1]), b = partial(hy[2]);
        if (!a || !b) throw new Error(`“${part.trim()}” is not a version range`);
        const lo = a.maj === null ? [] : [['>=', V(a.maj, a.min || 0, a.pat || 0, a.pre)]];
        const hi = b.maj === null ? [] : b.min === null ? [['<', V(b.maj + 1, 0, 0, ['0'])]] : b.pat === null ? [['<', V(b.maj, b.min + 1, 0, ['0'])]] : [['<=', V(b.maj, b.min, b.pat, b.pre)]];
        return [...lo, ...hi];
      }
      return s.split(/\s+/).filter(Boolean).flatMap(desugar);
    });
  }
  function testSet(set, v, pre) {
    for (const [op, c] of set) {
      const x = cmpVer(v, c);
      if (!((op === '=' && x === 0) || (op === '>=' && x >= 0) || (op === '>' && x > 0) || (op === '<=' && x <= 0) || (op === '<' && x < 0))) return false;
    }
    if (v.pre.length && !pre) return set.some(([, c]) => c.pre.length && c.maj === v.maj && c.min === v.min && c.pat === v.pat);
    return true;
  }
  function satisfies(version, range, pre) {
    const v = typeof version === 'string' ? parseVer(version) : version;
    if (!v) return false;
    return parseRange(range).some((set) => testSet(set, v, pre));
  }
  const vText = (v) => `${v.maj}.${v.min}.${v.pat}${v.pre.length ? `-${v.pre.join('.')}` : ''}`;
  const OPW = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '=': '=' };
  function rangeWords(range) {
    return parseRange(range).map((set) => (set.length ? set.map(([op, v]) => `${OPW[op]} ${vText(v).replace(/-0$/, '')}`).join('  ') : 'any version')).join('   or   ');
  }
  const SEMVER_SAMPLE = () => {
    const vs = [];
    const hist = { 15: [6, 2], 16: [14, 0], 17: [0, 2], 18: [3, 1], 19: [3, 1] };
    for (const [maj, [lastMin, lastPat]] of Object.entries(hist)) {
      for (let mi = 0; mi <= lastMin; mi++) for (let pa = 0; pa <= (mi === lastMin ? lastPat : 2); pa++) vs.push(`${maj}.${mi}.${pa}`);
    }
    return { name: 'react', tags: { latest: '19.3.1', next: '19.4.0-canary-3f1c2e-20261210' }, versions: [...vs, '19.4.0-canary-3f1c2e-20261210'] };
  };

  W.define({
    id: 'dev-semver', name: 'Semver range', category: 'dev', icon: 'fa-solid fa-code-compare',
    desc: 'What a version range like ^18.2.0 allows, checked against an npm package’s real versions: the newest match and the latest release.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      { key: 'range', label: 'Range', type: 'text', default: '^18.2.0' },
      { key: 'pkg', label: 'npm package (empty to use the versions below)', type: 'text', default: 'react' },
      { key: 'versions', label: 'Versions to check when no package is set', type: 'textarea', default: '1.0.0\n1.2.3\n1.4.0\n2.0.0-beta.1\n2.0.0\n2.1.5' },
      { key: 'pre', label: 'Include pre-releases', type: 'bool', default: false },
    ],
    satisfies, parseRange, rangeWords,
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-dev-semver');
      const d = dims(tile);
      const pkg = String(p.pkg || '').trim().toLowerCase();
      const draw = (f, sample) => {
        let sets;
        try { sets = parseRange(p.range); } catch (err) { top(c, 'SEMVER', pkg ? pkg.toUpperCase() : 'RANGE', sample); return none(c, 'Not a range', err.message); }
        const all = (f.versions || []).map(parseVer).filter(Boolean).filter((v) => p.pre || !v.pre.length || sets.some((set) => set.some(([, x]) => x.pre.length && x.pre[0] !== '0'))).sort(cmpVer);
        const ok = all.filter((v) => sets.some((set) => testSet(set, v, !!p.pre)));
        const max = ok[ok.length - 1] || null;
        const latest = f.tags && f.tags.latest ? parseVer(f.tags.latest) : null;
        const latestIn = latest ? sets.some((set) => testSet(set, latest, !!p.pre)) : false;
        top(c, pkg ? `SEMVER · ${pkg}`.toUpperCase() : 'SEMVER', `${ok.length} OF ${all.length} MATCH`, sample, ok.length ? 'd2-okm' : 'd2-hotm');
        const hero = add(h('div', 'd2-sv-hero'),
          add(h('div', 'd2-sv-line'), h('span', 'd2-sv-range', String(p.range || '*')), h('i', 'fa-solid fa-arrow-right d2-sv-arrow'),
            h('span', `d2-sv-res${max ? '' : ' none'}`, max ? vText(max) : 'nothing')),
          d.IH > 170 ? h('div', 'd2-sv-words', rangeWords(p.range)) : null);
        add(c, hero);
        if (latest && d.IH > 150) {
          add(c, add(h('div', `d2-sv-latest ${latestIn ? 'in' : 'out'}`), h('i', latestIn ? 'fa-solid fa-circle-check' : 'fa-solid fa-circle-exclamation'),
            h('span', null, `latest ${vText(latest)}`), h('span', 'dim', latestIn ? 'is in range' : `is outside this range${cmpVer(latest, max || V(0, 0, 0)) > 0 ? ' (a newer major?)' : ''}`)));
        }
        const heroPx = clamp(Math.min(0.15 * d.TH, 0.054 * d.TW), 18, 52) * 1.15 + (d.IH > 170 ? clamp(Math.min(0.054 * d.TH, 0.022 * d.TW), 12, 19) * 1.3 + 5 : 0);
        const room = d.IH - headPx(d) - heroPx - (latest && d.IH > 150 ? 26 + d.gap : 0) - d.gap;
        if (room > 34 && all.length) {
          // As many recent versions as fill the room, in rows about 40 px tall.
          const maxCols = Math.max(1, Math.floor(d.IW / 92));
          const rowsN = Math.max(1, Math.floor((room + 5) / 41));
          // A window of versions around the newest match, so it is always in view.
          const win = maxCols * rowsN;
          const at = max ? all.indexOf(max) : all.length - 1;
          const end = clamp(at + Math.floor(win / 2) + 1, Math.min(win, all.length), all.length);
          const recent = all.slice(Math.max(0, end - win), end);
          const perRow = Math.min(maxCols, Math.max(Math.ceil(recent.length / rowsN), Math.min(maxCols, Math.floor(d.IW / 150))));
          const strip = h('div', 'd2-sv-strip');
          strip.style.gridTemplateColumns = `repeat(${perRow}, minmax(0, 1fr))`;
          strip.style.gridTemplateRows = `repeat(${Math.ceil(recent.length / perRow)}, minmax(0, 46px))`;
          for (const v of recent) {
            const inR = ok.includes(v);
            add(strip, h('span', `d2-sv-v${inR ? ' in' : ''}${max && v === max ? ' max' : ''}${v.pre.length ? ' pre' : ''}`, vText(v)));
          }
          add(c, strip);
        }
      };
      if (!pkg) return draw({ versions: String(p.versions || '').split(/[\s,]+/).filter(Boolean).slice(0, 400), tags: {} }, false);
      withData(c, ctx, 'dev2_npm_versions', { pkg }, SEMVER_SAMPLE, draw, 3, 'Versions not available');
    },
  });

  // ======================================================== colour converter

  const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', orange: '#ffa500', purple: '#800080', gray: '#808080', grey: '#808080', rebeccapurple: '#663399', teal: '#008080', navy: '#000080', gold: '#ffd700', tomato: '#ff6347', coral: '#ff7f50' };
  const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const linToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function rgbToOklch([r, g, b]) {
    const [R, G, B] = [r, g, b].map((x) => srgbToLin(x / 255));
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    const C = Math.sqrt(a * a + bb * bb);
    let H = (Math.atan2(bb, a) * 180) / Math.PI;
    if (H < 0) H += 360;
    return [L, C, C < 1e-4 ? 0 : H];
  }
  function oklchToRgbRaw([L, C, H]) {
    const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(linToSrgb);
  }
  // Into the sRGB gamut by lowering chroma, keeping lightness and hue.
  function oklchToRgb(lch) {
    let [L, C, H] = lch;
    L = clamp(L, 0, 1);
    let rgb = oklchToRgbRaw([L, C, H]);
    for (let i = 0; i < 24 && rgb.some((x) => x < -1e-4 || x > 1 + 1e-4); i++) { C *= 0.9; rgb = oklchToRgbRaw([L, C, H]); }
    return rgb.map((x) => Math.round(clamp(x, 0, 1) * 255));
  }
  function rgbToHsl([r, g, b]) {
    const R = r / 255, G = g / 255, B = b / 255;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l * 100];
    const dd = mx - mn;
    const s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
    const hh = mx === R ? (G - B) / dd + (G < B ? 6 : 0) : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4;
    return [hh * 60, s * 100, l * 100];
  }
  function hslToRgb([hh, s, l]) {
    s /= 100; l /= 100;
    const k = (n) => (n + hh / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((x) => Math.round(x * 255));
  }
  const num = (s, pct) => { const v = parseFloat(s); return /%$/.test(s) ? (v / 100) * pct : v; };
  function parseColor(input) {
    let s = String(input || '').trim().toLowerCase();
    if (NAMED[s]) s = NAMED[s];
    let m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
    if (m) {
      let x = m[1];
      if (x.length <= 4) x = x.split('').map((ch) => ch + ch).join('');
      return { rgb: [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)), alpha: x.length === 8 ? parseInt(x.slice(6), 16) / 255 : 1 };
    }
    m = /^(rgba?|hsla?|oklch)\(\s*([^)]*)\)$/.exec(s);
    if (!m) return null;
    const parts = m[2].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const alpha = parts[3] !== undefined ? clamp(num(parts[3], 1), 0, 1) : 1;
    if (m[1].startsWith('rgb')) return { rgb: parts.slice(0, 3).map((x) => Math.round(clamp(num(x, 255), 0, 255))), alpha };
    if (m[1].startsWith('hsl')) return { rgb: hslToRgb([((parseFloat(parts[0]) % 360) + 360) % 360, clamp(parseFloat(parts[1]), 0, 100), clamp(parseFloat(parts[2]), 0, 100)]), alpha };
    const L = /%$/.test(parts[0]) ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    const C = /%$/.test(parts[1]) ? (parseFloat(parts[1]) / 100) * 0.4 : parseFloat(parts[1]);
    if (![L, C, parseFloat(parts[2])].every(Number.isFinite)) return null;
    return { rgb: oklchToRgb([L, C, parseFloat(parts[2]) || 0]), alpha };
  }
  const hex2 = (n) => n.toString(16).padStart(2, '0');
  const toHex = (rgb) => `#${rgb.map(hex2).join('')}`.toUpperCase();
  function luminance(rgb) { const [r, g, b] = rgb.map((x) => srgbToLin(x / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
  const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const grade = (r) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA large' : 'fails');
  function formats(rgb) {
    const [hh, s, l] = rgbToHsl(rgb);
    const [L, C, H] = rgbToOklch(rgb);
    return [
      ['HEX', toHex(rgb)],
      ['RGB', `rgb(${rgb.join(' ')})`],
      ['HSL', `hsl(${Math.round(hh)} ${Math.round(s)}% ${Math.round(l)}%)`],
      ['OKLCH', `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${Math.round(H)})`],
    ];
  }

  W.define({
    id: 'dev-color', rows: '.d2-list', name: 'Colour converter', category: 'dev', icon: 'fa-solid fa-palette',
    desc: 'A colour as HEX, RGB, HSL and OKLCH with its contrast on white and black, and lighter and darker steps. Tap a value to copy.',
    size: { min: [3, 2], def: [6, 2], max: [12, 4] },
    props: [
      { key: 'color', label: 'Colour (#hex, rgb(), hsl(), oklch() or a name)', type: 'text', default: '#FF5B1E' },
      { key: 'steps', label: 'Show lighter and darker steps', type: 'bool', default: true },
    ],
    parseColor, formats, contrast,
    render(c, ctx) {
      const { tile, rerender } = ctx;
      c.classList.add('w-dev-color');
      const d = dims(tile);
      const { p, save } = persisted(ctx, 'color');
      const col = parseColor(p.color);
      const st = state(`d2-col:${tile.id}`, {});
      const copy = copier(st, rerender);
      if (!col) { top(c, 'COLOUR'); return none(c, 'Not a colour', 'write #FF5B1E, rgb(255 91 30), hsl(16 100% 56%) or oklch(68% 0.21 37)'); }
      const rgb = col.rgb;
      const fm = formats(rgb);
      const cw = contrast(rgb, [255, 255, 255]), cb = contrast(rgb, [0, 0, 0]);
      top(c, 'COLOUR', d.IW > 420 ? `${cw.toFixed(1)}:1 ON WHITE · ${cb.toFixed(1)}:1 ON BLACK` : `${Math.max(cw, cb).toFixed(1)}:1`);
      const sw = h('div', 'd2-col-sw');
      sw.style.background = toHex(rgb);
      sw.style.color = cb >= cw ? '#000' : '#fff';
      if (d.IW > 360) add(sw, h('span', 'd2-col-swt', 'Aa'));
      const avail = d.IH - headPx(d);
      const stepsOn = p.steps && avail > 150;
      const n = Math.min(fm.length + (d.IW > 600 && avail > 150 ? 1 : 0), rowsFit(avail - (stepsOn ? 48 : 0), 26));
      const l = list('d2-col-list', n);
      for (const [k, v] of fm.slice(0, n)) {
        const ok = copiedNow(st, k);
        add(l, add(button('d2-row d2-tap', null, copy(k, v)), h('span', 'd2-col-k', k), h('span', 'd2-col-v', v),
          h('span', `d2-col-c ${ok}`, ok === 'ok' ? 'Copied' : ok === 'no' ? 'No access' : ''), h('i', ok === 'ok' ? 'fa-solid fa-check d2-col-i' : 'fa-regular fa-copy d2-col-i')));
      }
      if (n > fm.length) {
        const aw = h('b', null, 'Aa'), ab = h('b', null, 'Aa');
        aw.style.color = toHex(rgb);
        ab.style.color = toHex(rgb);
        add(l, add(h('div', 'd2-row d2-col-ct'), h('span', 'd2-col-k', 'TEXT'),
          add(h('span', 'd2-col-pair'), add(h('span', 'd2-col-on w'), aw, h('span', null, `${cw.toFixed(2)} ${grade(cw)}`)),
            add(h('span', 'd2-col-on b'), ab, h('span', null, `${cb.toFixed(2)} ${grade(cb)}`)))));
      }
      const main = add(h('div', 'd2-col-main'), sw, l);
      add(c, main);
      if (stepsOn) {
        const [L, C, H] = rgbToOklch(rgb);
        const strip = h('div', 'd2-col-steps');
        const stepsN = d.IW > 700 ? 9 : 7;
        for (let i = 0; i < stepsN; i++) {
          const Li = 0.12 + (0.84 * i) / (stepsN - 1);
          const t = oklchToRgb([Li, C * (1 - Math.abs(Li - 0.6) * 0.6), H]);
          const cur = Math.abs(Li - L) < 0.42 / (stepsN - 1);
          const b = button(`d2-col-step${cur ? ' cur' : ''}`, null, () => save({ color: toHex(t) }));
          b.style.background = toHex(t);
          b.style.color = contrast(t, [0, 0, 0]) >= contrast(t, [255, 255, 255]) ? '#000' : '#fff';
          if (d.IW > 520) add(b, h('span', null, toHex(t).slice(1)));
          add(strip, b);
        }
        add(c, strip);
      }
    },
  });

  // ============================================================ ID generator

  function rnd(n) {
    const out = new Uint8Array(n);
    const cr = root.crypto;
    if (cr && typeof cr.getRandomValues === 'function') cr.getRandomValues(out);
    else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
    return out;
  }
  const hexOf = (bytes) => Array.from(bytes, hex2).join('');
  const uuidFmt = (x) => `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  function uuid4() { const b = rnd(16); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80; return uuidFmt(hexOf(b)); }
  function uuid7(now = Date.now()) {
    const b = rnd(16);
    let t = now;
    for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
    b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
    return uuidFmt(hexOf(b));
  }
  const CROCK = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function ulid(now = Date.now()) {
    let t = now, time = '';
    for (let i = 0; i < 10; i++) { time = CROCK[t % 32] + time; t = Math.floor(t / 32); }
    return time + Array.from(rnd(16), (x) => CROCK[x % 32]).join('');
  }
  const NANO = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
  const nanoid = (n = 21) => Array.from(rnd(n), (x) => NANO[x & 63]).join('');
  let oidCounter = Math.floor(Math.random() * 0xffffff);
  function objectId(now = Date.now()) {
    oidCounter = (oidCounter + 1) % 0x1000000;
    return Math.floor(now / 1000).toString(16).padStart(8, '0') + hexOf(rnd(5)) + oidCounter.toString(16).padStart(6, '0');
  }
  const KINDS = [
    ['uuid4', 'UUID v4', uuid4], ['uuid7', 'UUID v7', () => uuid7()], ['ulid', 'ULID', () => ulid()],
    ['nanoid', 'Nano ID', () => nanoid()], ['hex', 'Hex 128', () => hexOf(rnd(16))], ['objectid', 'ObjectId', () => objectId()],
  ];

  W.define({
    id: 'dev-ids', rows: '.d2-list', name: 'ID generator', category: 'dev', icon: 'fa-solid fa-fingerprint',
    desc: 'Fresh UUIDs (v4 and time-ordered v7), ULIDs, Nano IDs, hex tokens and ObjectIds, made on this machine. Tap one to copy.',
    size: { min: [3, 2], def: [6, 3], max: [12, 6] },
    props: [
      ...KINDS.map(([k, label]) => ({ key: k, label: `Show ${label}`, type: 'bool', default: k !== 'objectid' })),
      { key: 'upper', label: 'Upper case (UUID and hex)', type: 'bool', default: false },
    ],
    makers: { uuid4, uuid7, ulid, nanoid, objectId },
    render(c, ctx) {
      const { props: p, tile, rerender } = ctx;
      c.classList.add('w-dev-ids');
      const d = dims(tile);
      const kinds = KINDS.filter(([k]) => p[k]);
      const st = state(`d2-ids:${tile.id}`, { vals: {}, gen: 0 });
      const make = () => { for (const [k, , fn] of KINDS) st.vals[k] = fn(); st.gen++; };
      if (!st.gen) make();
      const copy = copier(st, rerender);
      const renew = add(button('d2-hbtn', null, () => { make(); if (rerender) rerender(); }), h('i', 'fa-solid fa-rotate'), d.IW > 400 ? h('span', null, 'New') : null);
      top(c, 'IDS', d.IW > 520 ? 'TAP TO COPY' : null, false, '', renew);
      if (!kinds.length) return none(c, 'Nothing chosen', 'turn on a kind of ID in the settings');
      const avail = d.IH - headPx(d);
      const n = Math.min(kinds.length, rowsFit(avail, 30));
      const l = list('d2-ids-list', n);
      for (const [k, label] of kinds.slice(0, n)) {
        let v = st.vals[k] || '';
        if (p.upper && /^(uuid|hex)/.test(k)) v = v.toUpperCase();
        const ok = copiedNow(st, k);
        add(l, add(button(`d2-row d2-tap${ok === 'ok' ? ' done' : ''}`, null, copy(k, v)), h('span', 'd2-ids-k', label), h('span', 'd2-ids-v', v),
          h('i', ok === 'ok' ? 'fa-solid fa-check d2-ids-i ok' : ok === 'no' ? 'fa-solid fa-ban d2-ids-i' : 'fa-regular fa-copy d2-ids-i')));
      }
      add(c, l);
    },
  });

  // ===================================================== HTTP status codes

  const CODES = [
    [100, 'Continue', 'The headers arrived; send the request body.'],
    [101, 'Switching Protocols', 'The server is switching to the protocol asked for, such as WebSocket.'],
    [103, 'Early Hints', 'Preload hints sent before the final answer.'],
    [200, 'OK', 'The request succeeded; the body has the result.'],
    [201, 'Created', 'A new resource was made; Location says where.'],
    [202, 'Accepted', 'Taken for processing, not finished yet.'],
    [204, 'No Content', 'Succeeded, with nothing to send back.'],
    [206, 'Partial Content', 'Here is the byte range you asked for.'],
    [301, 'Moved Permanently', 'The resource lives at a new URL for good; update links.'],
    [302, 'Found', 'Temporarily elsewhere; clients often switch to GET.'],
    [303, 'See Other', 'Fetch the result from another URL with GET.'],
    [304, 'Not Modified', 'Your cached copy is still current.'],
    [307, 'Temporary Redirect', 'Temporarily elsewhere; repeat the same method and body.'],
    [308, 'Permanent Redirect', 'Moved for good; repeat the same method and body.'],
    [400, 'Bad Request', 'The request is malformed or fails validation.'],
    [401, 'Unauthorized', 'No valid credentials; authenticate and try again.'],
    [402, 'Payment Required', 'Reserved; some APIs use it for billing limits.'],
    [403, 'Forbidden', 'Authenticated, but not allowed to do this.'],
    [404, 'Not Found', 'Nothing at this URL (or it is hidden from you).'],
    [405, 'Method Not Allowed', 'This URL does not take that method; see Allow.'],
    [406, 'Not Acceptable', 'No representation matches your Accept headers.'],
    [408, 'Request Timeout', 'The client took too long to send the request.'],
    [409, 'Conflict', 'Clashes with the resource’s current state, e.g. an edit conflict.'],
    [410, 'Gone', 'Removed on purpose and not coming back.'],
    [411, 'Length Required', 'Send a Content-Length header.'],
    [412, 'Precondition Failed', 'An If-Match or similar condition was false.'],
    [413, 'Content Too Large', 'The body is bigger than the server accepts.'],
    [414, 'URI Too Long', 'The URL is longer than the server will read.'],
    [415, 'Unsupported Media Type', 'The body’s Content-Type is not accepted here.'],
    [416, 'Range Not Satisfiable', 'The byte range asked for is outside the file.'],
    [418, 'I’m a teapot', 'An April Fools’ joke from 1998 that stuck.'],
    [422, 'Unprocessable Content', 'Well-formed, but the content does not make sense.'],
    [425, 'Too Early', 'Will not risk replaying a request sent in early data.'],
    [426, 'Upgrade Required', 'Switch protocols (see Upgrade) to continue.'],
    [428, 'Precondition Required', 'Send a conditional request to avoid lost updates.'],
    [429, 'Too Many Requests', 'Rate limited; wait (see Retry-After) and retry.'],
    [431, 'Header Fields Too Large', 'One header, or all of them, is too big.'],
    [451, 'Unavailable For Legal Reasons', 'Blocked because of a legal demand.'],
    [500, 'Internal Server Error', 'The server hit an unexpected error.'],
    [501, 'Not Implemented', 'The server does not support this feature.'],
    [502, 'Bad Gateway', 'A proxy got an invalid answer from upstream.'],
    [503, 'Service Unavailable', 'Overloaded or down for maintenance; retry later.'],
    [504, 'Gateway Timeout', 'A proxy waited too long for upstream.'],
    [505, 'HTTP Version Not Supported', 'The server will not speak that HTTP version.'],
    [507, 'Insufficient Storage', 'The server cannot store what is needed.'],
    [511, 'Network Authentication Required', 'Sign in to the network first (captive portal).'],
  ];
  const CLASS = { 1: ['info', 'Informational'], 2: ['ok', 'Success'], 3: ['redir', 'Redirection'], 4: ['client', 'Client error'], 5: ['server', 'Server error'] };
  const codeOf = (n) => CODES.find((x) => x[0] === n) || null;

  W.define({
    id: 'dev-http-codes', name: 'HTTP status codes', category: 'dev', icon: 'fa-solid fa-list-ol',
    desc: 'HTTP status codes in plain words: a code of the day and your pinned ones beside it. Tap a code to read it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'pinned', label: 'Pinned codes', type: 'text', default: '200, 201, 204, 301, 304, 400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504' }],
    render(c, ctx) {
      const { props: p, tile, rerender } = ctx;
      c.classList.add('w-dev-http-codes');
      const d = dims(tile);
      const st = state(`d2-http:${tile.id}`, { sel: 0, at: 0 });
      const pinned = String(p.pinned || '').split(/[\s,;]+/).map(Number).map(codeOf).filter(Boolean).slice(0, 40);
      const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
      const today = CODES[day % CODES.length];
      const cur = (st.sel && Date.now() - st.at < 120000 && codeOf(st.sel)) || today;
      const [code, name, meaning] = cur;
      const cls = CLASS[Math.floor(code / 100)] || ['info', 'Other'];
      top(c, 'HTTP STATUS', cur === today && !st.sel ? 'CODE OF THE DAY' : cls[1].toUpperCase());
      const side = pinned.length && d.IW > 560;
      const feat = add(h('div', `d2-hc-feat ${cls[0]}`),
        add(h('div', 'd2-hc-top'), h('span', 'd2-hc-code', String(code)), d.IH > 150 ? h('span', 'd2-hc-cls', cls[1]) : null),
        h('div', 'd2-hc-name', name), d.IH > 140 ? h('div', 'd2-hc-mean', meaning) : null);
      if (!side) return add(c, feat);
      const avail = d.IH - headPx(d);
      const gw = d.IW * (d.IW > 1100 ? 0.62 : 0.5);
      let cols = 1, best = Infinity;
      for (let k = 1; k <= pinned.length; k++) {
        const rk = Math.min(Math.ceil(pinned.length / k), Math.max(1, Math.floor(avail / 34)));
        const cw2 = gw / k;
        if (cw2 < 64) break;
        const sc = Math.abs(Math.log(cw2 / (avail / rk) / 1.5)) + (k * rk - pinned.length) * 0.25 + (k * rk < pinned.length ? (pinned.length - k * rk) * 0.4 : 0);
        if (sc < best) { best = sc; cols = k; }
      }
      const rows = Math.max(1, Math.min(Math.ceil(pinned.length / cols), Math.floor(avail / 34)));
      const grid = h('div', 'd2-hc-grid');
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
      for (const [n2, nm] of pinned.slice(0, cols * rows)) {
        const k = CLASS[Math.floor(n2 / 100)][0];
        add(grid, add(button(`d2-hc-pin ${k}${n2 === code ? ' sel' : ''}`, null, () => { st.sel = n2 === st.sel ? 0 : n2; st.at = Date.now(); if (rerender) rerender(); }),
          h('b', null, String(n2)), d.IW > 1100 ? h('span', null, nm) : null));
      }
      add(c, add(h('div', 'd2-hc-split'), feat, grid));
    },
  });

  // ======================================================= Docker Hub tags

  const DOCKER_SAMPLE = () => {
    const now = Date.now();
    const t = (name, hrs, mb, archs) => ({ name, at: new Date(now - hrs * 36e5).toISOString(), size: mb * 1e6, archs, digest: '' });
    const all = ['amd64', 'arm64/v8', 'arm/v7', 'ppc64le', 's390x'];
    return {
      image: 'node', pulls: 7.69e9, stars: 14216, desc: 'Node.js is a JavaScript-based platform for server-side and networking applications.', page: 'https://hub.docker.com/_/node', total: 9433,
      items: [t('26-alpine', 5, 58, all), t('26.4.0-alpine3.23', 5, 58, all), t('26-bookworm-slim', 6, 77, all), t('26', 6, 402, all), t('latest', 6, 402, all),
        t('24-alpine', 30, 55, all), t('24.13.1', 30, 389, all), t('22-alpine', 52, 51, all.slice(0, 3)), t('22.21.0-bookworm', 52, 380, all.slice(0, 3)), t('lts-slim', 30, 74, all)],
    };
  };

  W.define({
    id: 'dev-docker', rows: '.d2-list', name: 'Docker image tags', category: 'dev', icon: 'fa-brands fa-docker',
    desc: 'The most recently pushed tags of a Docker Hub image, with size and platforms, and its pull count. Tap a tag to open it.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [
      { key: 'image', label: 'Image (node, postgres, grafana/grafana…)', type: 'text', default: 'node' },
      { key: 'filter', label: 'Only tags containing', type: 'text', default: '' },
      { key: 'count', label: 'Tags at most', type: 'number', default: 12, min: 1, max: 25 },
    ],
    render(c, ctx) {
      const { props: p, tile } = ctx;
      c.classList.add('w-dev-docker');
      const d = dims(tile);
      const open = opener(ctx);
      const image = String(p.image || '').trim().toLowerCase() || 'node';
      withData(c, ctx, 'dev2_docker_tags', { image, filter: p.filter, count: p.count }, DOCKER_SAMPLE, (f, sample) => {
        const items = (f.items || []).slice(0, p.count);
        top(c, `DOCKER · ${f.image || image}`.toUpperCase(), f.pulls > 0 ? `${compact(f.pulls)} PULLS${d.IW > 560 && f.stars > 0 ? ` · ★ ${compact(f.stars)}` : ''}` : null, sample);
        if (!items.length) return none(c, 'No tags', p.filter ? `no tag contains “${p.filter}”` : 'this image has no tags');
        const avail = d.IH - headPx(d);
        const cols = d.IW > 1500 && items.length > 6 ? 2 : 1;
        const per = Math.min(Math.ceil(items.length / cols), rowsFit(avail, 30));
        const colW = (d.IW - (cols - 1) * 36) / cols;
        const tagUrl = (name) => `${f.page || `https://hub.docker.com/_/${image}`}/tags?name=${encodeURIComponent(name)}`;
        const wrap = h('div', `d2-dk-cols${cols > 1 ? ' two' : ''}`);
        for (let ci = 0; ci < cols; ci++) {
          const part = items.slice(ci * per, ci * per + per);
          if (!part.length) break;
          const l = list('d2-dk-list', per);
          for (const t of part) {
            add(l, add(button('d2-row d2-tap', null, () => open(tagUrl(t.name))),
              h('i', 'fa-solid fa-tag d2-dk-ic'), h('span', 'd2-dk-tag', t.name),
              colW > 640 ? add(h('span', 'd2-dk-archs'), ...t.archs.slice(0, colW > 900 ? 5 : 3).map((a) => h('span', 'd2-tag', a.replace('/v8', '')))) : null,
              h('span', 'd2-num d2-dk-size', t.size > 0 ? `${t.size >= 1e9 ? (t.size / 1e9).toFixed(1) : Math.round(t.size / 1e6)} ${t.size >= 1e9 ? 'GB' : 'MB'}` : '—'),
              h('span', 'd2-num dim d2-dk-age', ago(t.at))));
          }
          add(wrap, l);
        }
        add(c, wrap);
      }, 4, 'Tags not available');
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
