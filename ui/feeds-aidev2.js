// Xenon-Edge: web feeds for widgets-ai2.js and widgets-dev2.js.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keyless public APIs on fixed hosts, plus two local readers: Ollama on
// 127.0.0.1 and an HTTP status check that may also reach this computer's own
// ports (http://localhost, http://127.0.0.1). A widget passes a feed name and
// a few words; every one is checked here before any request, and a failure
// comes back as a sentence a person can read. Nothing here holds a key.
'use strict';

const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const list = (v, max = 12, len = 120) => clip(v, 1200).split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, len));
const count = (v, def, max) => Math.max(1, Math.min(max, Math.round(Number(v)) || def));
const UA = { 'User-Agent': 'Xenon-Edge dashboard' };

async function getJson(url, headers, ms = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { ...UA, ...(headers || {}) } });
  if (r.status === 429 || r.status === 403) throw new Error('rate limited by the service; it will retry later');
  if (r.status === 404) throw new Error('not found');
  if (r.status === 401) throw new Error('not public (it needs a sign-in)');
  if (!r.ok) throw new Error(`the service answered ${r.status}`);
  return r.json();
}
const ent = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16))))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// ------------------------------------------------------------------ Ollama
// Only 127.0.0.1, only the port given (11434 unless changed), short timeouts:
// a local server either answers at once or is not running.
async function ollama(p) {
  const port = Math.round(Number(p.port) || 11434);
  if (!(port >= 1 && port <= 65535)) throw new Error('the port must be a number from 1 to 65535');
  const base = `http://127.0.0.1:${port}`;
  const get = (path) => fetch(`${base}${path}`, { signal: AbortSignal.timeout(2500) }).then((r) => {
    if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
    return r.json();
  });
  let tags;
  try { tags = await get('/api/tags'); } catch (err) {
    if (/^Ollama answered/.test(err.message)) throw err;
    throw new Error(`Ollama is not running on 127.0.0.1:${port}`);
  }
  const [ps, ver] = await Promise.all([get('/api/ps').catch(() => ({ models: [] })), get('/api/version').catch(() => ({}))]);
  const det = (m) => m.details || {};
  return {
    port, version: clip(ver.version, 20),
    models: (tags.models || []).slice(0, 60).map((m) => ({
      name: clip(m.name || m.model, 80), size: Number(m.size) || 0, modified: m.modified_at || '',
      params: clip(det(m).parameter_size, 12), quant: clip(det(m).quantization_level, 16), family: clip(det(m).family, 20),
    })),
    running: (ps.models || []).slice(0, 12).map((m) => ({
      name: clip(m.name || m.model, 80), size: Number(m.size) || 0, vram: Number(m.size_vram) || 0, expires: m.expires_at || '',
      params: clip(det(m).parameter_size, 12), quant: clip(det(m).quantization_level, 16), ctx: Number(m.context_length) || 0,
    })),
  };
}

// --------------------------------------------------------------- OpenRouter
// The public model list (keyless, ~1 MB), kept for half an hour and filtered
// here, so a tile receives only the rows it shows.
let orCache = { at: 0, data: null };
async function openrouterModels() {
  if (orCache.data && Date.now() - orCache.at < 30 * 60 * 1000) return orCache.data;
  const d = await getJson('https://openrouter.ai/api/v1/models', null, 20000);
  const per = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n * 1e6 : -1; };
  const data = (d.data || []).filter((m) => m && typeof m.id === 'string' && !/:batch$|^openrouter\//.test(m.id)).map((m) => ({
    id: clip(m.id, 100), name: clip(String(m.name || m.id).replace(/^[^:]{1,30}:\s*/, ''), 80),
    vendor: clip(m.id.split('/')[0], 40), ctx: Number(m.context_length) || 0, created: (Number(m.created) || 0) * 1000,
    inP: per(m.pricing && m.pricing.prompt), outP: per(m.pricing && m.pricing.completion),
    cacheP: per(m.pricing && m.pricing.input_cache_read),
    maxOut: Number(m.top_provider && m.top_provider.max_completion_tokens) || 0,
    vision: /image/.test((m.architecture && m.architecture.modality) || ''), open: !!m.is_open_weight,
  })).filter((m) => m.inP >= 0 && m.outP >= 0);
  orCache = { at: Date.now(), data };
  return data;
}
const SLUG = /^[a-z0-9][a-z0-9._-]{0,40}$/;
async function openrouter(p) {
  const vendors = list(String(p.vendors || '').toLowerCase(), 16, 40).filter((v) => SLUG.test(v));
  if (String(p.vendors || '').trim() && !vendors.length) throw new Error('list vendors as OpenRouter writes them: anthropic, openai, google, …');
  const q = clip(p.q, 40).toLowerCase().replace(/[^a-z0-9 .:-]/g, '');
  const sort = ['in', 'out', 'ctx', 'new'].includes(p.sort) ? p.sort : 'new';
  const n = count(p.count, 12, 40);
  const per = Math.max(0, Math.min(5, Math.round(Number(p.perVendor) || 0)));
  let rows = (await openrouterModels()).slice();
  if (vendors.length) rows = rows.filter((m) => vendors.includes(m.vendor));
  if (q) rows = rows.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(q));
  if (!p.free) rows = rows.filter((m) => !/:free$/.test(m.id) && (m.inP > 0 || m.outP > 0));
  const by = { in: (a, b) => a.inP - b.inP || a.outP - b.outP, out: (a, b) => a.outP - b.outP || a.inP - b.inP, ctx: (a, b) => b.ctx - a.ctx || a.inP - b.inP, new: (a, b) => b.created - a.created };
  rows.sort(by[sort]);
  // perVendor: the newest (or largest) few of each vendor, for side-by-side views.
  if (per > 0) {
    const seen = {};
    rows = rows.filter((m) => { seen[m.vendor] = (seen[m.vendor] || 0) + 1; return seen[m.vendor] <= per; });
  }
  return { total: rows.length, items: rows.slice(0, n) };
}

