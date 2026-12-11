// Xenon-Edge: feeds for the Gaming widgets (widgets-gaming.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Two kinds of source, both fixed here; a widget passes checked words and
// numbers, never a path or a URL of its own.
//
// Local files, read only, all under the home folder:
//   MangoHud CSV logs        FPS, the 1 % and 0.1 % lows, a trace, CPU and GPU
//                            peaks (~/.local/share/MangoHud, the home folder, or
//                            a folder the user names inside the home folder)
//   Steam                    libraryfolders.vdf, appmanifest_*.acf, the user's
//                            localconfig.vdf (last played, play time) and the
//                            cover art Steam keeps in appcache/librarycache
//   Heroic                   installed.json files, its library caches, the
//                            play-time file and its own image cache
//   Lutris                   pga.db (read through python3's sqlite3, read only)
//                            and its cover art folders
//
// Keyless public web APIs:
//   api.steampowered.com     news and patch notes, store names and release dates
//   shared.fastly.steamstatic.com   small store capsules
//   www.gamerpower.com       giveaways across stores
//   www.cheapshark.com       deals across stores
//   api.opendota.com         Dota 2 matches for a public account id
//   api.live.prod.thehelldiversgame.com + raw.githubusercontent.com
//                            the Helldivers 2 galactic war and its planet names
//   lichess.org              the daily chess puzzle
// Errors are thrown as sentences a person can read.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const UA = { 'User-Agent': 'Xenon-Edge dashboard', Accept: 'application/json' };
const clip = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max);
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
const numOf = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? n : null; };
const plain = (s, max = 200) => String(s == null ? '' : s)
  .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, ' ')                  // BBCode
  .replace(/<[^>]*>/g, ' ')
  .replace(/\{STEAM_CLAN_IMAGE\}\S*/g, ' ')
  .replace(/https?:\/\/\S+/g, ' ')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim().slice(0, max);
// A news post's opening words: Steam's BBCode (or HTML) to one line, with
// paragraphs and list items kept apart by a dot.
function newsText(raw, max = 220) {
  const t = String(raw || '').slice(0, 20000)
    .replace(/\[img\][\s\S]*?\[\/img\]/gi, ' ')
    .replace(/\[(previewyoutube|video)[^\]]*\][\s\S]*?\[\/(previewyoutube|video)\]/gi, ' ')
    .replace(/\\?\[\s+([^\]]*?)\s+\]/g, '$1')
    .replace(/\[(\/p|\*|\/\*|\/?h\d|\/?list|br|hr|\/hr)\]|<\/?(p|br|li|h\d|div)[^>]*>|\n+/gi, ' \u00b6 ');
  return plain(t, 4000).split('\u00b6').map((x) => x.trim()).filter((x) => x && x !== '\\').join(' · ').slice(0, max);
}
const https = (u) => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');

async function getJson(url, ms = 12000, who = 'the service', headers) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { ...UA, ...(headers || {}) } });
  if (r.status === 429 || r.status === 403) throw new Error(`rate limited by ${who}; it will retry later`);
  if (r.status === 404) throw new Error(`${who} has no such data (404)`);
  if (!r.ok) throw new Error(`${who} answered ${r.status}`);
  return r.json();
}

// Pictures the panel shows come inlined (it may not load web images itself),
// and only from hosts named here.
const IMG_HOSTS = /^(shared\.fastly\.steamstatic\.com|shared\.akamai\.steamstatic\.com|cdn\.cloudflare\.steamstatic\.com|cdn\.akamai\.steamstatic\.com|avatars\.steamstatic\.com|avatars\.fastly\.steamstatic\.com|www\.gamerpower\.com)$/;
async function inlineImage(url, ms = 12000, max = 400 * 1024) {
  let u;
  try { u = new URL(url); } catch { return ''; }
  if (u.protocol !== 'https:' || !IMG_HOSTS.test(u.hostname)) return '';
  try {
    const r = await fetch(u.href, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': UA['User-Agent'] } });
    if (!r.ok) return '';
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
    const buf = Buffer.from(await r.arrayBuffer());
    if (!/^image\/(jpeg|png|gif|webp)$/.test(type) || buf.length > max) return '';
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return ''; }
}

// ================================================================ local files

const home = () => os.homedir();
const tilde = (p) => (p.startsWith(home() + path.sep) ? `~${p.slice(home().length)}` : p === home() ? '~' : p);

// A folder the user typed, which must be inside the home folder.
function folderOf(raw, def) {
  const s = clip(raw, 300) || def;
  if (/\0/.test(s)) throw new Error('the log folder must be a folder inside your home folder');
  const abs = path.resolve(s === '~' ? home() : s.startsWith('~/') ? path.join(home(), s.slice(2)) : s);
  if (abs !== home() && !abs.startsWith(home() + path.sep)) throw new Error('the log folder must be a folder inside your home folder');
  return abs;
}
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const readText = (p, max = 32 * 1024 * 1024) => {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > max) return null;
    return fs.readFileSync(p, 'utf8');
  } catch { return null; }
};
const readJson = (p, max) => { const t = readText(p, max); if (t === null) return null; try { return JSON.parse(t); } catch { return null; } };
// A local picture as a data: URL, by its first bytes, if it is small enough.
function localImage(p, max = 600 * 1024) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > max || st.size < 64) return '';
    const buf = fs.readFileSync(p);
    const type = buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png'
      : buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : '';
    return type ? `data:${type};base64,${buf.toString('base64')}` : '';
  } catch { return ''; }
}

// ---------------------------------------------------------------- MangoHud
//
// MangoHud writes one CSV per logging run: "<exe>_<YYYY-MM-DD_HH-MM-SS>.csv",
// a few header lines, then one row per frame (or per log_interval ms), flushed
// as it goes, with elapsed time in nanoseconds. When the run stops it adds
// "<same name>_summary.csv". Files grow to tens of megabytes, so each is read
// once and then only its new bytes, into a histogram and per-second buckets.

