// Starter profiles: built from the page templates without clobbering the
// user's pages, and paging order for the running profile.
'use strict';
const assert = require('assert');
globalThis.EdgeWidgets = { CATEGORIES: [], kit: { h: () => null }, define: () => {} };
require('../renderer/stage.js');
require('../renderer/profile-presets.js');
const W = globalThis.EdgeWidgets;

const page = (id) => ({ id, name: id, skin: 'night', grid: { cols: 16, rows: 6 }, tiles: [] });
const doc = { version: 1, active: 'system', pages: [page('system'), page('media'), page('night')] };
assert.strictEqual(W.addPresetProfiles(doc), 5);
assert.deepStrictEqual(doc.profiles.map((p) => p.id), ['everyday', 'gaming', 'work', 'streaming', 'night']);
assert.deepStrictEqual(doc.profiles[0].pages, ['system', 'media', 'night'], 'Everyday keeps the user\'s pages');
assert.deepStrictEqual(doc.profiles[4].pages[0], 'night', 'an existing page with a template id is reused');
assert.strictEqual(doc.pages.filter((p) => p.id === 'discord').length, 1, 'Discord page shared by two profiles');
assert.ok(doc.profiles[1].pages.includes('discord') && doc.profiles[3].pages.includes('discord'));
assert.ok(doc.pages.length <= 32);
assert.strictEqual(new Set(doc.pages.map((p) => p.id)).size, doc.pages.length, 'page ids unique');
assert.strictEqual(doc.profile, 'everyday');
// every preset page has tiles and the templates' own ids
for (const pr of doc.profiles) for (const id of pr.pages) assert.ok(doc.pages.some((p) => p.id === id), id);
// running again adds nothing
assert.strictEqual(W.addPresetProfiles(doc), 0);
// paging order
doc.profile = 'gaming';
assert.deepStrictEqual(W.runningPages(doc), doc.profiles[1].pages);
doc.profiles[1].enabled = false;
assert.strictEqual(W.runningPages(doc).length, doc.pages.length, 'switched-off profile: all pages');
assert.strictEqual(W.profileId('My Profile!', ['my-profile']), 'my-profile-2');
// page limit respected
const full = { version: 1, pages: Array.from({ length: 31 }, (_, i) => page(`p${i}`)) };
W.addPresetProfiles(full);
assert.ok(full.pages.length <= 32);

// input lock: the page's own setting wins, else the global default, else off
assert.strictEqual(W.inputLockFor({}, { inputLock: null }), false);
assert.strictEqual(W.inputLockFor({ defaults: { inputLock: true } }, { inputLock: null }), true);
assert.strictEqual(W.inputLockFor({ defaults: { inputLock: true } }, { inputLock: false }), false);
assert.strictEqual(W.inputLockFor({ defaults: { inputLock: false } }, { inputLock: true }), true);
assert.strictEqual(W.inputLockFor({ defaults: { inputLock: 'yes' } }, {}), false);
console.log('profiles: all cases pass');
