#!/usr/bin/env node
// Xenon Edge Companion - one local service that powers all Xenon Edge iCUE widgets.
// Listens on loopback only. Plugin services live in ../<plugin>/service/index.mjs.
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, appendFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NativeHelper } from './lib/helper.mjs';
import { NvidiaPoller } from './lib/nvidia.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginsRoot = path.resolve(here, '..');
const dataDir = path.join(here, 'data');
mkdirSync(dataDir, { recursive: true });

// ------------------------------------------------------------------ logging
const LOG_FILE = path.join(dataDir, 'companion.log');
const verbose = process.argv.includes('--verbose');
function logLine(level, msg) {
  const line = `${new Date().toISOString()} ${level.padEnd(5)} ${msg}`;
  if (level !== 'DEBUG' || verbose) console.log(line);
  try { appendFileSync(LOG_FILE, line + '\n'); } catch {}
}
const log = {
  info: (m) => logLine('INFO', m),
  warn: (m) => logLine('WARN', m),
  error: (m) => logLine('ERROR', m),
  debug: (m) => logLine('DEBUG', m),
};

// ------------------------------------------------------------------ config
const CONFIG_FILE = path.join(here, 'config.json');
const DEFAULT_CONFIG_FILE = path.join(here, 'config.default.json');
function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over) || typeof base !== 'object' || typeof over !== 'object' || !base || !over) {
    return over === undefined ? base : over;
  }
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
  return out;
}
let config = JSON.parse(readFileSync(DEFAULT_CONFIG_FILE, 'utf8'));
if (existsSync(CONFIG_FILE)) {
  try { config = deepMerge(config, JSON.parse(readFileSync(CONFIG_FILE, 'utf8'))); }
  catch (e) { log.error('config.json is invalid JSON, using defaults: ' + e.message); }
} else {
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}
function saveConfig() { writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); }

const PORT = Number(process.env.XENON_PORT || config.port || 47850);

// Token for non-iCUE callers (settings page, Claude Code hooks, scripts).
const TOKEN_FILE = path.join(dataDir, 'token.txt');
let TOKEN = existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, 'utf8').trim() : '';
if (!TOKEN) { TOKEN = randomBytes(24).toString('hex'); writeFileSync(TOKEN_FILE, TOKEN); }

// ------------------------------------------------------------------ shared services
const helper = new NativeHelper(log);
const nvidia = new NvidiaPoller(log);

// ------------------------------------------------------------------ router
const routes = []; // { method, pattern: RegExp, keys, handler, module }
const streams = new Map(); // module -> Set of open SSE responses
const modules = new Map(); // name -> { status() }

function compile(pathPattern) {
  const keys = [];
  const re = pathPattern.replace(/\/:([a-zA-Z0-9_]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; });
  return { re: new RegExp('^' + re + '/?$'), keys };
}

function addRoute(method, fullPath, handler, moduleName) {
  const { re, keys } = compile(fullPath);
  routes.push({ method, re, keys, handler, module: moduleName });
}

export function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function openSse(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  const keepAlive = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 15000);
  const stream = {
    send(event, data) {
      try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {}
    },
    closed: false,
    onClose: null,
  };
  req.on('close', () => { clearInterval(keepAlive); stream.closed = true; stream.onClose && stream.onClose(); });
  return stream;
}

function makeContext(name) {
  const base = `/api/${name}`;
  const ctx = {
    name,
    log: {
      info: (m) => log.info(`[${name}] ${m}`),
      warn: (m) => log.warn(`[${name}] ${m}`),
      error: (m) => log.error(`[${name}] ${m}`),
      debug: (m) => log.debug(`[${name}] ${m}`),
    },
    get config() { return config[name] || (config[name] = {}); },
    saveConfig,
    helper,
    nvidia,
    dataDir: path.join(dataDir, name),
    pluginDir: path.join(pluginsRoot, name),
    companionUrl: `http://127.0.0.1:${PORT}`,
    token: TOKEN,
    get: (p, h) => addRoute('GET', base + p, h, name),
    post: (p, h) => addRoute('POST', base + p, h, name),
    // SSE endpoint: subscribe(stream, query) -> optional cleanup fn
    stream: (p, subscribe) => addRoute('GET', base + p, async (req, res, args) => {
      const s = openSse(req, res);
      const cleanup = await subscribe(s, args.query);
      s.onClose = () => { if (typeof cleanup === 'function') cleanup(); };
      return undefined; // handled
    }, name),
    setStatus: (fn) => { modules.get(name).status = fn; },
    // Register module defaults; values already in config.json win.
    defaults: (obj) => {
      config[name] = deepMerge(obj, config[name] || {});
      saveConfig();
      return config[name];
    },
  };
  mkdirSync(ctx.dataDir, { recursive: true });
  return ctx;
}

