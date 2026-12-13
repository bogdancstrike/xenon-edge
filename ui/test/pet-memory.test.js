// Pet memory: what it counts, what it concludes from the counts, the duo's
// relationship value and how the context picks scenes.
// Run: node test/pet-memory.test.js
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('assert');
const path = require('path');

global.window = global;
require(path.join(__dirname, '..', 'renderer', 'pet-memory.js'));
const P = global.EdgePet;

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };
const HOUR = 3600000, DAY = 24 * HOUR;
// A clock the test moves: local time, so hours are the hours the pet sees.
const at = (day, hour, min = 0) => new Date(2026, 0, 5 + day, hour, min, 0).getTime();
const world = (saved) => { const w = { t: at(0, 9) }; w.mem = P.createMemory(saved, () => w.t); return w; };

test('a new memory knows nothing and says so', () => {
  const { mem } = world();
  assert.strictEqual(mem.favourite(), null, 'no favourite before there is enough to tell');
  assert.strictEqual(mem.expected(9), null, 'no usual hours yet');
  assert.strictEqual(mem.usualStart(), -1);
  assert.strictEqual(mem.roughHandled(), false);
  assert.strictEqual(mem.greeting().key, 'first');
});

test('visits are counted by hour; touches inside one visit are not new visits', () => {
  const w = world();
  const first = w.mem.note('tap');
  assert.ok(first.visit && first.newDay, 'the first touch is a visit on a new day');
  w.t += 60000;
  const second = w.mem.note('tap');
  assert.ok(!second.visit && second.greeting === null, 'a minute later is the same visit, and no second greeting');
  w.t += 3 * HOUR;
  const third = w.mem.note('headpat');
  assert.ok(third.visit && !third.newDay, 'three hours later: a new visit, same day');
  const d = w.mem.dump();
  assert.strictEqual(d.visits, 2);
  assert.strictEqual(d.hours[9], 1);
  assert.strictEqual(d.hours[12], 1);
  assert.strictEqual(d.days, 1);
  assert.strictEqual(d.kinds.tap, 2);
  assert.strictEqual(d.kinds.headpat, 1);
});

test('it learns the hour you usually show up, and greets by it', () => {
  const w = world();
  for (let day = 0; day < 6; day++) { w.t = at(day, 9, 10); w.mem.note('tap'); w.t = at(day, 14); w.mem.note('treat'); }
  assert.strictEqual(w.mem.usualStart(), 9);
  assert.strictEqual(w.mem.expected(9), 1, 'nine is as usual as it gets');
  assert.strictEqual(w.mem.expected(3), 0, 'never seen at three at night');
  w.t = at(6, 9, 20);
  assert.strictEqual(w.mem.note('tap').greeting.key, 'ontime');
  w.t = at(7, 6);
  assert.strictEqual(w.mem.note('tap').greeting.key, 'early');
  w.t = at(8, 13);
  assert.strictEqual(w.mem.note('tap').greeting.key, 'late');
  w.t = at(8, 16);
  assert.strictEqual(w.mem.note('tap').greeting.key, 'back', 'later the same day, after hours away');
  w.t = at(13, 9);
  const long = w.mem.note('tap').greeting;
  assert.strictEqual(long.key, 'long');
  assert.ok(long.lines.every((l) => l.includes('4 days')), `the days are counted, not made up: ${long.lines[0]}`);
});

test('the favourite is the gentle touch it had most, and only once there is enough', () => {
  const w = world();
  for (let i = 0; i < 8; i++) w.mem.note('treat');
  assert.strictEqual(w.mem.favourite(), null, 'eight is not enough to call it');
  for (let i = 0; i < 6; i++) w.mem.note('treat');
  for (let i = 0; i < 5; i++) w.mem.note('headpat');
  assert.strictEqual(w.mem.favourite(), 'treat');
  for (let i = 0; i < 40; i++) w.mem.note('tap');
  assert.strictEqual(w.mem.favourite(), 'treat', 'pokes and throws never become a favourite');
  for (let i = 0; i < 30; i++) w.mem.note('ball');
  assert.strictEqual(w.mem.favourite(), 'ball', 'it changes its mind when you do');
});