// ------------------------------------------------------------- Hugging Face
const HF_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;
async function hfModel(p) {
  const id = clip(p.id, 200).replace(/^https:\/\/huggingface\.co\//, '').replace(/\/+$/, '');
  if (!HF_ID.test(id) || id.includes('..')) throw new Error('write the model as owner/name, e.g. Qwen/Qwen3-8B');
  const d = await getJson(`https://huggingface.co/api/models/${id}`, null, 15000);
  const card = d.cardData || {};
  const tags = (d.tags || []).map((t) => clip(t, 40));
  const license = clip(card.license || (tags.find((t) => t.startsWith('license:')) || '').slice(8), 30);
  const base = Array.isArray(card.base_model) ? card.base_model[0] : card.base_model;
  const st = d.safetensors || {};
  const dtypes = Object.keys(st.parameters || {}).slice(0, 4);
  const plain = tags.filter((t) => !/^(license|arxiv|base_model|region|deploy|endpoints_compatible|eval-results|doi|dataset):?/.test(t) && t !== d.pipeline_tag && t !== d.library_name).slice(0, 10);
  return {
    id: clip(d.id || id, 200), author: clip(d.author, 60), task: clip(d.pipeline_tag, 40), library: clip(d.library_name, 30),
    license, gated: !!d.gated, downloads: Number(d.downloads) || 0, likes: Number(d.likes) || 0,
    params: Number(st.total) || 0, dtypes, base: clip(base, 120), tags: plain,
    created: d.createdAt || '', modified: d.lastModified || '', storage: Number(d.usedStorage) || 0,
    files: (d.siblings || []).length, url: `https://huggingface.co/${id}`,
  };
}

// ----------------------------------------------------------- Stack Overflow
const TAG = /^[a-z0-9][a-z0-9+#.-]{0,34}$/;
async function stackoverflow(p) {
  const tag = clip(p.tag, 35).toLowerCase();
  if (!TAG.test(tag)) throw new Error('write one Stack Overflow tag, e.g. javascript or c#');
  const n = count(p.count, 8, 20);
  const sort = ['newest', 'unanswered', 'hot', 'week', 'votes'].includes(p.sort) ? p.sort : 'newest';
  const path = sort === 'unanswered' ? 'questions/no-answers' : 'questions';
  const s = { newest: 'creation', unanswered: 'creation', hot: 'hot', week: 'week', votes: 'votes' }[sort];
  const d = await getJson(`https://api.stackexchange.com/2.3/${path}?order=desc&sort=${s}&tagged=${encodeURIComponent(tag)}&site=stackoverflow&pagesize=${n}`, null, 12000);
  if (d.error_message) throw new Error(ent(d.error_message).slice(0, 120));
  return {
    tag, sort, quota: Number(d.quota_remaining) >= 0 ? Number(d.quota_remaining) : -1,
    items: (d.items || []).map((q) => ({
      id: q.question_id, title: clip(ent(q.title), 220), score: Number(q.score) || 0, answers: Number(q.answer_count) || 0,
      views: Number(q.view_count) || 0, answered: !!q.is_answered, accepted: !!q.accepted_answer_id, closed: !!q.closed_date,
      tags: (q.tags || []).slice(0, 5).map((t) => clip(t, 30)), at: (Number(q.creation_date) || 0) * 1000,
      url: /^https:\/\/stackoverflow\.com\//.test(q.link || '') ? q.link : `https://stackoverflow.com/q/${Number(q.question_id) || 0}`,
    })),
  };
}

// ---------------------------------------------------------- HTTP status board
// https to any named host; plain http only to this computer. No user name or
// password in a URL, no other schemes. Redirects are reported, not followed.
function checkUrl(raw) {
  const s = clip(raw, 300);
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.username || u.password) return null;
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  if (u.protocol === 'https:' && (local || /^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(u.hostname))) return u.toString();
  if (u.protocol === 'http:' && local) return u.toString();
  return null;
}
function expectedStatus(input = '200-399') {
  const ranges = String(input).split(',').map((part) => {
    const m = /^([1-5]\d\d)(?:-([1-5]\d\d))?$/.exec(part.trim());
    if (!m || (m[2] && m[2] < m[1])) throw Error('Expected HTTP statuses like 200-299,301');
    return [Number(m[1]), Number(m[2] || m[1])];
  });
  return (status) => ranges.some(([min, max]) => status >= min && status <= max);
}
async function probe(url, matches) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { ...UA, Accept: '*/*' } });
    const ms = Date.now() - t0;
    try { if (r.body && r.body.cancel) await r.body.cancel(); } catch { /* already closed */ }
    return { url, status: r.status, ms, up: matches(r.status) };
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'no answer in 8 s'
      : /ECONNREFUSED/.test(String(err.cause && err.cause.code)) ? 'connection refused'
        : /ENOTFOUND|EAI_AGAIN/.test(String(err.cause && err.cause.code)) ? 'name not found'
          : /CERT|SSL|TLS/i.test(String((err.cause && (err.cause.code || err.cause.message)) || '')) ? 'certificate problem' : 'unreachable';
    return { url, status: 0, ms: -1, up: false, error: why };
  }
}
async function httpBoard(p) {
  const raw = list(p.urls, 10, 300);
  const urls = raw.map(checkUrl).filter(Boolean);
  if (!urls.length) throw new Error('list https:// addresses (or http://localhost:port)');
  const matches = expectedStatus(p.expected);
  return { items: await Promise.all(urls.slice(0, 10).map((url) => probe(url, matches))) };
}

