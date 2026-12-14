// SPDX-License-Identifier: GPL-3.0-or-later
// The Dashboard editor's keyboard: an arrow moves the selected tile one cell,
// Shift and an arrow resize it, under the rules a mouse drag follows (size
// limits, the page's edges, no overlap on a grid), and Ctrl and an arrow pick
// the next tile.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const ctx = { console, document: undefined, setTimeout, clearTimeout };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['palette.js', 'widget-kit.js', 'stage.js', 'editor-keys.js']) vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
const K = ctx.EditorKeys;
const { ArrowLeft: L, ArrowRight: R, ArrowUp: U, ArrowDown: D } = K.DIRS;
let n = 0;
const check = (name, fn) => { fn(); n++; };
const at = (r) => [r.cand.x, r.cand.y, r.cand.w, r.cand.h];

// a b . .      16 x 6, with room right of b and under a
// a b . .
// . . c c
const page = () => ({ layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [
  { id: 'a', plugin: 'clock', x: 0, y: 0, w: 2, h: 2 },
  { id: 'b', plugin: 'cpu', x: 2, y: 0, w: 2, h: 2 },
  { id: 'c', plugin: 'gpu', x: 4, y: 2, w: 4, h: 2 },
] });
const lim = { min: [2, 2], max: [8, 4] };
const go = (p, id, dir, o = {}) => K.step(p, p.tiles.find((t) => t.id === id), dir, { limits: lim, overlaps: W.overlaps, ...o });

check('this file loads with no window (the key listener is not installed)', () => {
  assert.strictEqual(typeof K.step, 'function');
  assert.deepStrictEqual(Object.keys(K.DIRS).sort(), ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp']);
});

// --------------------------------------------------------------------- move

check('an arrow moves one cell into free room', () => {
  const p = page();
  let r = go(p, 'b', R);
  assert.deepStrictEqual([r.ok, r.why, ...at(r)], [true, '', 3, 0, 2, 2]);
  r = go(p, 'a', D);
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 0, 1, 2, 2]);
  r = go(p, 'c', U);
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 4, 1, 4, 2]);
  r = go(p, 'c', L);
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 3, 2, 4, 2]);
});

check('the tile given is not changed', () => {
  const p = page();
  const before = JSON.stringify(p);
  go(p, 'b', R); go(p, 'b', R, { resize: true });
  assert.strictEqual(JSON.stringify(p), before);
});

check('a move stops at each edge of the page', () => {
  const p = page();
  assert.deepStrictEqual([go(p, 'a', L).ok, go(p, 'a', L).why], [false, 'edge']);
  assert.deepStrictEqual([go(p, 'a', U).ok, go(p, 'a', U).why], [false, 'edge']);
  p.tiles.push({ id: 'z', plugin: 'clock', x: 14, y: 4, w: 2, h: 2 });
  assert.deepStrictEqual([go(p, 'z', R).ok, go(p, 'z', R).why], [false, 'edge']);
  assert.deepStrictEqual([go(p, 'z', D).ok, go(p, 'z', D).why], [false, 'edge']);
  // and it still moves the other way from there
  assert.deepStrictEqual(at(go(p, 'z', L)), [13, 4, 2, 2]);
});

check('a move onto another tile is refused', () => {
  const p = page();
  const r = go(p, 'a', R);
  assert.deepStrictEqual([r.ok, r.why], [false, 'taken']);
  // b may step right while c is below its rows, and not once c reaches them
  assert.deepStrictEqual([go(p, 'b', R).ok, go(p, 'b', R).why], [true, '']);
  p.tiles[2].y = 1;
  assert.deepStrictEqual([go(p, 'b', R).ok, go(p, 'b', R).why], [false, 'taken']);
  p.tiles[2].y = 0;
  assert.deepStrictEqual([go(p, 'b', R).ok, go(p, 'b', R).why], [false, 'taken']);
});