const LOG_RE = /^(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.csv$/;
const LIVE_MS = 15000;                 // a log written to in the last 15 s is a game running
const HBIN = 0.5, HMAX = 2000;         // FPS histogram: half-fps bins up to 1000 fps
const MAX_READ = 64 * 1024 * 1024;     // never read more than this of one file
const logState = new Map();

function gameName(exe) {
  const s = String(exe || '').replace(/\.(exe|x86_64|x86|bin|sh|AppImage)$/i, '').replace(/[_]+/g, ' ').trim();
  if (/^(wine64-preloader|wine-preloader|wine64|wine|proton)$/i.test(s)) return 'Windows game';
  return s ? s.slice(0, 60) : 'Game';
}
function logsIn(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const n of names) {
    const m = LOG_RE.exec(n);
    if (!m || /_summary$/.test(m[1]) || n.endsWith('_summary.csv')) continue;
    const file = path.join(dir, n);
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    if (!st.isFile()) continue;
    const start = new Date(+m[2], +m[3] - 1, +m[4], +m[5], +m[6], +m[7]).getTime();
    out.push({ file, name: n, exe: m[1], game: gameName(m[1]), start, mtime: st.mtimeMs, size: st.size });
  }
  return out;
}
function findLogs(p) {
  const def = '~/.local/share/MangoHud';
  const dir = folderOf(p.folder, def);
  const dirs = [dir];
  // MangoHud's own default is the home folder when no output_folder is set.
  if (!clip(p.folder, 300) || clip(p.folder, 300) === def) dirs.push(home());
  const seen = new Set();
  const all = [];
  for (const d of dirs) for (const l of logsIn(d)) if (!seen.has(l.file)) { seen.add(l.file); all.push(l); }
  all.sort((a, b) => b.start - a.start || b.mtime - a.mtime);
  return { dir, dirs, logs: all };
}

function freshState(l) {
  return {
    file: l.file, off: 0, cols: null, sys: null, version: '', carry: '', unit: 1e9, unitSet: false,
    hist: new Float64Array(HMAX + 1), n: 0, ftSum: 0, ftN: 0, ftMax: 0,
    secs: new Map(), mins: new Map(), firstEl: null, lastEl: 0, peaks: {}, sums: {}, cnts: {}, partial: false, rows: 0,
  };
}
const PEAK_COLS = ['cpu_load', 'gpu_load', 'cpu_temp', 'gpu_temp', 'gpu_vram_used', 'gpu_power', 'cpu_power', 'ram_used', 'gpu_core_clock', 'cpu_mhz'];

