// SPDX-License-Identifier: GPL-3.0-or-later
// The Dashboard editor's saved state: saved, being saved, or not saved with
// the change kept for a retry; and the words and icon the indicator shows.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'editor-save.js'), 'utf8'), ctx, { filename: 'editor-save.js' });
const S = ctx.EditorSave;
let n = 0;
const check = (name, fn) => { fn(); n++; };

// ------------------------------------------------------------------ machine

check('with nothing sent, the page is saved', () => {
  const m = S.create();
  assert.strictEqual(m.phase(0), 'saved');
  assert.strictEqual(m.phase(1e9), 'saved');
  assert.strictEqual(m.settleIn(0), 0);
  assert.strictEqual(m.error, '');
  assert.strictEqual(m.pending, 0);
});

check('a write is "saving" until it ends, and for a moment after so it can be seen', () => {
  const m = S.create({ minBusyMs: 450 });
  m.begin(1000);
  assert.strictEqual(m.phase(1000), 'saving');
  assert.strictEqual(m.phase(60000), 'saving');           // however long the agent takes
  assert.strictEqual(m.end(1005, { ok: true }), 'saving');
  assert.strictEqual(m.settleIn(1005), 445);
  assert.strictEqual(m.phase(1449), 'saving');
  assert.strictEqual(m.phase(1450), 'saved');
  assert.strictEqual(m.settleIn(1450), 0);
});

check('a slow write is saved the moment it ends', () => {
  const m = S.create({ minBusyMs: 450 });
  m.begin(0);
  assert.strictEqual(m.end(2000, { ok: true }), 'saved');
  assert.strictEqual(m.settleIn(2000), 0);
});

check('while a write is out there is nothing to wait for by the clock', () => {
  const m = S.create();
  m.begin(0);
  assert.strictEqual(m.settleIn(100), 0);
});

check('writes queue: saved only when the last one is in', () => {
  const m = S.create({ minBusyMs: 0 });
  m.begin(0); m.begin(1); m.begin(2);
  assert.strictEqual(m.pending, 3);
  assert.strictEqual(m.end(10, { ok: true }), 'saving');
  assert.strictEqual(m.end(11, { ok: true }), 'saving');
  assert.strictEqual(m.end(12, { ok: true }), 'saved');
  assert.strictEqual(m.pending, 0);
});

check('a failure shows at once, with its reason and the change kept', () => {
  const m = S.create({ minBusyMs: 450 });
  const job = { change: { id: 1 }, opts: {} };
  m.begin(0);
  assert.strictEqual(m.end(5, { error: 'agent not connected', job }), 'failed');
  assert.strictEqual(m.error, 'agent not connected');
  assert.strictEqual(m.phase(1e6), 'failed');             // it does not fade by itself
  assert.strictEqual(m.settleIn(5), 0);
  assert.strictEqual(m.takeFailed(), job);
  assert.strictEqual(m.phase(1e6), 'saved');
  assert.strictEqual(m.takeFailed(), null);
});

check('retry: the kept change goes out again and reports for itself', () => {
  const m = S.create({ minBusyMs: 0 });
  m.begin(0); m.end(1, { error: 'boom', job: 'J' });
  const job = m.takeFailed();
  assert.strictEqual(job, 'J');
  m.begin(2);
  assert.strictEqual(m.phase(2), 'saving');
  assert.strictEqual(m.end(3, { ok: true }), 'saved');
  // and a retry that fails again is a failure again
  m.begin(4);
  assert.strictEqual(m.end(5, { error: 'boom again', job: 'J' }), 'failed');
  assert.strictEqual(m.error, 'boom again');
});

check('a failure stays while later writes are on their way, and a later success clears it', () => {
  const m = S.create({ minBusyMs: 0 });
  m.begin(0); m.begin(1);
  assert.strictEqual(m.end(2, { error: 'first failed', job: 1 }), 'saving');   // one still out
  assert.strictEqual(m.error, 'first failed');
  assert.strictEqual(m.end(3, { ok: true }), 'saved');                          // the page on screen is the agent's again
  assert.strictEqual(m.error, '');
});

