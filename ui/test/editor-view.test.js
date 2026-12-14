// SPDX-License-Identifier: GPL-3.0-or-later
// The Dashboard editor's view: remembered choices, zoom steps, where a zoom
// scrolls to, the settings panel's width, and which cell is under a pointer
// at any zoom.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', 'renderer');
const read = (f) => fs.readFileSync(path.join(RENDERER, f), 'utf8');

// A window with a localStorage holding `stored`, and the files loaded into it.
function load(stored, files = ['editor-view.js']) {
  const data = new Map(stored === undefined ? [] : [['edgeline.editor', stored]]);
  const ctx = { console, document: undefined, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) } };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return { ctx, data, V: ctx.EditorView };
}
let n = 0;
const check = (name, fn) => { fn(); n++; };
const plain = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------- remembered choices

check('nothing stored: fit, the usual width, snap and guides as before', () => {
  const { V } = load();
  assert.deepStrictEqual(plain(V.prefs), { snap: 2, guides: true, zoom: 1, inspW: 320 });
});

check('what was stored comes back', () => {
  const { V } = load(JSON.stringify({ snap: 4, guides: false, zoom: 1.5, inspW: 400, stripCollapsed: true }));
  assert.deepStrictEqual(plain(V.prefs), { snap: 4, guides: false, zoom: 1.5, inspW: 400, stripCollapsed: true });
});

check('a change is written under the key the editor always used, and read back', () => {
  const a = load();
  a.V.prefs.zoom = 2; a.V.prefs.inspW = 444; a.V.prefs.stripCollapsed = true;
  assert.strictEqual(a.V.save(), true);
  const b = load(a.data.get('edgeline.editor'));
  assert.deepStrictEqual([b.V.prefs.zoom, b.V.prefs.inspW, b.V.prefs.stripCollapsed], [2, 444, true]);
});

check('rubbish in storage is made safe', () => {
  for (const raw of ['not json', '[]', 'null', '"x"', JSON.stringify({ zoom: 'big', inspW: -5, snap: 3, stripCollapsed: 'yes' })]) {
    const { V } = load(raw);
    assert.deepStrictEqual(plain(V.prefs), { snap: 2, guides: true, zoom: 1, inspW: 320 }, raw);
  }
  const { V } = load(JSON.stringify({ zoom: 99, inspW: 5000 }));
  assert.deepStrictEqual([V.prefs.zoom, V.prefs.inspW], [3, 560]);
  assert.strictEqual(load(JSON.stringify({ inspW: 10 })).V.prefs.inspW, 260);
});

check('the older preview size becomes a zoom below fit', () => {
  assert.strictEqual(load(JSON.stringify({ stageScale: 0.5 })).V.prefs.zoom, 0.5);
  assert.strictEqual(load(JSON.stringify({ stageScale: 0.75 })).V.prefs.zoom, 0.75);
  assert.strictEqual(load(JSON.stringify({ stageScale: 1 })).V.prefs.zoom, 1);
  assert.strictEqual(load(JSON.stringify({ stageScale: 0.35 })).V.prefs.zoom, 0.5);
  // a zoom chosen since then wins, and the old key is not carried along
  const { V } = load(JSON.stringify({ stageScale: 0.5, zoom: 2 }));
  assert.strictEqual(V.prefs.zoom, 2);
  assert.ok(!('stageScale' in V.prefs));
});

check('no storage at all (a private window) still works', () => {
  const ctx = { console };
  ctx.window = ctx;
  Object.defineProperty(ctx, 'localStorage', { get() { throw new Error('denied'); } });
  vm.createContext(ctx);
  vm.runInContext(read('editor-view.js'), ctx);
  assert.strictEqual(ctx.EditorView.prefs.zoom, 1);
  assert.strictEqual(ctx.EditorView.save(), false);
});

