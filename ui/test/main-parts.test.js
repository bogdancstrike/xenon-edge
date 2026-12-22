// The main process is main.js plus one file per job under main/. Each part is
// started once with the views of main.js it needs (ctx). This checks the
// seams, which nothing else would catch before the app runs: a ctx name a
// part reads that main.js does not hand over is undefined only at the moment
// it is used.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const UI = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(UI, 'main.js'), 'utf8');
const parts = fs.readdirSync(path.join(UI, 'main')).filter((f) => f.endsWith('.js')).sort();
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };

// What main.js hands each part: require('./main/<part>')(live({ name: () => name, ... })) or ...().
function handedTo(part) {
  const at = main.indexOf(`require('./main/${part}')(`);
  assert.ok(at >= 0, `main.js starts main/${part}.js`);
  assert.equal(main.indexOf(`require('./main/${part}')(`, at + 1), -1, `main/${part}.js is started once`);
  const rest = main.slice(at + `require('./main/${part}')(`.length);
  if (rest.startsWith(')')) return new Set();
  assert.ok(rest.startsWith('live({'), `main/${part}.js gets live views, not copies`);
  const body = rest.slice(0, rest.indexOf('}))'));
  const names = new Set();
  for (const m of body.matchAll(/(\w+): \(\) => (\w+)/g)) {
    assert.equal(m[1], m[2], `${part}: ctx.${m[1]} is main.js's ${m[1]}, under the same name`);
    names.add(m[1]);
  }
  return names;
}

test('there are parts, and main.js is no longer the place for everything', () => {
  assert.ok(parts.length >= 6, `${parts.length} parts`);
  const lines = main.split('\n').length;
  // A ceiling that only goes down: new jobs get a file under main/.
  assert.ok(lines <= 1735, `main.js has ${lines} lines; move a job into main/ instead of adding to it`);
});

for (const file of parts) {
  const part = file.replace(/\.js$/, '');
  const src = fs.readFileSync(path.join(UI, 'main', file), 'utf8');
  test(`main/${file}: says what it is, exports one start function, takes exactly what it reads`, () => {
    assert.match(src, /^\/\/ Xenon-Edge main process: .+\n\/\/ SPDX-License-Identifier: GPL-3\.0-or-later\n'use strict';\n/);
    assert.match(src, /\nmodule\.exports = function register\((ctx)?\) \{\n/);
    assert.ok(!/require\(\s*['"]\.\.\/main(\.js)?['"]\s*\)/.test(src), 'a part never requires main.js back');
    // A './name' here would look for the file inside main/: what lives beside main.js is '../name'.
    for (const m of src.matchAll(/require\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g)) {
      const target = path.resolve(UI, 'main', m[1]);
      assert.ok(fs.existsSync(target) || fs.existsSync(`${target}.js`) || fs.existsSync(`${target}.json`), `${m[1]} exists`);
    }
    const code = src.replace(/\/\/.*$/gm, '');
    const reads = new Set([...code.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
    const handed = handedTo(part);
    assert.deepEqual([...reads].sort(), [...handed].sort(), `${part}: what it reads from ctx is what main.js hands it`);
    // A part is a list of jobs, not a place for state other files reach into.
    assert.ok(!/\bctx\.\w+\s*=[^=]/.test(code), `${part} does not write to main.js's state`);
  });
}

test('every name main.js takes back from a part is one the part returns', () => {
  for (const m of main.matchAll(/const \{([^}]+)\} = require\('\.\/main\/([\w-]+)'\)\(/g)) {
    const src = fs.readFileSync(path.join(UI, 'main', `${m[2]}.js`), 'utf8');
    const ret = src.match(/\n {2}return \{([^}]+)\};\n\};\n$/);
    assert.ok(ret, `main/${m[2]}.js returns what main.js uses`);
    const returned = new Set(ret[1].split(',').map((s) => s.trim()).filter(Boolean));
    for (const name of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      assert.ok(returned.has(name), `main/${m[2]}.js returns ${name}`);
    }
  }
});

console.log(`main-parts: ${n} tests passed`);