test('thrown more than held: it remembers being handled roughly', () => {
  const w = world();
  for (let i = 0; i < 7; i++) w.mem.note('fling');
  assert.strictEqual(w.mem.roughHandled(), true);
  for (let i = 0; i < 10; i++) w.mem.note('headpat');
  assert.strictEqual(w.mem.roughHandled(), false, 'kindness outweighs it');
});

test('a move played lately weighs less, the last one least; older ones recover', () => {
  const { mem } = world();
  assert.strictEqual(mem.damp('move:code', 10), 10);
  mem.played('move:code');
  const just = mem.damp('move:code', 10);
  mem.played('move:coffee');
  const one = mem.damp('move:code', 10);
  mem.played('move:photo'); mem.played('move:flex');
  const three = mem.damp('move:code', 10);
  assert.ok(just < one && one < three && three < 10, `${just} < ${one} < ${three} < 10`);
  for (let i = 0; i < 9; i++) mem.played(`move:x${i}`);
  assert.strictEqual(mem.damp('move:code', 10), 10, 'forgotten after eight others');
  assert.ok(mem.recent().length <= 8);
  // Over many picks, nothing is played twice in a row more than rarely.
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const moves = ['a', 'b', 'c', 'd', 'e'];
  let repeats = 0, prev = '';
  for (let i = 0; i < 400; i++) { const m = P.pickWeighted(moves.map((x) => [x, mem.damp(`move:${x}`, 1)]), rnd()); mem.played(`move:${m}`); if (m === prev) repeats++; prev = m; }
  assert.ok(repeats < 20, `repeats in a row: ${repeats} of 400 (chance alone would give about 80)`);
});

test('the relationship value starts in the middle, moves, stays in range and survives a save', () => {
  const w = world();
  assert.strictEqual(w.mem.bond('photoshoot'), P.BOND_START);
  w.mem.addBond('photoshoot', 6);
  assert.strictEqual(w.mem.bond('photoshoot'), P.BOND_START + 6);
  for (let i = 0; i < 40; i++) w.mem.addBond('photoshoot', 9);
  assert.strictEqual(w.mem.bond('photoshoot'), 100);
  for (let i = 0; i < 40; i++) w.mem.addBond('photoshoot', -9);
  assert.strictEqual(w.mem.bond('photoshoot'), 0);
  w.mem.addBond('photoshoot', 72);
  w.mem.setTiff('photoshoot', true);
  w.mem.note('hold'); w.mem.played('move:drone');
  const again = P.createMemory(JSON.parse(JSON.stringify(w.mem.dump())), () => w.t);
  assert.strictEqual(again.bond('photoshoot'), 72);
  assert.strictEqual(again.tiff('photoshoot'), true);
  assert.deepStrictEqual(again.dump(), w.mem.dump(), 'a save and a load give the same memory');
  w.t += 50 * 60000;
  assert.strictEqual(w.mem.tiff('photoshoot'), false, 'a tiff blows over by itself after a while');
  assert.strictEqual(P.bondName(10), 'Keeping their distance');
  assert.strictEqual(P.bondName(90), 'Inseparable');
});

