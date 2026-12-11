// EdgeLine: the plugin registry (install, list, enable, permissions, serving).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Lives in the Electron main process, the only trusted place on the UI side.
// Plugins are folders under ~/.local/share/edgeline/plugins/<id>/ (plus the
// read-only examples shipped with the app). Every file a tile loads comes
// through serve(), which refuses paths outside the plugin, sets a strict CSP
// and injects the bridge. Storage, secrets and network requests from tiles
// arrive through rpc() and are checked against the grants kept here, whatever
// the renderer already checked.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readZip, writeZip, safeName } = require('./zip');
const M = require('./manifest');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const MANIFEST_CACHE = '.edgeline-manifest.json';
const CACHE_V = 3; // bump when manifest normalisation changes
const FETCH_CAP = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15000;
const LOG_LINES = 300;

// ------------------------------------------------------------ reading packages

// Files of a folder, zip, .edgeplugin or .icuewidget: [{ name, data }].
function readSource(src) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    const out = [];
    let total = 0;
    const walk = (dir, rel) => {
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (d.name === '.git' || d.name === 'node_modules' || d.name === MANIFEST_CACHE) continue;
        const abs = path.join(dir, d.name);
        const r = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) walk(abs, r);
        else if (d.isFile()) {
          const data = fs.readFileSync(abs);
          total += data.length;
          if (total > 64 * 1024 * 1024) throw new Error('folder is larger than 64 MB');
          if (out.length > 4000) throw new Error('folder has too many files');
          out.push({ name: r, data });
        }
      }
    };
    walk(src, '');
    return out;
  }
  if (st.size > 64 * 1024 * 1024) throw new Error('package is larger than 64 MB');
  return readZip(fs.readFileSync(src));
}

// A package may wrap everything in one top folder; strip it.
function rootFiles(files) {
  if (files.some((f) => f.name === 'manifest.json')) return files;
  const tops = new Set(files.map((f) => f.name.split('/')[0]));
  if (tops.size === 1) {
    const top = [...tops][0];
    if (files.some((f) => f.name === `${top}/manifest.json`)) {
      return files.map((f) => ({ name: f.name.slice(top.length + 1), data: f.data }));
    }
  }
  return files;
}

// Reads and checks a package without installing it.
function analyse(files, srcName = '') {
  files = rootFiles(files);
  const byName = new Map(files.map((f) => [f.name, f]));
  const has = (p) => { const n = safeName(p); return !!n && byName.has(n); };
  const mf = byName.get('manifest.json');
  if (!mf) return { errors: ['no manifest.json at the top of the package'], warnings: [], manifest: null, files };
  let raw;
  try { raw = JSON.parse(mf.data.toString('utf8').replace(/^﻿/, '')); } catch (e) {
    return { errors: [`manifest.json is not valid JSON: ${e.message}`], warnings: [], manifest: null, files };
  }
  let icueSupported = true;
  const isIcue = /\.icuewidget$/i.test(srcName) || Array.isArray(raw.supported_devices) || 'preview_icon' in raw;
  if (isIcue) {
    const html = byName.get('index.html');
    let tr = null;
    try { tr = byName.get('translation.json') ? JSON.parse(byName.get('translation.json').data.toString('utf8')) : null; } catch { tr = null; }
    const conv = M.fromIcue(raw, html ? html.data.toString('utf8') : '', tr);
    raw = conv.manifest;
    icueSupported = conv.supported;
  }
  const res = M.validate(raw, has);
  if (isIcue && !icueSupported) res.errors.push('this iCUE widget does not support the dashboard LCD (supported_devices has no dashboard_lcd)');
  if (isIcue && res.manifest && res.manifest.icue.platforms.length && !res.manifest.icue.platforms.includes('linux')) {
    res.warnings.push(`made for ${res.manifest.icue.platforms.join(', ')}; anything that needs a Windows-only helper shows the widget's own offline state`);
  }
  return { ...res, files };
}


// providers: { <topic>: { act(action, params), reads: [actions that only read] } }.
// A plugin calls "<topic>.<verb>"; reads need the topic grant, the rest the
// "<topic>.control" action grant.
// The agent's desktop-integration domains a plugin can be granted (docs/DBUS.md).
const SYSTEM_DOMAINS = ['network', 'power', 'bluetooth', 'audio', 'services', 'storage', 'session', 'desktop', 'printers'];

