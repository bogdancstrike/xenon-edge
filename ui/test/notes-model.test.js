// EdgeLine UI: the Notes & Tasks plugin's notebook model.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Run with: npm test   (plain node, no framework)
'use strict';

const assert = require('assert');
const M = require('../bundled-plugins/dev.edgeline.notes/model.js');
const { validate } = require('../plugin-host/manifest');

let n = 0;
const check = (name, fn) => { fn(); n++; };

check('normalise turns garbage into an empty notebook', () => {
  for (const raw of [null, 42, 'x', [], { lists: 'no' }]) {
    const d = M.normalise(raw);
    assert.strictEqual(d.lists.length, 1);
    assert.deepStrictEqual([d.tasks, d.notes, d.stickies], [[], [], []]);
  }
});

check('normalise keeps good entries, drops bad ones and clamps values', () => {
  const d = M.normalise({
    lists: [{ id: 'a', name: 'Home', color: '#123456' }, { name: 'no id' }],
    tasks: [{ id: 't1', list: 'gone', text: 'x', pri: 9, due: 'tomorrow' }, { id: 't2' }],
    notes: [{ id: 'n1', title: 'T', color: 'neon' }],
    stickies: [{ id: 's1', x: 5, y: -1, w: 0, fs: 200, color: 'pink' }],
  });
  assert.deepStrictEqual(d.lists.map((l) => l.id), ['a']);
  assert.strictEqual(d.tasks.length, 1);
  assert.strictEqual(d.tasks[0].list, 'a');   // unknown list -> the first
  assert.strictEqual(d.tasks[0].pri, 3);
  assert.strictEqual(d.tasks[0].due, null);    // not a date
  assert.strictEqual(d.notes[0].color, 'plain');
  const s = d.stickies[0];
  assert.ok(s.x <= 0.98 && s.y === 0 && s.w >= 0.05 && s.fs === 44 && s.color === 'pink');
});

check('tasks: add, toggle, sort by order, priority and due', () => {
  const d = M.empty();
  const a = M.addTask(d, { text: '  a  ', pri: 1, due: '2026-12-20' });
  const b = M.addTask(d, { text: 'b', pri: 3, due: '2026-12-12' });
  const c = M.addTask(d, { text: 'c', pri: 0 });
  assert.strictEqual(a.text, 'a');
  assert.deepStrictEqual(M.sortTasks(d.tasks, 'manual').open.map((t) => t.text), ['a', 'b', 'c']);
  assert.deepStrictEqual(M.sortTasks(d.tasks, 'priority').open.map((t) => t.text), ['b', 'a', 'c']);
  assert.deepStrictEqual(M.sortTasks(d.tasks, 'due').open.map((t) => t.text), ['b', 'a', 'c']);
  M.toggleTask(d, c.id, 1000);
  M.toggleTask(d, b.id, 2000);
  const s = M.sortTasks(d.tasks, 'manual');
  assert.deepStrictEqual(s.open.map((t) => t.text), ['a']);
  assert.deepStrictEqual(s.done.map((t) => t.text), ['b', 'c']);   // newest done first
  M.toggleTask(d, b.id);
  assert.strictEqual(d.tasks.find((t) => t.id === b.id).doneAt, 0);
});

check('due labels', () => {
  const today = new Date(2026, 11, 11);   // a Friday
  const k = (n2) => M.dayKey(M.addDays(today, n2));
  assert.strictEqual(M.dueInfo(k(0), today).text, 'Today');
  assert.strictEqual(M.dueInfo(k(1), today).text, 'Tomorrow');
  assert.strictEqual(M.dueInfo(k(-1), today).cls, 'late');
  assert.ok(M.dueInfo(k(-5), today).text.startsWith('Overdue'));
  assert.strictEqual(M.dueInfo(k(3), today).text, 'Mon');
  assert.strictEqual(M.dueInfo(null, today), null);
});

check('remove and restore put things back where they were', () => {
  const d = M.empty();
  for (const t of ['a', 'b', 'c']) M.addTask(d, { text: t });
  const removed = M.remove(d, 'tasks', (t) => t.text === 'b');
  assert.deepStrictEqual(d.tasks.map((t) => t.text), ['a', 'c']);
  M.restore(d, removed);
  assert.deepStrictEqual(d.tasks.map((t) => t.text), ['a', 'b', 'c']);
  M.restore(d, removed);                     // twice: no duplicate
  assert.strictEqual(d.tasks.length, 3);
});

check('deleting a list takes its tasks, and undo brings both back', () => {
  const d = M.empty();
  d.lists.push({ id: 'w', name: 'Work', color: '#ff922b' });
  M.addTask(d, { list: 'w', text: 'w1' });
  M.addTask(d, { list: 'inbox', text: 'i1' });
  const removed = M.remove(d, 'lists', (l) => l.id === 'w');
  assert.deepStrictEqual(d.tasks.map((t) => t.text), ['i1']);
  M.restore(d, removed);
  assert.deepStrictEqual(d.lists.map((l) => l.id), ['inbox', 'w']);
  assert.strictEqual(d.tasks.length, 2);
  // The last list cannot vanish: an empty notebook gets its default list.
  M.remove(d, 'lists', () => true);
  assert.strictEqual(d.lists.length, 1);
});

check('new sticky notes go where there is room', () => {
  const d = M.empty();
  const a = M.addSticky(d, { w: 0.2, h: 0.4 });
  const b = M.addSticky(d, { w: 0.2, h: 0.4 });
  const overlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  assert.strictEqual(overlap, 0);
  assert.ok(b.z > a.z);
  assert.notStrictEqual(a.color, b.color);   // colours take turns
});

check('the manifest is valid and shares one store across tiles', () => {
  const r = validate(require('../bundled-plugins/dev.edgeline.notes/manifest.json'));
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.manifest.storageScope, 'plugin');
  assert.strictEqual(r.manifest.category, 'productivity');
});

console.log(`notes model: ${n} checks passed`);
