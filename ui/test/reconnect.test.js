// What the control window forgets when the agent connection is lost. A
// restarted agent has no memory of who subscribed to what, so every "already
// subscribed" flag left on in the window means that stream never comes back.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('../renderer/pages-doc');
const EditorSession = require('../renderer/editor-session');

const app = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
const touch = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'page-touch.js'), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed++; };

// The function as it is in app.js, run against stand-ins for the page state.
const m = /function forgetAgentSession\(\) \{[\s\S]*?\n\}/.exec(app);
assert.ok(m, 'app.js has forgetAgentSession()');
function run(withTouch) {
  const ctx = {
    ed: { streaming: true, drag: {}, sentSensors: ['cpu'], other: 'kept' },
    homeUi: { streaming: true, displayAsked: true, display: { found: true }, other: 'kept' },
  };
  ctx.edSession = EditorSession.create({ EW: {}, call: async () => ({}) });
  ctx.edSession.accept({ rev: 9, pages: [] });
  if (withTouch) ctx.touchUi = { subscribed: true, points: new Map([[1, {}], [2, {}]]), busy: false };
  vm.runInNewContext(`${m[0]}\nforgetAgentSession();`, ctx);
  return ctx;
}

test('page revisions and the editor session are dropped', () => {
  const { ed, edSession } = run(true);
  assert.strictEqual(edSession.connection, 1);
  assert.strictEqual(edSession.pages.rev, 0);
  assert.strictEqual(edSession.pages.doc, null);
  assert.strictEqual(ed.other, 'kept');
});

test('every subscription flag is cleared: editor sensors, Home sensors, Touch contacts', () => {
  const { ed, homeUi, touchUi } = run(true);
  assert.strictEqual(ed.streaming, false);
  assert.strictEqual(ed.sentSensors, null);
  assert.strictEqual(homeUi.streaming, false);
  assert.strictEqual(homeUi.displayAsked, false);
  assert.strictEqual(touchUi.subscribed, false, 'the Touch page must subscribe again after a restart');
  assert.strictEqual(touchUi.points.size, 0, 'contacts held when the agent went are gone');
});

test('it works before the Touch page script has loaded', () => {
  assert.doesNotThrow(() => run(false));
});

test('it is what a lost connection calls, and nothing resets these by hand beside it', () => {
  const lost = /api\.onStatus\(\(st\) => \{[\s\S]*?\n {2}\}\);/.exec(app);
  assert.ok(lost, 'the status handler');
  assert.match(lost[0], /forgetAgentSession\(\);/);
  assert.doesNotMatch(lost[0], /Object\.assign\((ed|homeUi),/);
});

test('the Touch page subscribes whenever it is drawn connected and not subscribed', () => {
  const fn = /function ensureTouchSubscription\(\) \{[\s\S]*?\n\}/.exec(touch);
  assert.ok(fn);
  const calls = [];
  const ctx = { touchUi: { subscribed: false }, state: { connected: false }, api: { call: (n) => { calls.push(n); return Promise.resolve(); } } };
  vm.runInNewContext(`${fn[0]}\nthis.go = ensureTouchSubscription;`, ctx);
  ctx.go();
  assert.strictEqual(calls.length, 0, 'not while the agent is away');
  ctx.state.connected = true;
  ctx.go(); ctx.go();
  assert.deepStrictEqual(calls, ['touch.subscribe'], 'once');
  // The connection drops and comes back: the flag was cleared, so it asks again.
  ctx.touchUi.subscribed = false;
  ctx.go();
  assert.deepStrictEqual(calls, ['touch.subscribe', 'touch.subscribe']);
  assert.match(touch, /PAGES\.touch = \(host\) => \{\s*ensureTouchSubscription\(\);/);
});

console.log(`reconnect: ${passed} passed`);