check('the strip: the choice wins; with none, folded only in a short window', () => {
  const { V } = load();
  assert.strictEqual(V.stripCollapsed({}, 620), true);
  assert.strictEqual(V.stripCollapsed({}, 800), false);
  assert.strictEqual(V.stripCollapsed({ stripCollapsed: false }, 620), false);
  assert.strictEqual(V.stripCollapsed({ stripCollapsed: true }, 1200), true);
  assert.strictEqual(V.stripCollapsed({}, undefined), false);
});

// ------------------------------------------------------------------- zoom

const { V, ctx } = load(undefined, ['palette.js', 'widget-kit.js', 'stage.js', 'editor-view.js']);
const W = ctx.EdgeWidgets;

check('zoom steps walk the stops and stop at the ends', () => {
  assert.deepStrictEqual(plain(V.ZOOMS), [0.5, 0.75, 1, 1.25, 1.5, 2, 3]);
  let z = 0.5; const up = [];
  for (let i = 0; i < 8; i++) { z = V.zoomStep(z, 1); up.push(z); }
  assert.deepStrictEqual(up, [0.75, 1, 1.25, 1.5, 2, 3, 3, 3]);
  const down = [];
  for (let i = 0; i < 8; i++) { z = V.zoomStep(z, -1); down.push(z); }
  assert.deepStrictEqual(down, [2, 1.5, 1.25, 1, 0.75, 0.5, 0.5, 0.5]);
  // from a value between two stops
  assert.strictEqual(V.zoomStep(1.3, 1), 1.5);
  assert.strictEqual(V.zoomStep(1.3, -1), 1.25);
  assert.strictEqual(V.zoomStep('junk', 1), 1.25);
});

check('zoom labels: Fit at 1, a percentage elsewhere', () => {
  assert.strictEqual(V.zoomLabel(1), 'Fit');
  assert.strictEqual(V.zoomLabel(1.5), '150 %');
  assert.strictEqual(V.zoomLabel(0.75), '75 %');
  assert.strictEqual(V.zoomLabel(undefined), 'Fit');
});

check('a zoom keeps the point under the pointer on the same spot of the page', () => {
  // 600 wide at fit, the pointer 400 from the left edge of a 600 window
  for (const [size, next, scroll, at] of [[600, 900, 0, 400], [900, 1200, 150, 100], [1200, 900, 300, 500], [900, 1800, 37, 0], [900, 1800, 100, 600]]) {
    const view = 600;
    const out = V.zoomScroll({ scroll, size, next, view, at });
    const before = (scroll + at) / size;
    const after = (out + at) / next;
    assert.ok(Math.abs(before - after) <= 1 / next, `${size}->${next}: ${before} became ${after}`);
  }
});

check('with no pointer the middle stays in the middle', () => {
  const out = V.zoomScroll({ scroll: 0, size: 600, next: 1200, view: 600 });
  assert.strictEqual(out, 300);
  assert.strictEqual((out + 300) / 1200, 0.5);
});

check('a zoom never scrolls past either end, and a page that fits does not scroll', () => {
  assert.strictEqual(V.zoomScroll({ scroll: 0, size: 600, next: 900, view: 600, at: 0 }), 0);
  assert.strictEqual(V.zoomScroll({ scroll: 300, size: 900, next: 1200, view: 600, at: 600 }), 600);
  assert.strictEqual(V.zoomScroll({ scroll: 300, size: 1200, next: 600, view: 600, at: 300 }), 0);
  assert.strictEqual(V.zoomScroll({ scroll: 300, size: 1200, next: 450, view: 600, at: 300 }), 0);
  assert.strictEqual(V.zoomScroll({ scroll: 0, size: 0, next: 600, view: 600 }), 0);
});

// ------------------------------------------------------------ settings panel

check('the settings panel keeps to its limits', () => {
  assert.strictEqual(V.inspectorWidth(100), 260);
  assert.strictEqual(V.inspectorWidth(9999), 560);
  assert.strictEqual(V.inspectorWidth(333.4), 333);
  assert.strictEqual(V.inspectorWidth('x'), 320);
});