check('no run of arrow keys can leave the page or cover a tile', () => {
  const p = page();
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const dirs = [L, R, U, D];
  for (let i = 0; i < 4000; i++) {
    const t = p.tiles[Math.floor(rnd() * p.tiles.length)];
    const r = K.step(p, t, dirs[Math.floor(rnd() * 4)], { resize: rnd() < 0.4, limits: lim, overlaps: W.overlaps });
    if (r.ok) Object.assign(t, { x: r.cand.x, y: r.cand.y, w: r.cand.w, h: r.cand.h });
    for (const o of p.tiles) {
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= 16 && o.y + o.h <= 6, `off the page after ${i}`);
      assert.ok(o.w >= lim.min[0] && o.h >= lim.min[1] && o.w <= lim.max[0] && o.h <= lim.max[1], `size limits after ${i}`);
      assert.strictEqual(W.overlaps(p, o), false, `overlap after ${i}`);
    }
  }
});

// ------------------------------------------------------------------- resize

check('Shift and an arrow move the right or bottom edge; the top left stays', () => {
  const p = page();
  let r = go(p, 'b', R, { resize: true });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 2, 0, 3, 2]);
  r = go(p, 'a', D, { resize: true });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 0, 0, 2, 3]);
  r = go(p, 'c', L, { resize: true });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 4, 2, 3, 2]);
});

check('a tile does not go under its smallest size or over its largest', () => {
  const p = page();
  assert.deepStrictEqual([go(p, 'a', L, { resize: true }).ok, go(p, 'a', L, { resize: true }).why], [false, 'min']);
  assert.deepStrictEqual([go(p, 'a', U, { resize: true }).ok, go(p, 'a', U, { resize: true }).why], [false, 'min']);
  p.tiles = [{ id: 'w', plugin: 'clock', x: 0, y: 0, w: 8, h: 4 }];
  assert.deepStrictEqual([go(p, 'w', R, { resize: true }).ok, go(p, 'w', R, { resize: true }).why], [false, 'max']);
  assert.deepStrictEqual([go(p, 'w', D, { resize: true }).ok, go(p, 'w', D, { resize: true }).why], [false, 'max']);
});

check('a tile does not grow past the page or into another tile', () => {
  const p = page();
  p.tiles.push({ id: 'z', plugin: 'clock', x: 13, y: 3, w: 3, h: 3 });
  assert.deepStrictEqual([go(p, 'z', R, { resize: true }).ok, go(p, 'z', R, { resize: true }).why], [false, 'edge']);
  assert.deepStrictEqual([go(p, 'z', D, { resize: true }).ok, go(p, 'z', D, { resize: true }).why], [false, 'edge']);
  assert.deepStrictEqual([go(p, 'a', R, { resize: true }).ok, go(p, 'a', R, { resize: true }).why], [false, 'taken']);
});

check('with no limits given a tile may be one cell', () => {
  const p = page();
  const r = K.step(p, p.tiles[0], L, { resize: true, overlaps: W.overlaps });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 0, 0, 1, 2]);
});

// ------------------------------------------------------------------- canvas

check('on a canvas a press is one snap step, clamped to the page, and tiles may overlap', () => {
  const cols = W.CANVAS.cols, rows = W.CANVAS.rows;
  const p = { layout: 'canvas', grid: { cols, rows }, tiles: [
    { id: 'a', plugin: 'clock', x: 1, y: 10, w: 40, h: 20 },
    { id: 'b', plugin: 'cpu', x: 30, y: 12, w: 40, h: 20 },
  ] };
  const cl = { min: [6, 6], max: [cols, rows] };
  let r = K.step(p, p.tiles[0], R, { unit: 4, limits: cl, overlaps: W.overlaps });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 5, 10, 40, 20]);        // over b: allowed on a canvas
  r = K.step(p, p.tiles[0], L, { unit: 4, limits: cl, overlaps: W.overlaps });
  assert.deepStrictEqual([r.ok, ...at(r)], [true, 0, 10, 40, 20]);        // one unit short of a full step: lands on the edge
  r = K.step(p, { ...p.tiles[0], x: 0 }, L, { unit: 4, limits: cl, overlaps: W.overlaps });
  assert.deepStrictEqual([r.ok, r.why], [false, 'edge']);
  r = K.step(p, { ...p.tiles[0], x: cols - 41 }, R, { unit: 4, resize: true, limits: cl, overlaps: W.overlaps });
  assert.deepStrictEqual([r.ok, r.cand.w], [true, 41]);                   // grows only to the page's edge
});

