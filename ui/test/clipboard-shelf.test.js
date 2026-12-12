// SPDX-License-Identifier: GPL-3.0-or-later
// Clipboard history (clipboard-shelf.js) against a fake Electron clipboard:
// nothing is kept before it is turned on (AC-5.4.4); passwords, keys,
// marked secrets and denied apps are never kept (AC-5.4.1); a tapped item
// goes back on the clipboard (AC-5.4.2); favourites survive clearing and
// expiry (AC-5.4.3); the history survives a restart.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../clipboard-shelf.js');

let n = 0;
async function check(name, fn) { await fn(); n++; console.log(`  ${name}`); }

const EMPTY = { isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) };
function img(buf, w = 100, h = 50) {
  return {
    isEmpty: () => false, getSize: () => ({ width: w, height: h }), resize: () => img(buf.subarray(0, 64), 32, 16),
    toBitmap: () => buf, toPNG: () => buf, toDataURL: () => `data:image/png;base64,${buf.toString('base64').slice(0, 20)}`,
  };
}
function fakeElectron() {
  const cb = {
    formats: [], text: '', html: '', image: null, writes: [],
    availableFormats() { return this.formats; },
    readText() { return this.text; }, readHTML() { return this.html; },
    readImage() { return this.image || EMPTY; },
    writeText(t) { this.writes.push({ text: t }); this.text = t; this.html = ''; this.image = null; this.formats = ['text/plain']; },
    write(o) { this.writes.push(o); this.text = o.text; this.html = o.html || ''; this.formats = ['text/plain', 'text/html']; },
    writeImage(i) { this.writes.push({ image: i }); this.image = i; this.text = ''; this.formats = ['image/png']; },
  };
  const copy = (text, more = []) => { cb.text = text; cb.html = ''; cb.image = null; cb.formats = ['text/plain', ...more]; };
  return { cb, copy, electron: { clipboard: cb, nativeImage: { createFromPath: (p) => (fs.existsSync(p) ? img(fs.readFileSync(p)) : EMPTY) } } };
}
const dirs = [];
function store(app = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-clip-'));
  dirs.push(dir);
  const f = fakeElectron(); const sent = [];
  const s = C.create({ dir, electron: f.electron, send: (v) => sent.push(v), currentApp: async () => app });
  return { ...f, s, sent, dir };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Remove only the files these tests made: no recursive delete.
function cleanup() {
  for (const d of dirs) {
    const imgs = path.join(d, 'images');
    if (fs.existsSync(imgs)) { for (const f of fs.readdirSync(imgs)) fs.unlinkSync(path.join(imgs, f)); fs.rmdirSync(imgs); }
    for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f));
    fs.rmdirSync(d);
  }
}

