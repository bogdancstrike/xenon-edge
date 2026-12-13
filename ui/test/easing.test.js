// Xenon-Edge: the stepped glide of numbers, bars and rings between readings.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Readings change once a second. Gliding on every screen refresh kept the
// panel composed about half of all the time; the glide is now six steps that
// all tiles take together. These checks pin the step count, that tiles share
// their frames, the exact end value, and that nothing is left running.
'use strict';

const assert = require('assert');

// Time and the one interval timer, moved by hand.
let now = 0;
const timers = new Map();
let nextId = 1;
globalThis.performance = { now: () => now };
const realSet = globalThis.setInterval, realClear = globalThis.clearInterval;
globalThis.setInterval = (f, ms) => { timers.set(nextId, { f, ms, at: now + ms }); return nextId++; };
globalThis.clearInterval = (id) => { timers.delete(id); };
const run = (ms) => {
  const end = now + ms;
  for (;;) {
    let best = null;
    for (const [id, t] of timers) if (t.at <= end && (!best || t.at < best.t.at)) best = { id, t };
    if (!best) break;
    now = best.t.at; best.t.at += best.t.ms; best.t.f();
  }
  now = end;
};

global.window = undefined;
globalThis.EdgeWidgets = globalThis.EdgeWidgets || {};
require('../renderer/widget-kit.js');
require('../renderer/backgrounds.js');
require('../renderer/stage.js');
const { easing } = globalThis.EdgeWidgets;

let n = 0;
const ok = (name, f) => { f(); n += 1; console.log(`ok ${n} - ${name}`); };
const el = () => ({ isConnected: true });

ok('a glide is six steps, not one for every frame', () => {
  const seen = [];
  easing.tween(el(), (e) => seen.push(e));
  run(1000);
  // The start value at once, then six steps: seven writes, where a glide on
  // every screen refresh made about thirty.
  assert.strictEqual(seen.length, easing.steps + 1, `${seen.length} writes`);
  assert.strictEqual(seen[0], 0);
  assert.strictEqual(seen[seen.length - 1], 1);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1], 'always forward');
  // Ease-out: the first step is the largest.
  assert.ok(seen[1] - seen[0] > seen[seen.length - 1] - seen[seen.length - 2]);
});

ok('it ends on the exact value within the time the glide takes, then stops its timer', () => {
  let last = -1;
  easing.tween(el(), (e) => { last = e; });
  run(easing.ms + easing.ms / easing.steps);
  assert.strictEqual(last, 1);
  assert.strictEqual(easing.active(), 0);
  assert.strictEqual(timers.size, 0, 'no timer left running between readings');
});

ok('tiles drawn in the same redraw change in the same frames', () => {
  const frames = { a: [], b: [], c: [] };
  easing.tween(el(), () => frames.a.push(now));
  now += 3;    // the next tile is drawn a few milliseconds later
  easing.tween(el(), () => frames.b.push(now));
  now += 4;
  easing.tween(el(), () => frames.c.push(now));
  run(1000);
  assert.deepStrictEqual(frames.b.slice(1), frames.a.slice(1));
  assert.deepStrictEqual(frames.c.slice(1), frames.a.slice(1));
  assert.strictEqual(new Set([...frames.a, ...frames.b, ...frames.c].slice(3)).size <= easing.steps + 2, true);
});

ok('a card that was redrawn away is dropped, not written to', () => {
  const gone = el();
  let writes = 0;
  easing.tween(gone, () => { writes += 1; });
  run(100);
  const before = writes;
  gone.isConnected = false;
  run(1000);
  assert.strictEqual(writes, before);
  assert.strictEqual(easing.active(), 0);
  assert.strictEqual(timers.size, 0);
});

ok('a second of readings costs at most seven wake-ups', () => {
  let ticks = 0;
  const id = [...timers.keys()];
  assert.strictEqual(id.length, 0);
  easing.tween(el(), () => {});
  const t = [...timers.values()][0];
  const f = t.f;
  t.f = () => { ticks += 1; f(); };
  run(1000);
  assert.ok(ticks <= easing.steps + 1, `${ticks} wake-ups`);
});

globalThis.setInterval = realSet; globalThis.clearInterval = realClear;
console.log(`easing: ${n} checks passed`);
