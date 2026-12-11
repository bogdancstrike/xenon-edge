// Xenon-Edge: the palette engine and the skin contrast gate (AC-3.1).
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const P = require('../renderer/palette');
global.window = undefined;
globalThis.EdgeWidgets = globalThis.EdgeWidgets || {};
require('../renderer/widget-kit.js');
require('../renderer/backgrounds.js');
require('../renderer/stage.js');
const W = globalThis.EdgeWidgets;

let n = 0;
const t = (name, fn) => { fn(); n++; };

t('contrast is WCAG', () => {
  assert.strictEqual(P.contrast('#FFFFFF', '#000000').toFixed(1), '21.0');
  assert.strictEqual(P.contrast('#777777', '#777777'), 1);
});
t('OKLab round trip', () => {
  for (const hex of ['#FF5B1E', '#07080A', '#E8EAED', '#2563EB']) assert.strictEqual(P.rgbToHex(P.oklabToRgb(P.rgbToOklab(P.hexToRgb(hex)))), hex);
});
t('mix ends at its inputs', () => {
  assert.strictEqual(P.mix('#101216', '#E8EAED', 0), '#101216');
  assert.strictEqual(P.mix('#101216', '#E8EAED', 1), '#E8EAED');
});
t('derived tokens always pass, even from poor seeds', () => {
  for (const seeds of [{}, { bg: '#333333', card: '#3A3A3A', text: '#555555', accent: '#404040' },
    { bg: '#FFFFFF', card: '#FAFAFA', text: '#DDDDDD', accent: '#FFFF00' }]) {
    assert.deepStrictEqual(P.validateTokens(P.deriveTokens(seeds)), []);
  }
});

