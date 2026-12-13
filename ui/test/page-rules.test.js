// SPDX-License-Identifier: GPL-3.0-or-later
// Page rules (page-rules.js): the panel follows the app in front, goes back
// when it leaves, lets go when the user picks a page by hand, and does
// nothing while the feature is off, the screen is locked or focus is moving.
'use strict';
const assert = require('assert');
const R = require('../page-rules');
const { mergeAppPrefs, APP_PREFS_DEFAULTS } = require('../app-prefs');

let n = 0;
const check = async (name, fn) => { await fn(); n++; console.log(`  ${name}`); };

function rig(over = {}) {
  let prefs = { ...APP_PREFS_DEFAULTS, pageRulesOn: true, pageRulesBack: true,
    pageRules: [{ app: 'steam', page: 'gaming', on: true }, { app: 'code', page: 'coding-ai', on: true }, { app: 'gimp', page: 'media', on: false }], ...over };
  const calls = [];
  let active = 'system';
  const pages = ['system', 'gaming', 'coding-ai', 'media'].map((id) => ({ id }));
  const rpc = (m, p) => { calls.push([m, p]); active = p.id; return Promise.resolve({ active, pages }); };
  const timers = [];
  const r = R.create({ rpc, prefs: () => prefs, delayMs: 10, setTimer: (f) => { timers.push(f); return timers.length; }, clearTimer: (i) => { timers[i - 1] = null; } });
  r.onPages({ active, pages });
  const flush = async () => { const fs = timers.splice(0).filter(Boolean); for (const f of fs) f(); await new Promise((x) => setImmediate(x)); };
  const focus = async (wmClass, extra = {}) => { r.onActivity({ current: { key: wmClass, name: wmClass, wmClass, ...extra } }); await flush(); };
  return { r, calls, focus, flush, set: (p) => { prefs = { ...prefs, ...p }; }, get active() { return active; } };
}

(async () => {
  await check('matching: first enabled rule, case-insensitive, by class, key or name', () => {
    const rules = [{ app: 'Steam', page: 'g', on: true }, { app: 'steam', page: 'h', on: true }, { app: 'firefox', page: 'w', on: false }];
    assert.strictEqual(R.matchRule(rules, { wmClass: 'steamwebhelper' }).page, 'g');
    assert.strictEqual(R.matchRule(rules, { name: 'Firefox' }), null, 'disabled rule');
    assert.strictEqual(R.matchRule([{ app: '', page: 'x' }], { wmClass: 'a' }), null, 'empty text never matches');
    assert.strictEqual(R.matchRule([{ app: 'a', page: '' }], { wmClass: 'a' }), null, 'no page never matches');
    assert.strictEqual(R.matchRule(rules, {}), null);
  });

  await check('follows the app in front, then goes back', async () => {
    const t = rig();
    await t.focus('steam');
    assert.deepStrictEqual(t.calls.pop(), ['pages.activate', { id: 'gaming' }]);
    await t.focus('code');
    assert.deepStrictEqual(t.calls.pop(), ['pages.activate', { id: 'coding-ai' }]);
    await t.focus('nautilus');
    assert.deepStrictEqual(t.calls.pop(), ['pages.activate', { id: 'system' }], 'back to the page before the first rule');
    assert.strictEqual(t.r.status().held, null);
  });

  await check('focus passing through windows decides once, on the last', async () => {
    const t = rig();
    t.r.onActivity({ current: { wmClass: 'steam' } });
    t.r.onActivity({ current: { wmClass: 'code' } });
    await t.flush();
    assert.deepStrictEqual(t.calls, [['pages.activate', { id: 'coding-ai' }]]);
  });

  await check('a page picked by hand ends the hold; no going back over it', async () => {
    const t = rig();
    await t.focus('steam');
    t.r.onPages({ active: 'media' });
    await t.focus('nautilus');
    assert.strictEqual(t.calls.length, 1, 'no switch back');
  });

  await check('off, locked, nothing in front, go-back off: leaves the panel alone', async () => {
    const t = rig({ pageRulesOn: false });
    await t.focus('steam');
    assert.strictEqual(t.calls.length, 0);
    t.set({ pageRulesOn: true });
    await t.focus('steam', { locked: true });
    await t.focus('');
    assert.strictEqual(t.calls.length, 0);
    const u = rig({ pageRulesBack: false });
    await u.focus('steam');
    await u.focus('nautilus');
    assert.strictEqual(u.calls.length, 1);
  });

  await check('a rule to a page that does not exist does nothing', async () => {
    const t = rig({ pageRules: [{ app: 'steam', page: 'gone', on: true }] });
    await t.focus('steam');
    assert.strictEqual(t.calls.length, 0);
    assert.strictEqual(t.r.status().held, null);
  });

  await check('manual override survives heartbeats until focus changes', async () => {
    const t = rig();
    await t.focus('steam', { sinceMs: 1 });
    t.r.onPages({ active: 'media' });
    await t.focus('steam', { sinceMs: 1 });
    assert.equal(t.calls.length, 1);
    assert.ok(t.r.status().manual);
    await t.focus('steam', { sinceMs: 2 });
    assert.equal(t.calls.length, 2);
    t.r.reset();
    t.set({ pageRulesPauseUntil: Date.now() + 10000 });
    await t.focus('code');
    assert.equal(t.calls.length, 2);
  });

  await check('prefs keep rules tidy', () => {
    const p = mergeAppPrefs(APP_PREFS_DEFAULTS, { pageRules: [{ app: '  Steam ', page: 'gaming' }, { app: 'x', page: 'bad id!', on: false }, null, 'str'] });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.pageRules)), [{ app: 'Steam', page: 'gaming', on: true }, { app: 'x', page: '', on: false }]);
    assert.deepStrictEqual(mergeAppPrefs(APP_PREFS_DEFAULTS, { pageRules: 'nope' }).pageRules, []);
  });

  console.log(`page-rules: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