function eatRow(st, line) {
  const v = line.split(',');
  const c = st.cols;
  if (v.length < 2) return;
  const fps = numOf(v[c.fps]);
  const el = c.elapsed >= 0 ? numOf(v[c.elapsed]) : null;
  if (fps === null || fps < 0) return;
  st.rows += 1;
  st.n += 1;
  st.hist[Math.min(HMAX, Math.max(0, Math.floor(fps / HBIN)))] += 1;
  const ft = c.frametime >= 0 ? numOf(v[c.frametime]) : null;
  if (ft !== null && ft > 0 && ft < 10000) { st.ftSum += ft; st.ftN += 1; if (ft > st.ftMax) st.ftMax = ft; }
  for (const k of PEAK_COLS) {
    const i = c[k];
    if (i === undefined || i < 0) continue;
    const x = numOf(v[i]);
    if (x === null || x < 0) continue;
    if (!(st.peaks[k] >= x)) st.peaks[k] = x;
    st.sums[k] = (st.sums[k] || 0) + x;
    st.cnts[k] = (st.cnts[k] || 0) + 1;
  }
  if (el !== null) {
    if (st.firstEl === null) st.firstEl = el;
    st.lastEl = el;
    const sec = Math.floor(el / st.unit);
    const b = st.secs.get(sec) || [0, 0, Infinity];
    b[0] += fps; b[1] += 1; if (fps < b[2]) b[2] = fps;
    st.secs.set(sec, b);
    if (st.secs.size > 120) st.secs.delete(st.secs.keys().next().value);
    const min = Math.floor(sec / 60);
    const m = st.mins.get(min) || [0, 0];
    m[0] += fps; m[1] += 1;
    st.mins.set(min, m);
  }
}
function eatText(st, text) {
  const lines = (st.carry + text).split('\n');
  st.carry = lines.pop();
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (!line) continue;
    if (!st.cols) {
      if (/^fps,/.test(line)) {
        const h = line.split(',').map((x) => x.trim());
        const at = (k) => h.indexOf(k);
        st.cols = { fps: at('fps'), frametime: at('frametime'), elapsed: at('elapsed') };
        for (const k of PEAK_COLS) st.cols[k] = at(k);
      } else if (/^os,cpu,gpu/.test(line)) st.sysNext = true;
      else if (st.sysNext) {
        const f = line.split(',');
        st.sys = { os: clip(f[0], 60), cpu: clip(f[1], 80), gpu: clip(f[2], 80), kernel: clip(f[4], 60), driver: clip(f[5], 60) };
        st.sysNext = false;
      } else if (/^\d+\.\d+/.test(line) && !st.version) st.version = clip(line, 20);
      continue;
    }
    if (/^fps,/.test(line)) continue;
    eatRow(st, line);
  }
}
// Reads what is new in a log since the last call.
function readLog(l) {
  let st = logState.get(l.file);
  if (st && l.size < st.off) st = null;            // rewritten
  if (!st) {
    st = freshState(l);
    if (logState.size > 24) logState.delete(logState.keys().next().value);
    logState.set(l.file, st);
  }
  if (l.size === st.off) return st;
  let fd;
  try {
    fd = fs.openSync(l.file, 'r');
    if (st.off === 0 && l.size > MAX_READ) {
      // A huge log: the header from the top, then only the last part.
      const head = Buffer.alloc(16384);
      const n = fs.readSync(fd, head, 0, head.length, 0);
      const txt = head.slice(0, n).toString('utf8');
      const cut = txt.indexOf('\nfps,');
      if (cut >= 0) eatText(st, `${txt.slice(0, txt.indexOf('\n', cut + 1) + 1)}`);
      st.carry = '';
      st.off = l.size - MAX_READ;
      st.partial = true;
      const skip = Buffer.alloc(4096);
      const k = fs.readSync(fd, skip, 0, skip.length, st.off);
      const nl = skip.slice(0, k).indexOf(10);
      st.off += nl >= 0 ? nl + 1 : 0;
    }
    const CH = 4 * 1024 * 1024;
    const buf = Buffer.alloc(CH);
    while (st.off < l.size) {
      const n = fs.readSync(fd, buf, 0, Math.min(CH, l.size - st.off), st.off);
      if (n <= 0) break;
      st.off += n;
      eatText(st, buf.slice(0, n).toString('utf8'));
    }
  } catch { /* unreadable: keep what we have */ } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed */ }
  }
  // Elapsed is in nanoseconds in MangoHud today; older builds differ. Check
  // it against the file's own clock (name to last write) once there is data.
  if (!st.unitSet && st.lastEl > 0 && st.rows > 20) {
    const want = (l.mtime - l.start) / 1000;
    if (want > 5) {
      let best = 1e9, err = Infinity;
      for (const u of [1e9, 1e6, 1e3]) { const e = Math.abs(Math.log((st.lastEl / u) / want)); if (e < err) { err = e; best = u; } }
      if (best !== st.unit) {                         // rebuild the time buckets in the right unit
        const s = freshState(l);
        s.unit = best; s.unitSet = true;
        logState.set(l.file, s);
        return readLog({ ...l });
      }
    }
    st.unitSet = true;
  }
  return st;
}
function pct(st, p) {
  if (!st.n) return null;
  const want = st.n * p;
  let acc = 0;
  for (let i = 0; i <= HMAX; i++) { acc += st.hist[i]; if (acc > 0 && acc >= want) return (i + 0.5) * HBIN; }
  return HMAX * HBIN;
}
const r1 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
function summaryOf(l, st, now) {
  const live = now - l.mtime < LIVE_MS;
  // Elapsed counts from the start of the run, so its last value is the run's length.
  const durS = st.lastEl > 0 ? st.lastEl / st.unit : Math.max(0, (l.mtime - l.start) / 1000);
  const secs = [...st.secs.entries()].sort((a, b) => a[0] - b[0]);
  const lastSec = secs.length ? secs[secs.length - 1][0] : 0;
  // The last 60 whole seconds (the newest bucket may still be filling).
  const trace = [];
  for (let s = lastSec - 60; s < lastSec; s++) { const b = st.secs.get(s); trace.push(b && b[1] ? r1(b[0] / b[1]) : null); }
  const nowB = st.secs.get(lastSec - 1) || st.secs.get(lastSec);
  const mins = [...st.mins.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => r1(m[0] / m[1]));
  const avg = (k) => (st.cnts[k] ? r1(st.sums[k] / st.cnts[k]) : null);
  const mean = st.n ? (() => { let s = 0; for (let i = 0; i <= HMAX; i++) s += st.hist[i] * (i + 0.5) * HBIN; return s / st.n; })() : null;
  return {
    game: l.game, exe: clip(l.exe, 80), file: l.name, folder: tilde(path.dirname(l.file)), start: l.start, end: l.start + durS * 1000, last: l.mtime, live,
    duration: Math.round(durS), rows: st.rows, partial: st.partial,
    fps: { now: nowB && nowB[1] ? r1(nowB[0] / nowB[1]) : null, avg: r1(mean), p1: r1(pct(st, 0.01)), p01: r1(pct(st, 0.001)), p97: r1(pct(st, 0.97)), min: r1(pct(st, 0)), max: r1(pct(st, 1)) },
    frametime: { avg: st.ftN ? r1(st.ftSum / st.ftN) : null, max: st.ftN ? r1(st.ftMax) : null },
    peaks: { cpuLoad: r1(st.peaks.cpu_load), gpuLoad: r1(st.peaks.gpu_load), cpuTemp: r1(st.peaks.cpu_temp), gpuTemp: r1(st.peaks.gpu_temp), vram: r1(st.peaks.gpu_vram_used), gpuPower: r1(st.peaks.gpu_power), ram: r1(st.peaks.ram_used) },
    avgs: { cpuLoad: avg('cpu_load'), gpuLoad: avg('gpu_load'), cpuTemp: avg('cpu_temp'), gpuTemp: avg('gpu_temp'), gpuPower: avg('gpu_power') },
    trace, minutes: thin(mins, 120), sys: st.sys || null,
  };
}
function thin(a, n) {
  if (a.length <= n) return a;
  const out = [];
  const step = (a.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(a[Math.round(i * step)]);
  return out;
}
// MangoHud's own summary of a finished run, when it wrote one.
function summaryFile(l) {
  const t = readText(l.file.replace(/\.csv$/, '_summary.csv'), 64 * 1024);
  if (!t) return null;
  const rows = t.trim().split('\n');
  if (rows.length < 2) return null;
  const h = rows[0].split(',').map((x) => x.trim());
  const v = rows[rows.length - 1].split(',');
  const get = (name) => { const i = h.indexOf(name); return i >= 0 ? r1(numOf(v[i])) : null; };
  return {
    fps: { avg: get('Average FPS'), p1: get('1% Min FPS'), p01: get('0.1% Min FPS'), p97: get('97% Percentile FPS') },
    frametime: { avg: get('Average Frame Time') },
    peaks: { gpuLoad: get('Peak GPU Load'), cpuLoad: get('Peak CPU Load'), gpuTemp: get('Peak GPU Temp'), cpuTemp: get('Peak CPU Temp'), vram: get('Peak VRAM Used'), ram: get('Peak RAM Used') },
    avgs: { gpuLoad: get('GPU Load'), cpuLoad: get('CPU Load'), gpuTemp: get('Average GPU Temp'), cpuTemp: get('Average CPU Temp') },
  };
}

async function gFps(p) {
  const { dir, dirs, logs } = findLogs(p);
  const now = Date.now();
  if (!logs.length) return { found: false, folder: tilde(dir), searched: dirs.map(tilde) };
  const l = logs[0];
  const s = summaryOf(l, readLog(l), now);
  const prev = logs.slice(1, 6).map((x) => ({ game: x.game, start: x.start, duration: Math.max(0, Math.round((x.mtime - x.start) / 1000)) }));
  return { found: true, folder: tilde(dir), session: s, recent: prev, count: logs.length };
}
async function gSessions(p) {
  const { dir, dirs, logs } = findLogs(p);
  const n = int(p.count, 1, 40, 12);
  const now = Date.now();
  if (!logs.length) return { found: false, folder: tilde(dir), searched: dirs.map(tilde), sessions: [] };
  const sessions = [];
  for (const l of logs.slice(0, n)) {
    const base = { game: l.game, start: l.start, duration: Math.max(0, Math.round((l.mtime - l.start) / 1000)), live: now - l.mtime < LIVE_MS, file: l.name };
    const sum = summaryFile(l);
    if (sum) { sessions.push({ ...base, ...sum }); continue; }
    if (l.size <= 48 * 1024 * 1024 || logState.has(l.file)) {
      const s = summaryOf(l, readLog(l), now);
      sessions.push({ ...base, duration: s.duration || base.duration, fps: s.fps, frametime: s.frametime, peaks: s.peaks, avgs: s.avgs });
    } else sessions.push({ ...base, fps: {}, frametime: {}, peaks: {}, avgs: {} });
  }
  // Play time per day over the last two weeks, from the logs' own clocks.
  const days = {};
  for (const l of logs) {
    if (now - l.start > 15 * 864e5) continue;
    const d = new Date(l.start);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days[k] = (days[k] || 0) + Math.max(0, Math.round((l.mtime - l.start) / 1000));
  }
  return { found: true, folder: tilde(dir), sessions, total: logs.length, days };
}

// ------------------------------------------------------------- VDF (Valve)

// Valve's KeyValues text: "key" "value" and "key" { ... }. Keys are kept as
// written; lookups ignore case.
function parseVdf(text) {
  const root = {};
  const stack = [root];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])|\/\/[^\n]*/g;
  let key = null, m;
  while ((m = re.exec(text))) {
    if (m[2] === '{') { const o = {}; if (key !== null) stack[stack.length - 1][key] = o; stack.push(o); key = null; continue; }
    if (m[2] === '}') { if (stack.length > 1) stack.pop(); key = null; continue; }
    if (m[1] === undefined) continue;
    const s = m[1].replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
    if (key === null) key = s;
    else { stack[stack.length - 1][key] = s; key = null; }
  }
  return root;
}
function vget(o, ...keys) {
  let cur = o;
  for (const k of keys) {
    if (!cur || typeof cur !== 'object') return undefined;
    const hit = Object.keys(cur).find((x) => x.toLowerCase() === k.toLowerCase());
    cur = hit === undefined ? undefined : cur[hit];
  }
  return cur;
}