// Hand-tuned skins: their token blocks in dashboard.css.
const css = fs.readFileSync(path.join(__dirname, '../renderer/dashboard.css'), 'utf8');
function cssTokens(id) {
  const m = new RegExp(`:root\\[data-theme="${id}"\\]\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) return null;
  const out = {};
  for (const d of m[1].matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  return out;
}
// Midnight is deliberately dim for a dark room: body text and the accent
// pass at the large-text level (3:1), which is all its template uses, but its
// secondary labels stay dimmer than that on purpose. Raising them to 3:1 makes
// them the same colour as the body text. The one named exception.
const LARGE_ONLY = { midnight: 3 / 4.5 };
const DIM_ROLES = { midnight: ['--text2', '--kicker'] };

t('every bundled skin passes the contrast gate', () => {
  const fails = [];
  for (const sk of W.SKINS) {
    if (sk.id === 'custom') continue;
    const tokens = sk.seeded ? P.deriveTokens(sk) : cssTokens(sk.id);
    assert.ok(tokens, `no tokens for ${sk.id}`);
    for (const f of P.validateTokens(tokens, LARGE_ONLY[sk.id] || 1)) {
      if ((DIM_ROLES[sk.id] || []).some((r) => f.startsWith(`${r} on`))) continue;
      fails.push(`${sk.id}: ${f}`);
    }
  }
  assert.deepStrictEqual(fails, []);
});
t('at least 24 presets, 8 of them light', () => {
  const presets = W.SKINS.filter((s) => s.id !== 'custom');
  assert.ok(presets.length >= 24, `${presets.length} presets`);
  assert.ok(presets.filter((s) => s.light).length >= 8);
  assert.strictEqual(new Set(presets.map((s) => s.id)).size, presets.length);
});
t('light flag matches the card', () => {
  for (const s of W.SKINS) if (s.seeded) assert.strictEqual(!!s.light, P.isLight(s.card), s.id);
});
t('page look: defaults, valid values, clamped text size', () => {
  assert.deepStrictEqual(W.lookOf({}), { card: 'solid', corners: 'rounded', spacing: 'normal', font: 'default', text: 100, hue: null, light: 58 });
  assert.deepStrictEqual(W.lookOf({ look: { card: 'neon', corners: 'pill', spacing: 'airy', font: 'serif', text: 115 } }),
    { card: 'neon', corners: 'pill', spacing: 'airy', font: 'serif', text: 115, hue: null, light: 58 });
  assert.strictEqual(W.lookOf({ look: { card: 'bogus' } }).card, 'solid');
  assert.strictEqual(W.lookOf({ look: { text: 400 } }).text, 130);
  assert.strictEqual(W.lookOf({ look: { text: 10 } }).text, 85);
});
t('page accent: hue and lightness, clamped; skin own when unset', () => {
  assert.strictEqual(W.lookOf({ look: { hue: 400 } }).hue, 40);
  assert.strictEqual(W.lookOf({ look: { hue: -30 } }).hue, 330);
  assert.strictEqual(W.lookOf({ look: { hue: '' } }).hue, null);
  assert.strictEqual(W.lookOf({ look: { hue: 'x' } }).hue, null);
  assert.strictEqual(W.lookOf({ look: { light: 5 } }).light, 30);
  assert.strictEqual(W.lookOf({ look: { light: 99 } }).light, 75);
  assert.strictEqual(W.lookAccent(W.lookOf({})), null);
  assert.strictEqual(W.hslHex(0, 100, 50), '#ff0000');
  assert.strictEqual(W.hslHex(120, 100, 50), '#00ff00');
  assert.strictEqual(W.hslHex(240, 100, 50), '#0000ff');
  const a = W.lookAccent(W.lookOf({ look: { hue: 210, light: 58 } }));
  assert.match(a.accent, /^#[0-9a-f]{6}$/);
  assert.strictEqual(a.on, '#111111');
  assert.strictEqual(W.lookAccent(W.lookOf({ look: { hue: 260, light: 32 } })).on, '#ffffff');
});
t('backgrounds: 60+ themes in Static and Animated, unique ids, known groups', () => {
  assert.ok(W.BACKGROUNDS.length >= 60, `${W.BACKGROUNDS.length} backgrounds`);
  assert.strictEqual(new Set(W.BACKGROUNDS.map((b) => b.id)).size, W.BACKGROUNDS.length);
  const cats = Object.fromEntries(W.BG_CATEGORIES.map((c) => [c.id, c.groups]));
  for (const b of W.BACKGROUNDS) {
    assert.ok(['css', 'canvas', 'static'].includes(b.kind), b.id);
    assert.strictEqual(b.motion, b.kind === 'static' ? 'static' : 'animated', b.id);
    assert.ok(cats[b.motion].includes(b.group), `${b.id} in ${b.motion}/${b.group}`);
    if (b.kind === 'css') assert.ok(b.blobs >= 1 && b.blobs <= 4, b.id);
  }
  assert.ok(W.BACKGROUNDS.filter((b) => b.motion === 'static').length >= 20, 'static ones');
  assert.ok(W.BACKGROUNDS.filter((b) => b.light).length >= 5);
  assert.ok(W.BACKGROUNDS.some((b) => b.id === 'haze'), 'a purple one');
  const css = fs.readFileSync(path.join(__dirname, '../renderer/backgrounds.css'), 'utf8');
  for (const b of W.BACKGROUNDS) if (b.kind !== 'canvas') assert.ok(css.includes(`.pbg-${b.id}`), `css for ${b.id}`);
});
t('page background: cleaned, clamped, none when unknown', () => {
  assert.strictEqual(W.bgOf({}), null);
  assert.strictEqual(W.bgOf({ bg: { id: 'nope' } }), null);
  assert.deepStrictEqual(W.bgOf({ bg: { id: 'aurora' } }), { id: 'aurora', speed: 1, dim: 0 });
  assert.deepStrictEqual(W.bgOf({ bg: { id: 'stars', speed: 2, dim: 99 } }), { id: 'stars', speed: 2, dim: 60 });
  assert.strictEqual(W.bgOf({ bg: { id: 'stars', speed: 7 } }).speed, 1);
});
t('wallpaper: wallOf keeps only safe names and clamps settings', () => {
  assert.strictEqual(W.wallOf({}), null);
  assert.strictEqual(W.wallOf({ wall: { items: [] } }), null);
  assert.strictEqual(W.wallOf({ wall: { items: ['../etc/passwd', 'a/b.jpg', 5] } }), null, 'paths and non-strings are dropped');
  const w = W.wallOf({ wall: { items: ['a.jpg', 'b.mp4'], interval: 1, dim: 300, blur: -4, fit: 'odd', drift: false } });
  assert.deepStrictEqual(w, { items: ['a.jpg', 'b.mp4'], interval: 5, fit: 'cover', dim: 80, blur: 0, drift: false });
  assert.strictEqual(W.wallOf({ wall: { items: Array.from({ length: 80 }, (_, i) => `p${i}.png`) } }).items.length, 50);
  assert.strictEqual(W.mediaUrl('my photo#1.jpg'), 'edgeline-plugin://kit/media/my%20photo%231.jpg');
  assert.ok(W.isVideoName('clip.WEBM') && !W.isVideoName('pic.gif'));
});

t('tile picture: only plain library pictures', () => {
  assert.strictEqual(W.tileImage({}), '');
  assert.strictEqual(W.tileImage({ _img: '../x.jpg' }), '');
  assert.strictEqual(W.tileImage({ _img: 'a\\b.jpg' }), '');
  assert.strictEqual(W.tileImage({ _img: 'clip.mp4' }), '', 'videos are for page wallpapers, not tiles');
  assert.strictEqual(W.tileImage({ _img: 'x'.repeat(141) }), '');
  assert.strictEqual(W.tileImage({ _img: 'sun set.jpg' }), 'edgeline-plugin://kit/media/sun%20set.jpg');
});

console.log(`palette: ${n} checks passed`);