check('and to what the row can spare: two fifths at most, the preview never under 340', () => {
  // 1022 is the row of a 1280 window: 40 % less the divider
  assert.strictEqual(V.inspectorWidth(560, 1022), 397);
  assert.strictEqual(V.inspectorWidth(320, 1022), 320);
  // 682 is the row of the smallest window (940): the panel is at its narrowest
  assert.strictEqual(V.inspectorWidth(320, 682), 261);
  assert.ok(682 - V.inspectorWidth(560, 682) - V.INSP.grip >= V.INSP.canvasMin);
  // narrower still: the panel's own minimum wins
  assert.strictEqual(V.inspectorWidth(320, 500), 260);
});

// ----------------------------------------------------------------- geometry

const grid = { layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [] };
const canvas = { layout: 'canvas', grid: { cols: W.CANVAS.cols, rows: W.CANVAS.rows }, tiles: [] };

check('a pointer is measured from the overlay box, which holds scroll and zoom', () => {
  assert.deepStrictEqual(plain(V.localPoint(500, 300, { left: 120, top: 80 })), { px: 380, py: 220 });
  // the preview scrolled 200 to the left: its box starts 200 further left
  assert.deepStrictEqual(plain(V.localPoint(500, 300, { left: -80, top: 80 })), { px: 580, py: 220 });
});

check('the middle of every cell maps back to that cell, at every zoom', () => {
  for (const page of [grid, { ...grid, grid: { cols: 8, rows: 4 } }, canvas]) {
    for (const zoom of V.ZOOMS) {
      const g = V.geom(W, page, 688 * zoom);
      const step = page === canvas ? 37 : 1;
      for (let y = 0; y < g.rows; y += step) for (let x = 0; x < g.cols; x += step) {
        const r = g.rect(x, y, 1, 1);
        assert.deepStrictEqual(plain(g.cellAt(r.left + r.width / 2, r.top + r.height / 2)), { x, y }, `zoom ${zoom} cell ${x},${y}`);
      }
    }
  }
});

check('the same spot of the page is the same cell at fit and at 150 %', () => {
  const fit = V.geom(W, grid, 688);
  const big = V.geom(W, grid, 688 * 1.5);
  for (const [fx, fy] of [[0.03, 0.1], [0.31, 0.52], [0.5, 0.5], [0.77, 0.93], [0.99, 0.02]]) {
    const a = fit.cellAt(688 * fx, (688 * 720 / 2560) * fy);
    const b = big.cellAt(688 * 1.5 * fx, (688 * 1.5 * 720 / 2560) * fy);
    assert.deepStrictEqual(plain(a), plain(b));
  }
  assert.strictEqual(big.k / fit.k, 1.5);
});

check('a drag of two cells is two cells whatever the zoom', () => {
  for (const zoom of [1, 1.5, 3]) {
    const g = V.geom(W, grid, 688 * zoom);
    const from = g.rect(0, 0, 2, 2);
    const pitch = g.rect(1, 1, 1, 1).left - g.rect(0, 0, 1, 1).left;
    const pitchY = g.rect(1, 1, 1, 1).top - g.rect(0, 0, 1, 1).top;
    const grab = g.cellAt(from.left + from.width / 2, from.top + from.height / 2);
    const drop = g.cellAt(from.left + from.width / 2 + 2 * pitch, from.top + from.height / 2 + 2 * pitchY);
    assert.deepStrictEqual([drop.x - grab.x, drop.y - grab.y], [2, 2], `zoom ${zoom}`);
  }
});

check('a point past the edge gives a cell past the edge, for the caller to clamp', () => {
  const g = V.geom(W, grid, 688);
  assert.ok(g.cellAt(-40, -40).x < 0 && g.cellAt(-40, -40).y < 0);
  assert.ok(g.cellAt(900, 300).x >= 16 && g.cellAt(900, 300).y >= 6);
});

console.log(`editor-view: ${n} checks passed`);