test('a damaged or hostile state file cannot break it', () => {
  const bad = { hours: 'x', firsts: [1e99, -5, 'a'], kinds: { tap: -3, evil: 9, treat: '12' }, visits: 'many', days: null, day: 12345, last: 'yesterday',
    recent: [1, 'move:code', { a: 1 }, 'x'.repeat(200)], bond: { photoshoot: 1e9, '<script>': 5, sparring: 'NaN' }, tiff: { photoshoot: -1 } };
  const mem = P.createMemory(bad, () => at(0, 9));
  const d = mem.dump();
  assert.strictEqual(d.hours.length, 24);
  assert.ok(d.hours.every((v) => v === 0));
  assert.strictEqual(d.firsts[0], 9999, 'capped');
  assert.strictEqual(d.firsts[1], 0);
  assert.strictEqual(d.kinds.tap, 0);
  assert.strictEqual(d.kinds.treat, 12);
  assert.ok(!('evil' in d.kinds));
  assert.strictEqual(d.bond.photoshoot, 100);
  assert.deepStrictEqual(Object.keys(d.bond), ['photoshoot']);
  assert.deepStrictEqual(d.recent, ['move:code', 'x'.repeat(24)]);
  assert.strictEqual(mem.tiff('photoshoot'), false);
  for (const junk of [null, undefined, 7, 'text', []]) assert.doesNotThrow(() => P.createMemory(junk).note('tap'));
});

test('scenes need their reason: night, music, heat, a tiff; closeness brings the tender ones', () => {
  const combo = { scenes: { talk: 3, photo: 5, stargaze: 2, headphones: 2, comfort: 2, makeup: 1, quarrel: 1, slowdance: 2, gift: 2 } };
  const day = P.sceneWeights(combo, { hour: 14, bond: 55 });
  assert.strictEqual(day.stargaze, 0, 'no stargazing at two in the afternoon');
  assert.strictEqual(day.headphones, 0, 'no shared headphones in silence');
  assert.strictEqual(day.comfort, 0, 'nothing to comfort when the machine is cool');
  assert.strictEqual(day.makeup, 0, 'nothing to make up');
  assert.ok(day.quarrel > 0 && day.talk > 0);
  assert.ok(P.sceneWeights(combo, { hour: 23, bond: 55 }).stargaze > 0);
  assert.ok(P.sceneWeights(combo, { hour: 2, bond: 55 }).stargaze > 0, 'after midnight is still night');
  assert.ok(P.sceneWeights(combo, { hour: 14, playing: true, bond: 55 }).headphones > 0);
  assert.ok(P.sceneWeights(combo, { hour: 14, hot: true, bond: 55 }).comfort > day.photo, 'heat comes first');
  const cross = P.sceneWeights(combo, { hour: 14, bond: 40, tiff: true });
  const total = Object.values(cross).reduce((a, b) => a + b, 0);
  assert.ok(cross.makeup / total > 0.8, `after a tiff they make up before anything else (${(cross.makeup / total).toFixed(2)})`);
  assert.strictEqual(cross.quarrel, 0, 'no second quarrel on top of the first');
  const far = P.sceneWeights(combo, { hour: 14, bond: 10 }), near = P.sceneWeights(combo, { hour: 14, bond: 90 });
  assert.ok(near.slowdance > far.slowdance * 2 && near.gift > far.gift * 2, 'close couples dance and give more');
  assert.ok(near.quarrel < far.quarrel, 'and quarrel less');
  // A scene played a moment ago is unlikely to be next.
  const mem = P.createMemory(null, () => at(0, 14));
  mem.played('scene:photo');
  assert.ok(P.sceneWeights(combo, { hour: 14, bond: 55, memory: mem }).photo < day.photo * 0.2);
});

test('pickWeighted follows the weights and never returns a zero-weight entry', () => {
  assert.strictEqual(P.pickWeighted([['a', 0], ['b', 0]], 0.5), null);
  assert.strictEqual(P.pickWeighted([['a', 0], ['b', 2]], 0), 'b');
  assert.strictEqual(P.pickWeighted([['a', 1], ['b', 3]], 0.1), 'a');
  assert.strictEqual(P.pickWeighted([['a', 1], ['b', 3]], 0.9), 'b');
  assert.strictEqual(P.pickWeighted([['a', 1], ['b', 3]], 1), 'b');
});

console.log(`pet memory: ${n} tests passed`);
