// EdgeLine UI: where the dashboard goes on setups with and without an Edge.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Run with: npm test   (plain node, no framework)
'use strict';

const assert = require('assert');
const { choosePanel, areaRect, describeDisplays } = require('../panel-screen');

const disp = (id, x, y, w, h, extra = {}) => ({
  id, label: '', bounds: { x, y, width: w, height: h }, workArea: { x, y, width: w, height: h - (extra.bar || 0) },
  size: { width: w, height: h }, ...extra,
});
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok  ${name}`); };

// The owner's desk: a 49 inch main screen and the Edge under it.
const aorus = disp(33, 0, 0, 5120, 1440);
const edge = disp(35, 1538, 1440, 2048, 576);
// An ordinary desk: one 27 inch 16:9 monitor and a 1920x480 bar display.
const main = disp(1, 0, 0, 2560, 1440, { bar: 32 });
const bar = disp(2, 0, 1440, 1920, 480);

ok('automatic picks the Edge, whole screen', () => {
  const c = choosePanel([aorus, edge], 33, {});
  assert.strictEqual(c.display, edge);
  assert.ok(c.isEdge && c.area === 'full' && !c.chosen);
  assert.deepStrictEqual(c.rect, edge.bounds);
});

ok('automatic without an Edge: a 32:9 window centred on the main screen', () => {
  const c = choosePanel([main], 1, {});
  assert.strictEqual(c.display, main);
  assert.ok(!c.isEdge && c.area === 'window');
  assert.strictEqual(c.rect.width, 1600);
  assert.strictEqual(c.rect.height, 450);
  assert.strictEqual(c.rect.x, (2560 - 1600) / 2);
});

ok('a chosen bar display, whole screen', () => {
  const c = choosePanel([main, bar], 1, { screen: '2', area: 'full' });
  assert.strictEqual(c.display, bar);
  assert.ok(!c.isEdge && c.chosen);
  assert.deepStrictEqual(c.rect, bar.bounds);
});

ok('a strip at the bottom of a 16:9 monitor sits above the taskbar, 32:9 high', () => {
  const r = areaRect(main, 'bottom');
  assert.strictEqual(r.width, 2560);
  assert.strictEqual(r.height, 720);
  assert.strictEqual(r.y, 1440 - 32 - 720);
  const t = areaRect(main, 'top');
  assert.strictEqual(t.y, 0);
});

ok('a strip is never taller than the screen', () => {
  const r = areaRect(disp(9, 0, 0, 5120, 1000), 'bottom');
  assert.strictEqual(r.height, 1000);
});

ok('a saved window comes back where it was, unless it would be off screen', () => {
  const saved = { x: 300, y: 200, width: 1200, height: 340 };
  assert.deepStrictEqual(choosePanel([main], 1, { screen: '1', area: 'window', windowBounds: saved }).rect, saved);
  const lost = { x: 9000, y: 200, width: 1200, height: 340 };
  assert.notDeepStrictEqual(choosePanel([main], 1, { screen: '1', area: 'window', windowBounds: lost }).rect, lost);
});

ok('a chosen screen that was unplugged falls back to automatic; found again by label', () => {
  const c = choosePanel([aorus, edge], 33, { screen: '77', area: 'bottom' });
  assert.strictEqual(c.display, edge);
  assert.ok(!c.chosen);
  const named = { ...bar, id: 88, label: 'HDMI-1 bar' };
  const again = choosePanel([main, named], 1, { screen: '2', screenLabel: 'HDMI-1 bar', area: 'full' });
  assert.strictEqual(again.display, named);
});

ok('choosing the Edge in window mode keeps it marked as the Edge', () => {
  const c = choosePanel([aorus, edge], 33, { screen: '35', area: 'window' });
  assert.ok(c.isEdge && c.area === 'window');
});

ok('no displays at all: nothing', () => {
  assert.strictEqual(choosePanel([], null, {}), null);
});

ok('screens are described with sizes, the main one and the Edge marked', () => {
  const list = describeDisplays([aorus, edge], 33);
  assert.deepStrictEqual(list.map((d) => [d.id, d.primary, d.edge]), [['33', true, false], ['35', false, true]]);
  assert.strictEqual(list[1].width, 2048);
});

console.log(`panel-screen: ${n} checks passed`);
