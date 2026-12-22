// EdgeLine: the Launcher plugin's main-process side.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Starting things is the one place a panel tap reaches outside EdgeLine, so
// the rules are narrow:
//   apps     an installed .desktop id, started with gtk-launch
//   links    http(s) only, in the default browser or a chosen browser app
//   scripts  a file the user picked in the control window
//   commands a command line the user typed in the control window
// Scripts and commands run only once approved: choosing one in the editor
// approves it on this machine, so a page imported from someone else can carry
// a command but cannot run it until the user has seen and approved it.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { settingsFile } = require('./settings-file');
const { spawn, execFileSync } = require('child_process');

const HOME = os.homedir();

// ------------------------------------------------------------------ desktop

const APP_DIRS = [
  path.join(HOME, '.local/share/applications'),
  path.join(HOME, '.local/share/flatpak/exports/share/applications'),
  '/var/lib/flatpak/exports/share/applications',
  '/var/lib/snapd/desktop/applications',
  '/usr/local/share/applications',
  '/usr/share/applications',
];

function parseDesktop(text) {
  const entry = text.split(/\n\[/)[0];
  const get = (k) => { const m = entry.match(new RegExp(`^${k}=(.*)$`, 'm')); return m ? m[1].trim() : ''; };
  return {
    name: get('Name'), icon: get('Icon'), comment: get('Comment'), categories: get('Categories'), exec: get('Exec'), mime: get('MimeType'),
    hidden: /^NoDisplay=true/m.test(entry) || /^Hidden=true/m.test(entry), app: /^Type=Application/m.test(entry),
  };
}

function findDesktop(id) {
  if (!/^[A-Za-z0-9._-]+\.desktop$/.test(id)) return null;
  for (const dir of APP_DIRS) {
    const f = path.join(dir, id);
    try { return { file: f, ...parseDesktop(fs.readFileSync(f, 'utf8')) }; } catch { /* next dir */ }
  }
  return null;
}

function listApps() {
  const apps = new Map();
  for (const dir of [...APP_DIRS].reverse()) {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.desktop')); } catch { continue; }
    for (const n of names) {
      try {
        const d = parseDesktop(fs.readFileSync(path.join(dir, n), 'utf8'));
        if (!d.app || d.hidden || !d.name) { apps.delete(n); continue; }
        apps.set(n, { id: n, name: d.name, icon: d.icon, comment: d.comment, browser: /WebBrowser/.test(d.categories),
          // a file manager says so, or at least opens folders (Nemo only does the
          // latter); disk analysers and code editors open folders too but are not one
          fileManager: /(^|;)FileManager(;|$)/.test(d.categories)
            || (/(^|;)inode\/directory(;|$)/.test(d.mime) && !/(^|;)(Filesystem|Development|IDE|TextEditor)(;|$)/.test(d.categories)), terminal: /(^|;)TerminalEmulator(;|$)/.test(d.categories) });
      } catch { /* unreadable entry */ }
    }
  }
  return [...apps.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// -------------------------------------------------------------------- icons

let themeChain = null;
function iconThemes() {
  if (themeChain) return themeChain;
  let theme = 'Yaru';
  try {
    theme = execFileSync('gsettings', ['get', 'org.gnome.desktop.interface', 'icon-theme'], { encoding: 'utf8', timeout: 1500 })
      .trim().replace(/^'|'$/g, '') || theme;
  } catch { /* not GNOME */ }
  const chain = [];
  const seen = new Set();
  const add = (t) => {
    if (!t || seen.has(t) || chain.length > 8) return;
    seen.add(t);
    chain.push(t);
    for (const base of [path.join(HOME, '.local/share/icons'), '/usr/share/icons']) {
      try {
        const m = fs.readFileSync(path.join(base, t, 'index.theme'), 'utf8').match(/^Inherits=(.*)$/m);
        if (m) for (const p of m[1].split(',')) add(p.trim());
        break;
      } catch { /* not here */ }
    }
  };
  add(theme);
  add(theme.replace(/-dark$/, ''));
  add('Adwaita');
  add('hicolor');
  themeChain = chain;
  return chain;
}

const ICON_BASES = [
  path.join(HOME, '.local/share/icons'), path.join(HOME, '.icons'),
  path.join(HOME, '.local/share/flatpak/exports/share/icons'), '/var/lib/flatpak/exports/share/icons',
  '/usr/local/share/icons', '/usr/share/icons',
];
const SIZES = ['scalable', '512x512', '256x256', '256x256@2', '128x128', '96x96', '72x72', '64x64', '48x48', '48x48@2', '32x32'];

function resolveIcon(name) {
  if (!name) return null;
  if (path.isAbsolute(name)) return fs.existsSync(name) ? name : null;
  for (const theme of iconThemes())
    for (const base of ICON_BASES)
      for (const size of SIZES)
        for (const ext of ['svg', 'png']) {
          const f = path.join(base, theme, size, 'apps', `${name}.${ext}`);
          if (fs.existsSync(f)) return f;
        }
  for (const ext of ['svg', 'png', 'xpm']) {
    const f = path.join('/usr/share/pixmaps', `${name}.${ext}`);
    if (fs.existsSync(f) && ext !== 'xpm') return f;
  }
  return null;
}

function fileDataUrl(file) {
  try {
    const st = fs.statSync(file);
    if (st.size > 600 * 1024) return null;
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.ico' ? 'image/x-icon' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : null;
    if (!mime) return null;
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
  } catch { return null; }
}

function appIcon(id) {
  const d = findDesktop(id);
  const f = d && resolveIcon(d.icon);
  return f ? fileDataUrl(f) : null;
}

// Site icons are fetched from the site itself (never a third-party favicon
// service), largest first, and cached on disk for a month.
async function siteIcon(url, cacheDir) {
  let origin;
  try { origin = new URL(url).origin; } catch { return null; }
  if (!/^https?:/.test(origin)) return null;
  const key = crypto.createHash('sha1').update(origin).digest('hex').slice(0, 16);
  const cacheFile = path.join(cacheDir, `${key}.json`);
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (Date.now() - c.at < 30 * 86400e3) return c.data;
  } catch { /* not cached */ }
  const get = async (u, max) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(u, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': 'EdgeLine launcher' } });
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      return buf.length <= max ? { buf, type: (r.headers.get('content-type') || '').split(';')[0].trim(), url: r.url } : null;
    } catch { return null; } finally { clearTimeout(t); }
  };
  const candidates = [];
  const page = await get(origin + '/', 2 * 1024 * 1024);
  if (page && /html/.test(page.type)) {
    const html = page.buf.toString('utf8');
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      const rel = (tag.match(/rel\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
      const href = (tag.match(/href\s*=\s*["']([^"']+)["']/i) || [])[1];
      if (!href || !/icon/i.test(rel)) continue;
      const sizes = (tag.match(/sizes\s*=\s*["'](\d+)x\d+/i) || [])[1];
      const score = (/apple-touch/i.test(rel) ? 180 : 0) + (sizes ? Number(sizes) : /svg/i.test(href) ? 256 : 32);
      try { candidates.push({ url: new URL(href, page.url).href, score }); } catch { /* bad href */ }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  candidates.push({ url: `${origin}/favicon.ico`, score: 0 });
  let data = null;
  for (const c of candidates.slice(0, 4)) {
    if (c.url.startsWith('data:')) { data = c.url; break; }
    const img = await get(c.url, 300 * 1024);
    if (!img || !img.buf.length) continue;
    const type = /image\//.test(img.type) ? img.type : c.url.endsWith('.svg') ? 'image/svg+xml' : c.url.endsWith('.png') ? 'image/png' : 'image/x-icon';
    if (/html|text\/plain/.test(img.type)) continue;
    data = `data:${type};base64,${img.buf.toString('base64')}`;
    break;
  }
  try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify({ at: Date.now(), data })); } catch { /* cache is optional */ }
  return data;
}

// -------------------------------------------------------------- approvals

function approvals(file) {
  const store = settingsFile(file, { valid: Array.isArray });
  const read = () => new Set(store.read([]));
  return {
    has: (key) => read().has(key),
    add: (key) => {
      const s = read();
      s.add(key);
      // The program was approved and still starts; it asks again next time.
      try { store.write([...s]); } catch (e) { console.error(`[launcher] approval not saved: ${e.message}`); }
    },
  };
}
const approvalKey = (spec) => (spec.kind === 'script' ? `script:${spec.target}` : `cmd:${spec.target}`);

// Splits an argument string the way a shell would for plain words and
// quotes (no expansion, no operators).
function parseArgs(str) {
  const out = [];
  let cur = '';
  let q = null;
  let any = false;
  for (let i = 0; i < String(str || '').length; i++) {
    const ch = str[i];
    if (q) {
      if (ch === q) q = null;
      else if (ch === '\\' && q === '"' && i + 1 < str.length) cur += str[++i];
      else cur += ch;
    } else if (ch === '"' || ch === "'") { q = ch; any = true; }
    else if (ch === '\\' && i + 1 < str.length) { cur += str[++i]; any = true; }
    else if (/\s/.test(ch)) { if (cur || any) out.push(cur); cur = ''; any = false; }
    else { cur += ch; any = true; }
  }
  if (cur || any) out.push(cur);
  return out;
}

function which(cmd) {
  for (const dir of (process.env.PATH || '/usr/bin:/bin').split(':')) {
    const f = path.join(dir, cmd);
    try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* next */ }
  }
  return null;
}

// The terminal to show a script's output in, with how it takes a command:
// the one the user chose, in the order Linux desktops record that choice.
//  1. $TERMINAL, when set (a common convention; takes -e).
//  2. Debian / Ubuntu's x-terminal-emulator alternative (update-alternatives,
//     what "default terminal" means there); every terminal's wrapper takes
//     `-e command args...`.
//  3. xdg-terminal-exec (GNOME's default-terminal launcher; the command
//     follows its options).
//  4. A list of common terminals, for systems with none of those.
function terminal(choice) {
  // the terminal picked in Settings › Default apps comes first
  const picked = choice ? chosenTerminal(choice) : null;
  if (picked) return picked;
  const env = String(process.env.TERMINAL || '').trim();
  if (env && /^[\w./+-]+$/.test(env) && which(env)) return { cmd: env, pre: ['-e'] };
  if (which('x-terminal-emulator')) return { cmd: 'x-terminal-emulator', pre: ['-e'] };
  if (which('xdg-terminal-exec')) return { cmd: 'xdg-terminal-exec', pre: [] };
  const opts = [['ptyxis', ['--']], ['kgx', ['--']], ['gnome-terminal', ['--']], ['tilix', ['-x']], ['konsole', ['-e']], ['xfce4-terminal', ['-x']], ['kitty', []], ['alacritty', ['-e']], ['xterm', ['-e']]];
  for (const [cmd, pre] of opts) if (which(cmd)) return { cmd, pre };
  return null;
}

// ------------------------------------------------------------ default apps
//
// Settings › Default apps picks the file manager and terminal the launcher
// uses ('' = automatic: the system's choice). Choices are .desktop ids.

// How each terminal takes a command to run (its own option, then the command
// and its arguments as separate words).
const TERM_FLAGS = {
  'gnome-terminal': ['--'], ptyxis: ['--'], kgx: ['--'], tilix: ['-x'], konsole: ['-e'], 'xfce4-terminal': ['-x'], 'mate-terminal': ['-x'],
  terminator: ['-x'], kitty: [], alacritty: ['-e'], foot: [], wezterm: ['start', '--'], xterm: ['-e'], uxterm: ['-e'], urxvt: ['-e'],
  'rxvt-unicode': ['-e'], st: ['-e'], ghostty: ['-e'], qterminal: ['-e'], terminology: ['-e'], deepin_terminal: ['-x'], 'deepin-terminal': ['-x'],
  cool_retro_term: ['-e'], 'cool-retro-term': ['-e'], blackbox: ['--'], 'blackbox-terminal': ['--'], contour: ['--'], rio: ['-e'], warp: [],
};

// The program a .desktop file starts (its Exec line's first word, field codes and env set-ups left out).
function execOf(id) {
  const d = findDesktop(id);
  if (!d || !d.exec) return null;
  const words = d.exec.replace(/%[a-zA-Z%]/g, '').trim().split(/\s+/);
  let i = 0;
  if (words[i] === 'env') { i++; while (i < words.length && /=/.test(words[i])) i++; }
  const bin = words[i] ? words[i].replace(/^"|"$/g, '') : '';
  return bin ? { bin, base: path.basename(bin) } : null;
}

function chosenTerminal(id) {
  const e = execOf(id);
  if (!e) return null;
  const cmd = path.isAbsolute(e.bin) ? e.bin : which(e.bin);
  if (!cmd) return null;
  const base = e.base.replace(/\.wrapper$/, '');
  return { cmd, pre: TERM_FLAGS[base] || ['-e'], id };
}

// The .desktop id of the system's terminal: x-terminal-emulator points at a
// binary (tilix.wrapper, gnome-terminal.wrapper...); find the entry that runs it.
function systemTerminalId(apps) {
  const t = terminal();
  if (!t) return '';
  let bin = t.cmd;
  try { bin = fs.realpathSync(which(t.cmd) || t.cmd); } catch { /* keep */ }
  const base = path.basename(bin).replace(/\.wrapper$/, '');
  const hit = apps.filter((a) => a.terminal).find((a) => { const e = execOf(a.id); return e && e.base.replace(/\.wrapper$/, '') === base; });
  return hit ? hit.id : '';
}

function systemFileManagerId() {
  try {
    const id = execFileSync('xdg-mime', ['query', 'default', 'inode/directory'], { encoding: 'utf8', timeout: 1500 }).trim();
    return /^[A-Za-z0-9._-]+\.desktop$/.test(id) && findDesktop(id) ? id : '';
  } catch { return ''; }
}

// What Settings shows: the installed choices and what Automatic means here.
function defaultApps(prefs = {}) {
  const apps = listApps();
  const pick = (list, want) => (want && list.some((a) => a.id === want) ? want : '');
  // Two apps may share a name (Nemo and Nautilus are both "Files"): add the program.
  const label = (list) => list.map(({ id, name, icon }) => {
    const twin = list.filter((a) => a.name === name).length > 1;
    const e = twin ? execOf(id) : null;
    return { id, name: e ? `${name} (${e.base})` : name, icon };
  });
  const fileManagers = label(apps.filter((a) => a.fileManager));
  const terminals = label(apps.filter((a) => a.terminal));
  const sysFiles = systemFileManagerId();
  const sysTerm = systemTerminalId(apps);
  const nameOf = (id) => ([...fileManagers, ...terminals].find((a) => a.id === id) || {}).name || '';
  return {
    fileManagers, terminals,
    system: { fileManager: sysFiles, fileManagerName: nameOf(sysFiles), terminal: sysTerm, terminalName: nameOf(sysTerm) },
    chosen: { fileManager: pick(fileManagers, prefs.fileManager), terminal: pick(terminals, prefs.terminal) },
  };
}

// The app the launcher's Files and Terminal buttons start ("@files", "@terminal").
function resolveDefaultApp(target, prefs = {}) {
  if (target === '@files') return (prefs.fileManager && findDesktop(prefs.fileManager) ? prefs.fileManager : systemFileManagerId()) || 'org.gnome.Nautilus.desktop';
  if (target === '@terminal') return (prefs.terminal && findDesktop(prefs.terminal) ? prefs.terminal : systemTerminalId(listApps())) || 'org.gnome.Ptyxis.desktop';
  return target;
}

// What a launched app sees: Electron sets XDG_CURRENT_DESKTOP to "Unity" for
// itself (keeping the real one in ORIGINAL_XDG_CURRENT_DESKTOP); apps opened
// from the panel should see the real desktop.
function childEnv() {
  const env = { ...process.env };
  if (env.ORIGINAL_XDG_CURRENT_DESKTOP && env.XDG_CURRENT_DESKTOP === 'Unity') env.XDG_CURRENT_DESKTOP = env.ORIGINAL_XDG_CURRENT_DESKTOP;
  delete env.ORIGINAL_XDG_CURRENT_DESKTOP;
  return env;
}

// Started apps must not keep Xenon-Edge's own files and sockets open (a
// terminal once held on to the window's debugging port): a small bash shim
// closes every inherited descriptor above 2, then becomes the program.
const CLOSE_FDS = 'for f in /proc/$$/fd/*; do n=${f##*/}; case $n in 0|1|2) ;; *) eval "exec $n>&-" 2>/dev/null ;; esac; done; exec "$@"';

function detached(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    let child;
    const viaShim = !!which('bash');
    try {
      child = viaShim
        ? spawn('bash', ['-c', CLOSE_FDS, 'xe-launch', cmd, ...args], { detached: true, stdio: 'ignore', cwd: opts.cwd || HOME, env: childEnv() })
        : spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: opts.cwd || HOME, env: childEnv() });
    }
    catch (err) { resolve({ ok: false, error: err.message }); return; }
    let done = false;
    child.on('error', (err) => { if (!done) { done = true; resolve({ ok: false, error: err.message }); } });
    child.on('spawn', () => { if (!done) { done = true; child.unref(); resolve({ ok: true, pid: child.pid }); } });
  });
}

