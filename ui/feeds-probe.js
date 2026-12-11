// Xenon-Edge: your own data on a tile: a value or a list from any JSON (or
// plain-text) address, and Prometheus queries. Feeds for widgets-probe.js.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The address is yours, so it may be on this computer or your home network
// (plain http is allowed there: 127.x, 10.x, 172.16-31.x, 192.168.x,
// 100.64/10 for Tailscale, .local, .lan, .home.arpa, .internal and bare host
// names); anywhere else it must be https. Link-local addresses (169.254.x,
// cloud metadata) are refused. Headers (a token, an API key) come from the
// tile's own settings and are sent only to that address. Answers are read up
// to 2 MB, never followed to another host, and a failure is a sentence.
'use strict';

const UA = { 'User-Agent': 'Xenon-Edge dashboard', Accept: 'application/json, text/plain;q=0.9, */*;q=0.5' };
const MAX = 2 * 1024 * 1024;
const clip = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function privateHost(h) {
  const host = h.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host === '::1') return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (/^f[cd][0-9a-f]{2}:/.test(host)) return true;
  return !host.includes('.') || /\.(local|lan|home\.arpa|internal|home|localdomain)$/.test(host);
}
function checkTarget(raw) {
  const s = clip(raw, 600);
  if (!s) return { error: 'add an address in the tile\'s settings' };
  let u;
  try { u = new URL(s); } catch { return { error: 'that is not a web address (it starts with https://)' }; }
  if (u.username || u.password) return { error: 'put a password or token in Headers, not in the address' };
  if (!/^https?:$/.test(u.protocol)) return { error: 'only http:// and https:// addresses' };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^169\.254\./.test(host) || /^fe80:/i.test(host) || host === '0.0.0.0') return { error: 'link-local addresses are not allowed' };
  if (u.protocol === 'http:' && !privateHost(u.hostname)) return { error: 'plain http only on this computer or your home network; use https://' };
  return { url: u.toString() };
}
// "Name: value" per line, at most 8; names are HTTP tokens, values one line.
function parseHeaders(raw) {
  const out = {};
  for (const line of String(raw || '').split(/\r?\n/).slice(0, 8)) {
    const m = line.match(/^\s*([A-Za-z0-9!#$%&'*+.^_`|~-]{1,64})\s*:\s*(.{0,2000})$/);
    if (m && !/[\r\n]/.test(m[2])) out[m[1]] = m[2].trim();
  }
  return out;
}
function why(err) {
  const c = String((err && err.cause && (err.cause.code || err.cause.message)) || '');
  if (err && err.name === 'TimeoutError') return 'no answer in 10 s';
  if (/ECONNREFUSED/.test(c)) return 'connection refused (is the service running?)';
  if (/ENOTFOUND|EAI_AGAIN/.test(c)) return 'host name not found';
  if (/CERT|SSL|TLS/i.test(c)) return 'certificate problem';
  return (err && err.message) || 'unreachable';
}
async function get(url, headers) {
  const t0 = Date.now();
  let r;
  try {
    r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { ...UA, ...headers } });
  } catch (err) { throw new Error(why(err)); }
  if (r.status >= 300 && r.status < 400) {
    const to = r.headers.get('location') || '';
    let same = false;
    try { same = new URL(to, url).host === new URL(url).host; } catch { /* bad header */ }
    if (!same) throw new Error(`it redirects to another site (${r.status}); use the final address`);
    return get(new URL(to, url).toString(), headers);
  }
  if (r.status === 401 || r.status === 403) throw new Error(`refused (${r.status}): check the token in Headers`);
  if (r.status === 404) throw new Error('not found (404): check the address');
  if (!r.ok) throw new Error(`the server answered ${r.status}`);
  const chunks = [];
  let size = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) { try { await reader.cancel(); } catch { /* closed */ } throw new Error('the answer is larger than 2 MB'); }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  return { text, status: r.status, ms: Date.now() - t0, type: (r.headers.get('content-type') || '').split(';')[0] };
}