async function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error('invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// ------------------------------------------------------------------ security
// 1. Host header must be loopback (blocks DNS rebinding).
// 2. Browser Origins from real websites are rejected.
// 3. The caller must be iCUE itself (verified by the TCP connection's owning process)
//    or present the companion token (settings page / hooks / scripts).
const LOOPBACK_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
const peerCache = new WeakMap();

function isLoopbackOrigin(origin) {
  if (!origin || origin === 'null' || origin.startsWith('file:') || origin.startsWith('qrc:')) return true;
  try {
    const u = new URL(origin);
    return ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && (u.port === String(PORT));
  } catch { return false; }
}

function netstatOwner(clientPort) {
  return new Promise((resolve) => {
    execFile('netstat', ['-ano', '-p', 'tcp'], { windowsHide: true, timeout: 4000 }, (err, out) => {
      if (err) return resolve(null);
      for (const line of out.split(/\r?\n/)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5) continue;
        if (cols[1].endsWith(':' + clientPort) && cols[2].endsWith(':' + PORT)) return resolve(Number(cols[4]));
      }
      resolve(null);
    });
  });
}

function processPath(pid) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)}).Path`], { windowsHide: true, timeout: 5000 },
      (err, out) => resolve(err ? null : out.trim() || null));
  });
}

async function peerIsIcue(req) {
  const sock = req.socket;
  if (peerCache.has(sock)) return peerCache.get(sock);
  const p = (async () => {
    let info = null;
    try {
      info = await helper.call('tcp.owner', { clientPort: sock.remotePort, serverPort: PORT }, 3000);
    } catch {
      const pid = await netstatOwner(sock.remotePort);
      if (pid) info = { pid, path: await processPath(pid) };
    }
    const exe = (info?.path || '').toLowerCase();
    const ok = /\\corsair\\/.test(exe) && /\\(icue|qtwebengineprocess)\.exe$/.test(exe);
    if (!ok) log.debug(`peer ${sock.remotePort} -> pid ${info?.pid} ${info?.path} (not iCUE)`);
    return ok;
  })();
  peerCache.set(sock, p);
  return p;
}

function hasToken(req, query) {
  const t = req.headers['x-xenon-token'] || query.get('token');
  return typeof t === 'string' && t.length === TOKEN.length && t === TOKEN;
}

function corsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Xenon-Token');
  res.setHeader('Access-Control-Max-Age', '600');
  if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

// ------------------------------------------------------------------ static settings page
function serveSettings(res) {
  const html = readFileSync(path.join(here, 'web', 'index.html'), 'utf8')
    .replace('__XENON_TOKEN__', TOKEN)
    .replace('__XENON_PORT__', String(PORT));
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "frame-ancestors 'none'",
  });
  res.end(html);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
function servePreview(rel, res) {
  const buildRoot = path.join(pluginsRoot, 'build');
  const file = path.resolve(buildRoot, decodeURIComponent(rel || '').replace(/^\/+/, ''));
  if (!file.startsWith(buildRoot + path.sep) || !existsSync(file) || statSync(file).isDirectory()) return sendJson(res, 404, { error: 'not found' });
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(readFileSync(file));
}

// ------------------------------------------------------------------ request handler
const seenOrigins = new Set();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (!LOOPBACK_HOSTS.has(req.headers.host || '')) return sendJson(res, 421, { error: 'bad host' });
  const origin = req.headers.origin;
  if (origin && !seenOrigins.has(origin)) { seenOrigins.add(origin); log.info(`first request from Origin: ${origin}`); }
  if (!isLoopbackOrigin(origin)) return sendJson(res, 403, { error: 'origin not allowed' });
  corsHeaders(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (url.pathname === '/' || url.pathname === '/settings') return serveSettings(res);
  if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  // Dev preview: serve built widgets (static, non-sensitive) at /preview/<plugin>/...
  if (url.pathname.startsWith('/preview/')) return servePreview(url.pathname.slice(9), res);
  if (!url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

  // public liveness probe (no data)
  if (url.pathname === '/api/ping') return sendJson(res, 200, { ok: true, name: 'xenon-edge-companion' });

  const authorized = hasToken(req, url.searchParams) || (config.security?.allowIcue !== false && await peerIsIcue(req))
    || config.security?.requireAuth === false;
  if (!authorized) return sendJson(res, 401, { error: 'unauthorized: only iCUE or holders of the companion token may call this API' });

  const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
  if (!route) return sendJson(res, 404, { error: 'no such endpoint' });
  const m = route.re.exec(url.pathname);
  const params = {};
  route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const result = await route.handler(req, res, { params, query: url.searchParams, body });
    if (result === undefined) return; // handler wrote the response
    if (result && result.__raw) {
      res.writeHead(200, { 'Content-Type': result.type, 'Cache-Control': result.cache || 'max-age=3600' });
      return res.end(result.data);
    }
    sendJson(res, 200, result);
  } catch (e) {
    log.warn(`${req.method} ${url.pathname} failed: ${e.message}`);
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.message });
  }
});

// ------------------------------------------------------------------ core endpoints
modules.set('core', { status: () => ({ ok: true }) });
addRoute('GET', '/api/core/status', async () => {
  const out = { version: '1.0.0', port: PORT, uptime: process.uptime(), helper: helper.ready, nvidia: nvidia.available, modules: {} };
  for (const [name, m] of modules) {
    if (name === 'core') continue;
    try { out.modules[name] = m.status ? await m.status() : { ok: true }; } catch (e) { out.modules[name] = { ok: false, error: e.message }; }
  }
  return out;
}, 'core');
addRoute('GET', '/api/core/config', async () => config, 'core');
addRoute('POST', '/api/core/config', async (req, res, { body }) => {
  if (!body || typeof body !== 'object') throw Object.assign(new Error('expected object'), { status: 400 });
  const port = config.port;
  config = deepMerge(config, body);
  config.port = port;
  saveConfig();
  for (const m of modules.values()) { try { m.onConfig && m.onConfig(); } catch {} }
  return { ok: true, config };
}, 'core');

// ------------------------------------------------------------------ load plugin services
async function loadServices() {
  for (const entry of readdirSync(pluginsRoot)) {
    const svc = path.join(pluginsRoot, entry, 'service', 'index.mjs');
    if (!existsSync(svc) || !statSync(path.join(pluginsRoot, entry)).isDirectory()) continue;
    if (config[entry]?.enabled === false) { log.info(`service ${entry} disabled in config`); continue; }
    if (process.env.XENON_ONLY && !process.env.XENON_ONLY.split(',').includes(entry)) continue;
    try {
      modules.set(entry, {});
      const mod = await import(pathToFileURL(svc).href);
      const ctx = makeContext(entry);
      const api = (await mod.default(ctx)) || {};
      Object.assign(modules.get(entry), api);
      log.info(`loaded service: ${entry}`);
    } catch (e) {
      modules.delete(entry);
      log.error(`failed to load service ${entry}: ${e.stack || e.message}`);
    }
  }
}

async function main() {
  log.info(`Xenon Edge Companion starting (node ${process.version})`);
  await helper.start();
  nvidia.start(1000);
  await loadServices();
  let listening = 0;
  const onListen = (host) => () => { listening++; log.info(`listening on http://${host}:${PORT}`); };
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') { log.error(`port ${PORT} already in use - is the companion already running?`); process.exit(1); }
    log.error('server error: ' + e.message);
  });
  server.listen(PORT, '127.0.0.1', onListen('127.0.0.1'));
  // Second listener for [::1] so "localhost" works whichever address family resolves first.
  const server6 = http.createServer((req, res) => server.emit('request', req, res));
  server6.on('error', () => log.debug('IPv6 loopback unavailable'));
  server6.listen(PORT, '::1', onListen('[::1]'));
  log.info(`settings page: http://localhost:${PORT}/`);
}

function shutdown() {
  log.info('shutting down');
  helper.stop();
  nvidia.stop();
  for (const m of modules.values()) { try { m.stop && m.stop(); } catch {} }
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', (e) => log.error('uncaught: ' + (e.stack || e.message)));
process.on('unhandledRejection', (e) => log.error('unhandled rejection: ' + (e?.stack || e)));

main();
