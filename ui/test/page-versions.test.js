// Settings › Earlier versions of your pages: what each version is called and
// what is said about it, and that the card asks the agent the right things.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'settings-pageversions.js'), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; };

// A window with just enough of the app for the card to be built.
function rig(answers) {
  const calls = [];
  const toasts = [];
  const listeners = { event: [], status: [] };
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false) });
  const win = {
    edgeline: {
      call: (method, params) => {
        calls.push([method, params]);
        const a = answers[method];
        return a instanceof Error ? Promise.reject(a) : Promise.resolve(typeof a === 'function' ? a(params) : a);
      },
      onEvent: (fn) => listeners.event.push(fn),
      onStatus: (fn) => listeners.status.push(fn),
      openConfigFolder: () => calls.push(['openConfigFolder']),
    },
    UI: { toast: (m, o) => toasts.push([m, o && o.kind]), Btn: (label, o) => el('button', { ...o, label }) },
    I18N: { locale: () => 'en-GB' },
  };
  const ctx = vm.createContext({
    window: win, el, confirm: () => ctx.confirmAnswer, confirmAnswer: true, state: { tab: 'settings' },
    render: () => { ctx.renders++; }, renders: 0, console,
    settingRow: (label, control, opts) => el('row', { label, key: opts.key }, opts.note, control),
    setCard: (iconCls, title, note, ...rows) => el('card', { title, note }, rows),
    UI: win.UI, I18N: win.I18N,
  });
  // "Today" is the day the sample was saved, whatever day the test runs on.
  ctx.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } };
  vm.runInContext(src, ctx);
  return { ctx, win, calls, toasts, listeners, card: () => win.SettingsPageVersions.card() };
}
const flat = (n, out = []) => { if (n && n.tag) { out.push(n); n.kids.forEach((k) => flat(k, out)); } return out; };
const tick = () => new Promise((r) => setImmediate(r));

const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const rev = (o) => ({ name: 'pages.json.1', kind: 'save', modified: new Date(2026, 11, 14, 9, 30).toISOString(), bytes: 900, valid: true, pages: 3, pageNames: ['System', 'Media', 'Coding'], ...o });
const { describe } = rig({ 'pages.revisions': { revisions: [] } }).win.SettingsPageVersions;

test('the last three saves are named by how far back they are', () => {
  assert.strictEqual(describe(rev({ name: 'pages.json.1' }), NOW, 'en-GB').title, 'Before the last change');
  assert.strictEqual(describe(rev({ name: 'pages.json.2' }), NOW, 'en-GB').title, 'Two changes back');
  assert.strictEqual(describe(rev({ name: 'pages.json.3' }), NOW, 'en-GB').title, 'Three changes back');
});

test('a save from today says the time, not the date; the pages are named', () => {
  const d = describe(rev(), NOW, 'en-GB');
  assert.strictEqual(d.when, 'today at 09:30');
  assert.strictEqual(d.what, '3 pages: System, Media, Coding.');
  assert.strictEqual(d.saved, 'Saved today at 09:30.');
  assert.strictEqual(d.detail, '3 pages: System, Media, Coding. Saved today at 09:30.');
  assert.strictEqual(d.canRestore, true);
});

test('more pages than names shown are counted, and one page is singular', () => {
  assert.match(describe(rev({ pages: 33, pageNames: ['A', 'B'] }), NOW, 'en-GB').detail, /^33 pages: A, B and 31 more\. /);
  assert.match(describe(rev({ pages: 1, pageNames: ['Only'] }), NOW, 'en-GB').detail, /^1 page: Only\. /);
  assert.match(describe(rev({ pages: 2, pageNames: [] }), NOW, 'en-GB').detail, /^2 pages\. /);
});

test('a day copy is named by its day and says when it was last changed', () => {
  const d = describe(rev({ name: 'history/pages-2026-12-12.json', kind: 'day', modified: new Date(2026, 11, 12, 23, 5).toISOString() }), NOW, 'en-GB');
  assert.strictEqual(d.title, 'End of Saturday 12 December');
  assert.match(d.detail, /Last changed Saturday 12 December at 23:05\.$/);
  assert.strictEqual(d.canRestore, true);
});

test('a damaged file is shown, named, and never offered for restoring', () => {
  const d = describe(rev({ name: 'pages.json.bad', kind: 'damaged', valid: false, pages: 0, pageNames: [] }), NOW, 'en-GB');
  assert.strictEqual(d.title, 'A damaged file, set aside');
  assert.match(d.what, /^Could not be read as pages\. Kept as pages\.json\.bad in the settings folder/);
  assert.strictEqual(d.saved, 'Set aside today at 09:30.');
  assert.strictEqual(d.canRestore, false);
  // A kept save that is not readable is not offered either.
  const broken = describe(rev({ valid: false, pages: 0 }), NOW, 'en-GB');
  assert.strictEqual(broken.canRestore, false);
  assert.strictEqual(broken.what, 'This copy cannot be read as pages, so it cannot be restored.');
  assert.strictEqual(broken.saved, 'Saved today at 09:30.');
});

