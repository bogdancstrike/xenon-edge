// Xenon-Edge: clipboard history for the Clipboard shelf tile.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Off until the user turns it on. While on (and not paused) the main process
// looks at the clipboard about once a second and keeps what was copied,
// newest first: text, links, rich text and images. It never keeps:
//   - offers a password manager marks as secret (x-kde-passwordManagerHint),
//   - copies made while a password manager or another denied app is focused,
//   - text that looks like a password, token or key (unless turned off).
// Everything stays on this machine in <userData>/clipboard/: history.json
// and one PNG per image. Favourites never expire and survive "clear".
// Tapping an item puts it back on the clipboard.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LIMITS = { text: 100000, imageBytes: 12 * 1024 * 1024, thumb: 240 };
const DEFAULTS = {
  enabled: false, paused: false, limit: 200, expiryDays: 30, skipSecrets: true, moveUsedToTop: true,
  denyApps: ['keepassxc', 'org.keepassxc.keepassxc', '1password', 'bitwarden', 'enpass', 'seahorse', 'org.gnome.seahorse', 'proton pass', 'protonpass'],
};
const SECRET_HINT = 'x-kde-passwordManagerHint';

// ------------------------------------------------------------- pure helpers
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

// A single "word" that mixes character kinds the way generated passwords and
// API keys do, or starts like a well-known token. Ordinary words, sentences,
// numbers, URLs, paths, emails and git hashes pass.
const TOKEN_PREFIX = /^(sk-|sk_live_|pk_live_|rk_live_|ghp_|gho_|ghu_|ghs_|github_pat_|glpat-|xox[abpr]-|AKIA|ASIA|AIza|ya29\.|eyJ[A-Za-z0-9_-]{8,}\.)/;
function looksSecret(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 400) return false;
  if (TOKEN_PREFIX.test(t)) return true;
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t)) return true;
  if (/\s/.test(t) || t.length < 10 || t.length > 128) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(t)) return false;
  if (/^[~./]/.test(t) || (t.match(/\//g) || []).length >= 2) return false;
  if (/^[0-9a-f]+$/i.test(t) || /^[0-9.,:+-]+$/.test(t)) return false;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(t)).length;
  if (kinds >= 3 && t.length >= 12) return true;
  // Long base64-ish blobs with both cases and digits.
  if (kinds >= 3 && /^[A-Za-z0-9+/=_-]{20,}$/.test(t)) return true;
  return false;
}

function kindOf(text, html) {
  const t = String(text || '').trim();
  if (/^(https?:\/\/|ftp:\/\/|mailto:)\S+$/i.test(t)) return 'link';
  if (html && /<(a|b|i|strong|em|table|ul|ol|h\d|img|span style)\b/i.test(html)) return 'rich';
  return 'text';
}

function appDenied(app, list) {
  const a = String(app || '').toLowerCase();
  if (!a) return false;
  return (list || []).some((d) => d && a.includes(String(d).toLowerCase()));
}

// Add or bump an item; returns the item kept (or null when skipped).
function addItem(st, item, now = Date.now()) {
  const same = st.items.find((x) => x.key === item.key);
  if (same) {
    same.at = now; same.app = item.app || same.app;
    if (st.moveUsedToTop) st.items = [same, ...st.items.filter((x) => x !== same)];
    return same;
  }
  const kept = { id: `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, uses: 0, fav: false, name: '', group: '', ...item, at: now };
  st.items.unshift(kept);
  return kept;
}

// Drop what is over the limit or too old; favourites always stay.
// Returns the removed items (so their image files can go too).
function prune(st, now = Date.now()) {
  const maxAge = Number(st.expiryDays) > 0 ? Number(st.expiryDays) * 86400000 : Infinity;
  const limit = Math.max(10, Number(st.limit) || DEFAULTS.limit);
  const keep = [], gone = [];
  let n = 0;
  for (const it of st.items) {
    if (it.fav) { keep.push(it); continue; }
    if (now - it.at > maxAge || n >= limit) { gone.push(it); continue; }
    n++; keep.push(it);
  }
  st.items = keep;
  return gone;
}

function clearHistory(st) {
  const gone = st.items.filter((x) => !x.fav);
  st.items = st.items.filter((x) => x.fav);
  return gone;
}

// What the tiles see: everything but the full images (a small thumbnail
// instead) and capped text.
function publicView(st, thumbs, where = '') {
  return {
    ok: true, where, enabled: !!st.enabled, paused: !!st.paused, limit: st.limit, expiryDays: st.expiryDays,
    skipSecrets: st.skipSecrets, moveUsedToTop: st.moveUsedToTop, denyApps: st.denyApps.slice(), groups: st.groups.slice(),
    skipped: st.skipped || 0,
    items: st.items.map((it) => ({
      id: it.id, kind: it.kind, at: it.at, app: it.app || '', fav: !!it.fav, name: it.name || '', group: it.group || '', uses: it.uses || 0,
      text: it.kind === 'image' ? '' : String(it.text || '').slice(0, 2000), long: String(it.text || '').length > 2000,
      chars: String(it.text || '').length, w: it.w || 0, h: it.h || 0, thumb: it.kind === 'image' ? (thumbs.get(it.id) || '') : '',
    })),
  };
}

// ---------------------------------------------------------------- the store
function create(opts) {
  const { dir, electron, send, currentApp = async () => '', log = () => {} } = opts;
  const { clipboard, nativeImage } = electron;
  const file = path.join(dir, 'history.json');
  const imgDir = path.join(dir, 'images');
  // Shown to the user; the home folder as ~ (no login name in screenshots).
  const home = require('os').homedir();
  const where = dir.startsWith(home) ? `~${dir.slice(home.length)}` : dir;
  const thumbs = new Map();
  let st = { ...DEFAULTS, items: [], groups: [], skipped: 0 };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    st = { ...st, ...saved, denyApps: Array.isArray(saved.denyApps) ? saved.denyApps : DEFAULTS.denyApps, items: Array.isArray(saved.items) ? saved.items : [], groups: Array.isArray(saved.groups) ? saved.groups : [] };
  } catch { /* first run */ }

  let timer = null, lastKey = null, lastImgCheck = 0, saveTimer = null, busy = false;

  function writeNow() {
    saveTimer = null;
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(st), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) { log(`clipboard: save failed: ${e.message}`); }
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(writeNow, 400); }
  function forget(items) {
    for (const it of items) {
      thumbs.delete(it.id);
      if (it.kind === 'image' && it.file) { try { fs.unlinkSync(path.join(imgDir, path.basename(it.file))); } catch { /* gone */ } }
    }
  }
  function thumbOf(it) {
    if (thumbs.has(it.id)) return thumbs.get(it.id);
    try {
      const img = nativeImage.createFromPath(path.join(imgDir, path.basename(it.file)));
      if (img.isEmpty()) return '';
      const s = img.getSize(), k = Math.min(1, LIMITS.thumb / Math.max(s.width, s.height));
      const url = img.resize({ width: Math.max(1, Math.round(s.width * k)), height: Math.max(1, Math.round(s.height * k)), quality: 'good' }).toDataURL();
      thumbs.set(it.id, url);
      return url;
    } catch { return ''; }
  }
  function view() {
    for (const it of st.items) if (it.kind === 'image') thumbOf(it);
    return publicView(st, thumbs, where);
  }
  function changed() { save(); send(view()); }

  // ---- watching
  async function poll() {
    if (busy || !st.enabled || st.paused) return;
    busy = true;
    try {
      const formats = clipboard.availableFormats();
      if (!formats.length) return;
      const secretFlag = formats.some((f) => f.includes(SECRET_HINT));
      const text = formats.some((f) => f.startsWith('text/')) ? clipboard.readText() : '';
      const hasImage = formats.some((f) => f.startsWith('image/'));
      let key = text ? `t:${hash(text)}` : '';
      let img = null;
      if (!text && hasImage) {
        // Images are decoded at most every 2.5 s.
        if (Date.now() - lastImgCheck < 2500 && lastKey && lastKey.startsWith('i:')) return;
        lastImgCheck = Date.now();
        img = clipboard.readImage();
        if (img.isEmpty()) return;
        const s = img.getSize();
        key = `i:${hash(img.resize({ width: 32, height: Math.max(1, Math.round(32 * s.height / Math.max(1, s.width))) }).toBitmap())}:${s.width}x${s.height}`;
      }
      if (!key || key === lastKey) return;
      lastKey = key;
      const app = await currentApp().catch(() => '');
      if (secretFlag || appDenied(app, st.denyApps) || (st.skipSecrets && text && looksSecret(text))) {
        st.skipped = (st.skipped || 0) + 1; changed();
        return;
      }
      if (text) {
        if (text.length > LIMITS.text || !text.trim()) return;
        const html = formats.includes('text/html') ? clipboard.readHTML() : '';
        const kind = kindOf(text, html);
        addItem(st, { key, kind, text, html: kind === 'rich' ? html.slice(0, LIMITS.text) : '', app });
      } else if (img) {
        const png = img.toPNG();
        if (png.length > LIMITS.imageBytes) return;
        fs.mkdirSync(imgDir, { recursive: true, mode: 0o700 });
        const name = `${key.slice(2, 18)}.png`;
        fs.writeFileSync(path.join(imgDir, name), png, { mode: 0o600 });
        const s = img.getSize();
        addItem(st, { key, kind: 'image', file: name, w: s.width, h: s.height, app });
      }
      forget(prune(st));
      changed();
    } catch (e) { log(`clipboard: ${e.message}`); } finally { busy = false; }
  }
  function watch() {
    const on = st.enabled && !st.paused;
    if (on && !timer) {
      // What is on the clipboard when history is turned on is not a new copy.
      try { const t = clipboard.readText(); lastKey = t ? `t:${hash(t)}` : lastKey; } catch { /* empty */ }
      timer = setInterval(poll, 900);
    }
    if (!on && timer) { clearInterval(timer); timer = null; }
  }

  // ---- what the tiles and Settings can ask for
  function find(id) { return st.items.find((x) => x.id === id); }
  function restore(it, plain) {
    if (it.kind === 'image') {
      const img = nativeImage.createFromPath(path.join(imgDir, path.basename(it.file)));
      if (img.isEmpty()) return { ok: false, error: 'That picture is no longer on disk.' };
      clipboard.writeImage(img);
      lastKey = it.key;
    } else if (it.kind === 'rich' && !plain && it.html) {
      clipboard.write({ text: it.text, html: it.html });
      lastKey = `t:${hash(it.text)}`;
    } else {
      clipboard.writeText(it.text);
      lastKey = `t:${hash(it.text)}`;
    }
    it.uses = (it.uses || 0) + 1;
    if (st.moveUsedToTop && !it.fav) { it.at = Date.now(); st.items = [it, ...st.items.filter((x) => x !== it)]; }
    changed();
    return { ok: true };
  }

  function op(a = {}) {
    const it = a.id ? find(a.id) : null;
    switch (a.op) {
      case 'get': return view();
      case 'enable': st.enabled = !!a.on; if (!st.enabled) st.paused = false; watch(); changed(); return view();
      case 'pause': st.paused = !!a.on; watch(); changed(); return view();
      case 'settings': {
        if (a.limit !== undefined) st.limit = Math.max(10, Math.min(2000, Number(a.limit) || DEFAULTS.limit));
        if (a.expiryDays !== undefined) st.expiryDays = Math.max(0, Math.min(3650, Number(a.expiryDays) || 0));
        if (a.skipSecrets !== undefined) st.skipSecrets = !!a.skipSecrets;
        if (a.moveUsedToTop !== undefined) st.moveUsedToTop = !!a.moveUsedToTop;
        if (Array.isArray(a.denyApps)) st.denyApps = a.denyApps.map((x) => String(x).trim()).filter(Boolean).slice(0, 50);
        forget(prune(st)); changed(); return view();
      }
      case 'clear': forget(clearHistory(st)); st.skipped = 0; changed(); return view();
      case 'copy': return it ? restore(it, false) : { ok: false, error: 'Not in the history any more.' };
      case 'copyPlain': return it ? restore(it, true) : { ok: false, error: 'Not in the history any more.' };
      case 'fav': if (it) { it.fav = a.on === undefined ? !it.fav : !!a.on; forget(prune(st)); changed(); } return view();
      case 'rename': if (it) { it.name = String(a.name || '').slice(0, 60); changed(); } return view();
      case 'group': {
        if (!it) return view();
        const g = String(a.group || '').trim().slice(0, 40);
        it.group = g;
        if (g && !st.groups.includes(g)) st.groups.push(g);
        if (g) it.fav = true; // a grouped item is a favourite
        changed(); return view();
      }
      case 'delete': if (it) { st.items = st.items.filter((x) => x !== it); forget([it]); changed(); } return view();
      case 'add': {
        // A new favourite typed by the user (never checked for secrets: they chose it).
        const text = String(a.text || '').slice(0, LIMITS.text);
        if (!text.trim()) return { ok: false, error: 'Type something first.' };
        const kept = addItem(st, { key: `t:${hash(text)}`, kind: kindOf(text, ''), text, app: 'Xenon-Edge' });
        kept.fav = true; kept.name = String(a.name || '').slice(0, 60); kept.group = String(a.group || '').slice(0, 40);
        if (kept.group && !st.groups.includes(kept.group)) st.groups.push(kept.group);
        changed(); return view();
      }
      default: return { ok: false, error: `unknown op ${a.op}` };
    }
  }

  watch();
  return { op, view, poll, stop() { if (timer) clearInterval(timer); timer = null; if (saveTimer) { clearTimeout(saveTimer); writeNow(); } }, _state: () => st };
}

module.exports = { create, looksSecret, kindOf, appDenied, addItem, prune, clearHistory, publicView, DEFAULTS, LIMITS, SECRET_HINT };
