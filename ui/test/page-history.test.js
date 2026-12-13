'use strict';
const assert = require('node:assert/strict');
require('../renderer/page-history');
const { delta, apply } = globalThis.PageHistory;
const a = { pages: [{ id: 'one', name: 'First', tiles: [{ id: 't', props: { count: 1 } }] }, { id: 'two' }] };
const b = structuredClone(a);
b.pages[0].name = 'Renamed';
b.pages[0].tiles[0].props.color = 'blue';
const change = delta(a, b);
const external = structuredClone(b);
external.pages[0].tiles[0].props.count++;
external.pages[1].name = 'Other edit';
external.pages.reverse();
const undone = apply(external, change, true);
assert.equal(undone.pages[0].name, 'Other edit');
assert.equal(undone.pages[1].name, 'First');
assert.deepEqual(undone.pages[1].tiles[0].props, { count: 2 });
assert.deepEqual(apply(undone, change), external);
external.pages[1].name = 'Newer edit';
assert.throws(() => apply(external, change, true), /changed elsewhere/);
for (const next of [{ pages: [] }, { pages: [...a.pages].reverse() }, { pages: [{ id: 'another' }, ...a.pages] }]) {
  const d = delta(a, next);
  assert.deepEqual(apply(a, d), next);
  assert.deepEqual(apply(next, d, true), a);
}
console.log('page history passes');
