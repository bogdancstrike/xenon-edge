'use strict';
const assert = require('assert');
const { APP_PREFS_DEFAULTS, mergeAppPrefs, startsInDashboard } = require('../app-prefs');
let n = 0;
const t = (name, fn) => { fn(); n++; };

t('defaults fill a missing file', () => assert.deepStrictEqual(mergeAppPrefs(null, {}), { ...APP_PREFS_DEFAULTS }));
t('valid values are taken', () => {
  const p = mergeAppPrefs({}, { accent: '#8B5CFF', zoom: 120, compactSidebar: 1, closeAction: 'quit', nightFrom: '23:30', startPage: 'pet' });
  assert.strictEqual(p.accent, '#8B5CFF'); assert.strictEqual(p.zoom, 120); assert.strictEqual(p.compactSidebar, true);
  assert.strictEqual(p.closeAction, 'quit'); assert.strictEqual(p.nightFrom, '23:30'); assert.strictEqual(p.startPage, 'pet');
});
t('numbers are clamped and rounded', () => {
  const p = mergeAppPrefs({}, { zoom: 999, idleDimLevel: 1, rotateSec: 12.6, tapVolume: -5 });
  assert.strictEqual(p.zoom, 160); assert.strictEqual(p.idleDimLevel, 5); assert.strictEqual(p.rotateSec, 13); assert.strictEqual(p.tapVolume, 0);
});
t('bad values keep the old ones', () => {
  const cur = mergeAppPrefs({}, { accent: '#112233', nightTo: '06:00' });
  const p = mergeAppPrefs(cur, { accent: 'red; background:url(x)', nightTo: '25:00', zoom: 'big', closeAction: 'explode', startPage: '../x' });
  assert.strictEqual(p.accent, '#112233'); assert.strictEqual(p.nightTo, '06:00'); assert.strictEqual(p.zoom, 100);
  assert.strictEqual(p.closeAction, 'tray'); assert.strictEqual(p.startPage, 'home');
});
t('unknown keys are dropped', () => {
  const p = mergeAppPrefs({}, { __proto__: { evil: 1 }, evil: 1, constructor: 2 });
  assert.ok(!('evil' in p)); assert.strictEqual(Object.keys(p).length, Object.keys(APP_PREFS_DEFAULTS).length);
});
t('empty accent means the theme’s own', () => assert.strictEqual(mergeAppPrefs({ accent: '#123456' }, { accent: '' }).accent, ''));
t('start mode policy', () => {
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, {})), false);
  // No choice made: as it was when Xenon-Edge last exited.
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, { lastDashboard: true })), true);
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, { lastDashboard: false })), false);
  assert.strictEqual(startsInDashboard(mergeAppPrefs({ openDashboardAtStart: true }, {})), true);      // older settings
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, { startMode: 'dashboard' })), true);
  assert.strictEqual(startsInDashboard(mergeAppPrefs({ openDashboardAtStart: true }, { startMode: 'desktop' })), false);
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, { startMode: 'last', lastDashboard: true })), true);
  assert.strictEqual(startsInDashboard(mergeAppPrefs({}, { startMode: 'last', lastDashboard: false })), false);
  assert.strictEqual(mergeAppPrefs({}, { startMode: 'sometimes' }).startMode, '');
});
assert.strictEqual(mergeAppPrefs({}, {}).bgMotion, 'battery'); n++;
assert.strictEqual(mergeAppPrefs({}, { bgMotion: 'off' }).bgMotion, 'off'); n++;
assert.strictEqual(mergeAppPrefs({ bgMotion: 'on' }, { bgMotion: 'sometimes' }).bgMotion, 'on'); n++;
console.log(`app-prefs: ${n} checks passed`);
