// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const backup = require('../backup');
const { settingsFile } = require('../settings-file');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-backup-'));
  try {
    const password = 'example passphrase';
    const props = { password: 'private', headers: 'private', calendar: 'private', url: 'private' };
    const pages = { version: 1, active: 'p', pages: [{ id: 'p', name: 'private', grid: { cols: 16, rows: 6 },
      tiles: [{ id: 't', plugin: 'qr-code', props, x: 0, y: 0, w: 2, h: 2 }] }] };
    const doc = { kind: backup.kind, version: 2, pages, app: {}, pluginData: { example: props } };
    const text = backup.encode(doc);
    assert.deepEqual(JSON.parse(text), doc);
    assert.deepEqual(await backup.decode(text), doc);
    // Compatibility fixture for prerelease files.
    const crypto = require('node:crypto');
    const salt = Buffer.alloc(16), iv = Buffer.alloc(12);
    const key = crypto.scryptSync(password, salt, 32, { N: 32768, maxmem: 64 * 1024 * 1024 });
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(text), cipher.final()]).toString('base64');
    const legacy = JSON.stringify({ kind: backup.kind + '-encrypted', version: 1, data,
      salt: salt.toString('hex'), iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex') });
    assert.deepEqual(await backup.decode(legacy, password), doc);
    await assert.rejects(backup.decode(legacy, 'incorrect'));
    assert.ok(!JSON.stringify(backup.layout(doc)).includes('private'));
    // Without secrets: credentials by name, web addresses by shape, in pages
    // and in the pages profiles carry; the rest of a tile's settings stays.
    const tile = (props) => ({ id: 't', plugin: 'x', props, x: 0, y: 0, w: 2, h: 2 });
    const rich = { kind: backup.kind, version: 2, app: { theme: 'auto' }, pluginData: { notes: { text: 'mine' }, discord: { token: 'tok-1' } },
      pages: { version: 1, active: 'p', pages: [{ id: 'p', name: 'Home', grid: { cols: 16, rows: 6 }, tiles: [
        tile({ ssid: 'wifi-name', password: 'wifi-pass', title: 'Guests' }),
        tile({ url: 'https://calendar.example/private-abc/basic.ics', headers: 'Authorization: Bearer abc', days: 7 }),
        tile({ feeds: 'News\nhttps://feeds.example/rss?key=k1', author: 'Ann', showAuthor: true, apiKey: 'k-2', hotkey: 'F5', token: '' }),
      ] }], profiles: [{ id: 'work', pages: [{ id: 'w', name: 'Work', grid: { cols: 16, rows: 6 }, tiles: [tile({ webhook: 'hook-3', note: 'buy milk' })] }] }] } };
    assert.deepEqual(backup.scan(rich), { secrets: 5, addresses: 2, plugins: 2 });
    const before = JSON.stringify(rich);
    const cut = backup.redact(rich);
    assert.equal(JSON.stringify(rich), before, 'redacting works on a copy');
    assert.deepEqual(cut.left, { secrets: 5, addresses: 2, plugins: 2 });
    const cutText = backup.encode(cut.doc);
    for (const gone of ['wifi-name', 'wifi-pass', 'calendar.example', 'Bearer abc', 'feeds.example', 'k-2', 'hook-3', 'tok-1', 'mine']) assert.ok(!cutText.includes(gone), gone + ' is still in the file');
    for (const kept of ['Guests', 'Ann', 'F5', 'buy milk', '"days": 7', '"showAuthor": true', 'Home', 'Work']) assert.ok(cutText.includes(kept), kept + ' was lost');
    assert.equal(cut.doc.pluginData, undefined);
    assert.deepEqual(backup.scan(cut.doc), { secrets: 0, addresses: 0, plugins: 0 });
    assert.equal(cut.doc.pages.pages[0].tiles.length, 3, 'tiles stay where they are');
    // A redacted file restores like any other.
    assert.deepEqual(await backup.decode(cutText), cut.doc);
    assert.ok(!backup.select(doc, ['app']).pages);
    assert.throws(() => backup.select(doc, []));
    const file = path.join(dir, 'example.json');
    backup.write(file, text);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const handlers = {};
    let changed = 0, broken = true;
    // The backup part of the main process, started the way main.js starts it:
    // a made-up Electron and the views of main.js it reads (ctx).
    const source = fs.readFileSync(require.resolve('../main/backup-ipc'), 'utf8');
    const part = { exports: null };
    const electron = {
      app: { getPath: () => dir, getVersion: () => '1' },
      dialog: { showOpenDialog: async () => ({ filePaths: [file] }) },
      ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    };
    vm.runInNewContext(source, {
      module: part, setTimeout: () => ({ unref() {} }),
      require: (id) => (id === 'electron' ? electron : id === '../backup' ? backup : require(id.startsWith('../') ? path.join(__dirname, '..', id.slice(3)) : id)),
    });
    const ctx = {
      mainWindow: {}, dashWindow: null, petWindow: null, fromControl: () => true,
      PET_DEFAULTS: {}, petFile: (name) => path.join(dir, name), panelPrefsPath: () => path.join(dir, 'panel.json'),
      setAppPrefs: () => { changed++; },
      rpc: async (method) => {
        if (broken && method === 'pages.get') throw Error('agent offline');
        if (method === 'pages.get') return structuredClone(pages);
        if (method === 'profiles.list') return { directory: path.join(dir, 'pictures') };
        if (method === 'pages.set') throw Error('unexpected pages mutation');
        return {};
      },
    };
    part.exports(ctx);
    const restore = async () => {
      const review = await handlers['settings-inspect']({}, password);
      return handlers['settings-import']({}, review.id, ['app']);
    };
    await assert.rejects(restore(), /agent offline/);
    assert.equal(changed, 0);
    broken = false;
    const res = await restore();
    assert.equal(res.ok, true);
    assert.equal(changed, 1);
    assert.deepEqual((await backup.decode(fs.readFileSync(res.safety, 'utf8'))).pages, pages);

    // AC-8.2.4: the settings folder cannot be written (here: a file is in its
    // place). Each section says so; none is listed as done.
    fs.writeFileSync(path.join(dir, 'blocked'), '');
    const save = (name, v) => settingsFile(path.join(dir, 'blocked', name)).write(v);
    Object.assign(ctx, { setAppPrefs: (v) => save('app-prefs.json', v), writePanelPrefs: (v) => save('panel.json', v), writeJson: (f, v) => save(path.basename(f), v), syncPetWindow: () => {} });
    fs.writeFileSync(file, backup.encode({ ...doc, app: { zoom: 110 }, panel: { deviceLabel: 'x' }, pet: { enabled: false } }));
    const review = await handlers['settings-inspect']({}, password);
    const bad = await handlers['settings-import']({}, review.id, ['app', 'panel', 'pet']);
    assert.equal(bad.ok, false);
    assert.equal(bad.done.filter((x) => ['interface', 'panel look', 'pet'].includes(x)).length, 0);
    for (const name of ['interface', 'panel look', 'pet']) assert.match(bad.error, new RegExp(`${name}: E(NOTDIR|EXIST)`));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('Plain JSON, legacy import, sharing, export without secrets, selective restore and fail-closed recovery checks passed');
})().catch((err) => { console.error(err); process.exitCode = 1; });
