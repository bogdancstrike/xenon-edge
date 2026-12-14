// Xenon-Edge: a tile, full screen (the layout, the filters, the page drawn).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The parts of panel-focus.js that are arithmetic: where the focused tile
// goes and how much it is magnified, which of a widget's settings become
// filters and how they are made to fit the rail, and the page the dashboard
// is given to draw. The view itself is checked on every widget by
// tools/widget-audit/focus.js.
'use strict';

const assert = require('assert');
global.window = undefined;
globalThis.EdgeWidgets = globalThis.EdgeWidgets || {};
require('../renderer/widget-kit.js');
require('../renderer/backgrounds.js');
require('../renderer/stage.js');
require('../renderer/panel-focus.js');
const W = globalThis.EdgeWidgets;

let n = 0;
const ok = (name, f) => { f(); n += 1; console.log(`ok ${n} - ${name}`); };
const def = (id, size, props) => { W.registry[id] = { id, name: id, size, props: props || [], render() {} }; return id; };
const grid = (tiles, g) => ({ id: 'p', name: 'Page', layout: 'grid', grid: g || { cols: 16, rows: 6 }, tiles });
const inside = (r, box) => r.left >= box.left - 0.5 && r.top >= box.top - 0.5 && r.left + r.width <= box.left + box.width + 0.5 && r.top + r.height <= box.top + box.height + 0.5;

def('t-wide', { min: [2, 1], def: [4, 2], max: [16, 6] });
def('t-small', { min: [1, 1], def: [3, 2], max: [6, 4] });
def('t-tall', { min: [2, 2], def: [3, 3], max: [4, 6] });
def('t-one', { min: [1, 1], def: [2, 1], max: [2, 1] });

ok('a widget that can fill the page fills the room beside the rail, unmagnified', () => {
  const page = grid([{ id: 'a', plugin: 't-wide', x: 3, y: 1, w: 4, h: 2 }]);
  const L = W.focusLayout(page, page.tiles[0]);
  assert.strictEqual(L.h, 6);
  assert.strictEqual(L.scale, 1);
  assert.ok(L.w >= 13 && L.w < 16, `${L.w} cells wide: the rail keeps its columns`);
  assert.ok(inside(L.rect, L.box));
  // The rail is beside the tile, not over it.
  assert.ok(L.rect.left + L.rect.width <= L.rail.left);
});

ok('a small widget is drawn at a size it supports and magnified, never past twice', () => {
  const page = grid([{ id: 'a', plugin: 't-small', x: 0, y: 0, w: 3, h: 2 }]);
  const L = W.focusLayout(page, page.tiles[0]);
  assert.ok(L.w <= 6 && L.h <= 4, `${L.w}x${L.h} is within its largest size`);
  assert.ok(L.w >= 3 && L.h >= 2, 'and not below the size it was designed at');
  assert.ok(L.scale > 1 && L.scale <= 2, `magnified ${L.scale}`);
  assert.ok(inside(L.rect, L.box));
  // It covers a good part of the room.
  assert.ok(L.rect.width * L.rect.height > 0.45 * L.box.width * L.box.height);
});

ok('the tile is centred in its room and the numbers agree with each other', () => {
  for (const id of ['t-wide', 't-small', 't-tall', 't-one']) {
    const page = grid([{ id: 'a', plugin: id, x: 5, y: 2, w: 2, h: 1 }]);
    const L = W.focusLayout(page, page.tiles[0]);
    assert.ok(inside(L.rect, L.box), `${id} stays in its room`);
    assert.ok(Math.abs((L.rect.left - L.box.left) - (L.box.left + L.box.width - L.rect.left - L.rect.width)) < 1, `${id} centred across`);
    assert.ok(Math.abs((L.rect.top - L.box.top) - (L.box.top + L.box.height - L.rect.top - L.rect.height)) < 1, `${id} centred down`);
    assert.ok(Math.abs(L.nat.width * L.scale - L.rect.width) < 0.01);
    assert.ok(Math.abs(L.nat.left + L.dx - L.rect.left) < 0.01);
    assert.ok(L.scale <= 2);
  }
});

ok('portrait puts the rail under the tile', () => {
  const land = grid([{ id: 'a', plugin: 't-wide', x: 0, y: 0, w: 4, h: 2 }]);
  const page = W.portraitView(land);
  const L = W.focusLayout(page, page.tiles[0]);
  assert.strictEqual(L.portrait, true);
  assert.ok(L.rail.top > L.rect.top + L.rect.height - 0.5, 'rail below the tile');
  assert.ok(inside(L.rect, L.box));
  assert.ok(L.box.width <= 720 && L.rail.top + L.rail.height <= 2560);
});