(async () => {
  await check('secrets: passwords, keys and tokens are spotted; ordinary text is not', () => {
    for (const s of ['Tr0ub4dor&3xyz', 'xK9#mP2$vL8qR4', 'sk-proj-abc123def456', 'ghp_A1b2C3d4E5f6G7h8I9j0', 'AKIAIOSFODNN7EXAMPLE', 'xoxb-1234-5678-abcdef',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'dGhpc0lzQVNlY3JldEtleTEyMzQ1Njc4OTA=', '-----BEGIN OPENSSH PRIVATE KEY-----\nabc']) assert.ok(C.looksSecret(s), s);
    for (const s of ['hello', 'Hello world, how are you?', 'docker compose up -d', 'https://example.com/a?b=C1&d=2', 'me@example.com',
      '/home/user/Projects/App.js', '3f2a9c1e7b8d4a6f0e1c2b3a4d5e6f708192a3b4', '+40 721 000 000', 'Configuration', 'ThisIsCamelCase', 'v1.2.3-beta', '']) assert.ok(!C.looksSecret(s), s);
  });

  await check('kinds and the deny list', () => {
    assert.strictEqual(C.kindOf('https://example.com/x'), 'link');
    assert.strictEqual(C.kindOf('see https://example.com'), 'text');
    assert.strictEqual(C.kindOf('Bold', '<b>Bold</b>'), 'rich');
    assert.strictEqual(C.kindOf('Plain', '<meta charset="utf-8">Plain'), 'text');
    assert.ok(C.appDenied('org.keepassxc.KeePassXC', C.DEFAULTS.denyApps));
    assert.ok(C.appDenied('Bitwarden', C.DEFAULTS.denyApps));
    assert.ok(!C.appDenied('firefox', C.DEFAULTS.denyApps) && !C.appDenied('', C.DEFAULTS.denyApps));
  });

  await check('AC-5.4.4: nothing is kept before it is turned on', async () => {
    const t = store();
    t.copy('first copy'); await t.s.poll();
    assert.strictEqual(t.s.view().enabled, false);
    assert.strictEqual(t.s.view().items.length, 0);
    assert.ok(!fs.existsSync(path.join(t.dir, 'history.json')) || JSON.parse(fs.readFileSync(path.join(t.dir, 'history.json'))).items.length === 0);
    // What was on the clipboard when it was turned on is not a new copy.
    t.s.op({ op: 'enable', on: true }); await t.s.poll();
    assert.strictEqual(t.s.view().items.length, 0);
    t.copy('second copy'); await t.s.poll();
    assert.deepStrictEqual(t.s.view().items.map((x) => x.text), ['second copy']);
    t.s.stop();
  });

  await check('AC-5.4.1: marked secrets, look-alike passwords and denied apps are never kept', async () => {
    const t = store();
    t.s.op({ op: 'enable', on: true });
    t.copy('correct horse battery', [C.SECRET_HINT]); await t.s.poll();
    t.copy('xK9#mP2$vL8qR4tY'); await t.s.poll();
    t.copy('a normal note'); await t.s.poll();
    const v = t.s.view();
    assert.deepStrictEqual(v.items.map((x) => x.text), ['a normal note']);
    assert.strictEqual(v.skipped, 2);
    t.s.stop();
    await wait(10);
    const disk = fs.readFileSync(path.join(t.dir, 'history.json'), 'utf8');
    assert.ok(!disk.includes('correct horse') && !disk.includes('xK9#'), `not on disk either: ${disk}`);
    // Copied while a password manager is focused.
    const k = store('org.keepassxc.KeePassXC');
    k.s.op({ op: 'enable', on: true });
    k.copy('just a word list'); await k.s.poll();
    assert.strictEqual(k.s.view().items.length, 0);
    k.s.stop();
    // Turned off, look-alike passwords are kept; marked secrets still are not.
    const o = store();
    o.s.op({ op: 'enable', on: true }); o.s.op({ op: 'settings', skipSecrets: false });
    o.copy('xK9#mP2$vL8qR4tY'); await o.s.poll();
    o.copy('hunter2!Hunter2', [C.SECRET_HINT]); await o.s.poll();
    assert.deepStrictEqual(o.s.view().items.map((x) => x.text), ['xK9#mP2$vL8qR4tY']);
    o.s.stop();
  });

  await check('AC-5.4.2: an item goes back on the clipboard; rich text as plain too', async () => {
    const t = store('Firefox');
    t.s.op({ op: 'enable', on: true });
    t.copy('alpha'); await t.s.poll();
    t.cb.text = 'Bold move'; t.cb.html = '<b>Bold</b> move'; t.cb.formats = ['text/plain', 'text/html']; await t.s.poll();
    t.copy('gamma'); await t.s.poll();
    let v = t.s.view();
    assert.deepStrictEqual(v.items.map((x) => x.kind), ['text', 'rich', 'text']);
    assert.strictEqual(v.items[0].app, 'Firefox');
    const alpha = v.items.find((x) => x.text === 'alpha');
    assert.ok(t.s.op({ op: 'copy', id: alpha.id }).ok);
    assert.deepStrictEqual(t.cb.writes.pop(), { text: 'alpha' });
    await t.s.poll();
    v = t.s.view();
    assert.strictEqual(v.items.length, 3, 'its own write is not a new copy');
    assert.strictEqual(v.items[0].text, 'alpha', 'copied again moves to the top');
    const rich = v.items.find((x) => x.kind === 'rich');
    t.s.op({ op: 'copy', id: rich.id });
    assert.deepStrictEqual(t.cb.writes.pop(), { text: 'Bold move', html: '<b>Bold</b> move' });
    t.s.op({ op: 'copyPlain', id: rich.id });
    assert.deepStrictEqual(t.cb.writes.pop(), { text: 'Bold move' });
    // The same text copied twice is one item.
    t.copy('gamma'); await t.s.poll();
    assert.strictEqual(t.s.view().items.filter((x) => x.text === 'gamma').length, 1);
    t.s.stop();
  });

  await check('pictures are kept as files with a thumbnail, and come back', async () => {
    const t = store();
    t.s.op({ op: 'enable', on: true });
    t.cb.text = ''; t.cb.formats = ['image/png']; t.cb.image = img(Buffer.from('PNGDATA-0123456789-abcdefghijklmnopqrstuvwxyz-0123456789'), 1920, 1080);
    await t.s.poll();
    const v = t.s.view();
    assert.strictEqual(v.items.length, 1);
    const it = v.items[0];
    assert.ok(it.kind === 'image' && it.w === 1920 && it.h === 1080 && /^data:image\/png/.test(it.thumb), JSON.stringify(it).slice(0, 200));
    assert.strictEqual(fs.readdirSync(path.join(t.dir, 'images')).length, 1);
    assert.ok(t.s.op({ op: 'copy', id: it.id }).ok);
    assert.ok(t.cb.writes.pop().image);
    t.s.op({ op: 'delete', id: it.id });
    assert.strictEqual(fs.readdirSync(path.join(t.dir, 'images')).length, 0, 'its file goes with it');
    t.s.stop();
  });

  await check('AC-5.4.3: favourites survive clearing, the size limit and expiry', async () => {
    const t = store();
    t.s.op({ op: 'enable', on: true });
    for (let i = 0; i < 14; i++) { t.copy(`note ${i}`); await t.s.poll(); }
    const keep = t.s.view().items.find((x) => x.text === 'note 2');
    t.s.op({ op: 'fav', id: keep.id });
    t.s.op({ op: 'group', id: t.s.view().items.find((x) => x.text === 'note 5').id, group: 'Replies' });
    t.s.op({ op: 'add', text: 'Kind regards,\nAlex', name: 'Sign-off' });
    t.s.op({ op: 'settings', limit: 10 });
    let v = t.s.view();
    assert.strictEqual(v.items.filter((x) => !x.fav).length, 10, 'limit counts only the history');
    assert.deepStrictEqual(v.groups, ['Replies']);
    t.s.op({ op: 'clear' });
    v = t.s.view();
    assert.deepStrictEqual(v.items.map((x) => x.text).sort(), ['Kind regards,\nAlex', 'note 2', 'note 5']);
    assert.ok(v.items.every((x) => x.fav));
    // Expiry, a year on.
    const st = t.s._state();
    for (const x of st.items) x.at -= 400 * 86400000;
    const gone = C.prune(st);
    assert.strictEqual(gone.length, 0);
    assert.strictEqual(st.items.length, 3);
    t.s.stop();
  });

  await check('the history survives a restart; paused keeps nothing new', async () => {
    const t = store();
    t.s.op({ op: 'enable', on: true });
    t.copy('remember me'); await t.s.poll();
    t.s.op({ op: 'pause', on: true });
    t.copy('not while paused'); await t.s.poll();
    t.s.stop();
    const again = C.create({ dir: t.dir, electron: fakeElectron().electron, send: () => {} });
    const v = again.view();
    assert.ok(v.enabled && v.paused);
    assert.deepStrictEqual(v.items.map((x) => x.text), ['remember me']);
    assert.ok(/^~|^\//.test(v.where));
    again.stop();
    assert.strictEqual(fs.statSync(path.join(t.dir, 'history.json')).mode & 0o077, 0, 'only the user can read it');
  });

  cleanup();
  console.log(`clipboard-shelf: ${n} checks passed`);
})().catch((e) => { console.error(e); try { cleanup(); } catch { /* keep the first error */ } process.exit(1); });
