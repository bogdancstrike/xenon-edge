// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../renderer/dashboard.js'), 'utf8');
const errors = [];
let doc = { active: 'second', rev: 1, pages: ['first', 'second'].map((id) => ({ id, tiles: [{ id: 'a', plugin: 'doodle' }] })) };
let writes = 0, failure = 'revision conflict';
const api = { async call(method, args) {
  if (method === 'pages.get') return structuredClone(doc);
  assert.equal(method, 'pages.set');
  writes++;
  if (failure) { const message = failure; failure = ''; throw Error(message); }
  assert.equal(args.baseRev, doc.rev);
  doc = { ...args.doc, rev: doc.rev + 1 };
} };
const ctx = { window: {}, PagesDoc: require('../renderer/pages-doc'), api, panelError: (e) => errors.push(e.message) };
vm.runInNewContext(src.slice(src.indexOf('const Pages = PagesDoc'), src.indexOf('// Input lock')), ctx);
(async () => {
  const tile = doc.pages[0].tiles[0];
  await Promise.all([ctx.setTileProps(tile, { d1: 'one' }, 'first'), ctx.setTileProps(tile, { d2: 'two' }, 'first')]);
  assert.equal(writes, 3);
  assert.equal(doc.pages[1].tiles[0].props, undefined);
  assert.equal(JSON.stringify(doc.pages[0].tiles[0].props), '{"d1":"one","d2":"two"}');
  failure = 'disk full';
  assert.equal((await ctx.setTileProps(tile, { d3: 'three' }, 'first')).ok, false);
  assert.equal(writes, 4);
  assert.deepEqual(errors, ['disk full']);
  console.log('Panel save checks passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