ok('a free-layout page and a finer grid work the same way', () => {
  const canvas = { id: 'c', name: 'Canvas', layout: 'canvas', grid: { cols: W.CANVAS.cols, rows: W.CANVAS.rows }, tiles: [{ id: 'a', plugin: 't-small', x: 10, y: 10, w: 40, h: 20 }] };
  const Lc = W.focusLayout(canvas, canvas.tiles[0]);
  assert.ok(inside(Lc.rect, Lc.box) && Lc.scale <= 2 && Lc.w >= 1 && Lc.h >= 1);
  const fine = grid([{ id: 'a', plugin: 't-wide', x: 0, y: 0, w: 8, h: 4 }], { cols: 32, rows: 12 });
  const Lf = W.focusLayout(fine, fine.tiles[0]);
  assert.ok(inside(Lf.rect, Lf.box) && Lf.scale <= 2);
});

const P = [
  { key: 'face', label: 'Face', type: 'select', default: 'a', options: [['a', 'Plain'], ['b', 'Flip'], ['c', 'Word']] },
  { key: 'label', label: 'Label', type: 'text', default: '' },
  { key: 'big', label: 'Big', type: 'bool', default: false },
  { key: 'zone', label: 'Zone', type: 'select', default: 'x', options: [['x', 'One'], ['y', 'Two'], ['z', 'Three'], ['q', 'Four'], ['r', 'Five']] },
  { key: 'only', label: 'Only with Flip', type: 'select', default: '1', options: [['1', 'A'], ['2', 'B']], when: { key: 'face', is: 'b' } },
  { key: 'lone', label: 'One choice', type: 'select', default: '1', options: [['1', 'A']] },
];
def('t-props', { min: [1, 1], def: [3, 2], max: [6, 4] }, P);

ok('filters are the widget\'s "pick one" settings that apply right now', () => {
  const f = W.focusFilters(W.registry['t-props'], {});
  assert.deepStrictEqual(f.map((x) => x.key), ['face', 'zone']);   // text, switches, hidden and one-choice settings are not filters
  assert.strictEqual(f[0].value, 'a');
  assert.strictEqual(f[0].stepper, false);
  assert.strictEqual(f[1].stepper, true, 'five choices become a stepper');
  const g = W.focusFilters(W.registry['t-props'], { face: 'b' });
  assert.deepStrictEqual(g.map((x) => x.key), ['face', 'zone', 'only'], 'a setting that depends on another appears with it');
  assert.strictEqual(g[0].value, 'b');
});

ok('never more than four filters, and a value the widget does not know falls back to its first', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, label: `K${i}`, type: 'select', default: 'a', options: [['a', 'A'], ['b', 'B']] }));
  def('t-many', { min: [1, 1], def: [3, 2], max: [6, 4] }, many);
  assert.strictEqual(W.focusFilters(W.registry['t-many'], {}).length, 4);
  assert.strictEqual(W.focusFilters(W.registry['t-many'], { k0: 'nonsense' })[0].value, 'a');
});

ok('filters are made to fit the rail: the tallest group gives way first', () => {
  const long = (k, count) => ({ key: k, label: k, value: 0, stepper: false, options: Array.from({ length: count }, (_, i) => ({ value: i, label: `A rather long choice ${i}` })) });
  const short = (k) => ({ key: k, label: k, value: 0, stepper: false, options: [{ value: 0, label: 'On' }, { value: 1, label: 'Off' }] });
  const roomy = W.focusFit([short('a'), short('b')], 484, false);
  assert.ok(roomy.every((f) => !f.stepper), 'nothing changes when there is room');
  const tight = W.focusFit([long('a', 4), long('b', 4), short('c'), short('d')], 484, false);
  assert.ok(tight.find((f) => f.key === 'a').stepper || tight.find((f) => f.key === 'b').stepper, 'a tall group became a stepper');
  assert.ok(!tight.find((f) => f.key === 'c').stepper, 'the short ones stay as chips');
  const height = (f) => (f.stepper ? 73 : 23 + 56 * (f.one ? f.options.length : Math.ceil(f.options.length / 2)) - 6);
  assert.ok(tight.reduce((s, f) => s + height(f), 0) + 14 * 3 <= 484, 'and now it fits');
  assert.ok(W.focusFit([short('a'), long('b', 3)], 484, true).every((f) => f.stepper), 'a portrait rail is a strip: steppers only');
});

