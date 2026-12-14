// SPDX-License-Identifier: GPL-3.0-or-later
// The numbers the README and the in-app documentation give (widgets,
// categories, plugin tiles, desktop-control widgets, pets, duos, skins,
// ready-made pages) are counted here from the app's own registries, the way
// the panel loads them. A number that drifts fails this test: fix the text.
//
// What is counted:
//   widgets            entries in the widget registry (one per entry in the
//                      editor's widget list; a widget with several faces or
//                      styles counts once)
//   categories         the groups of that list
//   plugin tiles       the bundled plugins plus the separate views their
//                      manifests declare (each is a tile of its own)
//   desktop-control    widgets in the "Desktop control" group
//   pets, duos         built-in characters and pairs
//   skins, pages       the skins and the ready-made pages of the gallery
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const UI = path.join(__dirname, '..');
const RENDERER = path.join(UI, 'renderer');
const PLUGINS = path.join(UI, 'bundled-plugins');
const README = fs.readFileSync(path.join(UI, '..', 'README.md'), 'utf8');
const DOCS = fs.readFileSync(path.join(RENDERER, 'page-docs.js'), 'utf8');

// Every widget file the panel loads, in the panel's own order (as templates.test.js does).
const ctx = { console, Date, Math, Intl, setTimeout, clearTimeout, setInterval, clearInterval };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const scripts = [...fs.readFileSync(path.join(RENDERER, 'dashboard.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  .filter((f) => /^(palette|widget-kit|widgets-[a-z0-9-]+|stage|profile-presets)\.js$/.test(f));
for (const f of scripts) vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), ctx, { filename: f });
const W = ctx.EdgeWidgets;

// The pets, loaded as the pet tests load them.
const pets = { console, Math, Date, setTimeout, clearTimeout };
pets.window = pets; pets.globalThis = pets;
pets.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, setAttribute() {} }) };
vm.createContext(pets);
for (const f of ['pet-wardrobe.js', 'pet-characters.js', 'pet-people.js', 'pet-combos.js'])
  vm.runInContext(fs.readFileSync(path.join(RENDERER, f), 'utf8'), pets, { filename: f });
const P = pets.EdgePet;

const ids = Object.keys(W.registry);
const manifests = fs.readdirSync(PLUGINS).map((d) => JSON.parse(fs.readFileSync(path.join(PLUGINS, d, 'manifest.json'), 'utf8')));
const COUNT = {
  widgets: ids.length,
  categories: W.CATEGORIES.length,
  pluginTiles: manifests.length + manifests.reduce((a, m) => a + (m.widgets || []).length, 0),
  desktop: ids.filter((id) => W.registry[id].category === 'desktop').length,
  pets: P.ORDER.length,
  duos: P.COMBOS.length,
  skins: W.SKINS.length,
  lightSkins: W.SKINS.filter((s) => s.light).length,
  pages: W.TEMPLATES.length,
  canvasPages: W.TEMPLATES.filter((t) => t.layout === 'canvas').length,
};
COUNT.tiles = COUNT.widgets + COUNT.pluginTiles;
assert.ok(COUNT.widgets > 300 && COUNT.categories >= 14 && COUNT.pets >= 30 && COUNT.duos >= 6 && COUNT.pluginTiles > 20, JSON.stringify(COUNT));

let n = 0;
const lineOf = (text, at) => text.slice(0, at).split('\n').length;
// Every place `re` finds a number in `text` must give one of `want`.
function every(what, text, re, want, atLeast = 1) {
  const allowed = [].concat(want);
  const found = [...text.matchAll(re)];
  assert.ok(found.length >= atLeast, `${what}: expected the text to give this number at least ${atLeast === 1 ? 'once' : `${atLeast} times`} (${re})`);
  for (const m of found) {
    assert.ok(allowed.includes(Number(m[1])), `${what}: line ${lineOf(text, m.index)} says ${m[1]} ("${m[0]}"), the app has ${allowed.join(' or ')}`);
    n++;
  }
}

// README.
// "N widgets" is the registry; a rounded "N+" is not accepted, it drifts unseen.
assert.ok(!/\b\d+\+ (widgets|tiles|pets|characters|skins)\b/.test(README), 'README: give the count itself, not "N+"');
// ("19 widgets that set their own colours" counts something else.)
every('README widgets', README, /\b(\d{2,4}) (?:built-in )?widgets\b(?! each| that)/g, COUNT.widgets, 3);
every('README widgets and plugin tiles together', README, /\b(\d{2,4}) tiles \(/g, COUNT.tiles);
every('README categories', README, /\bwidgets in (\d+) categories\b/g, COUNT.categories);
every('README plugin tiles', README, /\b(\d+) plugin tiles\b/g, COUNT.pluginTiles);
every('README desktop-control widgets', README, /\b(\d+) desktop-control widgets\b/g, COUNT.desktop, 2);
every('README pets', README, /\b(\d+) (?:\*\*)?(?:characters|pets)\b/g, COUNT.pets, 2);
every('README duos', README, /\b(\d+) duos\b/g, COUNT.duos);
every('README skins', README, /\b(\d+) skins\b/g, COUNT.skins, 2);
every('README light skins', README, /\bskins\*\*, (\d+) of them light\b/g, COUNT.lightSkins);
every('README ready-made pages', README, /\b(\d+) (?:ready-made pages|templates)\b/g, COUNT.pages, 2);
every('README canvas pages', README, /\btemplates \((\d+) canvas\)/g, COUNT.canvasPages);

// The in-app documentation: the total, and each group's own count.
every('Documentation widgets', DOCS, /\b(\d{2,4}) built-in widgets\b/g, COUNT.widgets);
every('Documentation ready-made pages', DOCS, /\b(\d+) ready-made pages\b/g, COUNT.pages);
for (const cat of W.CATEGORIES) {
  const want = ids.filter((id) => W.registry[id].category === cat.id).length;
  const label = cat.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  every(`Documentation: ${cat.label}`, DOCS, new RegExp(`${label} \\((\\d+)[:)]`, 'g'), want);
}

console.log(`readme-counts: ${n} numbers match the app (${COUNT.widgets} widgets in ${COUNT.categories} categories, ${COUNT.pluginTiles} plugin tiles, ${COUNT.desktop} desktop-control, ${COUNT.pets} pets, ${COUNT.duos} duos, ${COUNT.skins} skins, ${COUNT.pages} pages)`);
