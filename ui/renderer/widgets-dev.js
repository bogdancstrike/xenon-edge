// Xenon-Edge widgets (widgets-dev). SPDX-License-Identifier: GPL-3.0-or-later
//
// The software engineering category: platform status, CI runs and open pull
// requests of a public repository, package versions, runtime end-of-life, and
// desk tools (cron, Unix time, a decoder, on-call and freeze, the sprint).
// Web data comes through the dev_* feeds (feeds-extra.js), keyless. The
// shared helpers (status and package boards, sizing) live in widgets-ai.js as
// W.aiDev and are looked up when a tile draws, not when this file loads.
(function (root) {
  'use strict';
  const W = root.EdgeWidgets;
  const K = W.kit;
  const { h, add, pad, button, none, head, state } = K;

  if (!W.CATEGORIES.some((c) => c.id === 'dev')) W.CATEGORIES.push({ id: 'dev', label: 'Software engineering', icon: 'fa-solid fa-code' });

  const AD = () => W.aiDev;
  // Draws with the shared helpers, or says plainly that they are missing.
  const needKit = (c, fn) => (AD() ? fn(AD()) : none(c, 'not available', 'widgets-ai.js is not loaded'));
  const topHead = (c, kicker, meta) => { const e = head(kicker, meta); c.append(e); return e; };
  const lines = (text, max = 40) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dayMon = (d) => `${d.getDate()} ${MO[d.getMonth()]}`;
  // A span of time, two units at most: 3d 4h, 5h 12m, 12m, 40s.
  function span(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60);
    if (d) return hh ? `${d}d ${hh}h` : `${d}d`;
    if (hh) return mm ? `${hh}h ${mm}m` : `${hh}h`;
    if (mm) return `${mm}m`;
    return `${s}s`;
  }
  const ymd = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim()); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

  // =================================================================== web

  W.define({
    id: 'dev-status', name: 'Dev platform status', category: 'dev', icon: 'fa-solid fa-tower-broadcast',
    desc: 'Live status of GitHub, npm, Docker Hub, Cloudflare, Vercel and more, from their public status pages.',
    size: { min: [2, 2], def: [6, 2], max: [16, 4] },
    props: [{ key: 'ids', label: 'Services (github, npm, docker, cloudflare, vercel, netlify, digitalocean, supabase, discord)', type: 'text', default: 'github, npm, docker, cloudflare, vercel' }],
    render(c, ctx) { needKit(c, (A) => A.statusBoard(c, ctx, 'dev_status', 'DEV STATUS')); },
  });

  // ------------------------------------------------------------------ CI
  function runLook(r) {
    if (r.status && r.status !== 'completed') return { tone: 'run', icon: 'fa-solid fa-circle-notch', word: r.status === 'queued' || r.status === 'waiting' || r.status === 'pending' ? 'queued' : 'running' };
    return ({
      success: { tone: 'ok', icon: 'fa-solid fa-circle-check', word: 'passed' },
      failure: { tone: 'hot', icon: 'fa-solid fa-circle-xmark', word: 'failed' },
      timed_out: { tone: 'hot', icon: 'fa-solid fa-clock', word: 'timed out' },
      startup_failure: { tone: 'hot', icon: 'fa-solid fa-circle-xmark', word: 'failed to start' },
      action_required: { tone: 'warn', icon: 'fa-solid fa-hand', word: 'needs approval' },
      cancelled: { tone: 'off', icon: 'fa-solid fa-ban', word: 'cancelled' },
      skipped: { tone: 'off', icon: 'fa-solid fa-forward', word: 'skipped' },
      neutral: { tone: 'off', icon: 'fa-regular fa-circle', word: 'neutral' },
    })[r.conclusion] || { tone: 'off', icon: 'fa-regular fa-circle', word: r.conclusion || r.status || '—' };
  }
  const agoWords = (iso) => { const a = K.agoText(Date.parse(iso) || Date.now()); return a === 'now' ? 'just now' : `${a} ago`; };
  const runTime = (r) => {
    const a = Date.parse(r.started);
    const b = r.status === 'completed' ? Date.parse(r.updated) : Date.now();
    return a > 0 && b >= a ? span(b - a) : '';
  };

  W.define({
    id: 'dev-ci', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'CI runs', category: 'dev', icon: 'fa-solid fa-circle-play',
    desc: 'GitHub Actions runs of a public repository: the latest result big, the ones before it listed. Tap a run to open it.',
    size: { min: [2, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'repo', label: 'Repository (owner/name, public)', type: 'text', default: 'bogdancstrike/xenon-edge' },
      { key: 'branch', label: 'Branch (empty = all)', type: 'text', default: '' },
      { key: 'count', label: 'Runs', type: 'number', default: 6, min: 1, max: 15 },
    ],
    render(c, ctx) {
      const { props: p, extra, tile, act, preview } = ctx;
      c.classList.add('w-dev-ci');
      needKit(c, (A) => {
        const d = A.dims(tile);
        const open = A.opener(act, preview);
        const name = String(p.repo || '').split('/').pop() || 'CI';
        const hd = topHead(c, `CI · ${name.toUpperCase()}`);
        return A.withFeed(c, extra, 'dev_ci', { repo: p.repo, branch: p.branch, count: p.count }, (f) => {
          const runs = f.runs || [];
          if (!runs.length) return none(c, 'no workflow runs', 'this repository has no GitHub Actions runs yet');
          const done = runs.filter((r) => r.status === 'completed' && r.conclusion !== 'skipped' && r.conclusion !== 'cancelled');
          const passed = done.filter((r) => r.conclusion === 'success').length;
          hd.append(h('span', 'meta', `${passed}/${done.length} PASSED`));
          const L = runLook(runs[0]);
          const r0 = runs[0];
          const hero = add(button(`dev-hero ${L.tone}`, null, () => open(r0.url)),
            h('i', `dev-hicon ${L.icon}${L.tone === 'run' ? ' fa-spin' : ''}`),
            add(h('div', 'dev-htxt'), h('div', 'dev-hword', `${r0.name} ${L.word}`),
              h('div', 'dev-hsub', [r0.title, `#${r0.num}`, r0.branch, runTime(r0) && `took ${runTime(r0)}`, agoWords(r0.updated)].filter(Boolean).join(' · '))));
          const rest = runs.slice(1);
          const split = d.IW > d.IH * 2.4 && d.IW > d.fs * 30;
          const cl = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
          const heroPx = Math.max(cl(20, 1.5 * d.fs, 56), cl(14, 0.85 * d.fs, 30) * 1.25 + cl(11, 0.56 * d.fs, 18) * 1.25) + 0.9 * d.fs + 2 + d.gap;
          const room = d.IH - A.headPx(d) - 2 - (split ? 0 : heroPx);
          const n = Math.min(rest.length, Math.max(0, Math.floor(room / A.rowPx(d, 1))));
          const listEl = h('div', 'aid-list');
          for (const r of rest.slice(0, n)) {
            const l = runLook(r);
            add(listEl, add(button('aid-row', null, () => open(r.url)), h('i', `dev-ri ${l.tone} ${l.icon}${l.tone === 'run' ? ' fa-spin' : ''}`),
              h('span', 'aid-title', r.title || r.name), d.IW > d.fs * 22 ? h('span', 'aid-chip', r.branch) : null,
              h('span', 'dim aid-num', runTime(r)), h('span', 'dim aid-age', K.agoText(Date.parse(r.updated) || Date.now()))));
          }
          if (split && n > 0) return add(c, add(h('div', 'dev-split'), hero, listEl));
          add(c, hero);
          if (n > 0) add(c, listEl);
          return c;
        });
      });
    },
  });

  W.define({
    id: 'dev-prs', rows: '.aid-list', fill: '.aid-list:not(.two)', name: 'Pull requests', category: 'dev', icon: 'fa-solid fa-code-pull-request',
    desc: 'Open pull requests of a public GitHub repository, most recently active first, with stale ones marked.',
    size: { min: [3, 2], def: [5, 3], max: [16, 6] },
    props: [
      { key: 'repo', label: 'Repository (owner/name, public)', type: 'text', default: 'bogdancstrike/xenon-edge' },
      { key: 'count', label: 'Pull requests', type: 'number', default: 6, min: 1, max: 20 },
      { key: 'drafts', label: 'Show drafts', type: 'bool', default: true },
      { key: 'staleDays', label: 'Stale after (days without activity)', type: 'number', default: 7, min: 1, max: 365 },
    ],
    render(c, ctx) {
      const { props: p, extra, tile, act, preview } = ctx;
      c.classList.add('w-dev-prs');
      needKit(c, (A) => {
        const d = A.dims(tile);
        const open = A.opener(act, preview);
        const hd = topHead(c, 'PULL REQUESTS');
        return A.withFeed(c, extra, 'dev_pulls', { repo: p.repo, count: p.count }, (f) => {
          const meta = [`${f.openPrs >= 30 ? '30+' : f.openPrs} OPEN`];
          if (f.openIssues >= 0 && d.IW > d.fs * 14) meta.push(`${f.openIssues} ISSUES`);
          hd.append(h('span', 'meta', meta.join(' · ')));
          const items = (f.items || []).filter((x) => p.drafts || !x.draft);
          if (!items.length) {
            return add(c, add(button('dev-empty dev-calm', null, () => open(`https://github.com/${f.repo}/pulls`)), h('i', 'fa-solid fa-mug-hot'),
              h('span', 'dev-calm-t', 'No open pull requests'),
              h('span', 'dev-calm-s', `${f.repo}${f.openIssues >= 0 ? ` · ${f.openIssues} open issue${f.openIssues === 1 ? '' : 's'}` : ''}`)));
          }
          const roomy = d.IW > d.fs * 22;
          const n = Math.min(items.length, A.listRows(d, 1));
          const listEl = add(h('div', 'aid-list'));
          for (const x of items.slice(0, n)) {
            const stale = Date.now() - Date.parse(x.updated) > p.staleDays * 864e5;
            add(listEl, add(button('aid-row', null, () => open(x.url)), h('span', 'aid-rank', `#${x.num}`),
              h('span', 'aid-title', x.title), x.draft ? h('span', 'aid-chip', 'draft') : null,
              roomy && x.labels && x.labels[0] ? h('span', 'aid-chip', x.labels[0]) : null,
              roomy ? h('span', 'dim aid-num', x.author) : null,
              h('span', `aid-age${stale ? ' warn' : ' dim'}`, K.agoText(Date.parse(x.updated) || Date.now()))));
          }
          return add(c, listEl);
        });
      });
    },
  });

  W.define({
    id: 'dev-packages', name: 'Package watch', category: 'dev', icon: 'fa-solid fa-box-open',
    desc: 'Latest versions and weekly downloads of npm and PyPI packages, and the latest release of GitHub repositories.',
    size: { min: [2, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'list', label: 'Packages: npm:name, pypi:name or gh:owner/repo (up to 8)', type: 'textarea',
        default: 'npm:react\nnpm:typescript\nnpm:vite\npypi:fastapi\ngh:docker/compose' },
      { key: 'newDays', label: 'Mark as new for (days)', type: 'number', default: 7, min: 0, max: 60 },
    ],
    render(c, ctx) { needKit(c, (A) => A.packageBoard(c, ctx, 'dev_packages', 'PACKAGES', true)); },
  });

  // ------------------------------------------------------------ end of life
  const PRODUCT = { nodejs: 'Node.js', python: 'Python', ubuntu: 'Ubuntu', go: 'Go', postgresql: 'PostgreSQL', kubernetes: 'Kubernetes',
    debian: 'Debian', php: 'PHP', ruby: 'Ruby', rust: 'Rust', django: 'Django', react: 'React', angular: 'Angular', mysql: 'MySQL',
    redis: 'Redis', 'eclipse-temurin': 'Java (Temurin)', dotnet: '.NET', electron: 'Electron', docker: 'Docker', nginx: 'nginx' };
  function eolLook(cy, warnMs) {
    if (cy.eol === false) return { tone: 'ok', text: 'supported' };
    if (cy.eol === true) return { tone: 'hot', text: 'end of life' };
    const t = ymd(cy.eol);
    if (!t) return { tone: 'off', text: '—' };
    const left = t - Date.now();
    if (left <= 0) return { tone: 'hot', text: `EOL ${MO[t.getMonth()]} ${t.getFullYear()}` };
    if (left < warnMs) return { tone: 'warn', text: `ends in ${left > 60 * 864e5 ? `${Math.round(left / (30.4 * 864e5))} mo` : span(left)}` };
    return { tone: 'ok', text: `until ${MO[t.getMonth()]} ${t.getFullYear()}` };
  }

  W.define({
    id: 'dev-eol', name: 'Runtime support', category: 'dev', icon: 'fa-solid fa-hourglass-end',
    desc: 'The supported versions of Node.js, Python, Ubuntu and other runtimes, and how long each has until end of life (endoflife.date).',
    size: { min: [3, 2], def: [6, 2], max: [16, 6] },
    props: [
      { key: 'products', label: 'Products on endoflife.date (comma separated)', type: 'text', default: 'nodejs, python, ubuntu' },
      { key: 'cycles', label: 'Versions per product', type: 'number', default: 2, min: 1, max: 4 },
      { key: 'hideEol', label: 'Hide versions past end of life', type: 'bool', default: true },
      { key: 'warnMonths', label: 'Warn this many months before the end', type: 'number', default: 6, min: 1, max: 36 },
    ],
    render(c, ctx) {
      const { props: p, extra, tile, act, preview } = ctx;
      c.classList.add('w-dev-eol');
      needKit(c, (A) => {
        const d = A.dims(tile);
        const open = A.opener(act, preview);
        topHead(c, 'RUNTIME SUPPORT', 'END OF LIFE');
        return A.withFeed(c, extra, 'dev_eol', { products: p.products }, (f) => {
          const prods = (f.products || []).filter((x) => x.cycles.length || x.error);
          if (!prods.length) return none(c, 'no products', 'check the names on endoflife.date');
          const warnMs = p.warnMonths * 30.4 * 864e5;
          const cols = Math.max(1, Math.min(prods.length, Math.floor(d.IW / (d.fs * 9.5))));
          const blockRows = Math.ceil(prods.length / cols);
          const perBlock = Math.max(1, Math.min(p.cycles, Math.floor(((d.IH / d.fs - 1.5) / blockRows - 1.4) / 1.5)));
          const grid = add(h('div', 'dev-eolgrid'));
          grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
          for (const pr of prods.slice(0, cols * Math.max(1, Math.floor((d.IH / d.fs - 1.5) / 2.9)))) {
            const label = PRODUCT[pr.name] || pr.name.charAt(0).toUpperCase() + pr.name.slice(1);
            const block = add(button('dev-eolb', null, () => open(`https://endoflife.date/${pr.name}`)), h('div', 'dev-eolname', label));
            if (pr.error) { add(block, h('div', 'why', pr.error)); add(grid, block); continue; }
            let cycles = pr.cycles;
            if (p.hideEol) { const live = cycles.filter((cy) => eolLook(cy, warnMs).tone !== 'hot'); cycles = live.length ? live : cycles.slice(0, 1); }
            for (const cy of cycles.slice(0, perBlock)) {
              const L = eolLook(cy, warnMs);
              add(block, add(h('div', 'dev-eolrow'), h('span', `aid-dot ${L.tone}`),
                h('span', 'dev-cyc', cy.cycle), cy.lts ? h('span', 'aid-chip', 'LTS') : null,
                h('span', `dev-eolt ${L.tone}`, L.text)));
            }
            add(grid, block);
          }
          return add(c, grid);
        });
      });
    },
  });

  // ================================================================== tools

  // ------------------------------------------------------------------ cron
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  const MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  function cronField(src, min, max, names) {
    const val = (a) => {
      const k = String(a).toLowerCase();
      if (names && k in names) return names[k];
      if (!/^\d+$/.test(k)) throw new Error(`“${a}” is not a number`);
      return Number(k);
    };
    const set = new Set();
    for (const part of src.split(',')) {
      const m = /^(\*|\?|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/.exec(part);
      if (!m) throw new Error(`cannot read “${src}”`);
      let lo = min, hi = max;
      if (m[1] !== '*' && m[1] !== '?') {
        const [a, b] = m[1].split('-');
        lo = val(a);
        hi = b !== undefined ? val(b) : m[2] ? max : lo;
      }
      const step = m[2] ? Number(m[2]) : 1;
      if (!(step >= 1) || lo < min || hi > max || lo > hi) throw new Error(`“${part}” is out of range ${min}–${max}`);
      for (let v = lo; v <= hi; v += step) set.add(v);
    }
    return { set, star: src[0] === '*' || src[0] === '?', src };
  }
  function parseCron(expr) {
    let e = String(expr || '').trim().replace(/\s+/g, ' ');
    if (MACROS[e.toLowerCase()]) e = MACROS[e.toLowerCase()];
    const f = e.split(' ');
    if (f.length !== 5) throw new Error('write five fields: minute hour day month weekday');
    const dow = cronField(f[4], 0, 7, DAYS);
    if (dow.set.has(7)) { dow.set.delete(7); dow.set.add(0); }
    return { expr: e, min: cronField(f[0], 0, 59), hour: cronField(f[1], 0, 23), dom: cronField(f[2], 1, 31), mon: cronField(f[3], 1, 12, MONTHS), dow };
  }
  // Day of month and weekday both restricted: either may match (as cron does).
  function dayOk(cr, t) {
    const a = cr.dom.set.has(t.getDate()), b = cr.dow.set.has(t.getDay());
    if (cr.dom.star && cr.dow.star) return true;
    if (cr.dom.star) return b;
    if (cr.dow.star) return a;
    return a || b;
  }
  function nextRuns(cr, from, n) {
    const out = [];
    let t = new Date(from.getTime());
    t.setSeconds(0, 0);
    t = new Date(t.getTime() + 60000);
    for (let guard = 0; out.length < n && guard < 300000; guard++) {
      if (t.getFullYear() > from.getFullYear() + 8) break;
      if (!cr.mon.set.has(t.getMonth() + 1)) { t = new Date(t.getFullYear(), t.getMonth() + 1, 1, 0, 0); continue; }
      if (!dayOk(cr, t)) { t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0); continue; }
      if (!cr.hour.set.has(t.getHours())) { t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours() + 1, 0); continue; }
      if (!cr.min.set.has(t.getMinutes())) { t = new Date(t.getTime() + 60000); continue; }
      out.push(new Date(t.getTime()));
      t = new Date(t.getTime() + 60000);
    }
    return out;
  }
  // 1,2,3,5 -> "1–3, 5"; names map numbers to words.
  function runs(set, nameOf) {
    const v = [...set].sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < v.length; i++) {
      let j = i;
      while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
      const nm = (x) => (nameOf ? nameOf(x) : String(x));
      parts.push(j - i >= 2 ? `${nm(v[i])}–${nm(v[j])}` : j > i ? `${nm(v[i])}, ${nm(v[j])}` : nm(v[i]));
      i = j;
    }
    return parts.join(', ');
  }
  const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function describeCron(cr) {
    const step = (f) => { const m = /^\*\/(\d+)$/.exec(f.src); return m ? Number(m[1]) : 0; };
    const mins = [...cr.min.set], hours = [...cr.hour.set].sort((a, b) => a - b);
    let time;
    if (mins.length === 1 && hours.length <= 4 && !cr.hour.star) time = `At ${hours.map((x) => `${pad(x)}:${pad(mins[0])}`).join(', ')}`;
    else {
      if (cr.min.star && !step(cr.min)) time = 'Every minute';
      else if (step(cr.min)) time = `Every ${step(cr.min)} minutes`;
      else if (mins.length === 1) time = cr.hour.star ? (mins[0] === 0 ? 'Every hour, on the hour' : `At ${mins[0]} minutes past every hour`) : `At ${mins[0]} minutes past the hour`;
      else time = `At minutes ${runs(cr.min.set)}`;
      if (!cr.hour.star || step(cr.hour)) {
        if (step(cr.hour)) time += `, every ${step(cr.hour)} hours`;
        else if (hours.length > 1 && hours[hours.length - 1] - hours[0] === hours.length - 1) time += `, ${pad(hours[0])}:00–${pad(hours[hours.length - 1])}:59`;
        else time += `, in hours ${runs(cr.hour.set)}`;
      }
    }
    const parts = [time];
    const dow = !cr.dow.star ? (cr.dow.set.size === 5 && [1, 2, 3, 4, 5].every((x) => cr.dow.set.has(x)) ? 'Monday to Friday'
      : cr.dow.set.size === 2 && cr.dow.set.has(0) && cr.dow.set.has(6) ? 'weekends' : runs(cr.dow.set, (x) => DAYNAME[x])) : '';
    const dom = !cr.dom.star ? `day ${runs(cr.dom.set)} of the month` : step(cr.dom) ? `every ${step(cr.dom)} days` : '';
    if (dom && dow) parts.push(`on ${dom} or ${dow}`);
    else if (dom) parts.push(`on ${dom}`);
    else if (dow) parts.push(`${dow === 'weekends' ? 'on ' : ''}${dow}`);
    if (!cr.mon.star || step(cr.mon)) parts.push(`in ${runs(cr.mon.set, (x) => MO[x - 1])}`);
    return `${parts.join(', ')}.`;
  }

  W.define({
    id: 'dev-cron', rows: '.dev-runs', name: 'Cron explainer', category: 'dev', icon: 'fa-solid fa-calendar-check',
    desc: 'A cron expression in plain words, with its next run times counted down. Standard five fields or @daily and friends.',
    size: { min: [3, 2], def: [5, 2], max: [10, 6] },
    props: [
      { key: 'expr', label: 'Cron expression (minute hour day month weekday)', type: 'text', default: '*/15 9-17 * * 1-5' },
      { key: 'label', label: 'What it runs (optional)', type: 'text', default: 'Sync job' },
      { key: 'count', label: 'Next runs to show', type: 'number', default: 5, min: 1, max: 12 },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-dev-cron');
      const A = AD();
      const d = A ? A.dims(tile) : { IW: 600, IH: 180, fs: 18 };
      topHead(c, p.label ? `CRON · ${String(p.label).toUpperCase()}` : 'CRON', 'LOCAL TIME');
      let cr;
      try { cr = parseCron(p.expr); } catch (err) {
        add(c, h('div', 'dev-expr bad', String(p.expr || '(empty)')));
        return none(c, 'not a cron expression', err.message);
      }
      const now = new Date();
      const next = nextRuns(cr, now, Math.max(1, Math.min(12, p.count)));
      const wide = d.IW > d.IH * 2.2 && d.IW > d.fs * 26;
      const left = add(h('div', 'dev-cronl'), h('div', 'dev-expr', cr.expr), h('div', 'dev-desc', describeCron(cr)));
      if (next[0]) add(left, add(h('div', 'dev-nextbig'), h('span', 'dim', 'next in '), h('span', 'n', span(next[0] - now))));
      else add(left, h('div', 'why', 'never runs (no such date)'));
      const room = wide ? d.IH / d.fs - 1.5 : d.IH / d.fs - 1.5 - 5.2;
      const n = Math.min(next.length, Math.floor(room / 1.5));
      const listEl = h('div', 'dev-runs');
      listEl.style.setProperty('--n', String(Math.max(1, n)));
      const today = now.toDateString();
      for (const t of next.slice(0, n)) {
        add(listEl, add(h('div', 'dev-run'), h('span', 'dev-rd', t.toDateString() === today ? 'today' : `${WD[t.getDay()]} ${dayMon(t)}`),
          h('span', 'dev-rt', hm(t)), h('span', 'dim', `in ${span(t - now)}`)));
      }
      if (wide && n > 0) add(c, add(h('div', 'dev-split'), left, listEl));
      else { add(c, left); if (n > 0) add(c, listEl); }
    },
  });

  // ------------------------------------------------------------- unix time
  function parseStamp(v) {
    const s = String(v || '').trim();
    if (!s) return null;
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      const n = Number(s);
      const ms = Math.abs(n) >= 1e14 ? n / 1000 : Math.abs(n) >= 1e11 ? n : n * 1000;
      return Number.isFinite(ms) ? { ms, from: Math.abs(n) >= 1e14 ? 'µs' : Math.abs(n) >= 1e11 ? 'ms' : 's' } : null;
    }
    const t = Date.parse(s);
    return Number.isFinite(t) ? { ms: t, from: 'date' } : null;
  }
  const isoUtc = (ms) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  function validZone(tz) { try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(0); return true; } catch { return false; } }

  W.define({
    id: 'dev-epoch', name: 'Unix time', category: 'dev', icon: 'fa-solid fa-stopwatch-20',
    desc: 'The Unix timestamp ticking, UTC and the zones you work with, and a timestamp of your choice converted. Tap to copy the time.',
    size: { min: [3, 1], def: [5, 2], max: [12, 6] },
    live: 1000,
    props: [
      { key: 'ms', label: 'Milliseconds', type: 'bool', default: false },
      { key: 'zones', label: 'Time zones (IANA names, comma separated)', type: 'text', default: 'UTC, America/New_York, Asia/Tokyo' },
      { key: 'ts', label: 'Convert a timestamp (seconds, ms or a date)', type: 'text', default: '' },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-dev-epoch');
      const A = AD();
      const d = A ? A.dims(tile) : { IW: 600, IH: 180, fs: 18 };
      const st = state(`dev-epoch:${tile.id}`, { at: 0, msg: '' });
      const now = Date.now();
      const value = p.ms ? String(now) : String(Math.floor(now / 1000));
      const copied = now - st.at < 2000;
      if (d.IH > d.fs * 3.2) topHead(c, 'UNIX TIME', copied ? (st.msg || 'COPIED') : p.ms ? 'MILLISECONDS' : 'SECONDS');
      add(c, add(h('div', `dev-epochn${copied ? ' copied' : ''}`), h('span', null, value)));
      c.setAttribute('role', 'button');
      c.addEventListener('click', async () => {
        const ok = A ? await A.copyText(value) : false;
        st.at = Date.now();
        st.msg = ok ? 'COPIED' : 'COPY NOT ALLOWED';
      });
      let room = d.IH / d.fs - 1.5 - 2.6;
      if (room >= 1.3) { add(c, h('div', 'dev-iso', isoUtc(now))); room -= 1.4; }
      const zones = String(p.zones || '').split(/[\s,]+/).filter(Boolean).filter(validZone).slice(0, 6);
      if (zones.length && room >= 1.6) {
        const z = h('div', 'dev-zones');
        add(c, z);
        const nz = Math.max(1, Math.min(zones.length, Math.floor(d.IW / (d.fs * 6))));
        for (const tz of zones.slice(0, nz)) {
          const t = K.zoned(new Date(now), tz);
          add(z, add(h('div', 'dev-zone'), h('span', 'kicker', (tz.split('/').pop() || tz).replace(/_/g, ' ').toUpperCase()), h('span', 'dev-zt', `${pad(t.h)}:${pad(t.m)}`)));
        }
        room -= 2.4;
      }
      const conv = parseStamp(p.ts);
      if (p.ts && room >= 1.3) {
        if (!conv) add(c, h('div', 'why', 'cannot read that timestamp'));
        else {
          const rel = conv.ms > now ? `in ${span(conv.ms - now)}` : `${span(now - conv.ms)} ago`;
          add(c, add(h('div', 'dev-conv'), h('span', 'dim', `${String(p.ts).trim().slice(0, 24)} →`),
            h('span', null, conv.from === 'date' ? `${Math.floor(conv.ms / 1000)}` : isoUtc(conv.ms)), h('span', 'dim', rel)));
        }
      }
    },
  });

  // --------------------------------------------------------------- decoder
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64bytes(s) {
    const t = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '').replace(/=+$/, '');
    if (!/^[A-Za-z0-9+/]*$/.test(t) || t.length % 4 === 1) return null;
    const out = [];
    let buf = 0, bits = 0;
    for (const ch of t) {
      buf = (buf << 6) | B64.indexOf(ch);
      bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
    }
    return out;
  }
  function utf8(bytes) {
    try {
      if (typeof root.TextDecoder === 'function') return new root.TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
      return decodeURIComponent(bytes.map((b) => `%${b.toString(16).padStart(2, '0')}`).join(''));
    } catch { return null; }
  }
  // eslint-disable-next-line no-control-regex
  const printable = (s) => s !== null && s.length > 0 && !/[\x00-\x08\x0e-\x1f\x7f]/.test(s);
  const short = (v, n = 80) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  function when(sec, now) {
    const ms = sec * 1000;
    const rel = ms > now ? `in ${span(ms - now)}` : `${span(now - ms)} ago`;
    return `${isoUtc(ms)} · ${rel}`;
  }
  // What a pasted text is, decoded: { kind, rows: [[key, value, tone?]], note }.
  // Decoding only: a JWT's signature is never checked.
  function decode(input, now = Date.now()) {
    const s = String(input || '').trim().replace(/^Bearer\s+/i, '');
    if (!s) return null;
    const jwt = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]*)$/.exec(s);
    if (jwt) {
      try {
        const hdr = JSON.parse(utf8(b64bytes(jwt[1])));
        const body = JSON.parse(utf8(b64bytes(jwt[2])));
        if (hdr && typeof hdr === 'object' && hdr.alg) {
          const rows = [['alg', `${hdr.alg}${hdr.typ ? ` · ${hdr.typ}` : ''}${hdr.kid ? ` · kid ${short(hdr.kid, 20)}` : ''}`]];
          let tone = 'ok', status = typeof (body || {}).exp === 'number' ? `expires in ${span(body.exp * 1000 - now)}` : 'no expiry';
          const TIMES = ['exp', 'nbf', 'iat', 'auth_time'];
          const claims = Object.entries(body || {}).sort(([a], [b]) => (TIMES.includes(b) ? 1 : 0) - (TIMES.includes(a) ? 1 : 0));
          for (const [k, v] of claims) {
            if ((k === 'exp' || k === 'iat' || k === 'nbf' || k === 'auth_time') && typeof v === 'number') {
              let t = '';
              if (k === 'exp' && v * 1000 < now) { t = 'hot'; tone = 'hot'; status = 'expired'; }
              if (k === 'nbf' && v * 1000 > now) { t = 'warn'; if (tone === 'ok') { tone = 'warn'; status = 'not yet valid'; } }
              rows.push([k, when(v, now), t]);
            } else rows.push([k, short(v)]);
          }
          return { kind: 'JWT', rows, status, tone, note: 'Signature not checked: decoded only.' };
        }
      } catch { /* not a JWT after all */ }
    }
    if (/^[[{]/.test(s)) {
      try {
        const v = JSON.parse(s);
        const entries = Array.isArray(v) ? v.map((x, i) => [`[${i}]`, x]) : Object.entries(v);
        return { kind: 'JSON', rows: entries.map(([k, x]) => [k, short(x)]), status: `${Array.isArray(v) ? `${v.length} items` : `${entries.length} keys`}`, tone: 'ok' };
      } catch (err) { return { kind: 'TEXT', rows: [['JSON error', short(err.message, 90), 'hot']], status: 'invalid JSON', tone: 'hot' }; }
    }
    const stamp = /^\d{9,16}(\.\d+)?$/.test(s) ? parseStamp(s) : null;
    if (stamp) return { kind: 'TIME', rows: [['UTC', isoUtc(stamp.ms)], ['local', new Date(stamp.ms).toString().slice(0, 24)], ['from', `${stamp.from} · ${stamp.ms > now ? `in ${span(stamp.ms - now)}` : `${span(now - stamp.ms)} ago`}`]], status: 'Unix time', tone: 'ok' };
    if (/%[0-9A-Fa-f]{2}/.test(s)) {
      try { const t = decodeURIComponent(s.replace(/\+/g, ' ')); return { kind: 'URL', rows: [['decoded', short(t, 300)]], status: 'URL-encoded', tone: 'ok' }; } catch { /* fall through */ }
    }
    if (/^(0x)?[0-9a-fA-F]+$/.test(s) && s.replace(/^0x/, '').length % 2 === 0 && s.replace(/^0x/, '').length >= 8 && /[a-fA-F]/.test(s)) {
      const hex = s.replace(/^0x/, '');
      const bytes = hex.match(/../g).map((x) => parseInt(x, 16));
      const t = utf8(bytes);
      return { kind: 'HEX', rows: [['bytes', String(bytes.length)], printable(t) ? ['text', short(t, 300)] : ['as number', bytes.length <= 6 ? String(parseInt(hex, 16)) : '—']], status: `${bytes.length} bytes`, tone: 'ok' };
    }
    if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(s) && s.length >= 8) {
      const bytes = b64bytes(s);
      const t = bytes ? utf8(bytes) : null;
      if (printable(t)) {
        if (/^\s*[[{]/.test(t)) { const inner = decode(t, now); if (inner && inner.kind === 'JSON') return { ...inner, kind: 'BASE64 JSON' }; }
        return { kind: 'BASE64', rows: [['text', short(t, 300)], ['bytes', String(bytes.length)]], status: `${bytes.length} bytes`, tone: 'ok' };
      }
      if (bytes && bytes.length) return { kind: 'BASE64', rows: [['bytes', String(bytes.length)], ['hex', short(bytes.slice(0, 24).map((b) => b.toString(16).padStart(2, '0')).join(' '), 80)]], status: 'binary', tone: 'ok' };
    }
    return { kind: 'TEXT', rows: [['length', `${s.length} characters`], ['text', short(s, 120)]], status: 'nothing to decode', tone: 'off' };
  }

  W.define({
    id: 'dev-decode', name: 'Decoder', category: 'dev', icon: 'fa-solid fa-unlock-keyhole',
    desc: 'Decodes what you paste: a JWT (claims and expiry, signature not checked), JSON, Base64, URL-encoded text, hex or a Unix time.',
    size: { min: [3, 2], def: [6, 3], max: [16, 6] },
    props: [{ key: 'text', label: 'Text to decode (saved with the page; for tokens use Paste on the tile, which keeps nothing)', type: 'textarea', default: '' }],
    render(c, { props: p, tile, rerender }) {
      c.classList.add('w-dev-decode');
      const A = AD();
      const d = A ? A.dims(tile) : { IW: 600, IH: 300, fs: 20 };
      const st = state(`dev-decode:${tile.id}`, { clip: null, msg: '' });
      const src = st.clip !== null ? st.clip : p.text;
      const r = decode(src);
      const hd = topHead(c, r ? `DECODE · ${r.kind}` : 'DECODE');
      if (r) hd.append(h('span', `meta ${r.tone === 'hot' ? 'hot' : r.tone === 'warn' ? 'warn' : ''}`, String(r.status || '').toUpperCase()));
      const btns = add(h('div', 'aid-btns dev-dbtns'), button('pill accent', 'Paste', async () => {
        const v = A ? await A.readClip() : null;
        if (v === null) st.msg = 'the clipboard cannot be read here; paste into the tile’s settings';
        else { st.clip = v.slice(0, 20000); st.msg = ''; }
        rerender();
      }), st.clip !== null ? button('pill', 'Clear', () => { st.clip = null; st.msg = ''; rerender(); }) : null);
      if (!r) {
        // Nothing pasted yet: one centred block (icon, what it does, Paste)
        // that takes the whole tile instead of a line of text at the top.
        add(c, add(h('div', 'empty-state dev-dempty'), h('i', 'fa-solid fa-unlock-keyhole empty-ic'),
          h('div', 'none', st.msg ? 'Nothing to decode' : 'Paste something to decode'),
          h('div', 'why', st.msg || 'A JWT, JSON, Base64, URL-encoded text or a Unix time. Nothing pasted is saved.'), btns));
        return;
      }
      const cl = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
      const kvRow = Math.max(cl(11, 0.56 * d.fs, 18) * 1.5, cl(11, 0.6 * d.fs, 19) * 1.45) + 0.2 * d.fs;
      const footPx = cl(12, 0.6 * d.fs, 19) * 1.9 + 2;
      const room = A ? Math.max(1, Math.floor((d.IH - A.headPx(d) - footPx - d.gap + 0.2 * d.fs) / kvRow)) : 4;
      const kv = add(h('div', 'dev-kv'));
      for (const [k, v, tone] of r.rows.slice(0, Math.max(1, room))) add(kv, h('span', 'dev-k', k), h('span', `dev-v${tone ? ` ${tone}` : ''}`, v));
      add(c, kv);
      const foot = add(h('div', 'dev-dfoot'), h('span', 'dim', st.msg || r.note || (r.rows.length > room ? `+${r.rows.length - room} more` : '')), btns);
      add(c, foot);
    },
  });

  // ------------------------------------------------------- on-call & freeze
  function parseFreezes(text) {
    const at = (date, time, end) => {
      const t = ymd(date);
      if (!t) return null;
      if (time) { const [hh, mm] = time.split(':').map(Number); t.setHours(hh, mm, 0, 0); } else if (end) t.setDate(t.getDate() + 1);
      return t.getTime();
    };
    return lines(text, 20).map((l) => {
      const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\s*(?:to|until|-|–|→)\s*(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\s*(.*)$/i.exec(l);
      if (!m) return null;
      const from = at(m[1], m[2], false), to = at(m[3], m[4], true);
      return from && to && to > from ? { from, to, reason: m[5].trim().slice(0, 60) || 'Deploy freeze' } : null;
    }).filter(Boolean).sort((a, b) => a.from - b.from);
  }
  function rotation(p, now) {
    const people = lines(p.people, 30).map((x) => x.slice(0, 30));
    const start = ymd(p.start);
    if (!people.length || !start) return null;
    start.setHours(Math.max(0, Math.min(23, Number(p.hour) || 0)), 0, 0, 0);
    const period = (p.every === 'daily' ? 1 : 7) * 864e5;
    const k = Math.floor((now - start.getTime()) / period);
    const idx = ((k % people.length) + people.length) % people.length;
    return { who: people[idx], next: people[(idx + 1) % people.length], until: start.getTime() + (k + 1) * period, solo: people.length === 1 };
  }

  W.define({
    id: 'dev-oncall', name: 'On-call & freeze', category: 'dev', icon: 'fa-solid fa-user-shield',
    desc: 'Who is on call now and next, from a simple rotation, and a banner when a deploy freeze is on or coming.',
    size: { min: [3, 1], def: [5, 2], max: [12, 4] },
    props: [
      { key: 'people', label: 'Rotation, one name per line', type: 'textarea', default: 'Alex\nSam\nRiley' },
      { key: 'every', label: 'Hand over', type: 'select', default: 'weekly', options: [['weekly', 'Every week'], ['daily', 'Every day']] },
      { key: 'start', label: 'Rotation started on (YYYY-MM-DD, first name on call)', type: 'text', default: '2026-01-05' },
      { key: 'hour', label: 'Hand-over hour', type: 'number', default: 10, min: 0, max: 23 },
      { key: 'me', label: 'Your name in the rotation (optional)', type: 'text', default: '' },
      { key: 'freezes', label: 'Freezes, one per line: YYYY-MM-DD HH:MM to YYYY-MM-DD HH:MM Reason', type: 'textarea', default: '2026-12-19 18:00 to 2027-01-05 09:00 Holiday freeze' },
      { key: 'warnDays', label: 'Warn this many days before a freeze', type: 'number', default: 7, min: 0, max: 60 },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-dev-oncall');
      const A = AD();
      const d = A ? A.dims(tile) : { IW: 600, IH: 180, fs: 18 };
      const now = Date.now();
      const fz = parseFreezes(p.freezes);
      const cur = fz.find((f) => f.from <= now && now < f.to);
      const soon = !cur && fz.find((f) => f.from > now && f.from - now < p.warnDays * 864e5);
      const tone = cur ? 'hot' : soon ? 'warn' : 'ok';
      const big = cur ? 'DEPLOY FREEZE' : soon ? `FREEZE IN ${span(soon.from - now).toUpperCase()}` : 'DEPLOYS OPEN';
      const sub = cur ? `${cur.reason} · ends in ${span(cur.to - now)}` : soon ? `${soon.reason} · from ${dayMon(new Date(soon.from))} ${hm(new Date(soon.from))}` : 'no freeze scheduled soon';
      const banner = add(h('div', `dev-banner ${tone}`), h('i', cur ? 'fa-solid fa-snowflake' : soon ? 'fa-solid fa-triangle-exclamation' : 'fa-solid fa-circle-check'),
        add(h('div', 'dev-btxt'), h('div', 'dev-bbig', big), d.IH > d.fs * 3 ? h('div', 'dev-bsub', sub) : null));
      const rot = rotation(p, now);
      const mine = rot && p.me && rot.who.toLowerCase() === String(p.me).trim().toLowerCase();
      const oc = rot ? add(h('div', `dev-oc${mine ? ' me' : ''}`), h('div', 'kicker', mine ? 'YOU ARE ON CALL' : 'ON CALL'), h('div', 'dev-ocname', rot.who),
        d.IH > d.fs * 4 ? h('div', 'dev-ocsub', rot.solo ? `until ${WD[new Date(rot.until).getDay()]} ${hm(new Date(rot.until))}` : `${rot.next} in ${span(rot.until - now)}`) : null) : null;
      const wide = d.IW > d.IH * 1.6;
      if (wide && oc) add(c, add(h('div', 'dev-split'), banner, oc));
      else { add(c, banner); if (oc && d.IH > d.fs * 6) add(c, oc); }
    },
  });

  // ----------------------------------------------------------------- sprint
  function sprintAt(p, now) {
    const start = ymd(p.start);
    if (!start) return null;
    const len = Math.max(1, Math.min(6, Number(p.weeks) || 2)) * 7;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((today - start) / 864e5);
    if (diff < 0) return { before: -diff, start };
    const k = Math.floor(diff / len);
    const s = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k * len);
    const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + len - 1);
    const days = [];
    for (let i = 0; i < len; i++) {
      const t = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
      if (!p.workdays || (t.getDay() !== 0 && t.getDay() !== 6)) days.push(t);
    }
    const idx = days.findIndex((t) => t.getTime() === today.getTime());
    const done = days.filter((t) => t < today).length;
    return { num: (Number(p.first) || 1) + k, s, e, days, idx, done, left: days.length - done - (idx >= 0 ? 1 : 0) };
  }

  W.define({
    id: 'dev-sprint', name: 'Sprint', category: 'dev', icon: 'fa-solid fa-person-running',
    desc: 'Where you are in the sprint: day X of Y, working days left, and the days until the next release.',
    size: { min: [2, 2], def: [4, 2], max: [12, 4] },
    props: [
      { key: 'name', label: 'Name', type: 'text', default: 'Sprint' },
      { key: 'start', label: 'First sprint started on (YYYY-MM-DD)', type: 'text', default: '2026-11-30' },
      { key: 'first', label: 'Its number', type: 'number', default: 1, min: 0, max: 100000 },
      { key: 'weeks', label: 'Length (weeks)', type: 'number', default: 2, min: 1, max: 6 },
      { key: 'workdays', label: 'Count working days only (Mon–Fri)', type: 'bool', default: true },
      { key: 'release', label: 'Next release (YYYY-MM-DD, optional)', type: 'text', default: '' },
    ],
    render(c, { props: p, tile }) {
      c.classList.add('w-dev-sprint');
      const A = AD();
      const d = A ? A.dims(tile) : { IW: 600, IH: 180, fs: 18 };
      const now = new Date();
      const sp = sprintAt(p, now);
      const name = String(p.name || 'Sprint').toUpperCase().slice(0, 20);
      if (!sp) { topHead(c, name); return none(c, 'no start date', 'set when the first sprint started, as YYYY-MM-DD'); }
      if (sp.before !== undefined) { topHead(c, name); return none(c, `starts in ${sp.before} day${sp.before === 1 ? '' : 's'}`, dayMon(sp.start)); }
      topHead(c, `${name} ${sp.num}`, d.IW > d.fs * 12 ? `${dayMon(sp.s)} – ${dayMon(sp.e)}` : '');
      const dayNo = sp.idx >= 0 ? sp.idx + 1 : sp.done;
      add(c, add(h('div', 'dev-sbig'), h('span', 'n', sp.idx >= 0 ? `Day ${dayNo}` : 'Weekend'), h('span', 'u', ` / ${sp.days.length}`)));
      const seg = add(h('div', 'dev-segs'));
      sp.days.forEach((t, i) => add(seg, h('span', i < sp.done ? 'done' : i === sp.idx ? 'today' : '')));
      add(c, seg);
      const rel = ymd(p.release);
      const bits = [sp.left <= 0 && sp.idx >= 0 ? 'last day' : `${sp.left} ${p.workdays ? 'working ' : ''}day${sp.left === 1 ? '' : 's'} left`];
      if (rel) {
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const n = Math.round((rel - today) / 864e5);
        if (n >= 0) bits.push(n === 0 ? 'release today' : `release in ${n}d`);
      }
      if (d.IH > d.fs * 4.4) add(c, h('div', `dev-ssub${rel && Math.round((rel - now) / 864e5) <= 2 ? ' warn' : ''}`, bits.join(' · ')));
    },
  });

  // Pure helpers, for tests.
  Object.assign(W.registry['dev-cron'], { parseCron, nextRuns, describeCron });
  Object.assign(W.registry['dev-decode'], { decode });
  Object.assign(W.registry['dev-oncall'], { parseFreezes, rotation });
  Object.assign(W.registry['dev-sprint'], { sprintAt });
  Object.assign(W.registry['dev-epoch'], { parseStamp });
})(typeof window !== 'undefined' ? window : globalThis);
