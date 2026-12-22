// The one module that writes the pages document, against a fake agent.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
require('../renderer/page-history');
const PagesDoc = require('../renderer/pages-doc');

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// Behaves like the agent: refuses a write from an older revision, else keeps it.
function agent() {
  const a = {
    doc: { active: 'one', rev: 1, defaults: {}, profile: 'work', profiles: [{ id: 'work', pages: ['one', 'two'] }, { id: 'play', pages: ['two'], picture: 'Vivid' }],
      pages: [{ id: 'one', name: 'One', tiles: [{ id: 't', plugin: 'doodle', props: { a: 1 } }] }, { id: 'two', name: 'Two', tiles: [] }] },
    calls: [], fail: [], before: null,
    async call(method, p) {
      a.calls.push(method);
      await null;
      if (method === 'pages.get') return structuredClone(a.doc);
      if (method !== 'pages.set') return {};
      if (a.before) { const f = a.before; a.before = null; f(a.doc); a.doc.rev++; }
      if (a.fail.length) throw Error(a.fail.shift());
      if (p.baseRev !== a.doc.rev) throw Error(`conflict: pages changed since rev ${p.baseRev} (now ${a.doc.rev})`);
      assert.equal('rev' in p.doc, false, 'the revision is not part of the document');
      a.doc = { ...structuredClone(p.doc), rev: a.doc.rev + 1 };
      return structuredClone(a.doc);
    },
    sets: () => a.calls.filter((m) => m === 'pages.set').length,
  };
  return a;
}
function rig() {
  const a = agent();
  const writes = [];
  const pages = PagesDoc.create({ call: a.call, onWrite: (w) => writes.push(w) });
  return { a, pages, writes };
}
const rename = (id, name) => (d) => { d.pages.find((p) => p.id === id).name = name; };

test('AC-8.1.1 an edit that meets a newer revision is applied to it, and both are kept', async () => {
  const { a, pages } = rig();
  a.before = rename('two', 'Theirs');
  const r = await pages.edit(rename('one', 'Mine'));
  assert.equal(r.ok, true);
  assert.deepEqual(a.doc.pages.map((p) => p.name), ['Mine', 'Theirs']);
});

test('AC-8.1.1 the same for a change captured from the page on screen', async () => {
  const { a, pages } = rig();
  pages.accept(structuredClone(a.doc));
  a.before = rename('two', 'Theirs');
  assert.equal((await pages.change(rename('one', 'Mine'))).ok, true);
  assert.deepEqual(a.doc.pages.map((p) => p.name), ['Mine', 'Theirs']);
});

test('AC-8.1.2 any other refusal is reported once, never sent again', async () => {
  const { a, pages } = rig();
  a.fail = ['No space left on device'];
  const r = await pages.edit(rename('one', 'Mine'));
  assert.deepEqual([r.ok, r.error, a.sets()], [false, 'No space left on device', 1]);
});

test('an endless conflict ends with its reason', async () => {
  const { a, pages } = rig();
  a.fail = Array(9).fill('conflict: pages changed');
  const r = await pages.edit(rename('one', 'Mine'));
  assert.equal(r.ok, false);
  assert.match(r.error, /conflict/);
  assert.equal(a.sets(), 3);
});

test('an edit may decline, or say why it cannot be made; nothing is sent', async () => {
  const { a, pages } = rig();
  assert.deepEqual(await pages.edit(() => false), { ok: false, declined: true });
  assert.equal((await pages.edit(() => { throw Error('The widget moved or was removed.'); })).error, 'The widget moved or was removed.');
  assert.equal(a.sets(), 0);
});

test('edits are sent in the order they were made', async () => {
  const { a, pages } = rig();
  await Promise.all(['a', 'b', 'c'].map((n) => pages.edit((d) => { d.pages[0].name += n; })));
  assert.equal(a.doc.pages[0].name, 'Oneabc');
  assert.equal(a.sets(), 3, 'no conflict among our own writes');
});

test('AC-8.1.3 two quick undos take back the last two edits, in order', async () => {
  const { a, pages } = rig();
  pages.accept(structuredClone(a.doc));
  await pages.change(rename('one', 'First'));
  await pages.change(rename('one', 'Second'));
  const [x, y] = await Promise.all([pages.undo(), pages.undo()]);
  assert.deepEqual([x.ok, y.ok, a.doc.pages[0].name], [true, true, 'One']);
  assert.deepEqual([pages.canUndo, pages.canRedo], [false, true]);
  await Promise.all([pages.redo(), pages.redo(), pages.redo()]);
  assert.equal(a.doc.pages[0].name, 'Second');
});

test('an undo that fails stays in the history', async () => {
  const { a, pages } = rig();
  pages.accept(structuredClone(a.doc));
  await pages.change(rename('one', 'First'));
  a.fail = ['disk full'];
  assert.equal((await pages.undo()).error, 'disk full');
  assert.equal(pages.canUndo, true);
  assert.equal((await pages.undo()).ok, true);
});

test('a refused change can be sent again', async () => {
  const { a, pages, writes } = rig();
  pages.accept(structuredClone(a.doc));
  a.fail = ['disk full'];
  await pages.change(rename('one', 'Mine'));
  const failed = writes.find((w) => w.error);
  assert.equal((await failed.again()).ok, true);
  assert.equal(a.doc.pages[0].name, 'Mine');
  assert.equal(pages.canUndo, true);
});

test('an older snapshot does not replace a newer one', () => {
  const { a, pages } = rig();
  pages.accept({ ...structuredClone(a.doc), rev: 5 });
  assert.equal(pages.accept({ ...structuredClone(a.doc), rev: 4, active: 'two' }), false);
  assert.equal(pages.doc.active, 'one');
});

test('after the agent is lost, its late answers and waiting changes are dropped', async () => {
  const { a, pages } = rig();
  pages.accept(structuredClone(a.doc));
  const late = pages.change(rename('one', 'Mine'));
  const waiting = pages.change(rename('two', 'Mine too'));
  await null;
  pages.forget();
  assert.deepEqual([(await late).ok, (await waiting).ok], [false, false]);
  assert.deepEqual([pages.doc, pages.rev, pages.canUndo], [null, 0, false]);
  assert.equal(pages.accept({ ...structuredClone(a.doc), rev: 1 }), true, 'a restarted agent counts from the start again');
});

test('a tile’s settings are merged into the tile on the named page', async () => {
  const { a, pages } = rig();
  await pages.setTileProps('one', { id: 't', plugin: 'doodle' }, { b: 2 });
  assert.deepEqual(a.doc.pages[0].tiles[0].props, { a: 1, b: 2 });
  assert.match((await pages.setTileProps('two', { id: 't', plugin: 'doodle' }, { b: 2 })).error, /moved or was removed/);
});

test('running a profile shows one of its pages and applies its picture', async () => {
  const { a, pages } = rig();
  assert.equal((await pages.runProfile('play')).ok, true);
  assert.deepEqual([a.doc.profile, a.doc.active, a.calls.at(-1)], ['play', 'two', 'profiles.apply']);
  a.fail = ['disk full'];
  const n = a.calls.length;
  assert.equal((await pages.runProfile('work')).error, 'disk full');
  assert.equal(a.calls.slice(n).includes('profiles.apply'), false);
});

test('the input lock keeps the other defaults', async () => {
  const { a, pages } = rig();
  a.doc.defaults = { other: 1 };
  await pages.setInputLock(true);
  assert.deepEqual(a.doc.defaults, { other: 1, inputLock: true });
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); passed++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } }
  console.log(`pages-doc: ${passed} passed`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