// A path into JSON: a.b[0].c, [-1] from the end, $. or / prefixes, and
// .length / .count of a list or object.
function pick(obj, path) {
  const p = clip(path, 300).replace(/^\$\.?/, '').replace(/^\//, '');
  if (!p) return obj;
  const parts = [];
  for (const seg of p.split(/\.(?![^[]*\])|\//)) {
    const re = /([^[\]]+)|\[(-?\d+|"[^"]*"|'[^']*')\]/g;
    let m;
    while ((m = re.exec(seg))) parts.push(m[1] !== undefined ? m[1] : /^-?\d+$/.test(m[2]) ? Number(m[2]) : m[2].slice(1, -1));
  }
  let cur = obj;
  for (const k of parts) {
    if (cur == null) return undefined;
    if ((k === 'length' || k === 'count') && typeof cur === 'object' && !(k in cur)) { cur = Array.isArray(cur) ? cur.length : Object.keys(cur).length; continue; }
    if (typeof k === 'number' && Array.isArray(cur)) cur = cur[k < 0 ? cur.length + k : k];
    else if (/^\d+$/.test(String(k)) && Array.isArray(cur)) cur = cur[Number(k)];
    else cur = Object.prototype.hasOwnProperty.call(cur, k) ? cur[k] : undefined;
  }
  return cur;
}
function asValue(v) {
  if (v === undefined) return { kind: 'missing' };
  if (v === null) return { kind: 'text', value: 'null' };
  if (typeof v === 'boolean') return { kind: 'bool', value: v };
  if (typeof v === 'number' && Number.isFinite(v)) return { kind: 'number', value: v };
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return { kind: 'number', value: Number(t) };
    if (/^(true|false)$/i.test(t)) return { kind: 'bool', value: /^true$/i.test(t) };
    return { kind: 'text', value: t.slice(0, 200) };
  }
  if (Array.isArray(v)) return { kind: 'number', value: v.length, note: 'items in the list' };
  return { kind: 'text', value: JSON.stringify(v).slice(0, 200) };
}
const parseJson = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

async function httpValue(p) {
  const t = checkTarget(p.url);
  if (t.error) throw new Error(t.error);
  const r = await get(t.url, parseHeaders(p.headers));
  const json = parseJson(r.text);
  let v;
  if (json !== undefined) {
    v = asValue(pick(json, p.path));
    if (v.kind === 'missing') throw new Error(`nothing at "${clip(p.path, 60) || '(whole answer)'}" in the answer`);
  } else {
    const rx = clip(p.regex, 200);
    let text = r.text.trim();
    if (rx) {
      let m;
      try { m = text.match(new RegExp(rx)); } catch { throw new Error('the pattern is not a valid regular expression'); }
      if (!m) throw new Error('the pattern found nothing in the answer');
      text = m[1] !== undefined ? m[1] : m[0];
    } else if (clip(p.path, 10)) throw new Error('the answer is not JSON, so a path cannot be used (try a pattern)');
    v = asValue(text.slice(0, 2000));
  }
  return { ...v, status: r.status, ms: r.ms, host: new URL(t.url).host };
}

async function httpList(p) {
  const t = checkTarget(p.url);
  if (t.error) throw new Error(t.error);
  const r = await get(t.url, parseHeaders(p.headers));
  const json = parseJson(r.text);
  if (json === undefined) throw new Error('the answer is not JSON');
  let arr = pick(json, p.path);
  if (arr && !Array.isArray(arr) && typeof arr === 'object') arr = Object.entries(arr).map(([k, v]) => (v && typeof v === 'object' ? { key: k, ...v } : { key: k, value: v }));
  if (!Array.isArray(arr)) throw new Error(`no list at "${clip(p.path, 60) || '(whole answer)'}" (point the path at an array)`);
  let fields = clip(p.fields, 300).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4);
  if (!fields.length) {
    const first = arr.find((x) => x && typeof x === 'object');
    fields = first ? Object.keys(first).filter((k) => ['string', 'number', 'boolean'].includes(typeof first[k])).slice(0, 3) : ['value'];
  }
  const cell = (row, f) => { const v = row && typeof row === 'object' ? pick(row, f) : f === 'value' ? row : undefined; return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 120); };
  return { fields, rows: arr.slice(0, 60).map((row) => fields.map((f) => cell(row, f))), total: arr.length, host: new URL(t.url).host, ms: r.ms };
}

function promLabel(metric) {
  const m = { ...(metric || {}) };
  const name = m.__name__ || '';
  delete m.__name__;
  const rest = Object.entries(m).slice(0, 3).map(([k, v]) => `${k}=${v}`).join(', ');
  return clip(name && rest ? `${name} {${rest}}` : name || rest || 'value', 120);
}
async function promQuery(p) {
  const t = checkTarget(p.server);
  if (t.error) throw new Error(t.error);
  const q = clip(p.query, 600);
  if (!q) throw new Error('write a PromQL query in the tile\'s settings, e.g. up');
  const base = t.url.replace(/\/+$/, '').replace(/\/api\/v1.*$/, '');
  const headers = parseHeaders(p.headers);
  const ask = async (path) => {
    const r = await get(`${base}/api/v1/${path}`, headers);
    const j = parseJson(r.text);
    if (!j || j.status !== 'success') throw new Error(j && j.error ? `Prometheus: ${clip(j.error, 160)}` : 'that is not a Prometheus server (no /api/v1 answer)');
    return { data: j.data, ms: r.ms };
  };
  const now = Date.now() / 1000;
  const inst = await ask(`query?query=${encodeURIComponent(q)}&time=${now.toFixed(3)}`);
  const d = inst.data;
  let series = [];
  if (d.resultType === 'scalar') series = [{ label: 'value', value: Number(d.result[1]) }];
  else if (d.resultType === 'vector') series = d.result.slice(0, 24).map((x) => ({ label: promLabel(x.metric), value: Number(x.value[1]) }));
  else throw new Error(`the query returns ${d.resultType}; use an instant vector or scalar (e.g. rate(x[5m]))`);
  series = series.filter((s) => Number.isFinite(s.value));
  const minutes = Math.max(0, Math.min(1440, Math.round(Number(p.minutes) || 0)));
  let history = [];
  if (minutes && series.length) {
    const step = Math.max(15, Math.round((minutes * 60) / 60));
    try {
      const rg = await ask(`query_range?query=${encodeURIComponent(q)}&start=${(now - minutes * 60).toFixed(0)}&end=${now.toFixed(0)}&step=${step}`);
      const first = (rg.data.result || [])[0];
      history = first ? first.values.slice(-120).map((x) => Number(x[1])).filter(Number.isFinite) : [];
    } catch { /* the value still shows */ }
  }
  return { series, total: d.resultType === 'vector' ? d.result.length : 1, history, host: new URL(t.url).host, ms: inst.ms };
}

module.exports = {
  FEEDS: { probe_value: httpValue, probe_list: httpList, probe_prom: promQuery },
  TTL: { probe_value: 1, probe_list: 1, probe_prom: 1 },
  checkTarget, parseHeaders, pick, asValue, promLabel,
};
