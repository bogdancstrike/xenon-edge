// What the Dashboard editor is working on (editor-session.js), driven through
// its actions with the real widgets and a made-up agent.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { W: EW } = require('./helpers/widget-rig')(['widgets-time.js', 'stage.js']);
require('../renderer/page-history');
require('../renderer/pages-doc');
const { create, DRAFT } = require('../renderer/editor-session');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const plain = (o) => JSON.parse(JSON.stringify(o));
const tile = (id, x = 0, y = 0, w = 4, h = 2) => ({ id, plugin: 'clock', x, y, w, h, props: {} });
const page = (id, tiles) => ({ id, name: id, layout: 'grid', orientation: 'landscape', grid: { cols: 16, rows: 6 }, skin: 'night', tiles });

function rig(tiles = [tile('clock-1'), tile('clock-2', 4)]) {
  const agent = { rev: 1, doc: { version: 2, active: 'a', pages: [page('a', tiles), page('b', [])] }, sets: 0, refuse: '' };
  const told = [];
  const s = create({
    EW, onChange: (what) => told.push(what || 'all'),
    async call(method, p) {
      if (method === 'pages.set') {
        if (agent.refuse) throw new Error(agent.refuse);
        agent.sets++; agent.doc = plain(p.doc); agent.rev++;
      }
      return { ...plain(agent.doc), rev: agent.rev };
    },
  });
  s.accept({ ...plain(agent.doc), rev: 1 });
  told.length = 0;
  // Another window changes the pages, and this one hears of it.
  const elsewhere = (fn) => { fn(agent.doc); agent.rev++; s.accept({ ...plain(agent.doc), rev: agent.rev }); };
  return { s, agent, told, elsewhere };
}

test('AC-8.5.1 the selected tile disappears: nothing is selected, told once', () => {
  const { s, told, elsewhere } = rig();
  s.select('clock-2');
  told.length = 0;
  elsewhere((d) => { d.pages[0].tiles.pop(); });
  assert.deepEqual([s.sel, s.tile, told], ['', null, ['all']]);
});

test('AC-8.5.2 a draft is set up without saving, and added with its settings', async () => {
  const { s, agent, told } = rig([]);
  s.openWidget('clock');
  assert.equal(s.draft.plugin, 'clock');
  await s.editTile(DRAFT, (t) => { t.props.seconds = true; });
  assert.deepEqual([agent.sets, told], [0, ['all', 'draft']]);
  told.length = 0;
  assert.equal((await s.add('clock')).ok, true);
  assert.deepEqual([agent.sets, s.sel, s.draft, told], [1, 'clock-1', null, ['all']]);
  assert.deepEqual(agent.doc.pages[0].tiles[0].props, { seconds: true });
});

test('AC-8.5.3 an answer from before the reconnect is ignored, and the pages are asked for again', async () => {
  const waiting = [];
  const s = create({ EW, call: () => new Promise((r) => waiting.push(r)) });
  const old = s.load();
  assert.equal(await s.load(), false, 'one load at a time');
  s.reset();
  const fresh = s.load();
  assert.equal(waiting.length, 2);
  waiting[0]({ rev: 90, active: 'old', pages: [page('old', [])] });
  waiting[1]({ rev: 1, active: 'a', pages: [page('a', [])] });
  assert.deepEqual([await old, await fresh, s.page().id, s.pages.rev], [false, true, 'a', 1]);
});

test('an agent that is not up yet is asked again later', async () => {
  let up = false;
  const s = create({ EW, call: async () => { if (!up) throw new Error('no agent'); return { rev: 1, active: 'a', pages: [page('a', [])] }; } });
  assert.equal(await s.load(), false);
  up = true;
  assert.equal(await s.load(), true);
});

test('a reconnect keeps the page and tile picked', () => {
  const { s, agent } = rig();
  s.select('clock-2');
  s.reset();
  assert.equal(s.page(), null);
  s.accept({ ...plain(agent.doc), rev: 1 });
  assert.equal(s.tile.id, 'clock-2');
});