// ------------------------------------------------------------------- Steam

const STEAM_TOOLS = new Set(['228980', '1070560', '1391110', '1628350', '1493710', '1826330', '2180100', '961940', '1054830', '1113280', '1245040', '1420170', '1580130', '1887720', '2348590', '2805730', '3658110', '250820', '1161040']);
const STEAM_TOOL_NAME = /^(Proton\b|Steam Linux Runtime|Steamworks Common|SteamVR|Steam Audio|Steamworks SDK|Source SDK|Dedicated Server)/i;
function steamRoots() {
  const H = home();
  const cands = [path.join(H, '.local/share/Steam'), path.join(H, '.steam/steam'), path.join(H, '.steam/root'), path.join(H, '.var/app/com.valvesoftware.Steam/.local/share/Steam'), path.join(H, 'snap/steam/common/.local/share/Steam')];
  const seen = new Set();
  const out = [];
  for (const c of cands) {
    let real;
    try { real = fs.realpathSync(c); } catch { continue; }
    if (seen.has(real) || !isDir(path.join(real, 'steamapps'))) continue;
    seen.add(real);
    out.push(real);
  }
  return out;
}
function steamCover(root, appid, kind) {
  const base = path.join(root, 'appcache', 'librarycache');
  const files = kind === 'hero' ? ['library_hero.jpg', 'library_hero.png'] : kind === 'header' ? ['header.jpg', 'library_header.jpg'] : ['library_600x900.jpg', 'library_capsule.jpg', 'library_600x900.png'];
  const dir = path.join(base, String(appid));
  for (const f of files) {
    if (isFile(path.join(dir, f))) return path.join(dir, f);
    if (isFile(path.join(base, `${appid}_${f}`))) return path.join(base, `${appid}_${f}`);
  }
  // Newer clients keep each picture in a folder named after its hash.
  let subs = [];
  try { subs = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).slice(0, 12); } catch { return ''; }
  for (const s of subs) for (const f of files) if (isFile(path.join(dir, s, f))) return path.join(dir, s, f);
  return '';
}
function steamGames() {
  const games = [];
  const roots = steamRoots();
  for (const root of roots) {
    const libs = new Set([root]);
    for (const f of [path.join(root, 'steamapps', 'libraryfolders.vdf'), path.join(root, 'config', 'libraryfolders.vdf')]) {
      const t = readText(f, 4 * 1024 * 1024);
      if (!t) continue;
      const lf = vget(parseVdf(t), 'libraryfolders') || {};
      for (const v of Object.values(lf)) {
        const pth = typeof v === 'string' ? v : v && vget(v, 'path');
        if (typeof pth === 'string' && path.isAbsolute(pth)) libs.add(pth);
      }
    }
    // Last played and play time from the most recently used account.
    let usage = {};
    try {
      const ud = path.join(root, 'userdata');
      const cfgs = fs.readdirSync(ud).filter((x) => /^\d+$/.test(x)).map((x) => path.join(ud, x, 'config', 'localconfig.vdf'))
        .filter(isFile).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
      const t = cfgs.length ? readText(cfgs[0], 24 * 1024 * 1024) : null;
      if (t) usage = vget(parseVdf(t), 'UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps') || {};
    } catch { /* no account data */ }
    for (const lib of libs) {
      const sa = path.join(lib, 'steamapps');
      let names = [];
      try { names = fs.readdirSync(sa).filter((n) => /^appmanifest_\d+\.acf$/.test(n)); } catch { continue; }
      for (const n of names) {
        const st = vget(parseVdf(readText(path.join(sa, n), 1024 * 1024) || ''), 'AppState');
        if (!st) continue;
        const appid = String(vget(st, 'appid') || '');
        const name = plain(vget(st, 'name'), 100);
        if (!/^\d+$/.test(appid) || !name || STEAM_TOOLS.has(appid) || STEAM_TOOL_NAME.test(name)) continue;
        if (games.some((g) => g.id === `steam:${appid}`)) continue;
        const u = usage[appid] || {};
        const last = Number(vget(u, 'LastPlayed') || vget(st, 'LastPlayed') || 0) * 1000;
        const mins = Number(vget(u, 'Playtime') || 0);
        const flags = Number(vget(st, 'StateFlags') || 0);
        games.push({ id: `steam:${appid}`, source: 'steam', appid, name, launch: `steam://rungameid/${appid}`, last: last > 0 ? last : 0,
          playtime: mins > 0 ? mins : 0, size: Number(vget(st, 'SizeOnDisk') || 0), updating: (flags & 4) === 0 && flags !== 0, root });
      }
    }
  }
  return { found: roots.length > 0, games };
}

// ------------------------------------------------------------------ Heroic