function createRegistry({ userData, kitDir, bundledDir, safeStorage, onChange = () => {}, confirmOpen, openExternal, providers = {}, agent = null, confirmAction = null }) {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const userDir = process.env.EDGELINE_PLUGINS_DIR || path.join(dataHome, 'edgeline', 'plugins');
  const stateFile = path.join(userData, 'plugins.json');
  const storageDir = path.join(userData, 'plugin-data');
  const secretsDir = path.join(userData, 'plugin-secrets');
  const pending = new Map();
  const logs = new Map();
  let plugins = new Map(); // id -> { manifest, dir, bundled }
  const revs = new Map(); // id -> bumped whenever its files change (hot reload)
  const watchers = new Map(); // real dir -> fs.FSWatcher
  const isLink = (d) => { try { return fs.lstatSync(d).isSymbolicLink(); } catch { return false; } };
  let state = { plugins: {} };

  // ------------------------------------------------------------ state

  function loadState() {
    try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { state = { plugins: {} }; }
    if (!state.plugins || typeof state.plugins !== 'object') state.plugins = {};
  }
  function saveState() {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmp = `${stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, stateFile);
  }
  function entry(id) {
    if (!state.plugins[id]) state.plugins[id] = { enabled: true, grants: {} };
    return state.plugins[id];
  }

  function log(id, level, msg) {
    if (!logs.has(id)) logs.set(id, []);
    const l = logs.get(id);
    l.push({ t: Date.now(), level, msg: String(msg).slice(0, 2000) });
    if (l.length > LOG_LINES) l.splice(0, l.length - LOG_LINES);
  }

  // ------------------------------------------------------------ index

  function readInstalled(dir, bundled) {
    const cache = path.join(dir, MANIFEST_CACHE);
    if (!bundled && fs.existsSync(cache)) {
      try { const c = JSON.parse(fs.readFileSync(cache, 'utf8')); if (c._v === CACHE_V) return c; } catch { /* re-analyse */ }
    }
    const res = analyse(readSource(dir), '');
    if (!res.manifest || res.errors.length) throw new Error(res.errors.join('; '));
    return res.manifest;
  }

  function rescan() {
    loadState();
    const next = new Map();
    const scan = (root, bundled) => {
      let dirs = [];
      // Symlinks count too: `edgeline-plugin dev` links a work folder in.
      try {
        dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')
          && (d.isDirectory() || (d.isSymbolicLink() && (() => { try { return fs.statSync(path.join(root, d.name)).isDirectory(); } catch { return false; } })())));
      } catch { return; }
      for (const d of dirs) {
        const dir = path.join(root, d.name);
        try {
          const manifest = readInstalled(dir, bundled);
          if (!bundled && next.has(manifest.id) && !next.get(manifest.id).bundled) continue;
          next.set(manifest.id, { manifest, dir, bundled });
        } catch (e) {
          log(d.name, 'error', `could not load: ${e.message}`);
        }
      }
    };
    if (bundledDir) scan(bundledDir, true);
    scan(userDir, false); // a user install of the same id overrides an example
    plugins = next;
    // A plugin seen for the first time gets the permissions its manifest
    // declares only if it shipped with the app; user installs were approved
    // in the install sheet, which wrote their grants.
    let dirty = false;
    for (const [id, p] of plugins) {
      if (!state.plugins[id]) {
        state.plugins[id] = { enabled: true, grants: {} };
        if (p.bundled) for (const perm of p.manifest.permissions) if (perm.available) state.plugins[id].grants[perm.key] = true;
        dirty = true;
      }
      // A bundled plugin that gains a permission in an update gets it too;
      // `seen` remembers what was offered, so one the user turned off stays off.
      if (p.bundled) {
        const st = state.plugins[id];
        const seen = new Set(st.seen || Object.keys(st.grants || {}));
        for (const perm of p.manifest.permissions) {
          if (!perm.available || seen.has(perm.key)) continue;
          st.grants = st.grants || {};
          st.grants[perm.key] = true;
          seen.add(perm.key);
          dirty = true;
        }
        if (!st.seen || st.seen.length !== seen.size) { st.seen = [...seen]; dirty = true; }
      }
    }
    if (dirty) try { saveState(); } catch { /* read-only home: keep in memory */ }
  }

  function publicView(id) {
    const p = plugins.get(id);
    const s = entry(id);
    return {
      ...p.manifest, bundled: p.bundled, enabled: s.enabled !== false,
      grants: { ...s.grants }, installedAt: s.installedAt || null, source: s.source || (p.bundled ? 'built in' : ''),
      iconUrl: p.manifest.icon ? `edgeline-plugin://${id}/${p.manifest.icon}?r=${revs.get(id) || 0}` : '',
      rev: revs.get(id) || 0, dev: !p.bundled && isLink(p.dir),
    };
  }

  function list() {
    return [...plugins.keys()].sort().map(publicView);
  }

  // ------------------------------------------------------------ install

  function inspect(src) {
    const files = readSource(src);
    const res = analyse(files, path.basename(src));
    const token = crypto.randomBytes(12).toString('hex');
    const total = res.files.reduce((n, f) => n + f.data.length, 0);
    if (res.manifest) pending.set(token, { files: res.files, manifest: res.manifest, src, at: Date.now() });
    for (const [k, v] of pending) if (Date.now() - v.at > 30 * 60 * 1000) pending.delete(k);
    const existing = res.manifest && plugins.get(res.manifest.id);
    return {
      token: res.manifest && !res.errors.length ? token : null,
      manifest: res.manifest, errors: res.errors, warnings: res.warnings,
      files: res.files.length, bytes: total, source: path.basename(src),
      existing: existing ? { version: existing.manifest.version, bundled: existing.bundled } : null,
    };
  }

  function install(token, grantKeys) {
    const p = pending.get(token);
    if (!p) throw new Error('that import expired; choose the package again');
    pending.delete(token);
    const id = p.manifest.id;
    fs.mkdirSync(userDir, { recursive: true });
    const final = path.join(userDir, id);
    const tmp = path.join(userDir, `.${id}.${process.pid}.tmp`);
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const f of p.files) {
      const n = safeName(f.name);
      if (!n) continue;
      const abs = path.join(tmp, n);
      if (!abs.startsWith(tmp + path.sep)) continue;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.data);
    }
    fs.writeFileSync(path.join(tmp, MANIFEST_CACHE), JSON.stringify({ ...p.manifest, _v: CACHE_V }, null, 2));
    const old = path.join(userDir, `.${id}.old`);
    fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(final)) fs.renameSync(final, old);
    fs.renameSync(tmp, final);
    fs.rmSync(old, { recursive: true, force: true });
    loadState();
    const s = entry(id);
    const allowed = new Set(p.manifest.permissions.filter((x) => x.available).map((x) => x.key));
    s.grants = {};
    for (const k of grantKeys || []) if (allowed.has(k)) s.grants[k] = true;
    s.enabled = true;
    s.installedAt = new Date().toISOString();
    s.source = path.basename(p.src);
    saveState();
    log(id, 'info', `installed ${p.manifest.version} from ${s.source}`);
    rescan();
    onChange();
    return publicView(id);
  }

  function uninstall(id) {
    const p = plugins.get(id);
    if (!p) throw new Error('no such plugin');
    if (p.bundled) throw new Error('plugins that ship with EdgeLine can be turned off but not removed');
    fs.rmSync(p.dir, { recursive: true, force: true });
    delete state.plugins[id];
    saveState();
    fs.rmSync(path.join(storageDir, `${id}.json`), { force: true });
    fs.rmSync(path.join(secretsDir, `${id}.json`), { force: true });
    rescan();
    onChange();
    return true;
  }

  function setEnabled(id, on) {
    if (!plugins.has(id)) throw new Error('no such plugin');
    entry(id).enabled = !!on;
    saveState();
    log(id, 'info', on ? 'turned on' : 'turned off');
    onChange();
    return publicView(id);
  }

  function setGrant(id, key, on) {
    const p = plugins.get(id);
    if (!p) throw new Error('no such plugin');
    const perm = p.manifest.permissions.find((x) => x.key === key);
    if (!perm) throw new Error('the plugin does not ask for that');
    if (on && !perm.available) throw new Error('that permission is not available yet');
    const s = entry(id);
    s.grants[key] = !!on;
    saveState();
    log(id, 'info', `${on ? 'allowed' : 'revoked'}: ${perm.label}`);
    onChange();
    return publicView(id);
  }

  // Packs a plugin folder into an .edgeplugin (the SDK's `pack`).
  function pack(dir, outFile) {
    const res = analyse(readSource(dir), '');
    if (!res.manifest || res.errors.length) throw new Error(res.errors.join('; '));
    const buf = writeZip(res.files.map((f) => ({ name: f.name, data: f.data })));
    fs.writeFileSync(outFile, buf);
    return { file: outFile, bytes: buf.length, id: res.manifest.id, version: res.manifest.version };
  }

  // ------------------------------------------------------------ grants

  const granted = (id, key) => {
    const s = state.plugins[id];
    return !!(s && s.enabled !== false && s.grants && s.grants[key]);
  };

  function urlAllowed(id, u) {
    let url;
    try { url = new URL(u); } catch { return false; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    const port = url.port ? Number(url.port) : (url.protocol === 'https:' ? 443 : 80);
    const p = plugins.get(id);
    if (!p) return false;
    return p.manifest.permissions.some((perm) => {
      if (!granted(id, perm.key)) return false;
      if (perm.type === 'localhost') return (host === 'localhost' || host === '127.0.0.1' || host === '::1') && port === perm.port;
      if (perm.type !== 'url') return false;
      const d = perm.domain;
      const hostOk = d.startsWith('*.') ? host.endsWith(d.slice(1)) || host === d.slice(2) : host === d;
      return hostOk && (!perm.port || perm.port === port);
    });
  }

  // CSP sources for an iCUE widget's own network use (iCUE's model: the
  // manifest's url permissions are what the page may connect to).
  function connectSources(id) {
    const p = plugins.get(id);
    if (!p || p.manifest.kind !== 'icue') return [];
    const out = [];
    for (const perm of p.manifest.permissions) {
      if (!granted(id, perm.key)) continue;
      if (perm.type === 'url' && /^[a-z0-9.-]+$/.test(perm.domain)) {
        const hp = `${perm.domain}${perm.port ? `:${perm.port}` : ''}`;
        out.push(`http://${hp}`, `https://${hp}`, `ws://${hp}`, `wss://${hp}`);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ serving

  function readStorage(id) {
    try { return JSON.parse(fs.readFileSync(path.join(storageDir, `${id}.json`), 'utf8')); } catch { return {}; }
  }

  const jsonForScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  function injectHtml(id, html, tile) {
    const p = plugins.get(id);
    const m = p.manifest;
    const boot = {
      id, kind: m.kind, tile, version: m.version,
      storage: (readStorage(id)[m.storageScope === 'plugin' ? '_shared' : tile] || {}),
      props: m.props.map((x) => ({ key: x.key, type: x.type, default: x.default, expr: x.expr || null })),
      providers: m.icue ? m.icue.providers : [],
    };
    let head = `<script src="edgeline-plugin://kit/bridge.js"></script><script src="edgeline-plugin://kit/press-fx.js"></script>`;
    head = `<script>window.__edgelineBoot=${jsonForScript(boot)};</script>${head}`;
    if (m.kind === 'icue') {
      head += `<script src="edgeline-plugin://kit/icue-shim.js"></script>`;
      // iCUE substitutes tr('…') in markup; scripts keep calling tr() itself.
      let t = {};
      try { t = JSON.parse(fs.readFileSync(path.join(p.dir, 'translation.json'), 'utf8')).en.translation || {}; } catch { t = {}; }
      html = html.split(/(<script\b[\s\S]*?<\/script>)/i).map((part, i) => (i % 2 ? part : M.untr(part, t))).join('');
      head = `<script>window.__edgelineTr=${jsonForScript(t)};</script>${head}`;
    }
    const at = html.search(/<head\b[^>]*>/i);
    if (at >= 0) {
      const end = html.indexOf('>', at) + 1;
      return html.slice(0, end) + head + html.slice(end);
    }
    return head + html;
  }

  // Returns { status, headers, body } for an edgeline-plugin:// URL.
  function serve(urlStr) {
    let url;
    try { url = new URL(urlStr); } catch { return { status: 400, headers: {}, body: 'bad url' }; }
    const host = url.hostname.toLowerCase();
    let rel;
    try { rel = safeName(decodeURIComponent(url.pathname.replace(/^\/+/, ''))); } catch { rel = null; }
    if (!rel) return { status: 404, headers: {}, body: 'not found' };
    let root;
    if (host === 'kit') root = kitDir;
    else {
      const p = plugins.get(host);
      if (!p) return { status: 404, headers: {}, body: 'no such plugin' };
      if (state.plugins[host] && state.plugins[host].enabled === false) return { status: 403, headers: {}, body: 'plugin is turned off' };
      root = p.dir;
    }
    const abs = path.join(root, rel);
    let real;
    try { real = fs.realpathSync(abs); } catch { return { status: 404, headers: {}, body: 'not found' }; }
    const realRoot = fs.realpathSync(root);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) {
      if (host !== 'kit') log(host, 'violation', `blocked a path outside the plugin: ${rel}`);
      return { status: 403, headers: {}, body: 'outside the plugin' };
    }
    if (rel === MANIFEST_CACHE) return { status: 404, headers: {}, body: 'not found' };
    let body;
    try { body = fs.readFileSync(real); } catch { return { status: 404, headers: {}, body: 'not found' }; }
    const ext = path.extname(rel).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' };
    if (host !== 'kit' && (ext === '.html' || ext === '.htm')) {
      const self = `edgeline-plugin://${host}`;
      const net = connectSources(host);
      headers['Content-Security-Policy'] = [
        "default-src 'none'",
        `script-src ${self} edgeline-plugin://kit 'unsafe-inline' 'unsafe-eval'`,
        `style-src ${self} edgeline-plugin://kit 'unsafe-inline'`,
        `img-src ${self} edgeline-plugin://kit data: blob:${net.length ? ` ${net.filter((s) => s.startsWith('http')).join(' ')}` : ''}`,
        `font-src ${self} edgeline-plugin://kit data:`,
        `media-src ${self} data: blob:`,
        `connect-src ${net.length ? net.join(' ') : "'none'"}`,
        "frame-src 'none'", "worker-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
      ].join('; ');
      const tile = (url.searchParams.get('tile') || '').replace(/[^\w.-]/g, '').slice(0, 64) || 'default';
      body = Buffer.from(injectHtml(host, body.toString('utf8'), tile), 'utf8');
    }
    return { status: 200, headers, body };
  }

  // ------------------------------------------------------------ tile RPC

  async function doFetch(id, u, init = {}) {
    if (!urlAllowed(id, u)) {
      log(id, 'violation', `fetch refused (not allowed): ${u}`);
      throw new Error(`not allowed to connect to ${(() => { try { return new URL(u).host; } catch { return u; } })()}`);
    }
    const headers = {};
    for (const [k, v] of Object.entries(init.headers || {})) {
      if (/^(host|cookie|origin|referer)$/i.test(k)) continue;
      headers[k] = String(v);
    }
    if (init.secret) {
      const value = readSecret(id, String(init.secret));
      if (value == null) throw new Error(`secret "${init.secret}" is not set`);
      const header = init.secretHeader || 'Authorization';
      headers[header] = String(init.secretFormat || (header === 'Authorization' ? 'Bearer {}' : '{}')).replace('{}', value);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(u, {
        method: /^(GET|POST|PUT|PATCH|DELETE|HEAD)$/i.test(init.method || '') ? init.method.toUpperCase() : 'GET',
        headers, body: init.body != null ? String(init.body) : undefined, signal: ctrl.signal, redirect: 'manual',
      });
      const reader = res.body ? res.body.getReader() : null;
      const chunks = [];
      let size = 0;
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > FETCH_CAP) { ctrl.abort(); throw new Error('response is larger than 2 MB'); }
        chunks.push(value);
      }
      const out = { status: res.status, headers: {}, body: Buffer.concat(chunks).toString('utf8') };
      res.headers.forEach((v, k) => { if (!/^set-cookie$/i.test(k)) out.headers[k] = v; });
      return out;
    } finally { clearTimeout(timer); }
  }

  function secretsFile(id) { return path.join(secretsDir, `${id}.json`); }
  function readSecrets(id) { try { return JSON.parse(fs.readFileSync(secretsFile(id), 'utf8')); } catch { return {}; } }
  function readSecret(id, name) {
    if (!granted(id, `secrets:${name}`)) return null;
    const s = readSecrets(id)[name];
    if (!s) return null;
    try { return safeStorage.decryptString(Buffer.from(s, 'base64')); } catch { return null; }
  }

  function storageOp(id, tile, op, key, value) {
    const file = path.join(storageDir, `${id}.json`);
    const all = readStorage(id);
    const t = all[tile] || {};
    if (op === 'get') return key === undefined ? t : t[key];
    if (op === 'keys') return Object.keys(t);
    if (op === 'set') t[String(key)] = value;
    else if (op === 'del') delete t[String(key)];
    else if (op === 'replace') { all[tile] = value && typeof value === 'object' ? value : {}; }
    else throw new Error(`unknown storage op ${op}`);
    if (op !== 'replace') all[tile] = t;
    const json = JSON.stringify(all);
    const perm = plugins.get(id) && plugins.get(id).manifest.permissions.find((x) => x.type === 'storage');
    const quota = (perm && granted(id, perm.key) ? perm.mb : 1) * 1024 * 1024;
    if (json.length > quota) throw new Error(`storage is full (${Math.round(quota / 1048576)} MB)`);
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, json);
    fs.renameSync(`${file}.tmp`, file);
    return true;
  }

  async function rpc(id, tile, op, args = {}) {
    const p = plugins.get(id);
    if (!p) throw new Error('no such plugin');
    if (state.plugins[id] && state.plugins[id].enabled === false) throw new Error('plugin is turned off');
    tile = String(tile || 'default').replace(/[^\w.-]/g, '').slice(0, 64) || 'default';
    switch (op) {
      case 'storage': return storageOp(id, p.manifest.storageScope === 'plugin' ? '_shared' : tile, args.op, args.key, args.value);
      case 'provider': {
        const action = String(args.action || '');
        const ns = action.split('.')[0];
        const prov = Object.prototype.hasOwnProperty.call(providers, ns) ? providers[ns] : null;
        if (!prov || !/^[a-z]+\.[a-zA-Z.]+$/.test(action)) throw new Error(`unknown action ${action}`);
        const key = (prov.reads || []).includes(action) ? `topic:${ns}` : `action:${ns}.control`;
        if (!granted(id, key)) { log(id, 'violation', `${action} refused (not allowed)`); throw new Error(`not allowed to run ${action}`); }
        return prov.act(action, args.params || {});
      }
      case 'system': {
        // The desktop integrations through the agent (docs/DBUS.md): reading
        // a domain needs topic:system.<domain>, changing it
        // action:system.<domain>.control.
        const domain = String(args.domain || '');
        const action = String(args.action || 'getStatus');
        if (!SYSTEM_DOMAINS.includes(domain) || !/^[A-Za-z]{2,40}$/.test(action)) throw new Error(`unknown system request ${domain}.${action}`);
        const key = action === 'getStatus' ? `topic:system.${domain}` : `action:system.${domain}.control`;
        if (!granted(id, key)) { log(id, 'violation', `system.${domain}.${action} refused (not allowed)`); throw new Error(`not allowed to run system.${domain}.${action}`); }
        if (!agent) throw new Error('the agent is not reachable');
        // Ending the session or powering down asks the user first, every time.
        if (domain === 'session' && action !== 'lock') {
          const yes = confirmAction ? await confirmAction(p.manifest.name, action) : false;
          if (!yes) { log(id, 'info', `system.session.${action} cancelled by the user`); throw new Error('cancelled'); }
        }
        const out = await agent(`${domain}.${action}`, args.params && typeof args.params === 'object' ? args.params : {});
        if (action !== 'getStatus') log(id, 'info', `system.${domain}.${action}`);
        return out;
      }
      case 'fetch': return doFetch(id, String(args.url || ''), args.init || {});
      case 'secret': {
        const name = String(args.name || '');
        if (!granted(id, `secrets:${name}`)) { log(id, 'violation', `secret "${name}" refused (not allowed)`); throw new Error(`not allowed to use secret "${name}"`); }
        const all = readSecrets(id);
        if (args.op === 'has') return !!all[name];
        if (args.op === 'clear') delete all[name];
        else if (args.op === 'set') {
          if (!safeStorage.isEncryptionAvailable()) throw new Error('the keyring is locked or missing, so secrets cannot be stored');
          all[name] = safeStorage.encryptString(String(args.value || '')).toString('base64');
        } else throw new Error('secrets can be set, tested and cleared, never read');
        fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(secretsFile(id), JSON.stringify(all), { mode: 0o600 });
        return true;
      }
      case 'log': log(id, ['info', 'warn', 'error'].includes(args.level) ? args.level : 'info', args.msg); return true;
      case 'violation': log(id, 'violation', args.msg); return true;
      case 'open': {
        let url;
        try { url = new URL(String(args.url)); } catch { throw new Error('not a web address'); }
        if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('only web addresses can be opened');
        const ok = await confirmOpen(p.manifest.name, url.href);
        if (ok) { log(id, 'info', `opened ${url.href}`); await openExternal(url.href); }
        return ok;
      }
      default: throw new Error(`unknown request ${op}`);
    }
  }

  // Hot reload: a change to any plugin's files reloads its tiles within a
  // fraction of a second (the SDK's `dev` loop), and a new folder in the
  // plugins directory shows up without a restart.
  let reloadTimer = null;
  const dirty = new Set();
  function changed(id) {
    if (id) dirty.add(id);
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      for (const d of dirty) revs.set(d, (revs.get(d) || 0) + 1);
      dirty.clear();
      try { rescan(); } catch (e) { log('registry', 'error', e.message); }
      watchAll();
      onChange();
    }, 200);
  }
  function watch(dir, id) {
    let real;
    try { real = fs.realpathSync(dir); } catch { return; }
    if (watchers.has(real)) return;
    try {
      const w = fs.watch(real, { recursive: true }, (_ev, file) => {
        if (file && (String(file).endsWith(MANIFEST_CACHE) || String(file).includes('.tmp'))) return;
        changed(id);
      });
      w.on('error', () => { watchers.delete(real); });
      watchers.set(real, w);
    } catch { /* not watchable */ }
  }
  function watchAll() {
    if (process.env.EDGELINE_NO_WATCH) return;
    try { fs.mkdirSync(userDir, { recursive: true }); } catch { return; }
    if (!watchers.has(`top:${userDir}`)) {
      try {
        const w = fs.watch(userDir, (_ev, file) => { if (file && !String(file).startsWith('.')) changed(null); });
        watchers.set(`top:${userDir}`, w);
      } catch { /* ignore */ }
    }
    for (const [id, p] of plugins) if (!p.bundled) watch(p.dir, id);
  }

  rescan();
  watchAll();
  return {
    list, inspect, install, uninstall, setEnabled, setGrant, pack, rescan, serve, rpc,
    logs: (id) => (logs.get(id) || []).slice(), granted, urlAllowed, userDir,
    get: (id) => (plugins.has(id) ? publicView(id) : null),
  };
}