// Starts one launcher item. Returns { ok } or { ok: false, error, needsApproval }.
async function launch(spec, ctx) {
  const kind = spec && spec.kind;
  const target = String((spec && spec.target) || '').trim();
  // Game links from the Gaming widgets: a fixed shape each, handed to the
  // game's own launcher.
  if (kind === 'url' && /^(steam:\/\/rungameid\/\d+|heroic:\/\/launch\?[\w=&%.:-]+|lutris:rungameid\/\d+)$/.test(target)) {
    await ctx.openExternal(target);
    return { ok: true };
  }
  if (kind === 'url' || (!kind && /^https?:\/\//i.test(target))) {
    if (!/^https?:\/\//i.test(target)) return { ok: false, error: 'only http and https links open' };
    if (spec.browser) {
      if (!findDesktop(spec.browser)) return { ok: false, error: `browser ${spec.browser} is not installed` };
      return detached('gtk-launch', [spec.browser, target]);
    }
    await ctx.openExternal(target);
    return { ok: true };
  }
  const prefs = (ctx && ctx.defaults) || {};
  if (kind === 'app' || !kind) {
    const t = resolveDefaultApp(target, prefs);
    const id = t.endsWith('.desktop') ? t : `${t}.desktop`;
    if (!findDesktop(id)) return { ok: false, error: `${id} is not installed` };
    return detached('gtk-launch', [id]);
  }
  if (kind === 'dir') {
    // A directory opens in the user's file manager (gio follows the default
    // handler for folders; xdg-open is the fallback).
    if (!target) return { ok: false, error: 'no directory chosen' };
    const dir = target === '~' ? HOME : target.startsWith('~/') ? path.join(HOME, target.slice(2)) : target;
    if (!path.isAbsolute(dir)) return { ok: false, error: 'the directory must be a full path' };
    let st = null;
    try { st = fs.statSync(dir); } catch { /* missing */ }
    if (!st) return { ok: false, error: `${target} does not exist` };
    if (!st.isDirectory()) return { ok: false, error: `${target} is not a directory` };
    // the file manager picked in Settings, else the system's handler for folders
    if (prefs.fileManager && findDesktop(prefs.fileManager)) return detached('gtk-launch', [prefs.fileManager, dir]);
    return which('gio') ? detached('gio', ['open', dir]) : detached('xdg-open', [dir]);
  }
  if (kind === 'script' || kind === 'command') {
    if (!target) return { ok: false, error: 'nothing to run' };
    if (!ctx.approved.has(approvalKey({ kind, target })))
      return { ok: false, needsApproval: true, error: 'not approved on this computer: open the tile’s settings in EdgeLine to approve it' };
    let cmd;
    let args;
    let cwd = HOME;
    if (kind === 'script') {
      try { fs.accessSync(target, fs.constants.R_OK); } catch { return { ok: false, error: `${target} is missing` }; }
      cwd = path.dirname(target);
      const extra = parseArgs(spec.args);
      let exec = true;
      try { fs.accessSync(target, fs.constants.X_OK); } catch { exec = false; }
      if (exec) { cmd = target; args = extra; }
      else if (/\.(sh|bash)$/.test(target)) { cmd = 'bash'; args = [target, ...extra]; }
      else if (/\.py$/.test(target)) { cmd = 'python3'; args = [target, ...extra]; }
      else return { ok: false, error: `${path.basename(target)} is not executable (chmod +x it)` };
    } else {
      cmd = 'sh';
      args = ['-c', target];
    }
    if (spec.terminal) {
      const t = terminal(prefs.terminal);
      if (!t) return { ok: false, error: 'no terminal app found' };
      const hold = spec.hold !== false ? ['bash', '-c', '"$@"; echo; read -r -p "Done. Press Enter to close." _', 'edgeline', cmd, ...args] : [cmd, ...args];
      return detached(t.cmd, [...t.pre, ...hold], { cwd });
    }
    return detached(cmd, args, { cwd });
  }
  return { ok: false, error: `unknown launcher item kind ${kind}` };
}

// ---------------------------------------------------------------- bookmarks

function chromeProfiles() {
  const roots = [
    ['Google Chrome', '.config/google-chrome'], ['Chromium', '.config/chromium'], ['Chromium (snap)', 'snap/chromium/common/chromium'],
    ['Brave', '.config/BraveSoftware/Brave-Browser'], ['Microsoft Edge', '.config/microsoft-edge'], ['Vivaldi', '.config/vivaldi'],
    ['Opera', '.config/opera'],
  ];
  const out = [];
  for (const [name, rel] of roots) {
    const dir = path.join(HOME, rel);
    let profiles = [];
    try { profiles = fs.readdirSync(dir).filter((p) => p === 'Default' || /^Profile \d+$/.test(p)); } catch { continue; }
    for (const p of profiles) {
      const f = path.join(dir, p, 'Bookmarks');
      if (fs.existsSync(f)) out.push({ id: `chrome:${f}`, name: profiles.length > 1 ? `${name} (${p})` : name, file: f, kind: 'chrome' });
    }
  }
  return out;
}

function firefoxProfiles() {
  const roots = [['Firefox', '.mozilla/firefox'], ['Firefox (snap)', 'snap/firefox/common/.mozilla/firefox'],
    ['Firefox (flatpak)', '.var/app/org.mozilla.firefox/.mozilla/firefox'], ['LibreWolf', '.librewolf']];
  const out = [];
  for (const [name, rel] of roots) {
    const dir = path.join(HOME, rel);
    let profiles = [];
    try { profiles = fs.readdirSync(dir).filter((p) => fs.existsSync(path.join(dir, p, 'places.sqlite'))); } catch { continue; }
    for (const p of profiles)
      out.push({ id: `firefox:${path.join(dir, p, 'places.sqlite')}`, name: profiles.length > 1 ? `${name} (${p.replace(/^[^.]+\./, '')})` : name, file: path.join(dir, p, 'places.sqlite'), kind: 'firefox' });
  }
  return out;
}

function bookmarkSources() {
  return [...chromeProfiles(), ...firefoxProfiles()].map(({ id, name }) => ({ id, name }));
}

function readChrome(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = [];
  const walk = (node, folder) => {
    if (!node) return;
    if (node.type === 'url' && /^https?:/.test(node.url || '')) out.push({ title: node.name || node.url, url: node.url, folder });
    for (const c of node.children || []) walk(c, node.type === 'folder' && node.name && !/^(Bookmarks bar|Other bookmarks|Mobile bookmarks)$/i.test(node.name) ? node.name : folder);
  };
  for (const root of Object.values(doc.roots || {})) walk(root, '');
  return out;
}

// Firefox keeps bookmarks in SQLite and holds the file locked while running,
// so a copy is read (with Python's built-in sqlite3: no extra dependency).
function readFirefox(file) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeline-ff-'));
  try {
    fs.copyFileSync(file, path.join(tmp, 'p.sqlite'));
    for (const ext of ['-wal']) { try { fs.copyFileSync(file + ext, path.join(tmp, 'p.sqlite' + ext)); } catch { /* none */ } }
    const py = `import sqlite3,json,sys
c=sqlite3.connect(sys.argv[1])
rows=c.execute("select b.title,p.url,(select f.title from moz_bookmarks f where f.id=b.parent) from moz_bookmarks b join moz_places p on p.id=b.fk where b.type=1 and (p.url like 'http://%' or p.url like 'https://%') order by b.parent,b.position").fetchall()
print(json.dumps(rows))`;
    const rows = JSON.parse(execFileSync('python3', ['-I', '-c', py, path.join(tmp, 'p.sqlite')], { encoding: 'utf8', timeout: 8000, maxBuffer: 16 * 1024 * 1024 }));
    return rows.map(([title, url, folder]) => ({
      title: title || url, url,
      folder: folder && !/^(menu|toolbar|unfiled|mobile|Bookmarks Menu|Bookmarks Toolbar|Other Bookmarks)$/i.test(folder) ? folder : '',
    }));
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp */ }
  }
}

function readBookmarks(sourceId) {
  const src = [...chromeProfiles(), ...firefoxProfiles()].find((s) => s.id === sourceId);
  if (!src) throw new Error('that browser profile was not found');
  const list = src.kind === 'chrome' ? readChrome(src.file) : readFirefox(src.file);
  const seen = new Set();
  return list.filter((b) => !seen.has(b.url) && seen.add(b.url)).slice(0, 500);
}

module.exports = {
  childEnv,
  listApps, findDesktop, appIcon, defaultApps, resolveDefaultApp, chosenTerminal, siteIcon, resolveIcon, launch, approvals, approvalKey, parseArgs, terminal,
  bookmarkSources, readBookmarks, parseDesktop,
};