// -------------------------------------------------------------- npm versions
const NPM = /^(@[a-z0-9][a-z0-9._~-]{0,60}\/)?[a-z0-9][a-z0-9._~-]{0,100}$/;
async function npmVersions(p) {
  const name = clip(p.pkg, 160).toLowerCase();
  if (!NPM.test(name)) throw new Error('write an npm package name, e.g. react or @types/node');
  const d = await getJson(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, { Accept: 'application/vnd.npm.install-v1+json' }, 20000);
  const versions = Object.keys(d.versions || {}).filter((v) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v));
  const tags = {};
  for (const [k, v] of Object.entries(d['dist-tags'] || {}).slice(0, 8)) tags[clip(k, 20)] = clip(v, 60);
  // Releases first, newest last; at most 600 so a busy package stays small.
  const rel = versions.filter((v) => !v.includes('-'));
  const pre = versions.filter((v) => v.includes('-')).slice(-200);
  return { name, tags, versions: [...rel.slice(-400), ...pre], modified: d.modified || '' };
}

// --------------------------------------------------------- Docker Hub tags
const IMG = /^([a-z0-9]+(?:[._-][a-z0-9]+)*\/)?[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
async function dockerTags(p) {
  const raw = clip(p.image, 120).toLowerCase().replace(/^docker\.io\//, '').replace(/:.*$/, '');
  if (!IMG.test(raw) || raw.length > 100) throw new Error('write a Docker Hub image, e.g. node or grafana/grafana');
  const [ns, name] = raw.includes('/') ? raw.split('/') : ['library', raw];
  const n = count(p.count, 8, 25);
  const filter = clip(p.filter, 30).toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const base = `https://hub.docker.com/v2/repositories/${ns}/${name}`;
  const [repo, tags] = await Promise.all([
    getJson(`${base}/`, null, 12000).catch(() => ({})),
    getJson(`${base}/tags?page_size=${Math.min(100, filter ? 100 : n)}&ordering=last_updated${filter ? `&name=${encodeURIComponent(filter)}` : ''}`, null, 12000),
  ]);
  const page = ns === 'library' ? `https://hub.docker.com/_/${name}` : `https://hub.docker.com/r/${ns}/${name}`;
  return {
    image: ns === 'library' ? name : `${ns}/${name}`, pulls: Number(repo.pull_count) || -1, stars: Number(repo.star_count) || -1,
    desc: clip(repo.description, 140), page, total: Number(tags.count) || 0,
    items: (tags.results || []).slice(0, n).map((t) => ({
      name: clip(t.name, 80), at: t.last_updated || t.tag_last_pushed || '', size: Number(t.full_size) || 0,
      archs: [...new Set((t.images || []).map((i) => clip(i.architecture, 12) + (i.variant ? `/${clip(i.variant, 6)}` : '')).filter((a) => a && a !== 'unknown'))].slice(0, 8),
      digest: clip(t.digest, 80),
    })),
  };
}

module.exports = {
  FEEDS: {
    ai2_ollama: ollama,
    ai2_openrouter: openrouter,
    ai2_hf_model: hfModel,
    dev2_so: stackoverflow,
    dev2_http: httpBoard,
    dev2_npm_versions: npmVersions,
    dev2_docker_tags: dockerTags,
  },
  TTL: { ai2_ollama: 1, ai2_openrouter: 60, ai2_hf_model: 60, dev2_so: 15, dev2_http: 1, dev2_npm_versions: 180, dev2_docker_tags: 60 },
  // For tests.
  _checkUrl: checkUrl, expectedStatus,
};
