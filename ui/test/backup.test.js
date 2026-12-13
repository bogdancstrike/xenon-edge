// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const backup = require('../backup');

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
    assert.ok(!backup.select(doc, ['app']).pages);
    assert.throws(() => backup.select(doc, []));
    const file = path.join(dir, 'example.json');
    backup.write(file, text);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const handlers = {};
    let changed = 0, broken = true;
    const source = fs.readFileSync(require.resolve('../main'), 'utf8');
    vm.runInNewContext(source.slice(source.indexOf("const backup = require('./backup')"), source.indexOf('// .edgeskin files:')), {
      fs, path, require: (id) => id === './backup' ? backup : require(id), setTimeout: () => ({ unref() {} }),
      mainWindow: {}, dialog: { showOpenDialog: async () => ({ filePaths: [file] }) },
      app: { getPath: () => dir, getVersion: () => '1' }, fromControl: () => true,
      ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, dashWindow: null, petWindow: null,
      APP_PREFS_DEFAULTS: {}, PET_DEFAULTS: {}, petFile: (name) => path.join(dir, name), panelPrefsPath: () => path.join(dir, 'panel.json'),
      setAppPrefs: () => { changed++; },
      rpc: async (method) => {
        if (broken && method === 'pages.get') throw Error('agent offline');
        if (method === 'pages.get') return structuredClone(pages);
        if (method === 'profiles.list') return { directory: path.join(dir, 'pictures') };
        if (method === 'pages.set') throw Error('unexpected pages mutation');
        return {};
      },
    });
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
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('Plain JSON, legacy import, sharing, selective restore and fail-closed recovery checks passed');
})().catch((err) => { console.error(err); process.exitCode = 1; });
