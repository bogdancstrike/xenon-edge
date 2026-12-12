// SPDX-License-Identifier: GPL-3.0-or-later
// The panel's microphone-muted indicator (renderer/mute-indicator.js): it
// shows only while the microphone is muted and the mode is not off; the
// first state seen does not flash; muting later does; a tap unmutes.
'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

class El {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.classList = new Set(); this.attrs = {}; this.listeners = {}; this.textContent = ''; this.id = ''; this.tabIndex = 0; }
  append(...k) { this.children.push(...k); }
  replaceChildren(...k) { this.children = k; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  get offsetWidth() { return 1; }
  get text() { return this.textContent + this.children.map((c) => c.text).join(' '); }
}
const body = new El('body');
body.classList = { _s: new Set(), contains(c) { return this._s.has(c); }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); } };
const calls = [];
const ctx = {
  document: { body, createElement: (t) => { const e = new El(t); e.classList = { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } }; return e; } },
  edgeline: { call: (m, p) => { calls.push([m, p]); return Promise.resolve({}); } },
  setTimeout: (f) => 0, clearTimeout: () => {},
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../renderer/mute-indicator.js'), 'utf8'), ctx);
const M = ctx.MuteIndicator;
let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ${name}`); };

const pill = () => body.children.find((c) => c.id === 'mute-indicator');
const flash = () => body.children.find((c) => c.id === 'mute-flash');
const shown = () => /\bshow\b/.test(pill().className);

check('muted at start: shown, but no flash', () => {
  assert.ok(M.wants());
  M.update({ input: { id: 1, muted: true, name: 'Headset' } });
  assert.ok(shown() && /mi-pill/.test(pill().className));
  assert.ok(!flash().classList.contains('show'));
  assert.ok(/Microphone muted/.test(pill().text) && /Tap to unmute/.test(pill().text));
});

check('unmute hides it; muting again flashes MUTED', () => {
  M.update({ input: { id: 1, muted: false, name: 'Headset' } });
  assert.ok(!shown());
  M.update({ input: { id: 1, muted: true, name: 'Headset' } });
  assert.ok(shown() && flash().classList.contains('show') && /MUTED/.test(flash().text));
});

check('a tap unmutes the default microphone', () => {
  for (const f of pill().listeners.click) f({ stopPropagation() {} });
  assert.strictEqual(JSON.stringify(calls.pop()), JSON.stringify(['audio.setMute', { target: 'input', muted: false }]));
});

check('banner names the microphone; off hides it and stops wanting audio', () => {
  assert.strictEqual(M.setMode('full'), true);
  assert.ok(/mi-full/.test(pill().className) && /Headset/.test(pill().text));
  assert.strictEqual(M.setMode('full'), false, 'no change');
  M.setMode('off');
  assert.ok(!shown() && !M.wants());
  M.setMode('nonsense');
  assert.strictEqual(M._state().mode, 'pill');
});

check('no microphone: nothing shown', () => {
  M.update({ input: null });
  assert.ok(!shown());
});

console.log(`mute-indicator: ${n} checks passed`);
