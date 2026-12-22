// Settings files: whole or not at all, and damage is kept (settings-file.js).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { settingsFile, replaceFile } = require('../settings-file');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xe-settings-'));
let n = 0;
const logs = [];
const test = (name, fn) => {
  const dir = path.join(root, String(n));
  fs.mkdirSync(dir);
  try { fn(settingsFile(path.join(dir, 'a.json'), { log: (m) => logs.push(m) }), dir); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; }
};
// Makes one fs call fail while fn runs.
const failing = (name, code, fn) => {
  const real = fs[name];
  fs[name] = () => { throw Object.assign(new Error(`${code}: made to fail`), { code }); };
  try { return fn(); } finally { fs[name] = real; }
};

try {
  test('no file: the fallback; then written, private, and read back', (f, dir) => {
    assert.deepEqual(f.read({ a: 0 }), { a: 0 });
    f.write({ a: 1 });
    assert.deepEqual(f.read(), { a: 1 });
    assert.equal(fs.statSync(f.file).mode & 0o777, 0o600);
    assert.deepEqual(fs.readdirSync(dir), ['a.json']);
  });

  test('the folder is made when it is not there', (_f, dir) => {
    const f = settingsFile(path.join(dir, 'deep', 'er', 'b.json'));
    f.write({ a: 1 });
    assert.deepEqual(f.read(), { a: 1 });
  });

  for (const call of ['writeFileSync', 'fsyncSync', 'renameSync']) {
    test(`AC-8.2.1 the disk fills up at ${call}: the old file stays, no leftovers, the reason is given`, (f, dir) => {
      f.write({ a: 1 });
      assert.throws(() => failing(call, 'ENOSPC', () => f.write({ a: 2 })), /ENOSPC/);
      assert.deepEqual(f.read(), { a: 1 });
      assert.deepEqual(fs.readdirSync(dir), ['a.json']);
    });
  }

  test('AC-8.2.2 a damaged file is kept beside the new one, every time', (f, dir) => {
    for (const [text, name] of [['{"a": ', 'a.json.bad'], ['[1]', 'a.json.bad.1']]) {
      fs.writeFileSync(f.file, text);
      assert.deepEqual(f.read({ a: 0 }), { a: 0 });
      assert.equal(fs.readFileSync(f.file, 'utf8'), text, 'reading changes nothing');
      f.write({ a: 2 });
      assert.deepEqual(f.read(), { a: 2 });
      assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text);
    }
    assert.match(logs.at(-1), /damaged; kept as a\.json\.bad\.1/);
  });

  test('AC-8.2.3 a file that cannot be read is not replaced', (f) => {
    f.write({ a: 1 });
    failing('readFileSync', 'EACCES', () => {
      assert.deepEqual(f.read({ a: 0 }), { a: 0 });
      assert.throws(() => f.write({ a: 2 }), /EACCES/);
      assert.throws(() => f.update((v) => v), /EACCES/);
    });
    assert.deepEqual(f.read(), { a: 1 });
  });

  test('update changes what is there', (f) => {
    f.write({ a: 1, b: 1 });
    assert.deepEqual(f.update((v) => ({ ...v, b: 2 })), { a: 1, b: 2 });
    assert.deepEqual(f.read(), { a: 1, b: 2 });
  });

  test('a file that is a link stays one', (f, dir) => {
    const real = path.join(dir, 'kept-elsewhere.json');
    fs.writeFileSync(real, '{"a":1}');
    fs.symlinkSync(real, f.file);
    f.write({ a: 2 });
    assert.equal(fs.lstatSync(f.file).isSymbolicLink(), true);
    assert.equal(JSON.parse(fs.readFileSync(real, 'utf8')).a, 2);
  });

  test('a list can be what a file holds', (_f, dir) => {
    const f = settingsFile(path.join(dir, 'list.json'), { valid: Array.isArray });
    f.write([1, 2]);
    assert.deepEqual(f.read([]), [1, 2]);
  });

  test('bytes are replaced the same way', (_f, dir) => {
    const file = path.join(dir, 'token.bin');
    replaceFile(file, Buffer.from([0, 255]));
    assert.deepEqual([...fs.readFileSync(file)], [0, 255]);
  });
} finally { fs.rmSync(root, { recursive: true, force: true }); }
console.log(`settings-file: ${n} passed`);