check('a write the editor dropped is neither a save nor a failure', () => {
  const m = S.create({ minBusyMs: 0 });
  m.begin(0);
  assert.strictEqual(m.end(1, {}), 'saved');
  m.begin(2); m.end(3, { error: 'x', job: 1 });
  m.begin(4);
  assert.strictEqual(m.end(5), 'failed');                 // a dropped write does not hide an earlier failure
});

check('dismiss forgets the failure and the change', () => {
  const m = S.create({ minBusyMs: 0 });
  m.begin(0); m.end(1, { error: 'x', job: 1 });
  m.dismiss();
  assert.strictEqual(m.phase(2), 'saved');
  assert.strictEqual(m.takeFailed(), null);
});

check('more ends than begins cannot make the count negative', () => {
  const m = S.create({ minBusyMs: 0 });
  m.end(0, { ok: true }); m.end(0, { ok: true });
  assert.strictEqual(m.pending, 0);
  m.begin(1);
  assert.strictEqual(m.phase(1), 'saving');
});

check('an error that is not a string is shown as words', () => {
  const m = S.create();
  m.begin(0); m.end(1, { error: new Error('disk full') });
  assert.strictEqual(m.error, 'Error: disk full');
});

// ---------------------------------------------------------------- the words

const all = [];
for (const phase of ['saved', 'saving', 'failed']) for (const connected of [true, false]) for (const live of [true, false]) for (const panelOn of [true, false]) {
  all.push({ phase, connected, live, panelOn, error: phase === 'failed' ? 'boom' : '' });
}

check('every state has words, an icon and a longer explanation', () => {
  for (const s of all) {
    const d = S.describe(s);
    assert.ok(d.text && d.icon && d.title && d.kind, JSON.stringify(s));
    assert.ok(/^fa-(solid|regular) fa-/.test(d.icon), d.icon);
  }
});

check('the icon and the words differ between states: never colour alone', () => {
  const by = new Map();
  for (const s of all) { const d = S.describe(s); by.set(d.kind, d); }
  assert.deepStrictEqual([...by.keys()].sort(), ['failed', 'live', 'offline', 'saved', 'saving']);
  const texts = new Set(all.map((s) => S.describe(s).text));
  assert.strictEqual(texts.size, 6);
  // the three "saved" forms read differently, and the two saved kinds have their own icon weight
  assert.notStrictEqual(S.describe({ phase: 'saved', live: true }).icon, S.describe({ phase: 'saved', live: false }).icon);
  for (const k of ['failed', 'offline', 'saving']) assert.notStrictEqual(by.get(k).icon, by.get('saved').icon);
});

check('what each state says', () => {
  const t = (o) => S.describe(o).text;
  assert.strictEqual(t({ phase: 'saved', live: true, panelOn: true }), 'Saved · on the panel');
  assert.strictEqual(t({ phase: 'saved', live: true, panelOn: false }), 'Saved · panel is off');
  assert.strictEqual(t({ phase: 'saved', live: false, panelOn: true }), 'Saved · not on the panel');
  assert.strictEqual(t({ phase: 'saving', live: true, panelOn: true }), 'Saving…');
  assert.strictEqual(t({ phase: 'failed', error: 'page changed elsewhere' }), 'Not saved: page changed elsewhere');
  assert.strictEqual(t({ phase: 'failed' }), 'Not saved: unknown error');
  assert.strictEqual(t({ phase: 'saved', connected: false, live: true, panelOn: true }), 'Agent offline');
});

check('it never says saved or on the panel when that is not known to be true', () => {
  for (const s of all) {
    const d = S.describe(s);
    if (/^Saved/.test(d.text)) assert.ok(s.phase === 'saved' && s.connected, JSON.stringify(s));
    if (d.text === 'Saved · on the panel') assert.ok(s.live && s.panelOn, JSON.stringify(s));
    if (d.kind === 'live') assert.strictEqual(d.text, 'Saved · on the panel');
  }
});

check('only a failure offers a retry, and a failure outranks everything', () => {
  for (const s of all) assert.strictEqual(S.describe(s).retry, s.phase === 'failed', JSON.stringify(s));
  assert.strictEqual(S.describe({ phase: 'failed', error: 'x', connected: false }).kind, 'failed');
});

console.log(`editor-save: ${n} checks passed`);
