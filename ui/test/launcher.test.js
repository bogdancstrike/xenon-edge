// Launcher plugin, main-process side: argument parsing, desktop entries,
// approvals, and the refusals that keep a panel tap from running anything
// the user has not chosen.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../launcher');

assert.deepStrictEqual(L.parseArgs(''), []);
assert.deepStrictEqual(L.parseArgs('a  b'), ['a', 'b']);
assert.deepStrictEqual(L.parseArgs('"a b" c'), ['a b', 'c']);
assert.deepStrictEqual(L.parseArgs("'x \"y\"' z\\ w"), ['x "y"', 'z w']);
assert.deepStrictEqual(L.parseArgs('""'), ['']);

const d = L.parseDesktop('[Desktop Entry]\nType=Application\nName=Files\nIcon=org.gnome.Nautilus\nCategories=GNOME;Utility;\n[Desktop Action new]\nName=New window\n');
assert.strictEqual(d.name, 'Files');
assert.strictEqual(d.icon, 'org.gnome.Nautilus');
assert.strictEqual(d.app, true);
assert.strictEqual(d.hidden, false);
assert.strictEqual(L.parseDesktop('[Desktop Entry]\nType=Application\nName=X\nNoDisplay=true\n').hidden, true);

assert.strictEqual(L.findDesktop('../../etc/passwd'), null);
assert.strictEqual(L.findDesktop('a b.desktop'), null);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeline-launcher-'));
const ap = L.approvals(path.join(tmp, 'approved.json'));
assert.strictEqual(ap.has('cmd:true'), false);
ap.add('cmd:true');
assert.strictEqual(ap.has('cmd:true'), true);
assert.strictEqual(L.approvalKey({ kind: 'script', target: '/x/y.sh' }), 'script:/x/y.sh');

(async () => {
  const ctx = { approved: ap, openExternal: async () => { throw new Error('should not open'); } };
  // links: only http(s)
  let r = await L.launch({ kind: 'url', target: 'file:///etc/passwd' }, ctx);
  assert.strictEqual(r.ok, false);
  r = await L.launch({ kind: 'url', target: 'javascript:alert(1)' }, ctx);
  assert.strictEqual(r.ok, false);
  // apps: must be installed, id must be a plain .desktop name
  r = await L.launch({ kind: 'app', target: 'no-such-app-xyz.desktop' }, ctx);
  assert.strictEqual(r.ok, false);
  r = await L.launch({ kind: 'app', target: '/bin/sh' }, ctx);
  assert.strictEqual(r.ok, false);
  // commands and scripts: refused until approved
  r = await L.launch({ kind: 'command', target: 'touch /tmp/x' }, ctx);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.needsApproval, true);
  const script = path.join(tmp, 'mark.sh');
  const mark = path.join(tmp, 'ran');
  fs.writeFileSync(script, `#!/bin/sh\necho "$1" > "${mark}"\n`);
  r = await L.launch({ kind: 'script', target: script, args: 'hello' }, ctx);
  assert.strictEqual(r.needsApproval, true);
  ap.add(L.approvalKey({ kind: 'script', target: script }));
  // not executable and not .sh/.py -> refused with advice; .sh runs through bash
  r = await L.launch({ kind: 'script', target: script, args: '"hi there"' }, ctx);
  assert.strictEqual(r.ok, true, r.error);
  for (let i = 0; i < 50 && !fs.existsSync(mark); i++) await new Promise((res) => setTimeout(res, 20));
  assert.strictEqual(fs.readFileSync(mark, 'utf8').trim(), 'hi there');
  const bin = path.join(tmp, 'tool.bin');
  fs.writeFileSync(bin, 'x');
  ap.add(L.approvalKey({ kind: 'script', target: bin }));
  r = await L.launch({ kind: 'script', target: bin }, ctx);
  assert.strictEqual(r.ok, false);
  assert.ok(/not executable/.test(r.error));
  // approved command runs through sh -c
  const mark2 = path.join(tmp, 'cmd');
  const cmd = `echo ok > "${mark2}"`;
  ap.add(L.approvalKey({ kind: 'command', target: cmd }));
  r = await L.launch({ kind: 'command', target: cmd }, ctx);
  assert.strictEqual(r.ok, true, r.error);
  for (let i = 0; i < 50 && !fs.existsSync(mark2); i++) await new Promise((res) => setTimeout(res, 20));
  assert.strictEqual(fs.readFileSync(mark2, 'utf8').trim(), 'ok');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('launcher: all cases pass');
})().catch((e) => { console.error(e); process.exit(1); });