test('a widget in the list: each of its tiles in turn, or a draft', () => {
  const { s } = rig();
  s.openWidget('clock'); assert.equal(s.sel, 'clock-1');
  s.openWidget('clock'); assert.equal(s.sel, 'clock-2');
  s.openWidget('clock'); assert.equal(s.sel, 'clock-1');
  s.openWidget('date'); assert.deepEqual([s.sel, s.draft.plugin], ['', 'date']);
  s.select('clock-1'); assert.equal(s.draft, null, 'picking a tile lets go of it');
});

test('adding: where asked when free, else the first free spot, else no', async () => {
  const { s } = rig([]);
  await s.add('clock', { x: 15, y: 0 });
  const [t] = s.page().tiles;
  assert.equal(t.x + t.w, 16, 'kept inside the page');
  await s.add('clock', { x: 15, y: 0 });
  assert.equal(EW.overlaps(s.page(), s.tile), false);
  const full = rig([tile('clock-1', 0, 0, 16, 6)]);
  const r = await full.s.add('clock');
  assert.deepEqual([r.ok, r.declined, full.agent.sets, full.told], [false, true, 0, []]);
  assert.match(r.error, /No room/);
  assert.match((await full.s.duplicate('clock-1')).error, /No free space/);
});

test('copy, delete and undo keep the selection right', async () => {
  const { s } = rig();
  await s.duplicate('clock-1');
  assert.equal(s.sel, 'clock-3');
  await s.remove('clock-3');
  assert.deepEqual([s.sel, s.page().tiles.length], ['', 2]);
  await s.pages.undo();
  assert.equal(s.page().tiles.length, 3);
});

test('a refused copy is not selected later', async () => {
  const { s, agent, elsewhere } = rig();
  s.select('clock-1');
  agent.refuse = 'disk full';
  const r = await s.duplicate('clock-1');
  assert.deepEqual([r.ok, r.error, !!r.declined, s.sel], [false, 'disk full', false, 'clock-1']);
  elsewhere((d) => { d.pages[0].tiles.push(tile('clock-3', 8)); });
  assert.equal(s.sel, 'clock-1');
});

test('portrait: edits go to the page\'s own portrait layout, settings to the tile', async () => {
  const { s, agent } = rig();
  s.view(true);
  const { x, y, h } = s.page().tiles[1];
  await s.editTile('clock-2', (t) => { t.y = y + 1; t.h = h - 1; t.props.seconds = true; });
  const p = agent.doc.pages[0];
  assert.ok(p.portrait, 'a portrait layout of its own');
  assert.deepEqual([p.tiles[1].x, p.tiles[1].y, p.tiles[1].props.seconds], [4, 0, true]);
  assert.deepEqual([s.page().tiles[1].x, s.page().tiles[1].y], [x, y + 1]);
});

test('the view follows the panel until one is picked', () => {
  const { s, told } = rig();
  s.view(true, { following: true }); assert.equal(s.portrait, true);
  s.view(true, { following: true }); assert.equal(told.length, 1, 'no news, no redraw');
  s.view(false); s.view(true, { following: true });
  assert.equal(s.portrait, false);
});

test('only a page that is there opens', () => {
  const { s } = rig();
  assert.equal(s.openPage('gone'), false);
  s.select('clock-1');
  assert.equal(s.openPage('b'), true);
  assert.deepEqual([s.page().id, s.sel], ['b', '']);
});

test('fields are read-only, and no file goes past the actions', () => {
  const { s } = rig();
  assert.throws(() => { s.sel = 'x'; }, TypeError);
  const R = path.join(__dirname, '..', 'renderer');
  for (const f of fs.readdirSync(R).filter((n) => n.endsWith('.js')))
    assert.doesNotMatch(fs.readFileSync(path.join(R, f), 'utf8'), /\bed\.(sel|draft|portrait|editId|doc)\s*=[^=]/, f);
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } }
  console.log(`editor-session: ${tests.length} passed`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
