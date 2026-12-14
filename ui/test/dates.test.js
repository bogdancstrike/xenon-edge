// SPDX-License-Identifier: GPL-3.0-or-later
// Dates, times and grouped numbers follow the language chosen in the app,
// through one helper in the kit: no widget asks the system for its own locale.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { K, ctx, draw } = require('./helpers/widget-rig')(['widgets-time.js', 'widgets-plus.js']);

let n = 0;
const t = (name, fn) => { fn(); n++; };
const RENDERER = path.join(__dirname, '..', 'renderer');
const D = new Date(2026, 11, 14, 9, 5);

t('the kit follows the language chosen in the app', () => {
  ctx.I18N = { locale: () => 'ro-RO' };
  assert.strictEqual(K.locale(), 'ro-RO');
  assert.strictEqual(K.dateText(D, { month: 'long' }), 'decembrie');
  assert.strictEqual(K.dateText(D, { weekday: 'long' }), 'luni');
  assert.strictEqual(K.timeText(D, { hour: '2-digit', minute: '2-digit' }), '09:05');
  assert.ok(/14 dec/.test(K.dateTimeText(D, { dateStyle: 'medium', timeStyle: 'short' })));
  assert.strictEqual(K.numberText(1234567), '1.234.567');
  // A time in milliseconds or as text is taken as well.
  assert.strictEqual(K.dateText(D.getTime(), { month: 'long' }), 'decembrie');
});

t('English: the system\'s own English, or plain English on a system in another language', () => {
  ctx.I18N = { locale: () => undefined };
  ctx.navigator = { language: 'en-US' };
  assert.strictEqual(K.locale(), undefined);
  ctx.navigator = { language: 'de-DE' };
  assert.strictEqual(K.locale(), 'en-GB', 'English words, never the system\'s German under an English app');
  assert.strictEqual(K.dateText(D, { weekday: 'long', day: 'numeric', month: 'long' }), 'Monday 14 December');
  assert.strictEqual(K.numberText(1234567), '1,234,567');
  delete ctx.navigator;
  delete ctx.I18N;
  assert.strictEqual(K.dateText(D, { month: 'long' }), 'December');
});

t('a tile drawn in Romanian shows Romanian dates', () => {
  ctx.I18N = { locale: () => 'ro-RO' };
  const boot = draw('uptime', {}, { s: { uptimeSec: 3 * 86400 } }).textContent;
  assert.ok(/\b(ian|feb|mar|apr|mai|iun|iul|aug|sept|oct|nov|dec)\b/.test(boot), boot);
  delete ctx.I18N;
});

t('no widget and no Home page formats with a locale of its own', () => {
  const files = fs.readdirSync(RENDERER).filter((f) => (/^widgets-.*\.js$/.test(f) && !/^widgets-scenes/.test(f)) || f === 'page-home.js');
  assert.ok(files.length > 20);
  const own = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(RENDERER, f), 'utf8');
    src.split('\n').forEach((line, i) => { if (/\.toLocale(Date|Time)?String\(|Intl\.(DateTimeFormat|NumberFormat)\((undefined|\[\])/.test(line)) own.push(`${f}:${i + 1}`); });
  }
  // (A formatter with a fixed locale is left alone: those read a time zone or
  // take a date apart, they do not print for people.)
  assert.deepStrictEqual(own, [], `use K.dateText / K.timeText / K.dateTimeText / K.numberText: ${own.join(', ')}`);
});

console.log(`dates: ${n} checks passed`);
