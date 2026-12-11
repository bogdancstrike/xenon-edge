// Xenon-Edge: .edgeskin files, a page's whole look in one shareable file (M3 2.3).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// An .edgeskin is JSON:
//   { kind: 'xenon-edge-skin', version: 1, name, scheme: 'dark'|'light',
//     preset?: '<built-in skin id>',
//     seeds: { bg, surface, text, accent },          // #RRGGBB
//     look: { card, corners, spacing, font, text, hue, light },
//     background: { id, speed, dim } | null }
// Import never refuses a file that has usable colours. It corrects what it can
// and says what it changed: bad colours fall back, text too faint for its
// cards is moved until it reads (4.5:1), an accent too close to the cards is
// moved to 3:1, unknown options become the defaults, numbers are clamped.
'use strict';

(function (root) {
  const W = root.EdgeWidgets;
  const PAL = root.EdgePalette || (typeof require === 'function' ? require('./palette.js') : null);
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const KIND = 'xenon-edge-skin';
  const DEFAULT_SEEDS = { bg: '#07080A', card: '#101216', text: '#E8EAED', accent: '#FF5B1E' };
  const fmt = (r) => `${r.toFixed(1)}:1`;

  // Short hex (#abc) is common in hand-written files; accept it.
  function normHex(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s.slice(1).split('').map((c) => c + c).join('')}`.toUpperCase();
    return HEX.test(s) ? s.toUpperCase() : null;
  }

  function seedsOf(page) {
    const id = (page && page.skin) || 'night';
    if (id === 'custom') return { ...DEFAULT_SEEDS, ...((page && page.colors) || {}) };
    const sk = W.SKINS.find((x) => x.id === id) || W.SKINS[0];
    return { bg: sk.bg, card: sk.card, text: sk.text, accent: sk.accent };
  }

  /** The page's look as an .edgeskin document. */
  function exportSkin(page, name) {
    const id = (page && page.skin) || 'night';
    const preset = id !== 'custom' && W.SKINS.some((s) => s.id === id) ? id : null;
    const s = seedsOf(page);
    const look = W.lookOf(page);
    const bg = W.bgOf(page);
    return {
      kind: KIND, version: 1,
      name: String(name || (page && page.name) || 'My skin').slice(0, 40),
      scheme: PAL.isLight(s.card) ? 'light' : 'dark',
      ...(preset ? { preset } : {}),
      seeds: { bg: s.bg, surface: s.card, text: s.text, accent: s.accent },
      look,
      background: bg ? { id: bg.id, speed: bg.speed, dim: bg.dim } : null,
    };
  }

  /**
   * Reads an .edgeskin document. Returns { ok, error?, name, patch, report }:
   * patch holds skin, colors, look and bg for a page; report lists every
   * correction in plain words (empty when the file was fine as it was).
   */
  function importSkin(doc) {
    const report = [];
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, error: 'not a skin file' };
    if (doc.kind !== KIND) return { ok: false, error: 'not an .edgeskin file (kind is not "xenon-edge-skin")' };
    if (Number(doc.version) > 1) report.push(`Made by a newer Xenon-Edge (format ${doc.version}); read as format 1.`);
    const name = typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim().slice(0, 40) : 'Imported skin';
    const patch = {};

    const preset = typeof doc.preset === 'string' ? W.SKINS.find((s) => s.id === doc.preset && s.id !== 'custom') : null;
    if (doc.preset && !preset) report.push(`Built-in skin "${doc.preset}" does not exist here; used the file's colours instead.`);
    const raw = (doc.seeds && typeof doc.seeds === 'object') ? doc.seeds : {};
    if (preset) {
      patch.skin = preset.id;
      patch.colors = null;
    } else {
      const seeds = {};
      const roles = [['bg', 'bg', 'Ground'], ['surface', 'card', 'Cards'], ['text', 'text', 'Text'], ['accent', 'accent', 'Accent']];
      let usable = 0;
      for (const [from, to, label] of roles) {
        const given = raw[from] !== undefined ? raw[from] : raw[to];
        const v = normHex(given);
        if (v) { seeds[to] = v; usable++; } else {
          seeds[to] = DEFAULT_SEEDS[to];
          report.push(`${label} colour ${given === undefined ? 'missing' : `"${given}" is not a colour`}; used ${DEFAULT_SEEDS[to]}.`);
        }
      }
      if (!usable) return { ok: false, error: 'the file has no colours' };
      // Text: 4.5:1 on the cards and the ground (WCAG AA for body text).
      const ink = PAL.isLight(seeds.card) ? '#000000' : '#FFFFFF';
      const worst = Math.min(PAL.contrast(seeds.text, seeds.card), PAL.contrast(seeds.text, seeds.bg));
      if (worst < 4.5) {
        const fixed = PAL.ensureContrast(seeds.text, [seeds.card, seeds.bg], 4.5, ink);
        const now = Math.min(PAL.contrast(fixed, seeds.card), PAL.contrast(fixed, seeds.bg));
        report.push(`Text ${seeds.text} was hard to read on the cards (${fmt(worst)}); moved to ${fixed} (${fmt(now)}).`);
        seeds.text = fixed;
      }
      // Accent: 3:1 on the cards (numbers, lines and rings).
      const acc = PAL.contrast(seeds.accent, seeds.card);
      if (acc < 3) {
        const fixed = PAL.ensureContrast(seeds.accent, [seeds.card], 3, ink);
        report.push(`Accent ${seeds.accent} was too close to the cards (${fmt(acc)}); moved to ${fixed} (${fmt(PAL.contrast(fixed, seeds.card))}).`);
        seeds.accent = fixed;
      }
      if (doc.scheme && !['dark', 'light'].includes(doc.scheme)) report.push(`Scheme "${doc.scheme}" is unknown; worked out from the colours.`);
      patch.skin = 'custom';
      patch.colors = seeds;
    }

    // Look: each value must be one the editor offers.
    const lookIn = (doc.look && typeof doc.look === 'object') ? doc.look : {};
    const look = W.lookOf({ look: lookIn });
    for (const [k, opts] of Object.entries(W.LOOK)) {
      if (lookIn[k] !== undefined && look[k] !== lookIn[k]) report.push(`${k[0].toUpperCase()}${k.slice(1)} "${lookIn[k]}" is not an option; used "${opts[0][1]}".`);
    }
    if (lookIn.text !== undefined && Number(lookIn.text) !== look.text) report.push(`Text size ${lookIn.text}% is outside 85 to 130%; used ${look.text}%.`);
    if (lookIn.hue !== undefined && lookIn.hue !== null && look.hue === null) report.push(`Accent hue "${lookIn.hue}" is not a number; kept the skin's accent.`);
    if (lookIn.light !== undefined && look.hue !== null && Number(lookIn.light) !== look.light) report.push(`Accent lightness ${lookIn.light}% is outside 30 to 75%; used ${look.light}%.`);
    patch.look = look;

    // Background: a known one, or none.
    const b = doc.background;
    if (b && typeof b === 'object') {
      const got = W.bgOf({ bg: b });
      if (!got) report.push(`Background "${b.id}" does not exist here; left the page without one.`);
      else {
        if (b.speed !== undefined && Number(b.speed) !== got.speed) report.push(`Background speed ${b.speed} is not an option; used ${got.speed}.`);
        if (b.dim !== undefined && Number(b.dim) !== got.dim) report.push(`Background dimming ${b.dim} is out of range; used ${got.dim}.`);
      }
      patch.bg = got;
    } else patch.bg = null;

    return { ok: true, name, patch, report };
  }

  /** Applies an import's patch to a page object (in place). */
  function applySkinPatch(page, patch) {
    page.skin = patch.skin;
    if (patch.colors) page.colors = { ...patch.colors }; else delete page.colors;
    page.look = { ...patch.look };
    if (patch.bg) page.bg = { ...patch.bg }; else delete page.bg;
    return page;
  }

  const api = { exportSkin, importSkin, applySkinPatch, KIND };
  root.EdgeSkinFile = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
