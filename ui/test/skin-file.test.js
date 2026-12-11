// Xenon-Edge: .edgeskin export and import with corrections (M3 2.3).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
global.window = undefined;
globalThis.EdgeWidgets = globalThis.EdgeWidgets || {};
globalThis.EdgePalette = require('../renderer/palette');
require('../renderer/widget-kit.js');
require('../renderer/backgrounds.js');
require('../renderer/stage.js');
const SF = require('../renderer/skin-file.js');
const P = globalThis.EdgePalette;
const W = globalThis.EdgeWidgets;

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

t('a preset page exports its preset, seeds and look', () => {
  const page = { name: 'Gaming', skin: 'ocean', look: { card: 'glass', hue: 200, light: 60 }, bg: { id: 'aurora', speed: 1, dim: 20 } };
  const doc = SF.exportSkin(page);
  assert.strictEqual(doc.kind, 'xenon-edge-skin');
  assert.strictEqual(doc.preset, 'ocean');
  assert.strictEqual(doc.scheme, 'dark');
  assert.strictEqual(doc.look.card, 'glass');
  assert.strictEqual(doc.look.hue, 200);
  assert.deepStrictEqual(doc.background, { id: 'aurora', speed: 1, dim: 20 });
});

t('every skin round-trips with no corrections', () => {
  for (const sk of W.SKINS) {
    const page = { name: sk.label, skin: sk.id, colors: sk.id === 'custom' ? { bg: '#0B0D12', card: '#151922', text: '#E8EAED', accent: '#FF5B1E' } : undefined };
    const got = SF.importSkin(JSON.parse(JSON.stringify(SF.exportSkin(page))));
    assert.ok(got.ok, sk.id);
    assert.deepStrictEqual(got.report, [], `${sk.id}: ${got.report.join(' | ')}`);
    const back = SF.applySkinPatch({}, got.patch);
    assert.strictEqual(back.skin, sk.id === 'custom' ? 'custom' : sk.id);
  }
});

t('a custom file keeps its colours', () => {
  const got = SF.importSkin({ kind: 'xenon-edge-skin', version: 1, name: 'Mine', seeds: { bg: '#101020', surface: '#1a1a30', text: '#f0f0ff', accent: '#ff3399' } });
  assert.ok(got.ok);
  assert.deepStrictEqual(got.report, []);
  assert.strictEqual(got.patch.skin, 'custom');
  assert.strictEqual(got.patch.colors.accent, '#FF3399');
});

t('faint text and a lost accent are corrected and reported', () => {
  const got = SF.importSkin({ kind: 'xenon-edge-skin', version: 1, name: 'Murky', seeds: { bg: '#202020', surface: '#2a2a2a', text: '#444444', accent: '#303030' } });
  assert.ok(got.ok);
  assert.strictEqual(got.report.length, 2, got.report.join(' | '));
  assert.match(got.report[0], /^Text #444444 was hard to read/);
  assert.match(got.report[1], /^Accent #303030 was too close/);
  const c = got.patch.colors;
  assert.ok(P.contrast(c.text, c.card) >= 4.5 && P.contrast(c.text, c.bg) >= 4.5);
  assert.ok(P.contrast(c.accent, c.card) >= 3);
});

t('bad values fall back with a line each', () => {
  const got = SF.importSkin({
    kind: 'xenon-edge-skin', version: 1, name: 'Broken', preset: 'nope',
    seeds: { bg: '#000', surface: 'blue', text: '#FFFFFF' },
    look: { card: 'chrome', corners: 'sharp', font: 'comic', text: 300, hue: 'red' },
    background: { id: 'no-such-bg', speed: 1 },
  });
  assert.ok(got.ok);
  const all = got.report.join('\n');
  assert.match(all, /Built-in skin "nope"/);
  assert.match(all, /Cards colour "blue" is not a colour/);
  assert.match(all, /Accent colour missing/);
  assert.match(all, /Card "chrome" is not an option/);
  assert.match(all, /Font "comic" is not an option/);
  assert.match(all, /Text size 300%/);
  assert.match(all, /Accent hue "red"/);
  assert.match(all, /Background "no-such-bg"/);
  assert.strictEqual(got.patch.colors.bg, '#000000');
  assert.strictEqual(got.patch.look.corners, 'sharp');
  assert.strictEqual(got.patch.look.text, 130);
  assert.strictEqual(got.patch.bg, null);
});

t('not a skin is refused', () => {
  assert.strictEqual(SF.importSkin(null).ok, false);
  assert.strictEqual(SF.importSkin([1]).ok, false);
  assert.strictEqual(SF.importSkin({ kind: 'xenon-edge-settings' }).ok, false);
  assert.strictEqual(SF.importSkin({ kind: 'xenon-edge-skin', seeds: { bg: 'x' } }).ok, false);
});

t('import onto a page replaces its look and drops the old background', () => {
  const page = { id: 'p', name: 'P', skin: 'custom', colors: { bg: '#111111' }, bg: { id: 'aurora', speed: 1, dim: 0 }, tiles: [1] };
  const got = SF.importSkin({ kind: 'xenon-edge-skin', version: 1, name: 'Day', preset: 'daylight', background: null });
  SF.applySkinPatch(page, got.patch);
  assert.strictEqual(page.skin, 'daylight');
  assert.ok(!('colors' in page) && !('bg' in page));
  assert.deepStrictEqual(page.tiles, [1]);
});

console.log(`skin-file: ${n} checks passed`);
