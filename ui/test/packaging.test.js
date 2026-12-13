// The installed app holds only the files package.json lists under
// build.files. A main-process module that is required but not listed works
// from a source checkout and then stops the INSTALLED app at start-up with
// "Cannot find module". This walks every local require from the entry points
// and fails when one would be left out of the package.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const UI = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(UI, 'package.json'), 'utf8'));
const patterns = pkg.build.files;

// The glob forms the list uses: a plain path, one "*" within a name, and a
// trailing "/**/*" for a whole folder.
function toRegExp(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${esc.replace(/\/\*\*\/\*$/, '/.+').replace(/\*/g, '[^/]*')}$`);
}
const matchers = patterns.map(toRegExp);
const packaged = (rel) => matchers.some((re) => re.test(rel));

function resolveLocal(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')])
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
}

const seen = new Set();
const missing = [];
const unresolved = [];
function walk(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const rel = path.relative(UI, file).split(path.sep).join('/');
  if (!packaged(rel)) missing.push(rel);
  if (!file.endsWith('.js')) return;
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\brequire\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g)) {
    const target = resolveLocal(file, m[2]);
    if (!target) { unresolved.push(`${rel}: ${m[2]}`); continue; }
    // A module outside ui/ cannot be packaged at all.
    assert.ok(!path.relative(UI, target).startsWith('..'), `${rel} requires ${m[2]}, outside the app folder`);
    walk(target);
  }
}

assert.strictEqual(pkg.main, 'main.js');
walk(path.join(UI, pkg.main));
walk(path.join(UI, 'preload.js'));

assert.deepStrictEqual(missing, [], `required by the app but not in package.json build.files: ${missing.join(', ')}`);
assert.deepStrictEqual(unresolved, [], `a local require points at nothing: ${unresolved.join('; ')}`);
assert.ok(seen.size > 20, `only ${seen.size} modules walked: the walk is broken`);

// The check itself: it must notice a file that is not listed.
assert.ok(packaged('main.js') && packaged('feeds-space.js') && packaged('renderer/dashboard.css') && packaged('providers/docker.js'));
assert.ok(!packaged('not-listed.js') && !packaged('test/packaging.test.js') && !packaged('feeds/x.js'));

console.log(`packaging: ${seen.size} main-process modules, all in the package`);
