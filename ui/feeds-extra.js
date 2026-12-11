// Extra web feeds for the widgets in widgets-extra-b.js, widgets-ai.js and widgets-dev.js.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

module.exports = { FEEDS: {}, TTL: {} };

// ---- AI & dev widgets ----
// Feeds for widgets-ai.js and widgets-dev.js. Keyless public APIs only; every
// host is fixed here and a widget only passes checked words (a repo, a package,
// a topic). Kept as one block, appended to the exports, so the other feeds in
// this file stay independent of it.
(function aiDevFeeds(out) {
  const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
  const list = (v, max = 12, len = 120) => clip(v, 600).split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, len));
  const count = (v, def, max) => Math.max(1, Math.min(max, Math.round(Number(v)) || def));

  async function getJson(url, headers, ms = 10000) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Xenon-Edge dashboard', ...(headers || {}) } });
    if (r.status === 403 || r.status === 429) throw new Error('rate limited by the service; it will retry later');
    if (r.status === 404) throw new Error('not found');
    if (!r.ok) throw new Error(`the service answered ${r.status}`);
    return r.json();
  }
  async function getText(url, ms = 10000) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Xenon-Edge dashboard' } });
    if (!r.ok) throw new Error(`the service answered ${r.status}`);
    return r.text();
  }
  const GH = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const REPO = /^[A-Za-z0-9_.-]{1,40}\/[A-Za-z0-9_.-]{1,100}$/;
  const repoOf = (v) => {
    const r = clip(v, 140).replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/, '');
    if (!REPO.test(r) || r.includes('..')) throw new Error('write the repository as owner/name');
    return r;
  };

  // Atlassian Statuspage hosts, checked live. Only these are fetched.
  const STATUS = {
    anthropic: ['Claude', 'status.claude.com'], openai: ['OpenAI', 'status.openai.com'],
    cursor: ['Cursor', 'status.cursor.com'], mistral: ['Mistral', 'status.mistral.ai'],
    perplexity: ['Perplexity', 'status.perplexity.com'], cohere: ['Cohere', 'status.cohere.com'],
    windsurf: ['Windsurf', 'status.windsurf.com'], elevenlabs: ['ElevenLabs', 'status.elevenlabs.io'],
    github: ['GitHub', 'www.githubstatus.com'], cloudflare: ['Cloudflare', 'www.cloudflarestatus.com'],
    npm: ['npm', 'status.npmjs.org'], docker: ['Docker', 'www.dockerstatus.com'],
    vercel: ['Vercel', 'www.vercel-status.com'], netlify: ['Netlify', 'www.netlifystatus.com'],
    digitalocean: ['DigitalOcean', 'status.digitalocean.com'], supabase: ['Supabase', 'status.supabase.com'],
    discord: ['Discord', 'discordstatus.com'],
  };
  async function statusOne(id) {
    const [name, host] = STATUS[id];
    const url = `https://${host}`;
    try {
      const d = await getJson(`${url}/api/v2/summary.json`, null, 12000);
      const st = d.status || {};
      const down = (d.components || []).filter((c) => !c.group && c.status && c.status !== 'operational')
        .slice(0, 6).map((c) => ({ name: clip(c.name, 60), status: c.status }));
      const incidents = (d.incidents || []).slice(0, 4).map((i) => ({
        name: clip(i.name, 140), impact: i.impact || 'none', status: i.status || '', updated: i.updated_at || i.created_at || '',
        url: /^https:\/\//.test(i.shortlink || '') ? i.shortlink : url,
      }));
      const maint = (d.scheduled_maintenances || []).filter((m) => m.status === 'in_progress').length;
      return { id, name, url, indicator: st.indicator || 'none', description: clip(st.description, 80) || 'Unknown', down, incidents, maint };
    } catch (err) {
      return { id, name, url, indicator: 'unknown', description: err.name === 'TimeoutError' ? 'no answer' : 'unreachable', down: [], incidents: [], maint: 0, error: true };
    }
  }
  async function statusMany(p, defaults) {
    const ids = list(p.ids || defaults, 10, 20).map((x) => x.toLowerCase()).filter((x) => STATUS[x]);
    if (!ids.length) throw new Error(`pick services from: ${Object.keys(STATUS).join(', ')}`);
    const services = await Promise.all(ids.map(statusOne));
    if (services.every((s) => s.error)) throw new Error('no status page answered (offline?)');
    return { services };
  }

  // A package's latest version and date: npm, PyPI or a GitHub release.
  const NPM = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
  const PYPI = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
  function parseSpec(raw) {
    const s = clip(raw, 140);
    const m = /^(npm|pypi|gh):(.+)$/i.exec(s);
    const src = m ? m[1].toLowerCase() : (s.includes('/') && !s.startsWith('@') ? 'gh' : 'npm');
    const name = m ? m[2] : s;
    if (src === 'npm' && NPM.test(name)) return { src, name };
    if (src === 'pypi' && PYPI.test(name)) return { src, name };
    if (src === 'gh' && REPO.test(name) && !name.includes('..')) return { src, name };
    return null;
  }
  async function pkgInfo(spec, downloads) {
    const { src, name } = spec;
    try {
      if (src === 'npm') {
        const path = name.replace('/', '%2f');
        const d = await getJson(`https://registry.npmjs.org/${path}`, null, 15000);
        const version = (d['dist-tags'] || {}).latest || '';
        const at = (d.time || {})[version] || '';
        let dl = -1;
        if (downloads) dl = await getJson(`https://api.npmjs.org/downloads/point/last-week/${name}`).then((x) => x.downloads, () => -1);
        return { src, name, version, at, downloads: dl, url: `https://www.npmjs.com/package/${name}` };
      }
      if (src === 'pypi') {
        const d = await getJson(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, null, 15000);
        const version = (d.info && d.info.version) || '';
        const files = (d.urls || []);
        const at = files.length ? files[0].upload_time_iso_8601 || '' : '';
        let dl = -1;
        if (downloads) dl = await getJson(`https://pypistats.org/api/packages/${encodeURIComponent(name.toLowerCase())}/recent`).then((x) => x.data.last_week, () => -1);
        return { src, name, version, at, downloads: dl, url: `https://pypi.org/project/${name}/` };
      }
      const d = await getJson(`https://api.github.com/repos/${name}/releases/latest`, GH);
      return { src, name, version: clip(d.tag_name, 40), at: d.published_at || '', downloads: -1,
        url: /^https:\/\/github\.com\//.test(d.html_url || '') ? d.html_url : `https://github.com/${name}/releases` };
    } catch (err) {
      return { src, name, version: '', at: '', downloads: -1, error: err.name === 'TimeoutError' ? 'no answer' : err.message };
    }
  }
  async function pkgMany(p, defaults, downloads) {
    const specs = list(p.list || defaults, 8).map(parseSpec).filter(Boolean);
    if (!specs.length) throw new Error('list packages as npm:name, pypi:name or gh:owner/repo');
    const items = await Promise.all(specs.map((s) => pkgInfo(s, downloads)));
    if (items.every((i) => i.error)) throw new Error(items[0].error || 'no registry answered');
    return { items };
  }

  const xml = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const tag = (s, t) => { const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(s); return m ? xml(m[1]) : ''; };
  const ARXIV = /^(cs|stat|math|eess|q-bio|physics)\.[A-Za-z]{2}$/;

  const FEEDS = {
    ai_status: (p) => statusMany(p, 'anthropic,openai,cursor,mistral'),
    dev_status: (p) => statusMany(p, 'github,npm,docker,cloudflare,vercel'),

    async ai_hf_models(p) {
      const sort = { trending: 'trendingScore', likes: 'likes7d', downloads: 'downloads' }[clip(p.sort, 12)] || 'trendingScore';
      const task = clip(p.task, 40).toLowerCase();
      if (task && !/^[a-z0-9-]{2,40}$/.test(task)) throw new Error('the task is a Hugging Face pipeline tag, e.g. text-generation');
      const n = count(p.count, 8, 20);
      const ex = ['pipeline_tag', 'likes', 'downloads', 'trendingScore', 'lastModified', 'safetensors'].map((e) => `expand[]=${e}`).join('&');
      const d = await getJson(`https://huggingface.co/api/models?sort=${sort}&direction=-1&limit=${n}${task ? `&pipeline_tag=${task}` : ''}&${ex}`);
      return { items: (Array.isArray(d) ? d : []).map((m) => ({
        id: clip(m.id, 100), task: m.pipeline_tag || '', likes: m.likes || 0, downloads: m.downloads || 0,
        trend: m.trendingScore || 0, params: (m.safetensors && m.safetensors.total) || 0, updated: m.lastModified || '',
      })) };
    },

    async ai_papers(p) {
      const n = count(p.count, 6, 15);
      if (clip(p.source, 10) === 'arxiv') {
        const cat = clip(p.cat, 12) || 'cs.AI';
        if (!ARXIV.test(cat)) throw new Error('an arXiv category looks like cs.AI, cs.CL or cs.LG');
        const t = await getText(`https://export.arxiv.org/api/query?search_query=cat:${cat}&sortBy=submittedDate&sortOrder=descending&max_results=${n}`, 15000);
        const items = t.split('<entry>').slice(1).map((e) => {
          const id = tag(e, 'id');
          return { id: id.replace(/^https?:\/\/arxiv\.org\/abs\//, ''), title: tag(e, 'title'), published: tag(e, 'published'),
            authors: (e.match(/<name>([\s\S]*?)<\/name>/g) || []).length, url: /^https?:\/\/arxiv\.org\//.test(id) ? id.replace(/^http:/, 'https:') : 'https://arxiv.org' };
        });
        return { source: 'arxiv', cat, items };
      }
      const d = await getJson('https://huggingface.co/api/daily_papers?limit=50');
      const items = (Array.isArray(d) ? d : []).map((x) => x.paper || {}).filter((x) => x.id && x.title)
        .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0)).slice(0, n)
        .map((x) => ({ id: clip(x.id, 20), title: xml(x.title).slice(0, 220), upvotes: x.upvotes || 0, published: x.publishedAt || '',
          summary: clip(x.ai_summary, 260), url: `https://huggingface.co/papers/${encodeURIComponent(x.id)}` }));
      return { source: 'hf', items };
    },

    async ai_hn(p) {
      const words = list(p.words || 'LLM, Claude, OpenAI, agent', 4, 30).map((w) => w.replace(/[^A-Za-z0-9 .+#-]/g, '')).filter(Boolean);
      if (!words.length) throw new Error('give one or more words to look for');
      const hours = Math.max(1, Math.min(168, Number(p.hours) || 24));
      const since = Math.floor(Date.now() / 1000) - hours * 3600;
      const min = Math.max(0, Math.min(1000, Number(p.minPoints) || 0));
      const all = await Promise.all(words.map((w) => getJson(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(w)}&tags=story&hitsPerPage=20&numericFilters=created_at_i>${since},points>=${min}`).catch(() => null)));
      if (all.every((x) => !x)) throw new Error('Hacker News search did not answer');
      const seen = new Map();
      for (const r of all) for (const h of (r && r.hits) || []) if (h.title && !seen.has(h.objectID)) seen.set(h.objectID, h);
      const n = count(p.count, 6, 15);
      const items = [...seen.values()].sort((a, b) => (b.points || 0) - (a.points || 0)).slice(0, n).map((h) => ({
        title: clip(h.title, 200), points: h.points || 0, comments: h.num_comments || 0, at: (h.created_at_i || 0) * 1000,
        site: /^https?:\/\//.test(h.url || '') ? new URL(h.url).hostname.replace(/^www\./, '') : 'news.ycombinator.com',
        url: `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`,
      }));
      return { words, items };
    },

    async ai_gh_trending(p) {
      const topic = clip(p.topic, 50).toLowerCase() || 'llm';
      if (!/^[a-z0-9][a-z0-9-]{0,49}$/.test(topic)) throw new Error('a GitHub topic is lower case words joined by dashes');
      const days = Math.max(1, Math.min(365, Number(p.days) || 30));
      const n = count(p.count, 6, 15);
      const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
      const d = await getJson(`https://api.github.com/search/repositories?q=topic:${topic}+created:%3E${since}&sort=stars&order=desc&per_page=${n}`, GH);
      return { topic, days, items: (d.items || []).map((r) => ({ name: clip(r.full_name, 100), desc: clip(r.description, 200), stars: r.stargazers_count || 0,
        lang: r.language || '', created: r.created_at || '', url: `https://github.com/${r.full_name}` })) };
    },

    ai_releases: (p) => pkgMany(p, 'npm:@anthropic-ai/claude-code, npm:@openai/codex, gh:ollama/ollama, gh:ggml-org/llama.cpp, pypi:vllm', false),
    dev_packages: (p) => pkgMany(p, 'npm:react, npm:typescript, pypi:fastapi, gh:nodejs/node', true),

    async dev_ci(p) {
      const repo = repoOf(p.repo);
      const branch = clip(p.branch, 80);
      if (branch && !/^[A-Za-z0-9._\/-]+$/.test(branch)) throw new Error('that branch name has odd characters');
      const n = count(p.count, 6, 15);
      const d = await getJson(`https://api.github.com/repos/${repo}/actions/runs?per_page=${n}${branch ? `&branch=${encodeURIComponent(branch)}` : ''}`, GH);
      return { repo, total: d.total_count || 0, runs: (d.workflow_runs || []).map((r) => ({
        name: clip(r.name, 60), title: clip(r.display_title, 140), branch: clip(r.head_branch, 60), event: r.event || '',
        status: r.status || '', conclusion: r.conclusion || '', num: r.run_number || 0, actor: clip(r.actor && r.actor.login, 40),
        started: r.run_started_at || r.created_at || '', updated: r.updated_at || '', sha: clip(r.head_sha, 7),
        url: /^https:\/\/github\.com\//.test(r.html_url || '') ? r.html_url : `https://github.com/${repo}/actions`,
      })) };
    },

    async dev_pulls(p) {
      const repo = repoOf(p.repo);
      const n = count(p.count, 6, 20);
      const [pulls, info] = await Promise.all([
        getJson(`https://api.github.com/repos/${repo}/pulls?state=open&sort=updated&direction=desc&per_page=${Math.max(n, 30)}`, GH),
        getJson(`https://api.github.com/repos/${repo}`, GH).catch(() => null),
      ]);
      const prs = Array.isArray(pulls) ? pulls : [];
      return { repo, openPrs: prs.length, openIssues: info ? Math.max(0, (info.open_issues_count || 0) - prs.length) : -1,
        items: prs.slice(0, n).map((x) => ({ num: x.number, title: clip(x.title, 160), author: clip(x.user && x.user.login, 40), draft: !!x.draft,
          updated: x.updated_at || '', created: x.created_at || '', labels: (x.labels || []).slice(0, 3).map((l) => clip(l.name, 24)),
          url: `https://github.com/${repo}/pull/${x.number}` })) };
    },

    async dev_eol(p) {
      const names = list(p.products || 'nodejs, python, ubuntu', 6, 40).map((x) => x.toLowerCase()).filter((x) => /^[a-z0-9][a-z0-9.-]{0,39}$/.test(x));
      if (!names.length) throw new Error('list endoflife.date products, e.g. nodejs, python, ubuntu');
      const rows = await Promise.all(names.map((name) => getJson(`https://endoflife.date/api/${name}.json`).then((d) => ({
        name, cycles: (Array.isArray(d) ? d : []).slice(0, 4).map((c) => ({ cycle: clip(c.cycle, 20), latest: clip(c.latest, 24), released: c.releaseDate || '',
          eol: c.eol === true || c.eol === false ? c.eol : clip(c.eol, 10), support: c.support === true || c.support === false ? c.support : clip(c.support, 10),
          lts: !!c.lts, codename: clip(c.codename, 30) })),
      }), (err) => ({ name, cycles: [], error: err.message }))));
      if (rows.every((r) => r.error)) throw new Error(rows[0].error === 'not found' ? `no product called ${names[0]} on endoflife.date` : rows[0].error);
      return { products: rows };
    },
  };
  const TTL = {
    ai_status: 5, dev_status: 5, ai_hf_models: 60, ai_papers: 60, ai_hn: 20, ai_gh_trending: 120,
    ai_releases: 60, dev_packages: 180, dev_ci: 5, dev_pulls: 15, dev_eol: 720,
  };
  out.FEEDS = out.FEEDS || {};
  out.TTL = out.TTL || {};
  Object.assign(out.FEEDS, FEEDS);
  Object.assign(out.TTL, TTL);
})(module.exports);
// ---- end AI & dev widgets ----

// ---- web & feeds widgets (extra-b) ----
// Wikipedia, RSS/Atom, Lobsters, Epic free games, Steam deals, Fear & Greed,
// hourly forecast, earthquakes, exchange-rate trend, public holidays and
// rocket launches. Keyless public HTTPS APIs only; every parameter is checked
// before a request, and answers are small plain objects (text, never HTML).
{
  const UA = { 'User-Agent': 'Xenon-Edge dashboard' };
  const clean = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
  const word = (v, max = 40) => clean(v, max).replace(/[^A-Za-z0-9 ._,-]/g, '');
  const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
  const link = (u) => (/^https:\/\/[^\s"<>]+$/i.test(String(u || '')) ? String(u).slice(0, 400) : '');
  const ymd = (d) => d.toISOString().slice(0, 10);
  // A public host name, never an address or a name on this machine's network.
  const hostOk = (host) => /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(host) && !/\.(local|lan|home|internal|localhost)$/i.test(host);

  async function getJson(url, ms = 9000) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: UA });
    if (!r.ok) throw new Error(`the service answered ${r.status}`);
    return r.json();
  }
  async function geocode(city) {
    const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`);
    const place = geo.results && geo.results[0];
    if (!place) throw new Error(`no place called “${city}”`);
    return place;
  }

  // ----- a small RSS 2.0 / RSS 1.0 / Atom reader (no DOM in the main process)
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
  function decode(s) {
    return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
      if (e[0] !== '#') return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
  }
  function plain(s, max = 300) {
    let t = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    t = decode(t.replace(/<[^>]*>/g, ' ')).replace(/<\/?[a-z][^>]*>/gi, ' ');
    return t.replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function tag(block, name) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    return m ? m[1] : '';
  }
  function parseFeed(xml, count) {
    const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
    const head = xml.slice(0, xml.search(/<(item|entry)[\s>]/i) >>> 0 || xml.length);
    const title = plain(tag(head, 'title'), 80);
    const blocks = xml.match(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];
    const items = blocks.slice(0, count).map((b) => {
      let href = '';
      if (atom) {
        const links = b.match(/<link\b[^>]*>/gi) || [];
        const pick = links.find((l) => /rel=["']alternate["']/i.test(l)) || links.find((l) => !/rel=/i.test(l)) || links[0] || '';
        const m = pick.match(/href=["']([^"']+)["']/i);
        href = m ? decode(m[1]) : '';
      } else href = plain(tag(b, 'link'), 400) || plain(tag(b, 'guid'), 400);
      const when = Date.parse(plain(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'updated') || tag(b, 'published'), 60));
      return { title: plain(tag(b, 'title'), 220) || '(untitled)', when: Number.isFinite(when) ? when : 0, url: link(href) };
    });
    return { title, items };
  }

  const ExtraB = {
    // Wikipedia: today's featured article, a random article, or the most read.
    async b_wiki(p) {
      const mode = ['featured', 'random', 'mostread'].includes(p.mode) ? p.mode : 'featured';
      if (mode === 'random') {
        const r = await getJson('https://en.wikipedia.org/api/rest_v1/page/random/summary');
        return { mode, title: plain(r.title, 120), desc: plain(r.description, 120), extract: plain(r.extract, 700), url: link(r.content_urls && r.content_urls.desktop && r.content_urls.desktop.page) };
      }
      let f = null, day = new Date();
      for (let i = 0; i < 2; i++) {   // early in the day the new list may not be out yet
        f = await getJson(`https://api.wikimedia.org/feed/v1/wikipedia/en/featured/${ymd(day).replace(/-/g, '/')}`, 12000);
        if (mode === 'mostread' ? f.mostread : f.tfa) break;
        day = new Date(day.getTime() - 864e5);
      }
      if (mode === 'mostread') {
        const arts = ((f && f.mostread && f.mostread.articles) || []).slice(0, 10);
        if (!arts.length) throw new Error('no list today yet');
        return { mode, date: ymd(day), items: arts.map((a) => ({ title: plain(a.normalizedtitle || a.title, 120), views: a.views || 0, desc: plain(a.description, 100), url: link(a.content_urls && a.content_urls.desktop && a.content_urls.desktop.page) })) };
      }
      const a = f && f.tfa;
      if (!a) throw new Error('no featured article yet today');
      return { mode, date: ymd(day), title: plain(a.normalizedtitle || a.title, 120), desc: plain(a.description, 120), extract: plain(a.extract, 700), url: link(a.content_urls && a.content_urls.desktop && a.content_urls.desktop.page) };
    },

    // Any RSS or Atom feed the user names (HTTPS, a public host).
    async b_rss(p) {
      const raw = clean(p.url, 300);
      let u;
      try { u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error('write the feed address, e.g. https://lwn.net/headlines/rss'); }
      if (u.protocol !== 'https:' || u.username || u.password || u.port || !hostOk(u.hostname)) throw new Error('only https:// feeds on a public site');
      const r = await fetch(u.href, { signal: AbortSignal.timeout(10000), headers: { ...UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
      if (!r.ok) throw new Error(`the site answered ${r.status}`);
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 4 * 1024 * 1024) throw new Error('that feed is too big');
      const xml = Buffer.from(buf).toString('utf8');
      if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error('that address is not an RSS or Atom feed');
      const out = parseFeed(xml, int(p.count, 1, 20, 8));
      return { title: out.title || u.hostname, host: u.hostname, items: out.items };
    },

    // Lobsters: the hottest stories, or one tag's.
    async b_lobsters(p) {
      const t = clean(p.tag, 20).toLowerCase();
      if (t && !/^[a-z0-9_-]{1,20}$/.test(t)) throw new Error('a tag is one word, e.g. linux');
      const list = await getJson(t ? `https://lobste.rs/t/${t}.json` : 'https://lobste.rs/hottest.json');
      return { tag: t, items: (list || []).slice(0, int(p.count, 1, 15, 8)).map((s) => ({
        title: plain(s.title, 200), score: s.score || 0, comments: s.comment_count || 0, tags: (s.tags || []).slice(0, 3).map((x) => plain(x, 20)),
        host: (() => { try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch { return ''; } })(), url: link(s.url || s.comments_url),
      })) };
    },

    // Epic Games Store: the games free right now, and the next ones.
    async b_epic(p) {
      const cc = clean(p.country, 2).toUpperCase() || 'US';
      if (!/^[A-Z]{2}$/.test(cc)) throw new Error('write a two-letter country code, e.g. US, DE, RO');
      const d = await getJson(`https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=${cc}&allowCountries=${cc}`, 12000);
      const els = (((d.data || {}).Catalog || {}).searchStore || {}).elements || [];
      const now = Date.now();
      const free = (groups) => {
        for (const g of groups || []) for (const o of g.promotionalOffers || []) {
          if (o.discountSetting && o.discountSetting.discountPercentage === 0) return { from: Date.parse(o.startDate) || 0, until: Date.parse(o.endDate) || 0 };
        }
        return null;
      };
      const slugOf = (e) => {
        const m = ((e.catalogNs || {}).mappings || []).find((x) => x.pageType === 'productHome') || ((e.offerMappings || [])[0]) || {};
        const s = m.pageSlug || e.productSlug || '';
        return /^[a-z0-9-]+(\/home)?$/.test(s) ? s.replace(/\/home$/, '') : '';
      };
      const out = { country: cc, now: [], next: [] };
      for (const e of els) {
        const pr = e.promotions || {};
        const title = plain(e.title, 100);
        if (!title || /^mystery game/i.test(title) && !slugOf(e)) {
          const up = free(pr.upcomingPromotionalOffers);
          if (up) out.next.push({ title: title || 'Mystery game', from: up.from, until: up.until, url: '' });
          continue;
        }
        const cur = free(pr.promotionalOffers);
        const slug = slugOf(e);
        const url = slug ? `https://store.epicgames.com/p/${slug}` : '';
        if (cur && cur.from <= now && now < cur.until) out.now.push({ title, until: cur.until, url });
        else {
          const up = free(pr.upcomingPromotionalOffers);
          if (up) out.next.push({ title, from: up.from, until: up.until, url });
        }
      }
      out.next.sort((a, b) => a.from - b.from);
      if (!out.now.length && !out.next.length) throw new Error('no free games listed right now');
      return out;
    },

    // Steam store: today's specials, top sellers or new releases, with prices.
    async b_steam(p) {
      const list = ['specials', 'top_sellers', 'new_releases'].includes(p.list) ? p.list : 'specials';
      const cc = clean(p.country, 2).toLowerCase() || 'us';
      if (!/^[a-z]{2}$/.test(cc)) throw new Error('write a two-letter country code, e.g. US, DE, RO');
      const d = await getJson(`https://store.steampowered.com/api/featuredcategories?cc=${cc}&l=english`, 12000);
      const seen = new Set();
      const items = [];
      for (const x of ((d[list] || {}).items || [])) {
        if (!x || seen.has(x.id) || !x.name) continue;
        seen.add(x.id);
        items.push({ name: plain(x.name, 100), discount: x.discount_percent || 0, final: x.final_price, original: x.original_price, currency: plain(x.currency, 3),
          until: x.discount_expiration ? x.discount_expiration * 1000 : 0, url: Number.isInteger(x.id) ? `https://store.steampowered.com/app/${x.id}` : '' });
      }
      if (!items.length) throw new Error('the store sent an empty list');
      return { list, country: cc.toUpperCase(), items: items.slice(0, int(p.count, 1, 10, 6)) };
    },

    // alternative.me: the crypto market's Fear & Greed index, with its last month.
    async b_feargreed() {
      const d = await getJson('https://api.alternative.me/fng/?limit=30');
      const rows = (d.data || []).map((x) => ({ v: Number(x.value), label: plain(x.value_classification, 30), at: Number(x.timestamp) * 1000 })).filter((x) => x.v >= 0 && x.v <= 100);
      if (!rows.length) throw new Error('no reading today');
      const now = rows[0];
      const ago = (n) => (rows[n] ? rows[n].v : -1);
      return { value: now.v, label: now.label, when: now.at, yesterday: ago(1), week: ago(7), month: ago(29), history: rows.map((x) => x.v).reverse() };
    },

    // Open-Meteo: the next hours' temperature, rain chance and sky.
    async b_hourly(p) {
      const place = await geocode(word(p.city) || 'Bucharest');
      const f = p.units === 'f';
      const n = int(p.hours, 6, 48, 24);
      const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&hourly=temperature_2m,precipitation_probability,weather_code,is_day&forecast_hours=${n}&timezone=auto${f ? '&temperature_unit=fahrenheit' : ''}`);
      const hr = d.hourly || {};
      return {
        place: [place.name, place.country_code].filter(Boolean).join(', '), unit: f ? 'F' : 'C',
        hours: (hr.time || []).map((t, i) => ({ t: String(t).slice(11, 13), temp: hr.temperature_2m[i], pop: hr.precipitation_probability[i], code: hr.weather_code[i], day: hr.is_day[i] === 1 })),
      };
    },

    // USGS: the latest earthquakes above a magnitude.
    async b_quakes(p) {
      const min = ['2.5', '4.5', 'significant'].includes(String(p.min)) ? String(p.min) : '4.5';
      const period = p.period === 'week' ? 'week' : 'day';
      const d = await getJson(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${min}_${period}.geojson`, 12000);
      const all = (d.features || []).map((f) => f.properties || {}).filter((q) => q.type === 'earthquake' || !q.type);
      const items = all.sort((a, b) => b.time - a.time).slice(0, 12).map((q) => ({ mag: q.mag, place: plain(q.place, 100), time: q.time, tsunami: !!q.tsunami, alert: plain(q.alert, 10), url: link(q.url) }));
      const top = all.reduce((m, q) => (!m || q.mag > m.mag ? q : m), null);
      return { min, period, count: all.length, strongest: top ? { mag: top.mag, place: plain(top.place, 100), time: top.time } : null, items };
    },

    // Frankfurter (European Central Bank): one rate over the last days.
    async b_fxtrend(p) {
      const base = word(p.base, 3).toUpperCase() || 'EUR';
      const to = word(p.to, 3).toUpperCase() || 'USD';
      if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(to)) throw new Error('write three-letter currency codes, e.g. EUR and USD');
      if (base === to) throw new Error('pick two different currencies');
      const days = int(p.days, 7, 365, 30);
      const d = await getJson(`https://api.frankfurter.app/${ymd(new Date(Date.now() - days * 864e5))}..?from=${base}&to=${to}`);
      const dates = Object.keys(d.rates || {}).sort();
      const points = dates.map((k) => d.rates[k][to]).filter((v) => v > 0);
      if (points.length < 2) throw new Error(`no rates for ${base} → ${to}`);
      return { base, to, days, start: dates[0], end: dates[dates.length - 1], points, min: Math.min(...points), max: Math.max(...points) };
    },

    // Nager.Date: the next public holidays in a country.
    async b_holidays(p) {
      const cc = clean(p.country, 2).toUpperCase();
      if (!/^[A-Z]{2}$/.test(cc)) throw new Error('write a two-letter country code, e.g. RO, DE, US');
      const r = await fetch(`https://date.nager.at/api/v3/NextPublicHolidays/${cc}`, { signal: AbortSignal.timeout(9000), headers: UA });
      // An unknown code is answered 404, or 500 by this service.
      if ([204, 400, 404, 500].includes(r.status)) throw new Error(`no holiday calendar for ${cc}`);
      if (!r.ok) throw new Error(`the service answered ${r.status}`);
      const list = await r.json();
      const seen = new Set();
      const items = [];
      for (const x of list || []) {
        const k = `${x.date}|${x.name}`;
        if (seen.has(k)) continue;
        seen.add(k);
        items.push({ date: plain(x.date, 10), name: plain(x.name, 80), local: plain(x.localName, 80), national: x.global !== false });
      }
      return { country: cc, items: items.slice(0, int(p.count, 1, 12, 6)) };
    },

    // The Space Devs (Launch Library 2): the next rocket launches.
    async b_launches(p) {
      const d = await getJson('https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=12&mode=list', 12000);
      const now = Date.now();
      const items = (d.results || [])
        .filter((l) => Date.parse(l.net) > now - 3600e3 && !/^(Success|Failure|Partial Failure)$/i.test((l.status && l.status.abbrev) || ''))
        .slice(0, int(p.count, 1, 8, 4))
        .map((l) => ({ name: plain(l.name, 120), net: Date.parse(l.net) || 0, status: plain(l.status && l.status.abbrev, 20), provider: plain(l.lsp_name, 80),
          where: plain(String(l.location || '').split(',')[0], 80), kind: plain(l.mission_type, 40) }));
      if (!items.length) throw new Error('no launches scheduled');
      return { items };
    },
  };
  const ExtraBTtl = { b_wiki: 60, b_rss: 15, b_lobsters: 15, b_epic: 180, b_steam: 60, b_feargreed: 120, b_hourly: 30, b_quakes: 10, b_fxtrend: 360, b_holidays: 720, b_launches: 60 };
  for (const [k, fn] of Object.entries(ExtraB)) if (!module.exports.FEEDS[k]) { module.exports.FEEDS[k] = fn; module.exports.TTL[k] = ExtraBTtl[k]; }
  module.exports._parseFeedB = parseFeed;   // for the offline tests
}
// ---- end web & feeds widgets (extra-b) ----