function heroicRoots() {
  const H = home();
  return [path.join(H, '.config/heroic'), path.join(H, '.var/app/com.heroicgameslauncher.hgl/config/heroic')].filter(isDir);
}
function heroicGames() {
  const games = [];
  const roots = heroicRoots();
  for (const root of roots) {
    const art = {};
    const addArt = (list, key = 'app_name') => { for (const g of list || []) if (g && g[key]) art[g[key]] = g; };
    addArt((readJson(path.join(root, 'store_cache', 'legendary_library.json'), 64e6) || {}).library);
    addArt((readJson(path.join(root, 'store_cache', 'gog_library.json'), 64e6) || {}).games);
    addArt((readJson(path.join(root, 'gog_store', 'library.json'), 64e6) || {}).games);
    addArt((readJson(path.join(root, 'store_cache', 'nile_library.json'), 64e6) || {}).library);
    const times = readJson(path.join(root, 'store', 'timestamp.json'), 8e6) || {};
    const push = (runner, appName, title, art2) => {
      if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(appName || '')) return;
      const a = art[appName] || art2 || {};
      const name = plain(title || a.title, 100);
      if (!name || games.some((g) => g.id === `heroic:${runner}:${appName}`)) return;
      const t = times[appName] || {};
      const cover = a.art_square || a.art_cover || '';
      games.push({ id: `heroic:${runner}:${appName}`, source: 'heroic', runner, name, launch: `heroic://launch?appName=${encodeURIComponent(appName)}&runner=${runner}`,
        last: Date.parse(t.lastPlayed || '') || 0, playtime: Number(t.totalPlayed) > 0 ? Number(t.totalPlayed) : 0, size: 0, artUrl: typeof cover === 'string' ? cover : '', root });
    };
    const leg = readJson(path.join(root, 'legendaryConfig', 'legendary', 'installed.json'), 16e6)
      || readJson(path.join(home(), '.config', 'legendary', 'installed.json'), 16e6) || {};
    for (const [k, v] of Object.entries(leg)) if (v && typeof v === 'object' && !v.is_dlc) push('legendary', v.app_name || k, v.title);
    const gog = readJson(path.join(root, 'gog_store', 'installed.json'), 16e6) || {};
    for (const v of gog.installed || []) if (v && v.appName) push('gog', v.appName, v.title);
    const nile = readJson(path.join(root, 'nile_config', 'nile', 'installed.json'), 16e6) || [];
    for (const v of Array.isArray(nile) ? nile : []) if (v && v.id) push('nile', v.id, v.title);
  }
  return { found: roots.length > 0, games };
}
// Heroic keeps pictures it has shown in images-cache, named by the URL's hash.
function heroicCover(g) {
  if (!g.artUrl) return '';
  const h = crypto.createHash('sha256').update(g.artUrl).digest('hex');
  for (const f of [h, `${h}.jpg`, `${h}.png`, `${h}.webp`]) {
    const pth = path.join(g.root, 'images-cache', f);
    if (isFile(pth)) return localImage(pth);
  }
  return '';
}

// ------------------------------------------------------------------ Lutris

const LUTRIS_PY = 'import sqlite3,sys,json\n'
  + 'c=sqlite3.connect("file:"+sys.argv[1]+"?mode=ro&immutable=1",uri=True)\n'
  + 'r=c.execute("select id,name,slug,runner,coalesce(lastplayed,0),coalesce(playtime,0) from games where installed=1").fetchall()\n'
  + 'print(json.dumps(r))';
function lutrisRoots() {
  const H = home();
  return [path.join(H, '.local/share/lutris'), path.join(H, '.var/app/net.lutris.Lutris/data/lutris')].filter((d) => isFile(path.join(d, 'pga.db')));
}
function lutrisGames() {
  const roots = lutrisRoots();
  if (!roots.length) return Promise.resolve({ found: false, games: [] });
  return Promise.all(roots.map((root) => new Promise((resolve) => {
    execFile('python3', ['-I', '-c', LUTRIS_PY, path.join(root, 'pga.db')], { timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve([]);
      let rows = [];
      try { rows = JSON.parse(out); } catch { rows = []; }
      resolve(rows.filter((r) => Array.isArray(r) && Number.isInteger(r[0]) && r[1]).map(([id, name, slug, runner, last, hours]) => ({
        id: `lutris:${id}`, source: 'lutris', runner: clip(runner, 20), name: plain(name, 100), slug: /^[a-z0-9-]{1,100}$/.test(slug || '') ? slug : '',
        launch: `lutris:rungameid/${id}`, last: Number(last) > 0 ? Number(last) * 1000 : 0, playtime: Number(hours) > 0 ? Math.round(Number(hours) * 60) : 0, size: 0, root,
      })));
    });
  }))).then((lists) => ({ found: true, games: lists.flat() }));
}
function lutrisCover(g) {
  if (!g.slug) return '';
  const H = home();
  for (const d of [path.join(g.root, 'coverart'), path.join(H, '.cache/lutris/coverart'), path.join(g.root, 'banners'), path.join(H, '.cache/lutris/banners')]) {
    for (const ext of ['jpg', 'png']) { const f = path.join(d, `${g.slug}.${ext}`); if (isFile(f)) return localImage(f); }
  }
  return '';
}

const SOURCES = ['steam', 'heroic', 'lutris'];
async function library(p) {
  const want = clip(p.sources, 40).toLowerCase().split(/[\s,]+/).filter((s) => SOURCES.includes(s));
  const use = want.length ? want : SOURCES;
  const found = {};
  let games = [];
  if (use.includes('steam')) { const s = steamGames(); found.steam = s.found; games = games.concat(s.games); }
  if (use.includes('heroic')) { const s = heroicGames(); found.heroic = s.found; games = games.concat(s.games); }
  if (use.includes('lutris')) { const s = await lutrisGames(); found.lutris = s.found; games = games.concat(s.games); }
  return { found, games };
}
async function gLibrary(p) {
  const { found, games } = await library(p);
  const sort = ['recent', 'name', 'playtime'].includes(p.sort) ? p.sort : 'recent';
  const byName = (a, b) => a.name.localeCompare(b.name);
  games.sort(sort === 'name' ? byName : sort === 'playtime' ? (a, b) => b.playtime - a.playtime || byName(a, b) : (a, b) => b.last - a.last || b.playtime - a.playtime || byName(a, b));
  const n = int(p.count, 1, 60, 24);
  const heroes = int(p.heroes, 0, 4, 0);
  const out = games.slice(0, n).map((g, i) => {
    let cover = '', hero = '';
    if (g.source === 'steam') {
      cover = localImage(steamCover(g.root, g.appid, 'cover')) || localImage(steamCover(g.root, g.appid, 'header'));
      if (i < heroes) hero = localImage(steamCover(g.root, g.appid, 'hero'), 1200 * 1024) || localImage(steamCover(g.root, g.appid, 'header'));
    } else if (g.source === 'heroic') cover = heroicCover(g);
    else if (g.source === 'lutris') cover = lutrisCover(g);
    return { id: g.id, source: g.source, name: g.name, launch: g.launch, last: g.last, playtime: g.playtime, size: g.size, cover, hero, appid: g.appid || '' };
  });
  return { found, total: games.length, games: out, sort };
}

// ===================================================================== web