ok('on/off settings become switches, and the rail plans room for both kinds', () => {
  const sw = W.focusSwitches(W.registry['t-props'], {});
  assert.deepStrictEqual(sw, [{ key: 'big', label: 'Big', value: false }], 'text and pick-one settings are not switches');
  assert.strictEqual(W.focusSwitches(W.registry['t-props'], { big: true })[0].value, true);
  def('t-bools', { min: [1, 1], def: [3, 2], max: [6, 4] }, [
    { key: 'style', label: 'Style', type: 'select', default: 'a', options: [['a', 'A rather long first choice'], ['b', 'A rather long second choice'], ['c', 'A third'], ['d', 'A fourth']] },
    ...Array.from({ length: 8 }, (_, i) => ({ key: `s${i}`, label: `Switch ${i}`, type: 'bool', default: i % 2 === 0 })),
    { key: '_hidden', label: 'Private', type: 'bool', default: false },
    { key: 'demo', label: 'Sample data', type: 'bool', default: false },
    { key: 'dep', label: 'Only with B', type: 'bool', default: false, when: { key: 'style', is: 'b' } },
  ]);
  const d = W.registry['t-bools'];
  assert.strictEqual(W.focusSwitches(d, {}).length, 8, 'private, sample-data and not-applying switches are left out');
  assert.strictEqual(W.focusSwitches(d, { style: 'b' }).length, 9);
  const roomy = W.focusPlan(d, {}, 484, false);
  assert.strictEqual(roomy.filters.length, 1);
  assert.ok(roomy.switches.length >= 2 && roomy.switches.length <= 6, `${roomy.switches.length} switches`);
  // Everything planned fits the room: the filter group, a gap, the label and the switches.
  const fh = (f) => (f.stepper ? 73 : 23 + 56 * (f.one ? f.options.length : Math.ceil(f.options.length / 2)) - 6);
  assert.ok(fh(roomy.filters[0]) + 14 + 23 - 6 + 54 * roomy.switches.length <= 484);
  // A tight rail turns the chips into a stepper so that two switches still show.
  const tight = W.focusPlan(d, {}, 240, false);
  assert.strictEqual(tight.filters[0].stepper, true);
  assert.ok(tight.switches.length >= 2);
  assert.ok(73 + 14 + 23 - 6 + 54 * tight.switches.length <= 240);
  // Upright: three switches to a row.
  const up = W.focusPlan(d, {}, 228, true);
  assert.ok(up.filters.every((f) => f.stepper));
  assert.strictEqual(up.switches.length % 3, 0);
  assert.ok(up.switches.length >= 3);
  // A widget with no settings at all plans an empty rail, not an error.
  assert.deepStrictEqual(W.focusPlan(W.registry['t-wide'], {}, 484, false), { filters: [], switches: [] });
});

ok('the page drawn is the same page with that one tile moved, resized and filtered', () => {
  const page = grid([
    { id: 'a', plugin: 't-props', x: 2, y: 1, w: 3, h: 2, props: { label: 'Mine', face: 'a' } },
    { id: 'b', plugin: 't-wide', x: 6, y: 0, w: 4, h: 2 },
  ]);
  const view = W.focusPage(page, { tileId: 'a', over: { face: 'c' } });
  assert.notStrictEqual(view, page);
  assert.strictEqual(view.tiles.length, 2, 'the other tiles stay on the page (their frames and state are kept)');
  assert.strictEqual(view.tiles[1], page.tiles[1], 'untouched');
  const t = view.tiles[0];
  assert.deepStrictEqual([t.x, t.y], [0, 0]);
  assert.deepStrictEqual([t.w, t.h], [view._focus.layout.w, view._focus.layout.h]);
  assert.deepStrictEqual(t.props, { label: 'Mine', face: 'c' });
  // Nothing is written back: the page as set up is unchanged.
  assert.deepStrictEqual(page.tiles[0], { id: 'a', plugin: 't-props', x: 2, y: 1, w: 3, h: 2, props: { label: 'Mine', face: 'a' } });
  assert.strictEqual(W.focusPage(page, { tileId: 'gone', over: {} }), page, 'a tile that is not there changes nothing');
  assert.strictEqual(W.focusPage(page, null), page);
});

console.log(`panel-focus: ${n} checks passed`);