test('a version with no usable time still gets a sentence', () => {
  const d = describe(rev({ modified: '' }), NOW, 'en-GB');
  assert.strictEqual(d.when, 'time not known');
  assert.match(d.detail, /Saved time not known\.$/);
});

(async () => {
  // The card: asks once, lists saves, folds days away, restores the one clicked.
  {
    const list = [rev(), rev({ name: 'pages.json.2' }),
      rev({ name: 'history/pages-2026-12-12.json', kind: 'day', modified: new Date(2026, 11, 12, 23, 5).toISOString() }),
      rev({ name: 'pages.json.bad', kind: 'damaged', valid: false, pages: 0, pageNames: [] }),
      rev({ name: 'pages.json.bad.1', kind: 'damaged', valid: false, pages: 0, pageNames: [] })];
    const r = rig({ 'pages.revisions': { revisions: list }, 'pages.restoreRevision': { pages: [{}, {}, {}] } });
    let card = r.card();
    assert.strictEqual(card.attrs.note, null, 'no count before the answer');
    assert.match(JSON.stringify(card), /Looking for earlier versions/);
    await tick();
    r.card(); r.card();
    assert.strictEqual(r.calls.filter((c) => c[0] === 'pages.revisions').length, 1, 'asked once, not on every draw');
    card = r.card();
    assert.strictEqual(card.attrs.note, '3 kept', 'damaged files are not counted as kept versions');
    const rows = flat(card).filter((n) => n.tag === 'row');
    assert.strictEqual(rows.length, 5);
    assert.strictEqual(new Set(rows.map((n) => n.attrs.key)).size, 5, 'every row has its own key, the two damaged ones too');
    // What it holds and when it is from are separate pieces of text, so each is translated whole.
    const spans = flat(rows[0]).filter((n) => n.tag === 'span').map((n) => n.kids[0]);
    assert.deepStrictEqual(spans, ['3 pages: System, Media, Coding.', 'Saved today at 09:30.']);
    const details = flat(card).filter((n) => n.tag === 'details');
    assert.strictEqual(details.length, 1);
    assert.match(JSON.stringify(details[0].kids[0]), /Earlier days \(1\)/);
    const buttons = flat(card).filter((n) => n.tag === 'button' && /^Restore/.test(n.attrs.label));
    assert.strictEqual(buttons.length, 3, 'a Restore button for each valid version and none for a damaged one');

    // Declined: nothing is sent.
    r.ctx.confirmAnswer = false;
    buttons[1].attrs.onclick();
    assert.strictEqual(r.calls.filter((c) => c[0] === 'pages.restoreRevision').length, 0);
    // Accepted: that version, with the time it was listed at.
    r.ctx.confirmAnswer = true;
    buttons[1].attrs.onclick();
    const sent = r.calls.find((c) => c[0] === 'pages.restoreRevision');
    assert.strictEqual(JSON.stringify(sent[1]), JSON.stringify({ name: 'pages.json.2', ifModified: list[1].modified }));
    await tick(); await tick();
    assert.strictEqual(r.toasts[0][0], 'Your pages are back as they were today at 09:30.');
    assert.strictEqual(r.calls.filter((c) => c[0] === 'pages.revisions').length, 2, 'listed again after a restore');
    passed++;

    // A save elsewhere makes the list stale: it is asked for again.
    r.listeners.event.forEach((fn) => fn({ event: 'sensors' }));
    r.card(); await tick();
    assert.strictEqual(r.calls.filter((c) => c[0] === 'pages.revisions').length, 2, 'other events do not re-ask');
    r.listeners.event.forEach((fn) => fn({ event: 'pages' }));
    r.card(); await tick();
    assert.strictEqual(r.calls.filter((c) => c[0] === 'pages.revisions').length, 3);
    passed++;
  }
  // The version moved on between listing and restoring: said plainly.
  {
    const r = rig({ 'pages.revisions': { revisions: [rev()] }, 'pages.restoreRevision': new Error('changed: pages.json.1 is no longer the version that was listed; list them again') });
    r.card(); await tick();
    flat(r.card()).find((n) => n.tag === 'button' && /^Restore/.test(n.attrs.label)).attrs.onclick();
    await tick(); await tick();
    assert.match(r.toasts[0][0], /saved again since this list was made\. Nothing was restored/);
    assert.strictEqual(r.toasts[0][1], 'error');
    passed++;
  }
  // An older agent that does not know the call, and nothing kept yet.
  {
    const old = rig({ 'pages.revisions': new Error('unknown method: pages.revisions') });
    old.card(); await tick();
    assert.match(JSON.stringify(old.card()), /older than this window/);
    const none = rig({ 'pages.revisions': { revisions: [] } });
    none.card(); await tick();
    const card = none.card();
    assert.match(JSON.stringify(card), /None yet\./);
    assert.strictEqual(card.attrs.note, '0 kept');
    passed++;
  }
  console.log(`page-versions: ${passed} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