const APPS = (v, max = 10) => clip(v, 200).split(/[\s,;]+/).filter(Boolean).slice(0, max);
function appIdsOf(v, max = 10) {
  const ids = APPS(v, max * 2).map((x) => x.replace(/^steam:/i, '').replace(/^https:\/\/store\.steampowered\.com\/app\/(\d+).*$/i, '$1'));
  if (ids.some((x) => !/^\d{1,9}$/.test(x))) throw new Error('list Steam app ids, e.g. 730, 1145360 (the number in the store page address)');
  return [...new Set(ids)].slice(0, max);
}
// Store names, release dates and pictures for a few apps, in one request.
async function storeItems(ids, extra = {}) {
  if (!ids.length) return {};
  const q = { ids: ids.map((appid) => ({ appid: Number(appid) })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true, include_release: true, ...extra } };
  const d = await getJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(q))}`, 12000, 'the Steam store');
  const out = {};
  for (const it of ((d && d.response) || {}).store_items || []) {
    if (!it || !it.appid || it.success !== 1) continue;
    const a = it.assets || {};
    const asset = (f) => (f && /^[\w./-]+$/.test(f) && /^steam\/apps\/\d+\/[^?]*\$\{FILENAME\}(\?t=\d+)?$/.test(a.asset_url_format || '') ? `https://shared.fastly.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', f)}` : '');
    out[String(it.appid)] = { name: plain(it.name, 100), release: it.release || {}, capsule: asset(a.small_capsule), header: asset(a.header), reviews: it.reviews || null };
  }
  return out;
}

async function gNews(p) {
  let ids;
  let auto = false;
  if (!clip(p.apps, 200) || /^auto$/i.test(clip(p.apps, 20))) {
    auto = true;
    const { games } = await library({ sources: 'steam' });
    ids = games.filter((g) => g.source === 'steam').sort((a, b) => b.last - a.last || b.playtime - a.playtime).slice(0, 6).map((g) => g.appid);
    if (!ids.length) throw new Error('no installed Steam games found; list app ids in the settings instead');
  } else ids = appIdsOf(p.apps, 8);
  const patches = p.patches !== false && p.patches !== 'false';
  const per = int(p.per, 1, 10, 4);
  const lists = await Promise.all(ids.map((id) => getJson(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${id}&count=${patches ? 12 : per}&maxlength=0&format=json${patches ? '&feeds=steam_community_announcements' : ''}`, 12000, 'Steam news')
    .then((d) => ((d.appnews || {}).newsitems || []), () => null)));
  if (lists.every((x) => x === null)) throw new Error('Steam news did not answer');
  let names = {};
  try { names = await storeItems(ids); } catch { names = {}; }
  const items = [];
  lists.forEach((list, i) => {
    for (const it of (list || [])) {
      const tags = Array.isArray(it.tags) ? it.tags : [];
      const patch = tags.includes('patchnotes') || /\b(patch|hotfix|update|changelog|release notes|v?\d+\.\d+(\.\d+)?)\b/i.test(it.title || '');
      if (patches && !patch) continue;
      items.push({ app: ids[i], game: (names[ids[i]] || {}).name || `App ${ids[i]}`, title: plain(it.title, 160) || '(untitled)', url: https(it.url) || `https://store.steampowered.com/news/app/${ids[i]}`,
        at: Number(it.date) * 1000 || 0, patch, text: newsText(it.contents, 240), source: plain(it.feedlabel, 40) });
    }
  });
  items.sort((a, b) => b.at - a.at);
  const count = int(p.count, 1, 30, 12);
  const shown = items.slice(0, count);
  const caps = {};
  await Promise.all([...new Set(shown.map((x) => x.app))].map(async (id) => { const c = (names[id] || {}).capsule; if (c) caps[id] = await inlineImage(c, 8000, 120 * 1024); }));
  return { auto, apps: ids.map((id) => ({ id, name: (names[id] || {}).name || `App ${id}` })), patches, items: shown, capsules: caps };
}

