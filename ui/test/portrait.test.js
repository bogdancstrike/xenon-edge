'use strict';
// Portrait: every template, turned, keeps all its widgets on a tall panel
// without overlaps, in reading order, using most of the panel; a page's own
// portrait places win; the editor's write-back keeps settings and order.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console, Date, Math, Intl, setTimeout, clearTimeout };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['palette.js', 'widget-kit.js', 'widgets-time.js', 'widgets-system.js', 'widgets-more.js', 'widgets-launcher.js', 'widgets-plus.js', 'widgets-fun.js', 'widgets-desktop.js', 'widgets-activity.js', 'stage.js', 'profile-presets.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;
let n = 0;
const t = (name, fn) => { fn(); n++; };

const inside = (v, tile) => tile.x >= 0 && tile.y >= 0 && tile.x + tile.w <= v.grid.cols && tile.y + tile.h <= v.grid.rows;

t('every template turns without losing or overlapping widgets', () => {
  for (const tpl of W.TEMPLATES) {
    const page = W.pageFromTemplate(tpl, []);
    const v = W.portraitView(page);
    assert.ok(v._portrait, tpl.id);
    assert.deepStrictEqual([v.grid.cols, v.grid.rows], W.isCanvas(page) ? [90, 320] : [page.grid.rows, page.grid.cols], `${tpl.id}: grid`);
    assert.strictEqual(v.hidden.length, 0, `${tpl.id}: hidden ${v.hidden.join(',')}`);
    assert.strictEqual(v.tiles.length, page.tiles.length, `${tpl.id}: count`);
    for (const x of v.tiles) assert.ok(inside(v, x), `${tpl.id}/${x.id}: outside`);
    if (!W.isCanvas(page)) {
      const used = new Set();
      for (const x of v.tiles) for (let yy = x.y; yy < x.y + x.h; yy++) for (let xx = x.x; xx < x.x + x.w; xx++) {
        assert.ok(!used.has(`${xx},${yy}`), `${tpl.id}/${x.id}: overlaps`);
        used.add(`${xx},${yy}`);
      }
      // A turned page should still fill most of the panel.
      assert.ok(used.size >= 0.55 * v.grid.cols * v.grid.rows, `${tpl.id}: only ${used.size} of ${v.grid.cols * v.grid.rows} cells used`);
    }
    // Tiles keep the page's order (the layer order on a canvas).
    assert.deepStrictEqual(v.tiles.map((x) => x.id), page.tiles.map((x) => x.id), `${tpl.id}: order`);
  }
});

t('reading order: what was left comes first, top of the panel', () => {
  const page = { id: 'p', name: 'P', layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [
    { id: 'right', plugin: 'clock', x: 8, y: 0, w: 8, h: 6, props: {} },
    { id: 'left', plugin: 'clock', x: 0, y: 0, w: 8, h: 6, props: {} },
  ] };
  const v = W.portraitView(page);
  const by = Object.fromEntries(v.tiles.map((x) => [x.id, x]));
  assert.ok(by.left.y < by.right.y, 'left tile above');
  assert.strictEqual(by.left.w, 6, 'full width');
  assert.strictEqual(by.right.w, 6, 'full width');
  // Two half-panel tiles share the tall panel about evenly.
  assert.ok(Math.abs(by.left.h - by.right.h) <= 1 && by.left.h + by.right.h >= 14, `${by.left.h}+${by.right.h}`);
});

t('widgets are told the landscape cells their portrait size equals', () => {
  const page = { id: 'p', name: 'P', layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [{ id: 'a', plugin: 'clock', x: 0, y: 0, w: 16, h: 6, props: {} }] };
  const v = W.portraitView(page);
  const info = W.tileInfo(v.tiles[0], v);
  assert.ok(info.portrait && info.px.width < info.px.height, 'tall');
  assert.ok(info.w >= 4 && info.w <= 5 && info.h >= 20, `${info.w}x${info.h}`);
  // Landscape tiles are told their own cells.
  const li = W.tileInfo(page.tiles[0], page);
  assert.ok(li.w === 16 && li.h === 6);
});

t('own portrait places win; tiles they do not mention are placed', () => {
  const page = { id: 'p', name: 'P', layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [
    { id: 'a', plugin: 'clock', x: 0, y: 0, w: 4, h: 2, props: {} },
    { id: 'b', plugin: 'clock', x: 4, y: 0, w: 4, h: 2, props: {} },
  ], portrait: { grid: { cols: 6, rows: 16 }, tiles: { b: { x: 0, y: 10, w: 6, h: 4 } } } };
  const v = W.portraitView(page);
  const b = v.tiles.find((x) => x.id === 'b');
  assert.deepStrictEqual([b.x, b.y, b.w, b.h], [0, 10, 6, 4]);
  const a = v.tiles.find((x) => x.id === 'a');
  assert.ok(a && (a.y + a.h <= 10 || a.y >= 14), 'a placed clear of b');
  // A stale portrait grid (the landscape grid changed) is ignored.
  const stale = { ...page, grid: { cols: 12, rows: 6 }, portrait: { grid: { cols: 6, rows: 16 }, tiles: page.portrait.tiles } };
  assert.strictEqual(W.portraitView(stale).grid.rows, 12);
});

t('write-back keeps settings and adds a landscape place for new tiles', () => {
  const page = { id: 'p', name: 'P', layout: 'grid', grid: { cols: 16, rows: 6 }, tiles: [
    { id: 'a', plugin: 'clock', x: 0, y: 0, w: 4, h: 2, props: { s: 1 } },
  ] };
  const v = W.portraitView(page);
  Object.assign(v.tiles[0], { x: 0, y: 3, w: 6, h: 3, props: { s: 2 } });
  v.tiles.push({ id: 'n', plugin: 'clock', x: 0, y: 8, w: 6, h: 3, props: {} });
  assert.ok(W.writePortrait(page, v));
  assert.strictEqual(page.tiles.length, 2);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.tiles[0])), { id: 'a', plugin: 'clock', x: 0, y: 0, w: 4, h: 2, props: { s: 2 } });
  const nl = page.tiles[1];
  assert.ok(nl.x >= 0 && nl.x + nl.w <= 16 && !(nl.x < 4 && nl.y < 2), 'new tile has its own landscape place');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(page.portrait.tiles.a)), { x: 0, y: 3, w: v.tiles[0].w, h: v.tiles[0].h });
  // The next view uses those places.
  const v2 = W.portraitView(page);
  assert.strictEqual(v2.tiles.find((x) => x.id === 'a').y, 3);
  // Removing in the portrait view removes the tile.
  v2.tiles = v2.tiles.filter((x) => x.id !== 'n');
  assert.ok(W.writePortrait(page, v2));
  assert.deepStrictEqual([...page.tiles.map((x) => x.id)], ['a']);
});

t('a tile with its own colours renders (personalise has its colour check)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'stage.js'), 'utf8');
  assert.ok(/const HEX = \/\^#/.test(src), 'stage.js defines HEX itself');
});

console.log(`portrait: ${n} passed`);
