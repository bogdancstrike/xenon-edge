// SPDX-License-Identifier: GPL-3.0-or-later
// Arranging on the panel: where a dragged tile may land, and hidden tiles.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const ctx = { console, window: {}, document: undefined, setTimeout, clearTimeout };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['palette.js', 'widget-kit.js', 'stage.js']) vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
let n = 0;
const check = (name, fn) => { fn(); n++; };

const grid = () => ({ layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [
  { id: 'a', plugin: 'clock', x: 0, y: 0, w: 4, h: 3 },
  { id: 'b', plugin: 'cpu', x: 4, y: 0, w: 4, h: 3 },
  { id: 'c', plugin: 'gpu', x: 8, y: 0, w: 2, h: 3 },
  { id: 'd', plugin: 'memory', x: 0, y: 3, w: 6, h: 3, props: { _hidden: true } },
] });

check('a free spot is allowed', () => {
  const p = grid();
  const r = W.arrangeSpot(p, p.tiles[0], 10, 0);
  assert.deepStrictEqual([r.ok, r.cand.x, r.cand.y, r.swap], [true, 10, 0, undefined]);
});

check('the same place is no move', () => {
  const p = grid();
  const r = W.arrangeSpot(p, p.tiles[1], 4.3, 0.2);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.same, true);
});

check('a tile of the same size swaps', () => {
  const p = grid();
  const r = W.arrangeSpot(p, p.tiles[0], 4, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.swap, 'b');
});

check('a partial overlap or a different size is refused', () => {
  const p = grid();
  assert.strictEqual(W.arrangeSpot(p, p.tiles[0], 2, 0).ok, false);   // half on b
  assert.strictEqual(W.arrangeSpot(p, p.tiles[2], 4, 0).ok, false);   // c is 2 wide, b 4
});

check('a hidden tile keeps its place', () => {
  const p = grid();
  assert.strictEqual(W.arrangeSpot(p, p.tiles[0], 0, 3).ok, false);
});

check('the drop is kept on the page', () => {
  const p = grid();
  const r = W.arrangeSpot(p, p.tiles[2], 99, -5);
  assert.deepStrictEqual([r.cand.x, r.cand.y], [14, 0]);
  assert.strictEqual(r.ok, true);
});

check('canvas pages place freely', () => {
  const p = { layout: 'canvas', grid: { cols: 320, rows: 90 }, tiles: [
    { id: 'a', plugin: 'clock', x: 0, y: 0, w: 80, h: 45 }, { id: 'b', plugin: 'cpu', x: 80, y: 0, w: 80, h: 45 }] };
  const r = W.arrangeSpot(p, p.tiles[0], 40, 10);
  assert.deepStrictEqual([r.ok, r.cand.x, r.cand.y], [true, 40, 10]);
});

check('isHiddenTile', () => {
  assert.strictEqual(W.isHiddenTile({ props: { _hidden: true } }), true);
  assert.strictEqual(W.isHiddenTile({ props: { _hidden: 'yes' } }), false);
  assert.strictEqual(W.isHiddenTile({}), false);
});

console.log(`panel-arrange: ${n} checks passed`);
