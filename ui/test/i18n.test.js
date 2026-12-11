// SPDX-License-Identifier: GPL-3.0-or-later
// The interface translation: the Romanian dictionary is well formed, and the
// engine translates exact strings, patterns and dates, and leaves the rest.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console, Date };
ctx.globalThis = ctx;
ctx.window = ctx;
ctx.document = { documentElement: {}, body: null, addEventListener() {} };
vm.createContext(ctx);
for (const f of ['i18n.js', 'i18n-ro.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx);

const { I18N, I18N_RO } = ctx;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// The dictionary.
const entries = Object.entries(I18N_RO.strings);
ok(entries.length > 600, `dictionary has ${entries.length} entries`);
for (const [en, ro] of entries) {
  ok(typeof ro === 'string' && ro.trim().length > 0, `empty translation for "${en}"`);
  ok(en === en.replace(/\s+/g, ' ').trim(), `key has stray spaces: "${en}"`);
}
for (const [re, rep] of I18N_RO.patterns) ok(Object.prototype.toString.call(re) === '[object RegExp]' && typeof rep === 'string', `bad pattern ${re}`);

// English by default: nothing changes.
ok(I18N.lang === 'en', 'English by default');
ok(I18N.t('Settings') === 'Settings', 'English passes through');

I18N.setLang('ro');
ok(I18N.lang === 'ro', 'Romanian on');
ok(ctx.document.documentElement.lang === 'ro', 'html lang set');
ok(I18N.t('Settings') === 'Setări', 'exact string');
ok(I18N.t('  Dashboard  ') === '  Panou  ', 'spacing kept');
ok(I18N.t('Good   afternoon') === 'Bună ziua', 'spaces collapsed for the lookup');
ok(I18N.t('System (7)') === 'Sistem (7)', 'pattern with a number');
ok(I18N.t('Profile: Work ▾') === 'Profil: Work ▾', 'pattern with a name');
ok(I18N.t('Something nobody wrote') === 'Something nobody wrote', 'unknown text stays English');
ok(I18N.t('42 %') === '42 %', 'numbers alone are left');
ok(new Date(2026, 11, 11).toLocaleDateString(undefined, { month: 'long' }) === 'decembrie', 'dates follow the language');
ok(new Date(2026, 11, 11).toLocaleDateString('en-US', { month: 'long' }) === 'December', 'an explicit locale wins');

I18N.setLang('xx');
ok(I18N.lang === 'en', 'unknown language means English');
ok(I18N.t('Settings') === 'Settings', 'back to English');
ok(new Date(2026, 11, 11).toLocaleDateString(undefined, { month: 'long' }) !== 'decembrie', 'dates back to the default locale');

console.log(`i18n: ${checks} checks passed`);