// Static checks for `edgeline-plugin validate`: bridge calls in the source
// that the manifest does not cover. Returns [{ file, line, message }].
function scanUsage(files, manifest) {
  const has = (key) => manifest.permissions.some((p) => p.key === key || (p.type === 'url' && key.startsWith('url:')
    && (p.domain.startsWith('*.') ? key.slice(4).split(':')[0].endsWith(p.domain.slice(1)) : key.slice(4).split(':')[0] === p.domain)));
  const out = [];
  const rules = [
    [/edgeline\.subscribe\(\s*['"]([\w.-]+)['"]/g, (m) => `topic:${m[1]}`, (m) => `subscribes to "${m[1]}" without a topic permission`],
    [/edgeline\.call\(\s*['"]([\w.-]+)['"]/g, (m) => `action:${m[1]}`, (m) => `calls "${m[1]}" without an action permission`],
    [/edgeline\.fetch\(\s*['"`](https?):\/\/([^/'"`:]+)/g, (m) => `url:${m[2]}`, (m) => `fetches from ${m[2]} without a url permission`],
    [/edgeline\.secrets\.(?:set|has|clear)\(\s*['"]([\w.-]+)['"]/g, (m) => `secrets:${m[1]}`, (m) => `uses secret "${m[1]}" without a secrets permission`],
    [/edgeline\.system\.(\w+)\.(?:status|watch)\(/g, (m) => `topic:system.${m[1]}`, (m) => `reads system.${m[1]} without a topic permission`],
    [/edgeline\.system\.(\w+)\.(?!status\b|watch\b)(\w+)\(/g, (m) => `action:system.${m[1]}.control`, (m) => `changes system.${m[1]} (${m[2]}) without an action permission`],
  ];
  for (const f of files) {
    if (!/\.(m?js|html?)$/.test(f.name)) continue;
    const text = f.data.toString('utf8');
    for (const [re, key, msg] of rules) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        if (!has(key(m))) out.push({ file: f.name, line: text.slice(0, m.index).split('\n').length, message: msg(m) });
      }
    }
  }
  return out;
}

module.exports = { createRegistry, readSource, analyse, scanUsage, MANIFEST_CACHE };