// GamerPower giveaways and CheapShark deals.
const GP_PLATFORMS = ['pc', 'steam', 'epic-games-store', 'gog', 'itchio', 'ubisoft', 'origin', 'battlenet', 'ps4', 'ps5', 'xbox-one', 'xbox-series-xs', 'switch', 'android', 'ios', 'vr', 'drm-free'];
let csStores = null, csStoresAt = 0;
async function cheapStores() {
  if (csStores && Date.now() - csStoresAt < 864e5) return csStores;
  const d = await getJson('https://www.cheapshark.com/api/1.0/stores', 12000, 'CheapShark');
  csStores = {};
  for (const s of Array.isArray(d) ? d : []) if (/^\d+$/.test(s.storeID)) csStores[s.storeID] = plain(s.storeName, 30);
  csStoresAt = Date.now();
  return csStores;
}
async function giveaways(p, n) {
  const plat = clip(p.platform, 30).toLowerCase() || 'pc';
  if (!GP_PLATFORMS.includes(plat)) throw new Error(`pick a platform: ${GP_PLATFORMS.join(', ')}`);
  const type = ['game', 'loot', 'beta'].includes(p.type) ? p.type : 'game';
  const r = await fetch(`https://www.gamerpower.com/api/giveaways?platform=${plat}&type=${type}&sort-by=popularity`, { signal: AbortSignal.timeout(12000), headers: UA });
  if (r.status === 201) return [];                  // GamerPower's "no active giveaways"
  if (!r.ok) throw new Error(`GamerPower answered ${r.status}`);
  const d = await r.json();
  const list = (Array.isArray(d) ? d : []).filter((g) => g && g.status === 'Active').slice(0, n);
  return Promise.all(list.map(async (g) => {
    const end = Date.parse(String(g.end_date || '').replace(' ', 'T'));
    const store = String(g.platforms || '').split(',').map((x) => x.trim()).filter((x) => !/^(PC|DRM-Free)$/i.test(x))[0] || '';
    const worth = /^\$\d+(\.\d\d)?$/.test(g.worth || '') ? g.worth : '';
    return { title: plain(String(g.title || '').replace(/\s*Giveaway\s*$/i, '').replace(/\s*\([^()]*\)\s*$/, ''), 90),
      store: plain(store, 30) || 'DRM-free', worth, end: Number.isFinite(end) ? end : 0, users: Number(g.users) || 0, type: plain(g.type, 20),
      url: https(g.open_giveaway_url) || https(g.gamerpower_url), image: await inlineImage(g.thumbnail, 8000, 160 * 1024) };
  }));
}
async function deals(p, n) {
  const max = int(p.maxPrice, 0, 200, 15);
  const minRating = int(p.minRating, 0, 100, 0);
  const stores = await cheapStores().catch(() => ({}));
  const url = `https://www.cheapshark.com/api/1.0/deals?sortBy=Deal%20Rating&onSale=1&pageSize=${Math.min(60, n * 3)}&upperPrice=${max}${minRating ? `&steamRating=${minRating}` : ''}`;
  const d = await getJson(url, 12000, 'CheapShark');
  const seen = new Set();
  const out = [];
  for (const x of Array.isArray(d) ? d : []) {
    if (!x || !x.title || seen.has(x.gameID)) continue;
    seen.add(x.gameID);
    const sale = numOf(x.salePrice), normal = numOf(x.normalPrice);
    if (sale === null || normal === null) continue;
    out.push({ title: plain(x.title, 90), sale, normal, savings: Math.round(numOf(x.savings) || 0), store: stores[x.storeID] || 'Store', rating: numOf(x.steamRatingPercent) || 0,
      ratingText: plain(x.steamRatingText, 30), url: /^[A-Za-z0-9%+/=._-]{8,200}$/.test(x.dealID || '') ? `https://www.cheapshark.com/redirect?dealID=${x.dealID}` : '',
      image: x.thumb ? await inlineImage(String(x.thumb).replace(/\\\//g, '/'), 8000, 120 * 1024) : '' });
    if (out.length >= n) break;
  }
  return out;
}
async function gFree(p) {
  const show = ['both', 'giveaways', 'deals'].includes(p.show) ? p.show : 'both';
  const n = int(p.count, 1, 16, 8);
  const [g, dl] = await Promise.all([
    show !== 'deals' ? giveaways(p, n).then((x) => ({ ok: x }), (e) => ({ err: e.message })) : { ok: [] },
    show !== 'giveaways' ? deals(p, n).then((x) => ({ ok: x }), (e) => ({ err: e.message })) : { ok: [] },
  ]);
  if (g.err && dl.err) throw new Error(g.err);
  if (show === 'giveaways' && g.err) throw new Error(g.err);
  if (show === 'deals' && dl.err) throw new Error(dl.err);
  return { show, giveaways: g.ok || [], deals: dl.ok || [], partial: !!(g.err || dl.err) };
}

async function gReleases(p) {
  const ids = appIdsOf(p.apps, 16);
  if (!ids.length) return { items: [] };
  const items = await storeItems(ids);
  const out = [];
  for (const id of ids) {
    const it = items[id];
    if (!it) { out.push({ appid: id, name: '', missing: true }); continue; }
    const r = it.release || {};
    const at = Number(r.steam_release_date || r.original_release_date || 0) * 1000;
    const disp = clip(r.coming_soon_display, 30);
    const text = plain(r.custom_release_date_message, 60);
    out.push({ appid: id, name: it.name, at: at || 0, coming: !!r.is_coming_soon, display: disp, text, url: `https://store.steampowered.com/app/${id}`,
      capsule: it.capsule ? await inlineImage(it.capsule, 8000, 120 * 1024) : '' });
  }
  return { items: out };
}

// OpenDota: a public profile's recent matches. No key; ~60 requests a minute.
let heroes = null, heroesAt = 0;
async function heroNames() {
  if (heroes && Date.now() - heroesAt < 7 * 864e5) return heroes;
  const d = await getJson('https://api.opendota.com/api/heroes', 12000, 'OpenDota');
  heroes = {};
  for (const x of Array.isArray(d) ? d : []) if (Number.isInteger(x.id)) heroes[x.id] = { name: plain(x.localized_name, 30), attr: clip(x.primary_attr, 4), roles: (x.roles || []).slice(0, 3).map((r) => plain(r, 16)) };
  heroesAt = Date.now();
  return heroes;
}
function dotaId(v) {
  const s = clip(v, 120).replace(/^.*\/players\//, '').replace(/\D+$/, '');
  if (!/^\d{1,20}$/.test(s)) throw new Error('write your Dota 2 friend id (the number on your OpenDota or Dotabuff page)');
  const n = BigInt(s);
  const id = n > 76561197960265728n ? n - 76561197960265728n : n;
  if (id <= 0n || id > 4294967295n) throw new Error('write your Dota 2 friend id (the number on your OpenDota or Dotabuff page)');
  return String(id);
}
const RANKS = ['', 'Herald', 'Guardian', 'Crusader', 'Archon', 'Legend', 'Ancient', 'Divine', 'Immortal'];
async function gDota(p) {
  const id = dotaId(p.account);
  const [prof, wl, recent, hs] = await Promise.all([
    getJson(`https://api.opendota.com/api/players/${id}`, 12000, 'OpenDota'),
    getJson(`https://api.opendota.com/api/players/${id}/wl?limit=20`, 12000, 'OpenDota').catch(() => null),
    getJson(`https://api.opendota.com/api/players/${id}/recentMatches`, 12000, 'OpenDota'),
    heroNames().catch(() => ({})),
  ]);
  const pr = (prof && prof.profile) || null;
  if (!pr) throw new Error('that profile is private or does not exist; turn on "Expose public match data" in Dota 2');
  const tier = Number(prof.rank_tier) || 0;
  const matches = (Array.isArray(recent) ? recent : []).slice(0, 20).map((m) => {
    const radiant = m.player_slot < 128;
    const h = hs[m.hero_id] || {};
    return { id: String(m.match_id), hero: h.name || `Hero ${m.hero_id}`, attr: h.attr || '', win: radiant === !!m.radiant_win, k: m.kills | 0, d: m.deaths | 0, a: m.assists | 0,
      duration: m.duration | 0, at: (m.start_time | 0) * 1000, gpm: m.gold_per_min | 0, xpm: m.xp_per_min | 0, lh: m.last_hits | 0, party: m.party_size | 0 };
  });
  return {
    name: plain(pr.personaname, 40) || 'Player', id, avatar: pr.avatarmedium ? await inlineImage(pr.avatarmedium, 8000, 80 * 1024) : '',
    rank: tier ? `${RANKS[Math.floor(tier / 10)] || ''}${tier % 10 && Math.floor(tier / 10) < 8 ? ` ${tier % 10}` : ''}`.trim() : '', leaderboard: Number(prof.leaderboard_rank) || 0,
    wl: wl && Number.isFinite(wl.win) ? { win: wl.win, lose: wl.lose } : null, matches, url: `https://www.opendota.com/players/${id}`,
  };
}

// Helldivers 2: Arrowhead's public war API (no key) and the community's
// planet-name list. The war info and names change rarely and are kept a day.
const HD = 'https://api.live.prod.thehelldiversgame.com/api';
const HD_HDR = { 'Accept-Language': 'en-US' };
const FACTION = { 1: 'humans', 2: 'terminids', 3: 'automatons', 4: 'illuminate' };
let hdNames = null, hdNamesAt = 0, hdInfo = null, hdInfoAt = 0;
async function gHelldivers() {
  const war = await getJson(`${HD}/WarSeason/current/WarID`, 12000, 'the Helldivers 2 war API', HD_HDR);
  const wid = Number(war && war.id);
  if (!Number.isInteger(wid) || wid <= 0) throw new Error('the Helldivers 2 war API sent no war');
  const [st, mo] = await Promise.all([
    getJson(`${HD}/WarSeason/${wid}/Status`, 15000, 'the Helldivers 2 war API', HD_HDR),
    getJson(`${HD}/v2/Assignment/War/${wid}`, 15000, 'the Helldivers 2 war API', HD_HDR).catch(() => []),
  ]);
  if (!hdInfo || hdInfo.warId !== wid || Date.now() - hdInfoAt > 864e5) {
    hdInfo = await getJson(`${HD}/WarSeason/${wid}/WarInfo`, 15000, 'the Helldivers 2 war API', HD_HDR);
    hdInfoAt = Date.now();
  }
  if (!hdNames || Date.now() - hdNamesAt > 864e5) {
    hdNames = await getJson('https://raw.githubusercontent.com/helldivers-2/json/master/planets/planets.json', 15000, 'the planet list').catch(() => hdNames || {});
    hdNamesAt = Date.now();
  }
  const name = (i) => plain(((hdNames || {})[String(i)] || {}).name, 40) || `Planet ${i}`;
  const sector = (i) => plain(((hdNames || {})[String(i)] || {}).sector, 30);
  const info = {};
  for (const x of hdInfo.planetInfos || []) info[x.index] = x;
  const status = {};
  for (const x of st.planetStatus || []) status[x.index] = x;
  const events = {};
  for (const e of st.planetEvents || []) events[e.planetIndex] = e;
  const now = Number(st.time) || 0;
  const campaigns = (st.campaigns || []).map((c) => {
    const ps = status[c.planetIndex] || {};
    const ev = events[c.planetIndex];
    const max = ev ? ev.maxHealth : (info[c.planetIndex] || {}).maxHealth;
    const hp = ev ? ev.health : ps.health;
    const lib = max > 0 && hp >= 0 ? Math.max(0, Math.min(100, 100 * (1 - hp / max))) : 0;
    return { planet: name(c.planetIndex), sector: sector(c.planetIndex), enemy: FACTION[ev ? ev.race : ps.owner] || 'unknown', players: ps.players | 0, liberation: Math.round(lib * 10) / 10,
      defense: !!ev, left: ev ? Math.max(0, ev.expireTime - now) : 0, regen: numOf(ps.regenPerSecond) || 0 };
  }).sort((a, b) => b.players - a.players);
  const players = (st.planetStatus || []).reduce((s, x) => s + (x.players | 0), 0);
  const byFaction = {};
  for (const c of campaigns) byFaction[c.enemy] = (byFaction[c.enemy] || 0) + c.players;
  const order = (Array.isArray(mo) ? mo : [])[0];
  let major = null;
  if (order && order.setting) {
    const s = order.setting;
    const tasks = (s.tasks || []).map((t, i) => {
      const pi = (t.valueTypes || []).indexOf(12);
      const planet = pi >= 0 ? name(t.values[pi]) : '';
      const verb = { 11: 'Liberate', 12: 'Defend', 13: 'Hold', 3: 'Eliminate', 2: 'Collect', 7: 'Complete', 9: 'Complete', 15: 'Win' }[t.type] || 'Objective';
      const amount = t.type === 3 || t.type === 2 ? (t.values || [])[2] : null;
      return { text: planet ? `${verb} ${planet}` : amount ? `${verb} ${Number(amount).toLocaleString('en-US')}` : verb, done: Number((order.progress || [])[i]) >= 1 };
    });
    major = { title: plain(s.overrideTitle, 40) || 'MAJOR ORDER', brief: plain(s.overrideBrief, 300), left: Number(order.expiresIn) || 0, tasks, reward: s.reward && s.reward.type === 1 ? Number(s.reward.amount) || 0 : 0 };
  }
  return { war: wid, players, byFaction, campaigns: campaigns.slice(0, 16), major, impact: numOf(st.impactMultiplier) || 0 };
}

async function gPuzzle() {
  const d = await getJson('https://lichess.org/api/puzzle/daily', 12000, 'Lichess');
  const pz = d && d.puzzle;
  if (!pz || !/^[A-Za-z0-9]{3,12}$/.test(pz.id || '')) throw new Error('Lichess sent no puzzle today');
  const fen = clip(pz.fen, 100);
  if (!/^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8} [wb] (-|[KQkq]{1,4}) (-|[a-h][36])/.test(fen)) throw new Error('Lichess sent a puzzle in a form this tile does not read');
  const sol = (pz.solution || []).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)).slice(0, 20);
  if (!sol.length) throw new Error('Lichess sent a puzzle without its answer');
  const pl = ((d.game || {}).players || []).map((x) => ({ name: plain(x.name, 30), color: x.color === 'black' ? 'black' : 'white', rating: Number(x.rating) || 0 }));
  return { id: pz.id, fen, solution: sol, rating: Number(pz.rating) || 0, plays: Number(pz.plays) || 0, themes: (pz.themes || []).slice(0, 6).map((t) => plain(t, 24)),
    lastMove: /^[a-h][1-8][a-h][1-8]/.test(pz.lastMove || '') ? pz.lastMove.slice(0, 5) : '', players: pl, perf: plain(((d.game || {}).perf || {}).name, 20),
    url: `https://lichess.org/training/${pz.id}` };
}

const FEEDS = {
  g_fps: gFps,
  g_sessions: gSessions,
  g_library: gLibrary,
  g_news: gNews,
  g_free: gFree,
  g_releases: gReleases,
  g_dota: gDota,
  g_helldivers: gHelldivers,
  g_puzzle: gPuzzle,
};
// Minutes. g_fps is read every few seconds while a game runs (only the new
// bytes of one local file).
const TTL = { g_fps: 0.05, g_sessions: 1, g_library: 10, g_news: 60, g_free: 120, g_releases: 360, g_dota: 10, g_helldivers: 5, g_puzzle: 60 };

module.exports = { FEEDS, TTL, _pct: pct, _newsText: newsText, _parseVdf: parseVdf, _vget: vget, _folderOf: folderOf, _gameName: gameName, _appIdsOf: appIdsOf, _dotaId: dotaId, _logState: logState };
