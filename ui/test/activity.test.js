// The Time Tracker's sorting of apps into categories and its sums.
// SPDX-License-Identifier: GPL-3.0-or-later
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console };
ctx.window = ctx;
ctx.document = { createElement: () => ({ classList: { add() {}, toggle() {} }, style: {}, append() {}, setAttribute() {} }), createElementNS: () => ({ setAttribute() {}, append() {} }) };
vm.createContext(ctx);
for (const f of ['widget-kit.js', 'widgets-activity.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx, { filename: f });
const A = ctx.EdgeWidgets.activity;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const cat = (key, wmClass = '', name = '', o) => A.categoryOf({ key, wmClass, name }, o);
ok(cat('code', 'Code', 'Visual Studio Code') === 'dev', 'VS Code');
ok(cat('org.gnome.Ptyxis', 'org.gnome.Ptyxis', 'Terminal') === 'dev', 'terminal');
ok(cat('jetbrains-idea', '', 'IntelliJ IDEA') === 'dev', 'IntelliJ');
ok(cat('firefox', 'firefox', 'Firefox') === 'browser', 'Firefox');
ok(cat('google-chrome', 'Google-chrome', 'Google Chrome') === 'browser', 'Chrome');
ok(cat('steam_app_570', 'steam_app_570', 'Dota 2') === 'games', 'Steam game');
ok(cat('com.discordapp.discord', 'discord', 'Discord') === 'comms', 'Discord');
ok(cat('slack', 'Slack', 'Slack') === 'comms', 'Slack');
ok(cat('org.gimp.gimp', 'Gimp', 'GNU Image Manipulation Program') === 'design', 'GIMP');
ok(cat('blender', 'Blender', 'Blender') === 'design', 'Blender');
ok(cat('org.gnome.Nautilus', 'org.gnome.Nautilus', 'Files') === 'other', 'Files is other');
ok(cat('chromium-browser', '', 'Chromium') === 'browser', 'a game rule does not catch chromium');

// Overrides win.
const o = A.parseOverrides('obsidian = dev\nnautilus: design\nnonsense line\nspotify=chat');
ok(o.length === 3, 'three valid lines');
ok(cat('md.obsidian.Obsidian', '', 'Obsidian', o) === 'dev', 'obsidian overridden');
ok(cat('org.gnome.Nautilus', '', 'Files', o) === 'design', 'nautilus overridden');
ok(cat('spotify', '', 'Spotify', o) === 'comms', 'chat alias');

// Sums per day.
const days = A.summarise({ days: [
  { date: '2026-12-10', total: 0, apps: [] },
  { date: '2026-12-11', total: 5400, apps: [
    { key: 'code', name: 'VS Code', seconds: 3600 }, { key: 'firefox', name: 'Firefox', seconds: 1200 },
    { key: 'org.gnome.Nautilus', name: 'Files', seconds: 600 }] },
] });
ok(days.length === 2 && days[0].total === 0, 'empty day kept');
ok(days[1].cats.dev === 3600 && days[1].cats.browser === 1200 && days[1].cats.other === 600, 'categories summed');
ok(days[1].apps[0].cat === 'dev', 'apps tagged');

// Durations.
ok(A.dur(0) === '0m' && A.dur(30) === '<1m' && A.dur(90) === '1m' && A.dur(3600) === '1h' && A.dur(5400) === '1h 30m', 'short durations');
ok(A.dur(3900, true) === '1h 05m', 'long duration');
console.log(`activity: ${n} checks passed`);
