// Xenon-Edge: the palette engine (M3 1.1, 1.2).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// A skin is four seeds: background, card, text and accent. Every other token
// is mixed from them in OKLab, which keeps mixes perceptually even (an sRGB
// mix of a dark card and light text goes muddy in the middle). Labels that
// come out too faint are pushed toward the text colour until they read, so a
// seed-only skin always passes the contrast gate.
'use strict';

(function (root) {
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  function hexToRgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  }
  function rgbToHex(rgb) {
    return `#${rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  }
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const fromLin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

  function rgbToOklab([r, g, b]) {
    const [lr, lg, lb] = [toLin(r), toLin(g), toLin(b)];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  }
  function oklabToRgb([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [
      fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  }

  /** a and b mixed in OKLab; t = 0 is a, 1 is b. */
  function mix(a, b, t) {
    const pa = rgbToOklab(hexToRgb(a));
    const pb = rgbToOklab(hexToRgb(b));
    return rgbToHex(oklabToRgb(pa.map((v, i) => v + (pb[i] - v) * t)));
  }

  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(toLin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  /** WCAG 2 contrast ratio, 1 to 21. */
  function contrast(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  /** fg, moved toward `toward` in small steps until it reaches `min` against every colour in bgs. */
  function ensureContrast(fg, bgs, min, toward) {
    let c = fg;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      c = t === 0 ? fg : mix(fg, toward, t);
      if (bgs.every((b) => contrast(c, b) >= min)) return c;
    }
    return toward;
  }
  const isLight = (hex) => luminance(hex) > 0.18;

  /** The whole token set from the four seeds. */
  function deriveTokens(seeds) {
    const bg = HEX.test(seeds.bg) ? seeds.bg : '#07080A';
    const card = HEX.test(seeds.card) ? seeds.card : '#101216';
    const textSeed = HEX.test(seeds.text) ? seeds.text : '#E8EAED';
    const accent = HEX.test(seeds.accent) ? seeds.accent : '#FF5B1E';
    const light = isLight(card);
    const item = mix(card, textSeed, light ? 0.06 : 0.05);
    const surfaces = [card, bg, item];
    const ink = light ? '#000000' : '#FFFFFF';
    // Body text at 7:1; everything derived from it can then always reach 4.5.
    const text = ensureContrast(textSeed, surfaces, 7, ink);
    const text2 = ensureContrast(mix(text, card, 0.22), surfaces, 4.5, text);
    const kicker = ensureContrast(mix(text, card, 0.38), surfaces, 4.5, text);
    // The accent is used for numbers and lines: 3:1 as a graphic, darkened or
    // lightened when the seed is too close to the card.
    let accentUse = ensureContrast(accent, [card], 3, ink);
    let onAccent = contrast('#FFFFFF', accentUse) >= contrast('#0B0C0E', accentUse) ? '#FFFFFF' : '#0B0C0E';
    // Labels on accent buttons need 4.5:1 too: deepen the accent when neither ink reaches it.
    if (contrast(onAccent, accentUse) < 4.5) accentUse = ensureContrast(accentUse, [onAccent], 4.5, onAccent === '#FFFFFF' ? '#000000' : '#FFFFFF');
    const line = mix(card, text, light ? 0.16 : 0.1);
    return {
      '--bg': bg, '--card': card, '--text': text,
      '--accent': accentUse, '--on-accent': onAccent, '--app': accentUse,
      '--line': line, '--kicker': kicker, '--text2': text2,
      '--item': item, '--item-line': light ? mix(card, text, 0.14) : 'transparent',
      '--item-edge': mix(card, text, light ? 0.3 : 0.2), '--track': mix(card, text, light ? 0.14 : 0.1),
      '--btn-line': mix(card, text, light ? 0.3 : 0.18), '--btn-bg': light ? card : 'transparent',
      '--spark2': ensureContrast(mix(accentUse, text, 0.5), [card], 3, ink),
      '--media-fill': text2, '--art': mix(card, text, 0.08), '--art-line': light ? mix(card, text, 0.14) : 'transparent',
      '--power-line': accentUse, '--power-opacity': light ? '1' : '.85', '--stroke': light ? '1.6' : '1.4',
    };
  }

  // Role pairs the gate checks (AC-3.1): body text 4.5:1 on every surface,
  // accent 3:1 on cards (graphics and large numbers), text on the accent 4.5:1.
  const PAIRS = [
    ['--text', '--card', 4.5], ['--text', '--bg', 4.5], ['--text', '--item', 4.5],
    ['--text2', '--card', 4.5], ['--text2', '--bg', 4.5], ['--text2', '--item', 4.5],
    ['--kicker', '--card', 4.5], ['--kicker', '--item', 4.5],
    ['--accent', '--card', 3], ['--on-accent', '--accent', 4.5],
  ];
  /** The pairs that fail, as strings naming both roles and the ratio. Empty when the skin passes. */
  function validateTokens(tokens, minScale = 1) {
    const bad = [];
    for (const [fg, bg, min] of PAIRS) {
      const a = tokens[fg];
      const b = tokens[bg];
      if (!HEX.test(a || '') || !HEX.test(b || '')) continue;
      const r = contrast(a, b);
      if (r < min * minScale) bad.push(`${fg} on ${bg}: ${r.toFixed(2)} < ${(min * minScale).toFixed(1)}`);
    }
    return bad;
  }

  const api = { mix, contrast, luminance, ensureContrast, deriveTokens, validateTokens, isLight, rgbToOklab, oklabToRgb, hexToRgb, rgbToHex };
  root.EdgePalette = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