// ---------------------------------------------------------------- selection

check('Ctrl and an arrow pick the nearest tile that way', () => {
  const p = page();
  const t = (id) => p.tiles.find((x) => x.id === id);
  assert.strictEqual(K.neighbour(p, t('a'), R), 'b');
  assert.strictEqual(K.neighbour(p, t('b'), L), 'a');
  assert.strictEqual(K.neighbour(p, t('b'), R), 'c');
  assert.strictEqual(K.neighbour(p, t('b'), D), 'c');
  assert.strictEqual(K.neighbour(p, t('c'), U), 'b');
  assert.strictEqual(K.neighbour(p, t('a'), L), '');
  assert.strictEqual(K.neighbour(p, t('a'), U), '');
});

check('a tile straight ahead wins over a nearer one off to the side', () => {
  const p = { grid: { cols: 16, rows: 6 }, tiles: [
    { id: 'me', x: 0, y: 0, w: 2, h: 2 },
    { id: 'ahead', x: 8, y: 0, w: 2, h: 2 },
    { id: 'aside', x: 3, y: 4, w: 2, h: 2 },
  ] };
  assert.strictEqual(K.neighbour(p, p.tiles[0], R), 'ahead');
  assert.strictEqual(K.neighbour(p, p.tiles[0], D), 'aside');
});

check('with nothing selected the first tile in reading order is picked', () => {
  const p = page();
  p.tiles.reverse();
  assert.strictEqual(K.neighbour(p, null, R), 'a');
  assert.strictEqual(K.neighbour({ grid: { cols: 16, rows: 6 }, tiles: [] }, null, R), '');
});

check('every tile of a full page can be reached with Ctrl and the arrows', () => {
  const p = { grid: { cols: 16, rows: 6 }, tiles: [
    { id: 'clock', x: 0, y: 0, w: 4, h: 4 }, { id: 'cpu', x: 4, y: 0, w: 4, h: 2 }, { id: 'gpu', x: 8, y: 0, w: 4, h: 2 },
    { id: 'notes', x: 12, y: 0, w: 4, h: 6 }, { id: 'mem', x: 4, y: 2, w: 3, h: 2 }, { id: 'disk', x: 7, y: 2, w: 2, h: 2 },
    { id: 'net', x: 9, y: 2, w: 3, h: 2 }, { id: 'play', x: 0, y: 4, w: 7, h: 2 }, { id: 'power', x: 7, y: 4, w: 5, h: 2 },
  ] };
  const seen = new Set([K.neighbour(p, null, R)]);
  const queue = [...seen];
  while (queue.length) {
    const from = queue.pop();
    const t = p.tiles.find((x) => x.id === from);
    for (const d of [L, R, U, D]) { const id = K.neighbour(p, t, d); if (id && !seen.has(id)) { seen.add(id); queue.push(id); } }
  }
  assert.strictEqual(seen.size, p.tiles.length);
});

// -------------------------------------------------------------------- words

check('where a tile is, in words', () => {
  assert.strictEqual(K.place('Clock', { x: 0, y: 1, w: 4, h: 3 }, 0), 'Clock: column 1, row 2, 4 × 3 cells');
  assert.strictEqual(K.place('Clock', { x: 2, y: 3, w: 40, h: 20 }, 8), 'Clock: X 16, Y 24, 320 × 160 px');
});

check('every reason a key can be refused has words', () => {
  for (const why of ['edge', 'taken', 'min', 'max']) assert.ok(K.WHY[why] && /\.$/.test(K.WHY[why]), why);
});

console.log(`editor-keys: ${n} checks passed`);
